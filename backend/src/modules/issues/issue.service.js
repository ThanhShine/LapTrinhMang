const { withTransaction, getConnection } = require('../../config/db');
const { NotFoundError, BadRequestError } = require('../../utils/errors');

async function createIssue(user, { roomId, equipmentId, severity, title, description }) {
  return withTransaction(async (conn) => {
    // 1. Insert issue
    const [res] = await conn.query(
      `INSERT INTO issues (room_id, equipment_id, reported_by, severity, title, description, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [roomId, equipmentId || null, user.id, severity.toLowerCase(), title, description]
    );

    const issueId = res.insertId;

    // 2. Core Rule: If severity is high or critical, update rooms.status = 'maintenance' IN SAME TRANSACTION
    const lowerSev = severity.toLowerCase();
    if (lowerSev === 'high' || lowerSev === 'critical') {
      await conn.query(
        "UPDATE rooms SET status = 'maintenance', is_available = 0 WHERE id = ?",
        [roomId]
      );
    }

    // 3. If critical, create priority notification for room managers / technicians
    if (lowerSev === 'critical') {
      const [techs] = await conn.query("SELECT id FROM users WHERE role_id IN ('room_manager', 'technician')");
      for (const t of techs) {
        await conn.query(
          `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
           VALUES (?, 'SỰ CỐ KHẨN CẤP CRITICAL', ?, 'ISSUE_DETAIL', ?)`,
          [t.id, `Sự cố khẩn cấp tại phòng (Mã #${roomId}): ${title}`, String(issueId)]
        );
      }
    }

    return {
      id: issueId,
      room_id: roomId,
      severity: lowerSev.toUpperCase(),
      title,
      status: 'PENDING'
    };
  });
}

async function addAttachment(issueId, filePath, fileType) {
  const conn = await getConnection();
  try {
    const [res] = await conn.query(
      'INSERT INTO issue_attachments (issue_id, file_path, file_type) VALUES (?, ?, ?)',
      [issueId, filePath, fileType]
    );
    return { id: res.insertId, file_path: filePath };
  } finally {
    conn.release();
  }
}

async function getIssues({ page = 1, limit = 20, status, severity, roomId, assignedTo }) {
  const conn = await getConnection();
  try {
    const offset = (page - 1) * limit;
    const where = [];
    const params = [];

    if (status) {
      where.push('i.status = ?');
      params.push(status.toLowerCase());
    }
    if (severity) {
      where.push('i.severity = ?');
      params.push(severity.toLowerCase());
    }
    if (roomId) {
      where.push('i.room_id = ?');
      params.push(roomId);
    }
    if (assignedTo) {
      where.push('i.assigned_to = ?');
      params.push(assignedTo);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const [countRows] = await conn.query(`SELECT COUNT(*) as total FROM issues i ${whereClause}`, params);
    const totalItems = countRows[0].total;

    const queryParams = [...params, parseInt(limit, 10), parseInt(offset, 10)];
    const [items] = await conn.query(
      `SELECT i.*, r.name as room_name, r.code as room_code, u.full_name as reporter_name, tech.full_name as technician_name
       FROM issues i
       JOIN rooms r ON i.room_id = r.id
       JOIN users u ON i.reported_by = u.id
       LEFT JOIN users tech ON i.assigned_to = tech.id
       ${whereClause}
       ORDER BY i.created_at DESC
       LIMIT ? OFFSET ?`,
      queryParams
    );

    return {
      items: items.map(item => ({
        id: item.id,
        room_id: item.room_id,
        room_name: `${item.room_name} (${item.room_code})`,
        reporter_name: item.reporter_name,
        technician_name: item.technician_name,
        severity: item.severity.toUpperCase(),
        title: item.title,
        description: item.description,
        status: item.status.toUpperCase(),
        due_date: item.due_date,
        resolved_at: item.resolved_at,
        created_at: item.created_at
      })),
      pagination: {
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        total_items: totalItems,
        total_pages: Math.ceil(totalItems / limit) || 1
      }
    };
  } finally {
    conn.release();
  }
}

async function getIssueById(issueId) {
  const conn = await getConnection();
  try {
    const [rows] = await conn.query(
      `SELECT i.*, r.name as room_name, r.code as room_code, u.full_name as reporter_name, tech.full_name as technician_name
       FROM issues i
       JOIN rooms r ON i.room_id = r.id
       JOIN users u ON i.reported_by = u.id
       LEFT JOIN users tech ON i.assigned_to = tech.id
       WHERE i.id = ?`,
      [issueId]
    );

    if (rows.length === 0) {
      throw new NotFoundError('Báo cáo sự cố không tồn tại');
    }

    const [attachments] = await conn.query('SELECT * FROM issue_attachments WHERE issue_id = ?', [issueId]);

    return {
      ...rows[0],
      severity: rows[0].severity.toUpperCase(),
      status: rows[0].status.toUpperCase(),
      attachments
    };
  } finally {
    conn.release();
  }
}

async function assignIssue(actorUser, issueId, { technicianId, dueDate }) {
  const conn = await getConnection();
  try {
    await conn.query(
      "UPDATE issues SET assigned_to = ?, due_date = ?, status = 'assigned' WHERE id = ?",
      [technicianId, dueDate || null, issueId]
    );
    return { message: 'Đã phân công xử lý sự cố thành công' };
  } finally {
    conn.release();
  }
}

async function acceptIssue(actorUser, issueId) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM issues WHERE id = ? FOR UPDATE', [issueId]);
    if (rows.length === 0) {
      throw new NotFoundError('Báo cáo sự cố không tồn tại');
    }

    const issue = rows[0];

    await conn.query(
      "UPDATE issues SET status = 'closed', resolved_at = NOW() WHERE id = ?",
      [issueId]
    );

    // Recheck remaining active critical/high issues or room_locks for this room
    const [activeIssues] = await conn.query(
      "SELECT id FROM issues WHERE room_id = ? AND severity IN ('high', 'critical') AND status NOT IN ('resolved', 'closed')",
      [issue.room_id]
    );

    const [activeLocks] = await conn.query(
      "SELECT id FROM room_locks WHERE room_id = ? AND is_active = 1 AND end_time > NOW()",
      [issue.room_id]
    );

    if (activeIssues.length === 0 && activeLocks.length === 0) {
      await conn.query("UPDATE rooms SET status = 'available', is_available = 1 WHERE id = ?", [issue.room_id]);
    }

    return { message: 'Nghiệm thu sự cố thành công và đã khôi phục trạng thái phòng' };
  });
}

async function createReview(user, { bookingId, rating, comment }) {
  const conn = await getConnection();
  try {
    const [res] = await conn.query(
      'INSERT INTO reviews (booking_id, user_id, rating, comment) VALUES (?, ?, ?, ?)',
      [bookingId, user.id, rating, comment || null]
    );
    return { id: res.insertId, rating, comment };
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new BadRequestError('Bạn đã đánh giá phòng học cho đơn đặt phòng này rồi');
    }
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  createIssue,
  addAttachment,
  getIssues,
  getIssueById,
  assignIssue,
  acceptIssue,
  createReview
};
