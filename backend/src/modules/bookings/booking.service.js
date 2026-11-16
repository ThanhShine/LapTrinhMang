const { withTransaction, getConnection } = require('../../config/db');
const { ConflictError, NotFoundError, BadRequestError, ForbiddenError } = require('../../utils/errors');

function generateRequestCode() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomHex = Math.floor(1000 + Math.random() * 9000);
  return `RMS-${dateStr}-${randomHex}`;
}

async function createBooking(user, { roomId, title, purpose, startTime, endTime }) {
  const start = new Date(startTime);
  const end = new Date(endTime);

  if (start >= end) {
    throw new BadRequestError('Thời gian bắt đầu phải trước thời gian kết thúc');
  }

  return withTransaction(async (conn) => {
    // 1. Lock room row to prevent concurrent race conditions
    const [rooms] = await conn.query('SELECT * FROM rooms WHERE id = ? FOR UPDATE', [roomId]);
    if (rooms.length === 0) {
      throw new NotFoundError('Phòng học không tồn tại');
    }

    const room = rooms[0];
    if (room.status !== 'available' || room.is_available === 0) {
      throw new ConflictError('Phòng học hiện đang tạm dừng hoạt động hoặc bảo trì', 'ROOM_NOT_AVAILABLE');
    }

    // 2. Check for overlapping approved bookings
    const [overlapBookings] = await conn.query(
      `SELECT id FROM bookings
       WHERE room_id = ? AND status = 'approved'
       AND start_time < ? AND end_time > ?`,
      [roomId, endTime, startTime]
    );

    if (overlapBookings.length > 0) {
      throw new ConflictError('Trùng lịch! Phòng đã được phê duyệt cho người khác trong khoảng thời gian này', 'ROOM_NOT_AVAILABLE');
    }

    // 3. Check for active room locks
    const [overlapLocks] = await conn.query(
      `SELECT id FROM room_locks
       WHERE room_id = ? AND is_active = 1
       AND start_time < ? AND end_time > ?`,
      [roomId, endTime, startTime]
    );

    if (overlapLocks.length > 0) {
      throw new ConflictError('Phòng học đã bị khóa phục vụ bảo trì/sửa chữa trong khoảng thời gian này', 'ROOM_NOT_AVAILABLE');
    }

    // 4. Generate unique request code and insert booking
    const requestCode = generateRequestCode();
    const [res] = await conn.query(
      `INSERT INTO bookings (request_code, user_id, room_id, title, purpose, start_time, end_time, status, version)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 1)`,
      [requestCode, user.id, roomId, title, purpose, startTime, endTime]
    );

    const bookingId = res.insertId;

    // 5. Insert history
    await conn.query(
      `INSERT INTO booking_history (booking_id, changed_by, action, new_data, reason)
       VALUES (?, ?, 'CREATE', ?, 'Khởi tạo đơn đặt phòng mới')`,
      [bookingId, user.id, JSON.stringify({ title, purpose, startTime, endTime, status: 'pending' })]
    );

    // 6. Insert notification outbox event for approvers
    await conn.query(
      `INSERT INTO notification_outbox (channel, payload, status)
       VALUES ('in_app', ?, 'queued')`,
      [JSON.stringify({
        user_id: user.id,
        title: 'Đơn đặt phòng mới',
        message: `Đơn đặt phòng ${requestCode} cho ${title} đã được tiếp nhận.`,
        target_screen: 'BOOKING_DETAIL',
        target_id: String(bookingId)
      })]
    );

    return {
      id: bookingId,
      request_code: requestCode,
      title,
      room_id: roomId,
      start_time: startTime,
      end_time: endTime,
      status: 'PENDING'
    };
  });
}

