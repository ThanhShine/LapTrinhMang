const { withTransaction, getConnection } = require('../../config/db');
const { ConflictError, NotFoundError, BadRequestError, ForbiddenError } = require('../../utils/errors');

async function getPendingApprovals(approverUser, { page = 1, limit = 20, buildingId }) {
  const conn = await getConnection();
  try {
    const offset = (page - 1) * limit;
    const where = ["b.status = 'pending'"];
    const params = [];

    if (buildingId) {
      where.push('r.building_id = ?');
      params.push(buildingId);
    }

    const whereClause = `WHERE ${where.join(' AND ')}`;

    const [countRows] = await conn.query(
      `SELECT COUNT(*) as total
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       ${whereClause}`,
      params
    );
    const totalItems = countRows[0].total;

    const queryParams = [...params, parseInt(limit, 10), parseInt(offset, 10)];
    const [items] = await conn.query(
      `SELECT b.*, r.name as room_name, r.code as room_code, u.full_name as requester_name, u.email as requester_email
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       JOIN users u ON b.user_id = u.id
       ${whereClause}
       ORDER BY b.created_at ASC
       LIMIT ? OFFSET ?`,
      queryParams
    );

    return {
      items: items.map(b => ({
        id: b.id,
        request_code: b.request_code,
        title: b.title,
        purpose: b.purpose,
        requester_name: b.requester_name,
        requester_email: b.requester_email,
        room_name: `${b.room_name} (${b.room_code})`,
        start_time: b.start_time,
        end_time: b.end_time,
        status: b.status.toUpperCase(),
        created_at: b.created_at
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

async function approveBooking(approverUser, bookingId) {
  return withTransaction(async (conn) => {
    // 1. Lock booking row
    const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    if (rows.length === 0) {
      throw new NotFoundError('Đơn đặt phòng không tồn tại');
    }

    const booking = rows[0];

    // Cannot approve own booking
    if (parseInt(booking.user_id, 10) === parseInt(approverUser.id, 10)) {
      throw new ForbiddenError('Bạn không thể tự phê duyệt đơn đặt phòng của chính mình');
    }

    if (booking.status !== 'pending') {
      throw new ConflictError(`Đơn đặt phòng đã được xử lý trước đó bởi người khác (Trạng thái: ${booking.status})`);
    }

    // 2. Re-check room conflict
    const [overlapBookings] = await conn.query(
      `SELECT id FROM bookings
       WHERE room_id = ? AND status = 'approved' AND id != ?
       AND start_time < ? AND end_time > ?`,
      [booking.room_id, bookingId, booking.end_time, booking.start_time]
    );

    if (overlapBookings.length > 0) {
      throw new ConflictError('Xung đột lịch! Đã có đơn đặt phòng khác được duyệt trong khoảng giờ này', 'ROOM_NOT_AVAILABLE');
    }

    // 3. Update status
    await conn.query(
      `UPDATE bookings SET status = 'approved', approver_id = ?, version = version + 1 WHERE id = ?`,
      [approverUser.id, bookingId]
    );

    // 4. Record history
    await conn.query(
      `INSERT INTO booking_history (booking_id, changed_by, action, old_data, new_data, reason)
       VALUES (?, ?, 'APPROVE', ?, ?, 'Phê duyệt đơn đặt phòng')`,
      [bookingId, approverUser.id, JSON.stringify({ status: 'pending' }), JSON.stringify({ status: 'approved', approver_id: approverUser.id })]
    );

    // 5. Create notification for user
    const [notifRes] = await conn.query(
      `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
       VALUES (?, 'Đơn đặt phòng đã được phê duyệt', ?, 'BOOKING_DETAIL', ?)`,
      [booking.user_id, `Yêu cầu mượn phòng cho "${booking.title}" đã được phê duyệt.`, String(bookingId)]
    );

    // Outbox event
    await conn.query(
      `INSERT INTO notification_outbox (notification_id, channel, payload, status)
       VALUES (?, 'in_app', ?, 'queued')`,
      [notifRes.insertId, JSON.stringify({
        user_id: booking.user_id,
        title: 'Đơn đặt phòng đã được phê duyệt',
        message: `Yêu cầu mượn phòng cho "${booking.title}" đã được phê duyệt.`,
        target_screen: 'BOOKING_DETAIL',
        target_id: String(bookingId)
      })]
    );

    return { message: 'Phê duyệt đơn thành công', booking_id: bookingId, status: 'APPROVED' };
  });
}

async function rejectBooking(approverUser, bookingId, reason) {
  if (!reason || reason.trim().length === 0) {
    throw new BadRequestError('Vui lòng nhập lý do từ chối đơn đặt phòng');
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    if (rows.length === 0) {
      throw new NotFoundError('Đơn đặt phòng không tồn tại');
    }

    const booking = rows[0];

    if (booking.status !== 'pending') {
      throw new ConflictError(`Đơn đặt phòng đã được xử lý trước đó bởi người khác (Trạng thái: ${booking.status})`);
    }

    await conn.query(
      `UPDATE bookings SET status = 'rejected', approver_id = ?, rejection_reason = ?, version = version + 1 WHERE id = ?`,
      [approverUser.id, reason, bookingId]
    );

    await conn.query(
      `INSERT INTO booking_history (booking_id, changed_by, action, old_data, new_data, reason)
       VALUES (?, ?, 'REJECT', ?, ?, ?)`,
      [bookingId, approverUser.id, JSON.stringify({ status: 'pending' }), JSON.stringify({ status: 'rejected', rejection_reason: reason }), reason]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
       VALUES (?, 'Đơn đặt phòng bị từ chối', ?, 'BOOKING_DETAIL', ?)`,
      [booking.user_id, `Yêu cầu mượn phòng cho "${booking.title}" bị từ chối. Lý do: ${reason}`, String(bookingId)]
    );

    return { message: 'Từ chối đơn đặt phòng thành công', booking_id: bookingId, status: 'REJECTED' };
  });
}

async function bulkApprove(approverUser, items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new BadRequestError('Danh sách đơn xử lý không hợp lệ');
  }

  const results = [];

  for (const item of items) {
    const { id, decision, reason } = item;
    try {
      if (decision === 'APPROVE') {
        const res = await approveBooking(approverUser, id);
        results.push({ id, ok: true, code: 'SUCCESS', message: res.message });
      } else if (decision === 'REJECT') {
        const res = await rejectBooking(approverUser, id, reason);
        results.push({ id, ok: true, code: 'SUCCESS', message: res.message });
      } else {
        results.push({ id, ok: false, code: 'BAD_REQUEST', message: 'Quyết định không hợp lệ' });
      }
    } catch (err) {
      results.push({
        id,
        ok: false,
        code: err.code || 'ERROR',
        message: err.message
      });
    }
  }

  return results;
}

async function lockRoom(user, roomId, { startTime, endTime, reason }) {
  return withTransaction(async (conn) => {
    // Insert room lock
    const [res] = await conn.query(
      `INSERT INTO room_locks (room_id, locked_by, start_time, end_time, reason, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [roomId, user.id, startTime, endTime, reason]
    );

    const lockId = res.insertId;

    // Find affected approved bookings WITHOUT deleting or auto-cancelling them
    const [affectedBookings] = await conn.query(
      `SELECT b.id, b.request_code, b.title, b.start_time, b.end_time, u.full_name as user_name, u.email as user_email
       FROM bookings b
       JOIN users u ON b.user_id = u.id
       WHERE b.room_id = ? AND b.status = 'approved'
       AND b.start_time < ? AND b.end_time > ?`,
      [roomId, endTime, startTime]
    );

    return {
      lock_id: lockId,
      room_id: roomId,
      reason,
      start_time: startTime,
      end_time: endTime,
      affected_bookings_count: affectedBookings.length,
      affected_bookings: affectedBookings.map(b => ({
        id: b.id,
        request_code: b.request_code,
        title: b.title,
        user_name: b.user_name,
        user_email: b.user_email,
        start_time: b.start_time,
        end_time: b.end_time
      }))
    };
  });
}

async function unlockRoom(user, roomId, lockId) {
  const conn = await getConnection();
  try {
    await conn.query('UPDATE room_locks SET is_active = 0 WHERE id = ? AND room_id = ?', [lockId, roomId]);
    return { message: 'Đã mở khóa phòng học thành công' };
  } finally {
    conn.release();
  }
}

module.exports = {
  getPendingApprovals,
  approveBooking,
  rejectBooking,
  bulkApprove,
  lockRoom,
  unlockRoom
};
