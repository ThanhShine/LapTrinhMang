const { pool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const { writeAuditLog } = require('../utils/audit');

function toIsoVn(mysqlDt) {
  if (!mysqlDt) return '';
  const str = String(mysqlDt).trim();
  if (str.includes('T')) return str;
  return `${str.replace(' ', 'T')}+07:00`;
}

function toMySqlDateTime(input) {
  if (!input) return null;
  const str = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
    return str;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}:${pad(vn.getUTCSeconds())}`;
}

function normalizeCode(name) {
  return (
    String(name || 'CAT')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase()
      .slice(0, 30) || 'CAT'
  );
}

async function fetchEquipmentMap(conn, roomIds) {
  const map = new Map();
  if (!roomIds.length) return map;
  const placeholders = roomIds.map(() => '?').join(', ');
  const [rows] = await conn.query(
    `SELECT room_id, name FROM room_equipment WHERE room_id IN (${placeholders}) AND status = 'WORKING'`,
    roomIds
  );
  for (const row of rows) {
    const rid = Number(row.room_id);
    if (!map.has(rid)) map.set(rid, []);
    map.get(rid).push(row.name);
  }
  return map;
}

function mapBookingRowToApprovalDto(row, equipmentList = []) {
  return {
    id: row.booking_code || String(row.id),
    room_id: row.room_code || String(row.room_id),
    room_name: row.building_name ? `${row.room_name} - ${row.building_name}` : row.room_name,
    capacity: Number(row.capacity || 0),
    requester_id: row.requester_username || String(row.user_id),
    requester_name: row.requester_name || '',
    requester_role: row.requester_role || 'STUDENT',
    department_name: row.department_name || 'Chưa phân khoa',
    purpose: row.purpose || row.title || '',
    attendees_count: Number(row.attendee_count || 1),
    start_time: toIsoVn(row.start_time),
    end_time: toIsoVn(row.end_time),
    status: row.status,
    priority: Number(row.attendee_count || 0) >= 100 ? 'URGENT' : Number(row.attendee_count || 0) >= 40 ? 'HIGH' : 'NORMAL',
    required_equipment: equipmentList,
    reason: row.reject_reason || null,
    approved_by: row.approved_by || null,
    created_at: toIsoVn(row.created_at)
  };
}

async function findBookingWithDetails(conn, idOrCode, forUpdate = false) {
  const key = String(idOrCode || '').trim();
  const isNumeric = /^\d+$/.test(key);
  const lockClause = forUpdate ? 'FOR UPDATE' : '';
  const whereClause = isNumeric ? '(b.id = ? OR b.booking_code = ?)' : 'b.booking_code = ?';
  const params = isNumeric ? [Number(key), key] : [key];

  const [rows] = await conn.query(
    `SELECT b.*,
            r.room_code, r.name AS room_name, r.capacity, r.floor,
            bldg.name AS building_name,
            u.username AS requester_username, u.full_name AS requester_name,
            u.role_id AS requester_role, u.phone AS requester_phone,
            d.name AS department_name,
            (SELECT au.full_name
             FROM approval_logs al
             JOIN users au ON au.id = al.approver_id
             WHERE al.booking_id = b.id
             ORDER BY al.id DESC LIMIT 1) AS approved_by
     FROM bookings b
     JOIN rooms r ON r.id = b.room_id
     LEFT JOIN buildings bldg ON bldg.id = r.building_id
     JOIN users u ON u.id = b.user_id
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE ${whereClause}
     LIMIT 1 ${lockClause}`,
    params
  );
  return rows[0] || null;
}

async function findRoomByIdOrCode(conn, idOrCode) {
  const key = String(idOrCode || '').trim();
  const isNumeric = /^\d+$/.test(key);
  const whereClause = isNumeric ? '(r.id = ? OR r.room_code = ?)' : 'r.room_code = ?';
  const params = isNumeric ? [Number(key), key] : [key];

  const [rows] = await conn.query(
    `SELECT r.*, bldg.name AS building_name, bldg.code AS building_code
     FROM rooms r
     LEFT JOIN buildings bldg ON bldg.id = r.building_id
     WHERE ${whereClause}
     LIMIT 1`,
    params
  );
  return rows[0] || null;
}

async function checkRoomConflict(conn, roomId, startTime, endTime, excludeBookingId = null) {
  const [locks] = await conn.query(
    `SELECT id, reason, start_time, end_time
     FROM room_locks
     WHERE room_id = ? AND start_time < ? AND end_time > ?
     LIMIT 1`,
    [roomId, endTime, startTime]
  );
  if (locks.length > 0) {
    return {
      code: 'ROOM_LOCKED',
      message: `Phòng đang bị khóa trong khung giờ này (${locks[0].reason})`
    };
  }

  const bookingParams = [roomId, endTime, startTime];
  let excludeSql = '';
  if (excludeBookingId != null) {
    excludeSql = ' AND id <> ?';
    bookingParams.push(excludeBookingId);
  }

  const [conflicts] = await conn.query(
    `SELECT id, booking_code, title
     FROM bookings
     WHERE room_id = ?
       AND status IN ('APPROVED', 'CHECKED_IN')
       AND start_time < ? AND end_time > ?${excludeSql}
     LIMIT 1`,
    bookingParams
  );
  if (conflicts.length > 0) {
    return {
      code: 'SCHEDULE_CONFLICT',
      message: `Xung đột lịch với đơn ${conflicts[0].booking_code} đã được duyệt trước đó`
    };
  }

  return null;
}

async function processSingleDecision(conn, req, bookingRow, action, reason, note) {
  if (bookingRow.status !== 'PENDING') {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_STATUS_TRANSITION',
      message: `Đơn ${bookingRow.booking_code} hiện đang ở trạng thái ${bookingRow.status}, không thể phê duyệt`
    };
  }

  if (action === 'APPROVE') {
    const conflict = await checkRoomConflict(
      conn,
      bookingRow.room_id,
      bookingRow.start_time,
      bookingRow.end_time,
      bookingRow.id
    );
    if (conflict) {
      return {
        ok: false,
        httpStatus: 409,
        code: conflict.code,
        message: conflict.message
      };
    }
  }

  const newStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  const cleanReason = action === 'REJECT' ? String(reason || '').trim() : null;

  await conn.query(
    `UPDATE bookings SET status = ?, reject_reason = ? WHERE id = ?`,
    [newStatus, cleanReason, bookingRow.id]
  );

  await conn.query(
    `INSERT INTO approval_logs (booking_id, approver_id, action, reason, note)
     VALUES (?, ?, ?, ?, ?)`,
    [bookingRow.id, req.user.id, action, cleanReason, note ? String(note).trim() : null]
  );

  const notifTitle =
    action === 'APPROVE'
      ? `Đơn ${bookingRow.booking_code} đã được phê duyệt`
      : `Đơn ${bookingRow.booking_code} đã bị từ chối`;
  const notifMessage =
    action === 'APPROVE'
      ? `Yêu cầu đặt phòng ${bookingRow.room_code} (${toIsoVn(bookingRow.start_time).slice(0, 16).replace('T', ' ')}) đã được ${req.user.full_name} phê duyệt.`
      : `Yêu cầu đặt phòng ${bookingRow.room_code} bị từ chối. Lý do: ${cleanReason}`;

  await conn.query(
    `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
     VALUES (?, ?, ?, 'booking', ?)`,
    [bookingRow.user_id, notifTitle, notifMessage, bookingRow.booking_code]
  );

  return { ok: true, newStatus };
}

// 1. GET /api/v1/approvals/pending
async function getPendingApprovals(req, res) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const conditions = ["b.status = 'PENDING'"];
    const params = [];

    if (req.query.room_id) {
      const rid = String(req.query.room_id).trim();
      conditions.push('(r.room_code = ? OR r.id = ?)');
      params.push(rid, Number(rid) || 0);
    }

    if (req.query.search && String(req.query.search).trim()) {
      const kw = `%${String(req.query.search).trim()}%`;
      conditions.push('(b.booking_code LIKE ? OR u.full_name LIKE ? OR r.name LIKE ? OR r.room_code LIKE ? OR b.purpose LIKE ? OR b.title LIKE ?)');
      params.push(kw, kw, kw, kw, kw, kw);
    }

    const whereClause = conditions.join(' AND ');
    const [rows] = await pool.query(
      `SELECT b.*,
              r.room_code, r.name AS room_name, r.capacity, r.floor,
              bldg.name AS building_name,
              u.username AS requester_username, u.full_name AS requester_name, u.role_id AS requester_role,
              d.name AS department_name
       FROM bookings b
       JOIN rooms r ON r.id = b.room_id
       LEFT JOIN buildings bldg ON bldg.id = r.building_id
       JOIN users u ON u.id = b.user_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE ${whereClause}
       ORDER BY b.start_time ASC, b.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const roomIds = [...new Set(rows.map((r) => Number(r.room_id)))];
    const eqMap = await fetchEquipmentMap(pool, roomIds);
    const items = rows.map((row) => mapBookingRowToApprovalDto(row, eqMap.get(Number(row.room_id)) || []));

    return sendSuccess(res, items, 'Lấy danh sách đơn chờ duyệt thành công');
  } catch (err) {
    console.error('[Approval] getPendingApprovals error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải danh sách đơn chờ duyệt', 'INTERNAL_ERROR');
  }
}

