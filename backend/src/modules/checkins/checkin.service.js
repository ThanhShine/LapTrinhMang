const { getConnection } = require('../../config/db');
const { BadRequestError, NotFoundError, ForbiddenError } = require('../../utils/errors');

async function getSettingValue(conn, key, defaultValue) {
  const [rows] = await conn.query('SELECT setting_value FROM app_settings WHERE setting_key = ?', [key]);
  return rows.length > 0 ? rows[0].setting_value : defaultValue;
}

async function scanCheckIn(user, { bookingId, qrCode }) {
  const conn = await getConnection();
  try {
    let targetBookingId = bookingId;

    if (qrCode && !targetBookingId) {
      // Find booking by qrCode or request_code
      const [bRows] = await conn.query(
        "SELECT id FROM bookings WHERE request_code = ? AND user_id = ? AND status = 'approved'",
        [qrCode, user.id]
      );
      if (bRows.length > 0) {
        targetBookingId = bRows[0].id;
      }
    }

    if (!targetBookingId) {
      throw new BadRequestError('Không tìm thấy thông tin đơn đặt phòng hợp lệ');
    }

    // Check if checkin already exists (Idempotent call check)
    const [existingCheckins] = await conn.query('SELECT * FROM checkins WHERE booking_id = ?', [targetBookingId]);
    if (existingCheckins.length > 0) {
      const existing = existingCheckins[0];
      return {
        message: 'Đã check-in trước đó (Idempotent)',
        checkin: {
          id: existing.id,
          booking_id: existing.booking_id,
          checkin_time: existing.checkin_time,
          status: existing.status.toUpperCase(),
          source: existing.source
        }
      };
    }

    // Fetch booking details
    const [bookings] = await conn.query('SELECT * FROM bookings WHERE id = ?', [targetBookingId]);
    if (bookings.length === 0) {
      throw new NotFoundError('Đơn đặt phòng không tồn tại');
    }

    const booking = bookings[0];

    if (booking.status !== 'approved') {
      throw new BadRequestError('Đơn đặt phòng chưa được phê duyệt');
    }

    if (parseInt(booking.user_id, 10) !== parseInt(user.id, 10) && user.role_id !== 'admin') {
      throw new ForbiddenError('Bạn không phải là người đứng tên đơn đặt phòng này');
    }

    // Fetch window settings
    const beforeMin = parseInt(await getSettingValue(conn, 'CHECKIN_OPEN_BEFORE_MIN', '15'), 10);
    const afterMin = parseInt(await getSettingValue(conn, 'CHECKIN_OPEN_AFTER_MIN', '30'), 10);

    const now = new Date();
    const startTime = new Date(booking.start_time);
    const windowStart = new Date(startTime.getTime() - beforeMin * 60 * 1000);
    const windowEnd = new Date(startTime.getTime() + afterMin * 60 * 1000);

    if (now < windowStart || now > windowEnd) {
      throw new BadRequestError(
        `Ngoại lệ giờ check-in: Cửa sổ check-in cho phép từ ${windowStart.toLocaleTimeString()} đến ${windowEnd.toLocaleTimeString()}`,
        null,
        'CHECKIN_OUT_OF_WINDOW'
      );
    }

    // Insert check-in record
    const [res] = await conn.query(
      `INSERT INTO checkins (booking_id, user_id, checkin_time, status, source)
       VALUES (?, ?, NOW(), 'checked_in', 'manual')`,
      [targetBookingId, user.id]
    );

    return {
      message: 'Check-in phòng học thành công',
      checkin: {
        id: res.insertId,
        booking_id: targetBookingId,
        checkin_time: new Date().toISOString(),
        status: 'CHECKED_IN',
        source: 'manual'
      }
    };
  } finally {
    conn.release();
  }
}

async function checkOut(user, bookingId) {
  const conn = await getConnection();
  try {
    const [rows] = await conn.query('SELECT * FROM checkins WHERE booking_id = ?', [bookingId]);
    if (rows.length === 0) {
      throw new NotFoundError('Chưa có bản ghi check-in cho đơn đặt phòng này');
    }

    const checkin = rows[0];

    if (parseInt(checkin.user_id, 10) !== parseInt(user.id, 10) && user.role_id !== 'admin') {
      throw new ForbiddenError('Bạn không thể trả phòng thay cho người khác');
    }

    await conn.query(
      "UPDATE checkins SET checkout_time = NOW(), status = 'checked_out' WHERE booking_id = ?",
      [bookingId]
    );

    return { message: 'Check-out trả phòng thành công' };
  } finally {
    conn.release();
  }
}

module.exports = {
  scanCheckIn,
  checkOut
};