async function updateBooking(user, bookingId, { title, purpose, startTime, endTime, version }) {
  return withTransaction(async (conn) => {
    // Check optimistic version
    const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    if (rows.length === 0) {
      throw new NotFoundError('Đơn đặt phòng không tồn tại');
    }

    const booking = rows[0];

    // Check ownership
    if (parseInt(booking.user_id, 10) !== parseInt(user.id, 10) && user.role_id !== 'admin') {
      throw new ForbiddenError('Bạn chỉ có quyền sửa đơn đặt phòng do chính mình tạo');
    }

    // Optimistic locking check
    if (version !== undefined && parseInt(booking.version, 10) !== parseInt(version, 10)) {
      throw new ConflictError('Dữ liệu đã bị thay đổi bởi thao tác khác. Vui lòng tải lại trang', 'VERSION_CONFLICT');
    }

    const newVersion = booking.version + 1;
    const newStatus = booking.status === 'approved' ? 'pending' : booking.status;

    await conn.query(
      `UPDATE bookings SET title = COALESCE(?, title), purpose = COALESCE(?, purpose),
              start_time = COALESCE(?, start_time), end_time = COALESCE(?, end_time),
              version = ?, status = ?
       WHERE id = ?`,
      [title, purpose, startTime, endTime, newVersion, newStatus, bookingId]
    );

    // History record
    await conn.query(
      `INSERT INTO booking_history (booking_id, changed_by, action, old_data, new_data, reason)
       VALUES (?, ?, 'UPDATE', ?, ?, 'Cập nhật thông tin đơn đặt phòng')`,
      [bookingId, user.id, JSON.stringify(booking), JSON.stringify({ title, purpose, startTime, endTime, status: newStatus })]
    );

    return { message: 'Cập nhật đơn đặt phòng thành công', version: newVersion, status: newStatus.toUpperCase() };
  });
}

async function cancelBooking(user, bookingId, reason) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    if (rows.length === 0) {
      throw new NotFoundError('Đơn đặt phòng không tồn tại');
    }

    const booking = rows[0];

    if (parseInt(booking.user_id, 10) !== parseInt(user.id, 10) && user.role_id !== 'admin') {
      throw new ForbiddenError('Bạn chỉ có quyền hủy đơn đặt phòng do chính mình tạo');
    }

    await conn.query(
      `UPDATE bookings SET status = 'cancelled', rejection_reason = ? WHERE id = ?`,
      [reason || 'Người đặt tự hủy đơn', bookingId]
    );

    await conn.query(
      `INSERT INTO booking_history (booking_id, changed_by, action, old_data, new_data, reason)
       VALUES (?, ?, 'CANCEL', ?, ?, ?)`,
      [bookingId, user.id, JSON.stringify({ status: booking.status }), JSON.stringify({ status: 'cancelled' }), reason || 'Hủy đơn']
    );

    return { message: 'Hủy đơn đặt phòng thành công' };
  });
}

async function getMyBookings(userId, { status, page = 1, limit = 20 }) {
  const conn = await getConnection();
  try {
    const offset = (page - 1) * limit;
    const where = ['b.user_id = ?'];
    const params = [userId];

    if (status) {
      where.push('b.status = ?');
      params.push(status.toLowerCase());
    }

    const whereClause = `WHERE ${where.join(' AND ')}`;

    const [countRows] = await conn.query(`SELECT COUNT(*) as total FROM bookings b ${whereClause}`, params);
    const totalItems = countRows[0].total;

    const queryParams = [...params, parseInt(limit, 10), parseInt(offset, 10)];
    const [items] = await conn.query(
      `SELECT b.*, r.name as room_name, r.code as room_code, build.name as building_name
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       JOIN buildings build ON r.building_id = build.id
       ${whereClause}
       ORDER BY b.created_at DESC
       LIMIT ? OFFSET ?`,
      queryParams
    );

    return {
      items: items.map(b => ({
        id: b.id,
        request_code: b.request_code,
        title: b.title,
        purpose: b.purpose,
        room_id: b.room_id,
        room_name: `${b.room_name} (${b.room_code})`,
        building_name: b.building_name,
        start_time: b.start_time,
        end_time: b.end_time,
        status: b.status.toUpperCase(),
        version: b.version,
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

async function getBookingById(bookingId) {
  const conn = await getConnection();
  try {
    const [rows] = await conn.query(
      `SELECT b.*, r.name as room_name, r.code as room_code, u.full_name as user_name, u.email as user_email
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       JOIN users u ON b.user_id = u.id
       WHERE b.id = ?`,
      [bookingId]
    );

    if (rows.length === 0) {
      throw new NotFoundError('Đơn đặt phòng không tồn tại');
    }

    return rows[0];
  } finally {
    conn.release();
  }
}

module.exports = {
  createBooking,
  updateBooking,
  cancelBooking,
  getMyBookings,
  getBookingById
};