// 2. POST /api/v1/approvals/:id/decide
async function decideApproval(req, res) {
  const action = String(req.body.action || '').trim().toUpperCase();
  const reason = req.body.reason ? String(req.body.reason).trim() : '';
  const note = req.body.note ? String(req.body.note).trim() : '';

  if (action !== 'APPROVE' && action !== 'REJECT') {
    return sendError(res, 400, 'Hành động phải là APPROVE hoặc REJECT', 'VALIDATION_ERROR');
  }
  if (action === 'REJECT' && !reason) {
    return sendError(res, 400, 'Bắt buộc phải nhập lý do khi từ chối đơn đặt phòng!', 'REASON_REQUIRED');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const bookingRow = await findBookingWithDetails(conn, req.params.id, true);
    if (!bookingRow) {
      await conn.rollback();
      return sendError(res, 404, `Không tìm thấy đơn đặt phòng ${req.params.id}`, 'BOOKING_NOT_FOUND');
    }

    const decision = await processSingleDecision(conn, req, bookingRow, action, reason, note);
    if (!decision.ok) {
      await conn.rollback();
      return sendError(res, decision.httpStatus, decision.message, decision.code);
    }

    await conn.commit();

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      action === 'APPROVE' ? 'APPROVAL_APPROVE' : 'APPROVAL_REJECT',
      `${action === 'APPROVE' ? 'Phê duyệt' : 'Từ chối'} đơn ${bookingRow.booking_code}${reason ? ` - Lý do: ${reason}` : ''}`
    );

    const updated = await findBookingWithDetails(pool, bookingRow.id, false);
    const eqMap = await fetchEquipmentMap(pool, [Number(updated.room_id)]);
    const dto = mapBookingRowToApprovalDto(updated, eqMap.get(Number(updated.room_id)) || []);

    return sendSuccess(res, dto, 'Đã cập nhật trạng thái đơn đặt phòng thành công');
  } catch (err) {
    await conn.rollback();
    console.error('[Approval] decideApproval error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi xử lý phê duyệt đơn', 'INTERNAL_ERROR');
  } finally {
    conn.release();
  }
}

// 3. POST /api/v1/approvals/batch-decide
async function batchDecide(req, res) {
  const action = String(req.body.action || '').trim().toUpperCase();
  const bookingIds = Array.isArray(req.body.booking_ids) ? req.body.booking_ids : [];
  const reason = req.body.reason ? String(req.body.reason).trim() : '';

  if (action !== 'APPROVE' && action !== 'REJECT') {
    return sendError(res, 400, 'Hành động phải là APPROVE hoặc REJECT', 'VALIDATION_ERROR');
  }
  if (bookingIds.length === 0) {
    return sendError(res, 400, 'Danh sách booking_ids không được rỗng', 'VALIDATION_ERROR');
  }
  if (action === 'REJECT' && !reason) {
    return sendError(res, 400, 'Bắt buộc phải nhập lý do khi từ chối hàng loạt', 'REASON_REQUIRED');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const results = [];
    let successCount = 0;
    let failureCount = 0;

    for (const rawId of bookingIds) {
      const bookingCode = String(rawId || '').trim();
      const bookingRow = await findBookingWithDetails(conn, bookingCode, true);

      if (!bookingRow) {
        failureCount++;
        results.push({
          booking_id: bookingCode,
          success: false,
          status: 'PENDING',
          message: 'Không tìm thấy mã đơn'
        });
        continue;
      }

      const decision = await processSingleDecision(conn, req, bookingRow, action, reason, null);
      if (!decision.ok) {
        failureCount++;
        results.push({
          booking_id: bookingRow.booking_code || bookingCode,
          success: false,
          status: bookingRow.status,
          message: decision.message
        });
      } else {
        successCount++;
        results.push({
          booking_id: bookingRow.booking_code || bookingCode,
          success: true,
          status: decision.newStatus,
          message: action === 'APPROVE' ? 'Phê duyệt thành công' : 'Từ chối thành công'
        });
      }
    }

    await conn.commit();

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'APPROVAL_BATCH_DECIDE',
      `Xử lý hàng loạt (${action}): ${successCount}/${bookingIds.length} đơn thành công`
    );

    return sendSuccess(
      res,
      {
        total: bookingIds.length,
        success_count: successCount,
        failure_count: failureCount,
        results
      },
      'Xử lý duyệt hàng loạt hoàn tất'
    );
  } catch (err) {
    await conn.rollback();
    console.error('[Approval] batchDecide error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi xử lý duyệt hàng loạt', 'INTERNAL_ERROR');
  } finally {
    conn.release();
  }
}

// 4. GET /api/v1/approvals/campus-schedule
async function getCampusSchedule(req, res) {
  try {
    const rawDate = String(req.query.date || '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate
      : toMySqlDateTime(new Date().toISOString()).slice(0, 10);

    const roomConditions = ['1 = 1'];
    const roomParams = [];

    if (req.query.building && String(req.query.building).trim()) {
      const b = String(req.query.building).trim();
      const shortCode = b.replace(/^Nhà\s+/i, '').trim();
      roomConditions.push('(bldg.name LIKE ? OR bldg.code = ?)');
      roomParams.push(`%${b}%`, shortCode);
    }

    if (req.query.floor) {
      roomConditions.push('r.floor = ?');
      roomParams.push(Number(req.query.floor));
    }

    if (req.query.room_category_id) {
      roomConditions.push('r.category_id = ?');
      roomParams.push(Number(req.query.room_category_id));
    }

    const [rooms] = await pool.query(
      `SELECT r.id, r.room_code, r.name AS room_name, r.floor,
              bldg.code AS building_code, bldg.name AS building_name
       FROM rooms r
       JOIN buildings bldg ON bldg.id = r.building_id
       WHERE ${roomConditions.join(' AND ')}
       ORDER BY bldg.code ASC, r.floor ASC, r.room_code ASC`,
      roomParams
    );

    const [bookingSlots] = await pool.query(
      `SELECT b.id, b.booking_code, b.room_id, b.title, b.purpose, b.start_time, b.end_time, b.status,
              u.full_name AS requester_name
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       WHERE DATE(b.start_time) <= ? AND DATE(b.end_time) >= ?
         AND b.status IN ('APPROVED', 'CHECKED_IN', 'COMPLETED')
       ORDER BY b.start_time ASC`,
      [date, date]
    );

    const [lockSlots] = await pool.query(
      `SELECT rl.id, rl.room_id, rl.start_time, rl.end_time, rl.reason,
              u.full_name AS locked_by_name
       FROM room_locks rl
       JOIN users u ON u.id = rl.locked_by
       WHERE DATE(rl.start_time) <= ? AND DATE(rl.end_time) >= ?
       ORDER BY rl.start_time ASC`,
      [date, date]
    );

    const slotsByRoom = new Map();
    for (const b of bookingSlots) {
      const rid = Number(b.room_id);
      if (!slotsByRoom.has(rid)) slotsByRoom.set(rid, []);
      slotsByRoom.get(rid).push({
        booking_id: b.booking_code || String(b.id),
        purpose: b.purpose || b.title,
        requester_name: b.requester_name,
        start_time: toIsoVn(b.start_time),
        end_time: toIsoVn(b.end_time),
        status: b.status === 'CHECKED_IN' || b.status === 'COMPLETED' ? 'APPROVED' : b.status,
        is_locked: false,
        lock_reason: null
      });
    }

    for (const lk of lockSlots) {
      const rid = Number(lk.room_id);
      if (!slotsByRoom.has(rid)) slotsByRoom.set(rid, []);
      slotsByRoom.get(rid).push({
        booking_id: null,
        purpose: lk.reason,
        requester_name: lk.locked_by_name || 'Quản lý phòng',
        start_time: toIsoVn(lk.start_time),
        end_time: toIsoVn(lk.end_time),
        status: 'LOCKED',
        is_locked: true,
        lock_reason: lk.reason
      });
    }

    const schedules = rooms.map((rm) => {
      const timeSlots = (slotsByRoom.get(Number(rm.id)) || []).sort((a, b) =>
        a.start_time.localeCompare(b.start_time)
      );
      return {
        room_id: rm.room_code || String(rm.id),
        room_name: rm.room_name,
        building: rm.building_code ? `Nhà ${rm.building_code}` : rm.building_name,
        floor: Number(rm.floor || 1),
        time_slots: timeSlots
      };
    });

    return sendSuccess(res, { date, schedules }, 'Lấy lịch toàn trường thành công');
  } catch (err) {
    console.error('[Approval] getCampusSchedule error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải lịch toàn trường', 'INTERNAL_ERROR');
  }
}

// 5. PUT /api/v1/approvals/schedules/:id/adjust
async function adjustSchedule(req, res) {
  const newRoomKey = String(req.body.new_room_id || '').trim();
  const newStart = toMySqlDateTime(req.body.new_start_time);
  const newEnd = toMySqlDateTime(req.body.new_end_time);
  const adjustmentReason = String(req.body.adjustment_reason || '').trim();

  if (!newRoomKey || !newStart || !newEnd || !adjustmentReason) {
    return sendError(
      res,
      400,
      'Vui lòng nhập đầy đủ phòng mới, thời gian mới và lý do điều chuyển',
      'VALIDATION_ERROR'
    );
  }
  if (newStart >= newEnd) {
    return sendError(res, 400, 'Thời gian kết thúc phải sau thời gian bắt đầu', 'VALIDATION_ERROR');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const bookingRow = await findBookingWithDetails(conn, req.params.id, true);
    if (!bookingRow) {
      await conn.rollback();
      return sendError(res, 404, `Không tìm thấy đơn ${req.params.id}`, 'BOOKING_NOT_FOUND');
    }

    const targetRoom = await findRoomByIdOrCode(conn, newRoomKey);
    if (!targetRoom) {
      await conn.rollback();
      return sendError(res, 404, `Không tìm thấy phòng đích ${newRoomKey}`, 'ROOM_NOT_FOUND');
    }

    const conflict = await checkRoomConflict(conn, targetRoom.id, newStart, newEnd, bookingRow.id);
    if (conflict) {
      await conn.rollback();
      return sendError(res, 409, conflict.message, conflict.code);
    }

    await conn.query(
      `UPDATE bookings SET room_id = ?, start_time = ?, end_time = ? WHERE id = ?`,
      [targetRoom.id, newStart, newEnd, bookingRow.id]
    );

    await conn.query(
      `INSERT INTO approval_logs (booking_id, approver_id, action, reason, note)
       VALUES (?, ?, 'ADJUST', ?, ?)`,
      [
        bookingRow.id,
        req.user.id,
        adjustmentReason,
        `Điều chuyển từ ${bookingRow.room_code} sang ${targetRoom.room_code}`
      ]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
       VALUES (?, ?, ?, 'booking', ?)`,
      [
        bookingRow.user_id,
        `Lịch đặt phòng ${bookingRow.booking_code} đã được điều chỉnh`,
        `Đơn ${bookingRow.booking_code} được điều chuyển sang phòng ${targetRoom.room_code} (${toIsoVn(newStart).slice(0, 16).replace('T', ' ')}). Lý do: ${adjustmentReason}`,
        bookingRow.booking_code
      ]
    );

    await conn.commit();

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'SCHEDULE_ADJUST',
      `Điều chỉnh đơn ${bookingRow.booking_code}: ${bookingRow.room_code} -> ${targetRoom.room_code}. Lý do: ${adjustmentReason}`
    );

    const updated = await findBookingWithDetails(pool, bookingRow.id, false);
    const eqMap = await fetchEquipmentMap(pool, [Number(updated.room_id)]);
    const dto = mapBookingRowToApprovalDto(updated, eqMap.get(Number(updated.room_id)) || []);

    return sendSuccess(res, dto, 'Điều chỉnh lịch thành công. Thông báo đã được gửi tới người đặt.');
  } catch (err) {
    await conn.rollback();
    console.error('[Approval] adjustSchedule error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi điều chỉnh lịch', 'INTERNAL_ERROR');
  } finally {
    conn.release();
  }
}

// 6. POST /api/v1/approvals/rooms/:id/lock
async function lockRoomSlot(req, res) {
  const roomKey = req.params.id || req.body.room_id;
  const startTime = toMySqlDateTime(req.body.start_time);
  const endTime = toMySqlDateTime(req.body.end_time);
  const reason = String(req.body.reason || '').trim();
  const notifyAffected = req.body.notify_affected_users !== false;

  if (!roomKey || !startTime || !endTime || !reason) {
    return sendError(
      res,
      400,
      'Vui lòng cung cấp mã phòng, thời gian khóa và lý do khóa phòng',
      'VALIDATION_ERROR'
    );
  }
  if (startTime >= endTime) {
    return sendError(res, 400, 'Thời gian kết thúc khóa phải sau thời gian bắt đầu', 'VALIDATION_ERROR');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const room = await findRoomByIdOrCode(conn, roomKey);
    if (!room) {
      await conn.rollback();
      return sendError(res, 404, `Không tìm thấy phòng ${roomKey}`, 'ROOM_NOT_FOUND');
    }

    const [lockRes] = await conn.query(
      `INSERT INTO room_locks (room_id, locked_by, start_time, end_time, reason)
       VALUES (?, ?, ?, ?, ?)`,
      [room.id, req.user.id, startTime, endTime, reason]
    );
    const lockId = Number(lockRes.insertId);

    // Tìm các đơn bị ảnh hưởng (KHÔNG tự động hủy/xóa lịch đã duyệt)
    const [affectedRows] = await conn.query(
      `SELECT b.id, b.booking_code, b.user_id, b.title, b.purpose, b.status,
              u.full_name AS requester_name, u.phone AS requester_phone
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       WHERE b.room_id = ?
         AND b.status IN ('PENDING', 'APPROVED', 'CHECKED_IN')
         AND b.start_time < ? AND b.end_time > ?
       ORDER BY b.start_time ASC`,
      [room.id, endTime, startTime]
    );

    if (notifyAffected && affectedRows.length > 0) {
      for (const bk of affectedRows) {
        await conn.query(
          `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
           VALUES (?, ?, ?, 'booking', ?)`,
          [
            bk.user_id,
            `Cảnh báo tạm khóa phòng ${room.room_code}`,
            `Phòng ${room.room_code} tạm khóa (${reason}) trùng khung giờ đơn ${bk.booking_code}. Vui lòng liên hệ Quản lý phòng để điều chuyển.`,
            bk.booking_code
          ]
        );
      }
    }

    await conn.commit();

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ROOM_LOCK',
      `Tạm khóa phòng ${room.room_code} từ ${startTime} đến ${endTime} (${affectedRows.length} đơn ảnh hưởng). Lý do: ${reason}`
    );

    return sendSuccess(
      res,
      {
        lock_id: `LOCK-${lockId}`,
        room_id: room.room_code,
        start_time: toIsoVn(startTime),
        end_time: toIsoVn(endTime),
        reason,
        affected_bookings: affectedRows.map((bk) => ({
          booking_id: bk.booking_code || String(bk.id),
          requester_name: bk.requester_name,
          requester_phone: bk.requester_phone || '',
          purpose: bk.purpose || bk.title,
          status: bk.status,
          is_cancelled: false
        }))
      },
      `Đã khóa khung giờ phòng thành công. Phát hiện ${affectedRows.length} lịch bị ảnh hưởng.`
    );
  } catch (err) {
    await conn.rollback();
    console.error('[Approval] lockRoomSlot error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi khóa khung giờ phòng', 'INTERNAL_ERROR');
  } finally {
    conn.release();
  }
}

function mapRuleRowToDto(row) {
  const targetRole = row.role_id || 'ALL';
  const roomTypeDesc = row.room_type_name ? `Loại phòng: ${row.room_type_name}. ` : '';
  const modeDesc = row.auto_approve ? 'Tự động phê duyệt' : 'Yêu cầu duyệt thủ công';
  return {
    id: String(row.id),
    name: row.name,
    description: `${roomTypeDesc}${modeDesc}, tối đa ${row.max_duration_minutes} phút, đặt trước ${row.advance_days_limit} ngày.`,
    is_enabled: Boolean(row.is_active),
    target_role: targetRole,
    max_capacity: Number(row.max_duration_minutes || 180),
    auto_approve: Boolean(row.auto_approve),
    escalation_hours: Math.max(1, Number(row.advance_days_limit || 1) * 24)
  };
}

// 7. GET /api/v1/approvals/rules
async function getApprovalRules(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT ar.*, rt.name AS room_type_name
       FROM approval_rules ar
       LEFT JOIN room_types rt ON rt.id = ar.room_type_id
       ORDER BY ar.id ASC`
    );
    return sendSuccess(res, rows.map(mapRuleRowToDto), 'Lấy cấu hình quy trình duyệt thành công');
  } catch (err) {
    console.error('[Approval] getApprovalRules error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải quy tắc duyệt', 'INTERNAL_ERROR');
  }
}

// 8. PUT /api/v1/approvals/rules/:id
async function updateApprovalRule(req, res) {
  try {
    const rawId = String(req.params.id || '').replace(/^RULE-0?/i, '');
    const ruleId = Number(rawId);
    if (!Number.isInteger(ruleId) || ruleId <= 0) {
      return sendError(res, 400, 'Mã quy tắc không hợp lệ', 'VALIDATION_ERROR');
    }

    const [existingRows] = await pool.query('SELECT * FROM approval_rules WHERE id = ? LIMIT 1', [ruleId]);
    if (existingRows.length === 0) {
      return sendError(res, 404, `Không tìm thấy quy tắc ${req.params.id}`, 'RULE_NOT_FOUND');
    }

    const current = existingRows[0];
    const name = req.body.name ? String(req.body.name).trim() : current.name;
    const isEnabled = req.body.is_enabled !== undefined ? (req.body.is_enabled ? 1 : 0) : current.is_active;
    const autoApprove = req.body.auto_approve !== undefined ? (req.body.auto_approve ? 1 : 0) : current.auto_approve;
    const maxDuration =
      req.body.max_capacity != null && Number(req.body.max_capacity) > 0
        ? Number(req.body.max_capacity)
        : current.max_duration_minutes;
    const advanceDays =
      req.body.escalation_hours != null && Number(req.body.escalation_hours) > 0
        ? Math.max(1, Math.round(Number(req.body.escalation_hours) / 24))
        : current.advance_days_limit;

    let roleId = current.role_id;
    if (req.body.target_role !== undefined) {
      const tr = String(req.body.target_role || '').trim().toUpperCase();
      roleId = !tr || tr === 'ALL' ? null : tr;
    }

    await pool.query(
      `UPDATE approval_rules
       SET name = ?, role_id = ?, auto_approve = ?, max_duration_minutes = ?, advance_days_limit = ?, is_active = ?
       WHERE id = ?`,
      [name, roleId, autoApprove, maxDuration, advanceDays, isEnabled, ruleId]
    );

    const [updatedRows] = await pool.query(
      `SELECT ar.*, rt.name AS room_type_name
       FROM approval_rules ar
       LEFT JOIN room_types rt ON rt.id = ar.room_type_id
       WHERE ar.id = ? LIMIT 1`,
      [ruleId]
    );

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'APPROVAL_RULE_UPDATE',
      `Cập nhật quy tắc duyệt #${ruleId} (${name}): is_active=${isEnabled}, auto_approve=${autoApprove}`
    );

    return sendSuccess(res, mapRuleRowToDto(updatedRows[0]), 'Cập nhật quy tắc duyệt thành công');
  } catch (err) {
    console.error('[Approval] updateApprovalRule error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật quy tắc duyệt', 'INTERNAL_ERROR');
  }
}

// 9. POST /api/v1/approvals/remind/:id
async function sendReminder(req, res) {
  try {
    const bookingRow = await findBookingWithDetails(pool, req.params.id, false);
    if (!bookingRow) {
      return sendError(res, 404, `Không tìm thấy đơn ${req.params.id}`, 'BOOKING_NOT_FOUND');
    }

    // Tạo thông báo nhắc lịch cho người đặt và ghi audit log nhắc duyệt
    await pool.query(
      `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
       VALUES (?, ?, ?, 'booking', ?)`,
      [
        bookingRow.user_id,
        `Nhắc xử lý đơn đặt phòng ${bookingRow.booking_code}`,
        `Đơn đặt phòng ${bookingRow.room_code} lúc ${toIsoVn(bookingRow.start_time).slice(0, 16).replace('T', ' ')} đã được gửi nhắc duyệt bởi ${req.user.full_name}.`,
        bookingRow.booking_code
      ]
    );

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'APPROVAL_REMIND',
      `Gửi nhắc duyệt cho đơn ${bookingRow.booking_code}`
    );

    return sendSuccess(res, null, 'Đã gửi thông báo nhắc duyệt thành công');
  } catch (err) {
    console.error('[Approval] sendReminder error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi gửi nhắc duyệt', 'INTERNAL_ERROR');
  }
}

// 10. GET /api/v1/admin/room-categories
async function getRoomCategories(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT rc.id, rc.code, rc.name, rc.description, COUNT(r.id) AS room_count
       FROM room_categories rc
       LEFT JOIN rooms r ON r.category_id = rc.id
       GROUP BY rc.id, rc.code, rc.name, rc.description
       ORDER BY rc.id ASC`
    );

    const items = rows.map((row) => ({
      id: String(row.id),
      name: row.name,
      description: row.description || '',
      room_count: Number(row.room_count || 0)
    }));

    return sendSuccess(res, items, 'Lấy danh sách danh mục phòng thành công');
  } catch (err) {
    console.error('[Approval] getRoomCategories error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải danh mục phòng', 'INTERNAL_ERROR');
  }
}

// 11. POST /api/v1/admin/room-categories
async function createRoomCategory(req, res) {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const requiresApproval = req.body.requires_approval !== undefined ? (req.body.requires_approval ? 1 : 0) : 1;

    if (!name) {
      return sendError(res, 400, 'Tên danh mục phòng không được để trống', 'VALIDATION_ERROR');
    }

    let code = req.body.code ? normalizeCode(req.body.code) : normalizeCode(name);
    const [dupCode] = await pool.query('SELECT id FROM room_categories WHERE code = ? LIMIT 1', [code]);
    if (dupCode.length > 0) {
      code = `${code.slice(0, 20)}_${Date.now().toString().slice(-5)}`;
    }

    const [result] = await pool.query(
      `INSERT INTO room_categories (code, name, description, requires_approval)
       VALUES (?, ?, ?, ?)`,
      [code, name, description, requiresApproval]
    );
    const newId = Number(result.insertId);

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ROOM_CATEGORY_CREATE',
      `Tạo danh mục phòng mới: ${name} (${code})`
    );

    return sendSuccess(
      res,
      {
        id: String(newId),
        name,
        description,
        room_count: 0
      },
      'Tạo danh mục phòng thành công',
      201
    );
  } catch (err) {
    console.error('[Approval] createRoomCategory error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tạo danh mục phòng', 'INTERNAL_ERROR');
  }
}

// 12. PUT /api/v1/admin/room-categories/:id
async function updateRoomCategory(req, res) {
  try {
    const key = String(req.params.id || '').trim();
    const isNumeric = /^\d+$/.test(key);
    const [existingRows] = await pool.query(
      isNumeric
        ? 'SELECT * FROM room_categories WHERE id = ? OR code = ? LIMIT 1'
        : 'SELECT * FROM room_categories WHERE code = ? LIMIT 1',
      isNumeric ? [Number(key), key] : [key]
    );

    if (existingRows.length === 0) {
      return sendError(res, 404, `Không tìm thấy danh mục phòng ${key}`, 'CATEGORY_NOT_FOUND');
    }

    const current = existingRows[0];
    const name = req.body.name ? String(req.body.name).trim() : current.name;
    const description =
      req.body.description !== undefined ? String(req.body.description).trim() : current.description || '';

    if (!name) {
      return sendError(res, 400, 'Tên danh mục phòng không được để trống', 'VALIDATION_ERROR');
    }

    await pool.query(
      `UPDATE room_categories SET name = ?, description = ? WHERE id = ?`,
      [name, description, current.id]
    );

    const [[countRow]] = await pool.query(
      'SELECT COUNT(*) AS room_count FROM rooms WHERE category_id = ?',
      [current.id]
    );

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ROOM_CATEGORY_UPDATE',
      `Cập nhật danh mục phòng #${current.id}: ${name}`
    );

    return sendSuccess(
      res,
      {
        id: String(current.id),
        name,
        description,
        room_count: Number(countRow.room_count || 0)
      },
      'Cập nhật danh mục phòng thành công'
    );
  } catch (err) {
    console.error('[Approval] updateRoomCategory error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật danh mục phòng', 'INTERNAL_ERROR');
  }
}

// 13. DELETE /api/v1/admin/room-categories/:id
async function deleteRoomCategory(req, res) {
  try {
    const key = String(req.params.id || '').trim();
    const isNumeric = /^\d+$/.test(key);
    const [existingRows] = await pool.query(
      isNumeric
        ? 'SELECT * FROM room_categories WHERE id = ? OR code = ? LIMIT 1'
        : 'SELECT * FROM room_categories WHERE code = ? LIMIT 1',
      isNumeric ? [Number(key), key] : [key]
    );

    if (existingRows.length === 0) {
      return sendError(res, 404, `Không tìm thấy danh mục phòng ${key}`, 'CATEGORY_NOT_FOUND');
    }

    const current = existingRows[0];
    await pool.query('DELETE FROM room_categories WHERE id = ?', [current.id]);

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ROOM_CATEGORY_DELETE',
      `Xóa danh mục phòng #${current.id} (${current.name})`
    );

    return sendSuccess(res, null, 'Đã xóa danh mục phòng thành công');
  } catch (err) {
    console.error('[Approval] deleteRoomCategory error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi xóa danh mục phòng', 'INTERNAL_ERROR');
  }
}

module.exports = {
  getPendingApprovals,
  decideApproval,
  batchDecide,
  getCampusSchedule,
  adjustSchedule,
  lockRoomSlot,
  getApprovalRules,
  updateApprovalRule,
  sendReminder,
  getRoomCategories,
  createRoomCategory,
  updateRoomCategory,
  deleteRoomCategory
};
