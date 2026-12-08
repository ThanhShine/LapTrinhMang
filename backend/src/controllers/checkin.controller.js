const pool = require("../config/database");

function ok(res, data, message = null, status = 200) {
  const body = { status, data };
  if (message) body.message = message;
  return res.status(status).json(body);
}

function error(res, status, code, message, errors = undefined) {
  const body = { status, code, message };
  if (errors) body.errors = errors;
  return res.status(status).json(body);
}

async function scanCheckIn(req, res) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const userId = Number(req.user?.id);
    const { qr_code: qrCode, booking_id: bookingId, device_info: deviceInfo } = req.body;
    if (!qrCode) return error(res, 400, "INVALID_QR_CODE", "Thiếu mã QR");

    const [rooms] = await connection.query(
      "SELECT id, room_code, room_name, qr_code FROM rooms WHERE qr_code = ? LIMIT 1",
      [qrCode]
    );
    if (!rooms.length) return error(res, 400, "INVALID_QR_CODE", "Mã QR không tồn tại");
    const room = rooms[0];

    let booking;
    if (bookingId) {
      const [rows] = await connection.query(
        `SELECT b.*, r.room_code, r.room_name, r.qr_code,
                u.full_name AS user_name
         FROM bookings b
         JOIN rooms r ON r.id = b.room_id
         JOIN users u ON u.id = b.user_id
         WHERE b.id = ? AND b.user_id = ? LIMIT 1`,
        [bookingId, userId]
      );
      booking = rows[0];
    } else {
      const [rows] = await connection.query(
        `SELECT b.*, r.room_code, r.room_name, r.qr_code,
                u.full_name AS user_name
         FROM bookings b
         JOIN rooms r ON r.id = b.room_id
         JOIN users u ON u.id = b.user_id
         WHERE b.room_id = ? AND b.user_id = ? AND b.status = 'APPROVED'
           AND NOW() BETWEEN DATE_SUB(b.start_time, INTERVAL 15 MINUTE)
                         AND DATE_ADD(b.start_time, INTERVAL 30 MINUTE)
         ORDER BY b.start_time ASC LIMIT 1`,
        [room.id, userId]
      );
      booking = rows[0];
    }
    if (!booking) return error(res, 404, "BOOKING_NOT_FOUND", "Không tìm thấy đơn APPROVED phù hợp");
    if (booking.room_id !== room.id) return error(res, 400, "ROOM_MISMATCH", "Mã QR không khớp phòng đặt");
    if (booking.status !== "APPROVED") return error(res, 400, "INVALID_BOOKING_STATUS", "Đơn đặt chưa được duyệt");

    const now = new Date();
    const startTime = new Date(booking.start_time);
    if (now < new Date(startTime.getTime() - 15 * 60 * 1000)) {
      return error(res, 400, "CHECKIN_TOO_EARLY", "Chưa đến khung giờ cho phép check-in");
    }
    if (now > new Date(startTime.getTime() + 30 * 60 * 1000)) {
      return error(res, 400, "CHECKIN_TOO_LATE", "Đã quá khung giờ cho phép check-in");
    }

    const [existing] = await connection.query(
      "SELECT id FROM checkins WHERE booking_id = ? AND check_out_time IS NULL LIMIT 1",
      [booking.id]
    );
    if (existing.length) return error(res, 400, "ALREADY_CHECKED_IN", "Đơn này đã được check-in");

    await connection.query(
      `INSERT INTO checkins
       (booking_id, room_id, user_id, check_in_time, device_info, status)
       VALUES (?, ?, ?, NOW(), ?, 'CHECKED_IN')`,
      [booking.id, room.id, userId, deviceInfo || "Android App"]
    );
    await connection.query(
      "UPDATE bookings SET status = 'CHECKED_IN' WHERE id = ?",
      [booking.id]
    );
    await connection.commit();

    const [inserted] = await connection.query(
      `SELECT check_in_time FROM checkins
       WHERE booking_id = ? ORDER BY id DESC LIMIT 1`,
      [booking.id]
    );
    return ok(res, {
      booking_id: booking.id,
      room_id: room.id,
      room_code: room.room_code,
      room_name: room.room_name,
      user_id: userId,
      user_name: booking.user_name,
      check_in_time: inserted[0].check_in_time,
      expected_end_time: booking.end_time,
      status: "CHECKED_IN"
    }, `Check-in thành công phòng ${room.room_code}`);
  } catch (e) {
    await connection.rollback();
    return error(res, 500, "INTERNAL_SERVER_ERROR", e.message);
  } finally {
    connection.release();
  }
}

async function checkOut(req, res) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { booking_id: bookingId, note } = req.body;
    const [rows] = await connection.query(
      `SELECT b.*, r.room_code, c.id AS checkin_id, c.check_in_time
       FROM bookings b
       JOIN rooms r ON r.id = b.room_id
       JOIN checkins c ON c.booking_id = b.id
       WHERE b.id = ? AND c.check_out_time IS NULL
       ORDER BY c.id DESC LIMIT 1`,
      [bookingId]
    );
    if (!rows.length) return error(res, 404, "ALREADY_CHECKED_OUT", "Không tìm thấy lượt check-in đang mở");

    const booking = rows[0];
    const now = new Date();
    const graceEnd = new Date(new Date(booking.end_time).getTime() + 15 * 60 * 1000);
    if (now < new Date(booking.end_time) && now < graceEnd) {
      // Cho phép trả phòng sớm; miễn là đã check-in.
    }
    const durationMinutes = Math.max(
      0,
      Math.floor((now.getTime() - new Date(booking.check_in_time).getTime()) / 60000)
    );

    await connection.query(
      `UPDATE checkins
       SET check_out_time = NOW(), duration_minutes = ?, note = ?, status = 'COMPLETED'
       WHERE id = ?`,
      [durationMinutes, note || null, booking.checkin_id]
    );
    await connection.query("UPDATE bookings SET status = 'COMPLETED' WHERE id = ?", [bookingId]);
    await connection.commit();

    return ok(res, {
      booking_id: bookingId,
      room_code: booking.room_code,
      check_out_time: now.toISOString(),
      duration_minutes: durationMinutes,
      status: "COMPLETED"
    }, "Trả phòng thành công");
  } catch (e) {
    await connection.rollback();
    return error(res, 500, "INTERNAL_SERVER_ERROR", e.message);
  } finally {
    connection.release();
  }
}

async function createIssue(req, res) {
  const { room_id, room_code, title, description, severity, images } = req.body;
  const levels = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  if (!title || !description) return error(res, 400, "VALIDATION_ERROR", "Thiếu tiêu đề hoặc mô tả");
  if (!levels.includes(String(severity).toUpperCase())) {
    return error(res, 400, "SEVERITY_REQUIRED", "Mức độ sự cố không hợp lệ");
  }
  const [rooms] = await pool.query(
    "SELECT id, room_code, room_name FROM rooms WHERE (? IS NOT NULL AND id = ?) OR room_code = ? LIMIT 1",
    [room_id, room_id, room_code]
  );
  if (!rooms.length) return error(res, 404, "ROOM_NOT_FOUND", "Không tìm thấy phòng");

  const [result] = await pool.query(
    `INSERT INTO room_issues
     (code, room_id, title, description, severity, status, reporter_id, images, created_at)
     VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?, NOW())`,
    [
      `ISS-${Date.now()}`,
      rooms[0].id,
      title,
      description,
      severity.toUpperCase(),
      req.user.id,
      JSON.stringify(images || [])
    ]
  );
  const [rows] = await pool.query(
    `SELECT i.*, r.room_code, r.room_name, u.full_name AS reporter_name
     FROM room_issues i
     JOIN rooms r ON r.id = i.room_id
     JOIN users u ON u.id = i.reporter_id
     WHERE i.id = ?`,
    [result.insertId]
  );
  return ok(res, mapIssue(rows[0]), "Đã gửi báo cáo sự cố thành công", 201);
}

async function getIssues(req, res) {
  const conditions = [];
  const params = [];
  if (req.query.status) { conditions.push("i.status = ?"); params.push(req.query.status.toUpperCase()); }
  if (req.query.severity) { conditions.push("i.severity = ?"); params.push(req.query.severity.toUpperCase()); }
  if (req.query.search) {
    conditions.push("(i.title LIKE ? OR i.code LIKE ? OR r.room_code LIKE ?)");
    params.push(`%${req.query.search}%`, `%${req.query.search}%`, `%${req.query.search}%`);
  }
  const sql = `SELECT i.*, r.room_code, r.room_name, u.full_name AS reporter_name
               FROM room_issues i
               JOIN rooms r ON r.id = i.room_id
               JOIN users u ON u.id = i.reporter_id
               ${conditions.length ? "WHERE " + conditions.join(" AND ") : ""}
               ORDER BY i.created_at DESC`;
  const [rows] = await pool.query(sql, params);
  return ok(res, rows.map(mapIssue));
}

async function assignIssue(req, res) {
  const { technician_id, technician_name, priority, note } = req.body;
  if (!technician_id || !technician_name) {
    return error(res, 400, "VALIDATION_ERROR", "Thiếu thông tin kỹ thuật viên");
  }
  await pool.query(
    `UPDATE room_issues
     SET status = 'ASSIGNED', assigned_to = ?, assigned_technician_id = ?, priority = ?, assigned_at = NOW()
     WHERE id = ?`,
    [technician_name, technician_id, priority || "HIGH", req.params.id]
  );
  const [rows] = await pool.query(
    `SELECT i.*, r.room_code, r.room_name, u.full_name AS reporter_name
     FROM room_issues i JOIN rooms r ON r.id = i.room_id
     JOIN users u ON u.id = i.reporter_id WHERE i.id = ?`,
    [req.params.id]
  );
  if (!rows.length) return error(res, 404, "ISSUE_NOT_FOUND", "Không tìm thấy sự cố");
  return ok(res, mapIssue(rows[0]), "Phân công xử lý sự cố thành công");
}

async function resolveIssue(req, res) {
  const { resolution_note, is_accepted } = req.body;
  if (!resolution_note) return error(res, 400, "VALIDATION_ERROR", "Thiếu ghi chú xử lý");
  await pool.query(
    `UPDATE room_issues
     SET status = ?, resolution_note = ?, resolved_at = NOW()
     WHERE id = ?`,
    [is_accepted === false ? "OPEN" : "RESOLVED", resolution_note, req.params.id]
  );
  const [rows] = await pool.query(
    `SELECT i.*, r.room_code, r.room_name, u.full_name AS reporter_name
     FROM room_issues i JOIN rooms r ON r.id = i.room_id
     JOIN users u ON u.id = i.reporter_id WHERE i.id = ?`,
    [req.params.id]
  );
  if (!rows.length) return error(res, 404, "ISSUE_NOT_FOUND", "Không tìm thấy sự cố");
  return ok(res, mapIssue(rows[0]), "Nghiệm thu và đóng sự cố thành công");
}

async function createRating(req, res) {
  const { booking_id, room_id, cleanliness_score, equipment_score, lighting_score, overall_score, comment } =
    req.body;
  const scores = [cleanliness_score, equipment_score, lighting_score, overall_score];
  if (scores.some(score => !Number.isInteger(score) || score < 1 || score > 5)) {
    return error(res, 400, "VALIDATION_ERROR", "Điểm đánh giá phải từ 1 đến 5");
  }
  await pool.query(
    `INSERT INTO room_ratings
     (booking_id, room_id, user_id, cleanliness_score, equipment_score, lighting_score, overall_score, comment, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [booking_id, room_id || null, req.user.id, ...scores, comment || ""]
  );
  return ok(res, null, "Cảm ơn bạn đã gửi đánh giá chất lượng phòng học", 201);
}

async function getEquipment(req, res) {
  const conditions = [];
  const params = [];
  if (req.query.room_code) { conditions.push("r.room_code LIKE ?"); params.push(`%${req.query.room_code}%`); }
  if (req.query.status) { conditions.push("e.status = ?"); params.push(req.query.status.toUpperCase()); }
  const [rows] = await pool.query(
    `SELECT e.*, r.room_code, r.room_name
     FROM room_equipment e
     LEFT JOIN rooms r ON r.id = e.room_id
     ${conditions.length ? "WHERE " + conditions.join(" AND ") : ""}
     ORDER BY e.id DESC`,
    params
  );
  return ok(res, rows);
}

async function createEquipment(req, res) {
  const { code, name, category, room_code, status, serial_number, installed_date } = req.body;
  if (!name || !category || !room_code) return error(res, 400, "VALIDATION_ERROR", "Thiếu thông tin thiết bị");
  const [rooms] = await pool.query("SELECT id, room_name FROM rooms WHERE room_code = ? LIMIT 1", [room_code]);
  if (!rooms.length) return error(res, 404, "ROOM_NOT_FOUND", "Không tìm thấy phòng");
  const [result] = await pool.query(
    `INSERT INTO room_equipment
     (code, name, category, room_id, status, serial_number, installed_date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [code || `EQ-${Date.now()}`, name, category, rooms[0].id,
     (status || "ACTIVE").toUpperCase(), serial_number || null, installed_date || null]
  );
  const [rows] = await pool.query(
    `SELECT e.*, r.room_code, r.room_name FROM room_equipment e
     LEFT JOIN rooms r ON r.id = e.room_id WHERE e.id = ?`,
    [result.insertId]
  );
  return ok(res, rows[0], "Tạo thiết bị thành công", 201);
}

async function updateEquipment(req, res) {
  const { code, name, category, room_code, status, serial_number, installed_date } = req.body;
  let roomId = null;
  if (room_code) {
    const [rooms] = await pool.query("SELECT id FROM rooms WHERE room_code = ? LIMIT 1", [room_code]);
    if (!rooms.length) return error(res, 404, "ROOM_NOT_FOUND", "Không tìm thấy phòng");
    roomId = rooms[0].id;
  }
  await pool.query(
    `UPDATE room_equipment SET code = COALESCE(?, code), name = COALESCE(?, name),
     category = COALESCE(?, category), room_id = COALESCE(?, room_id),
     status = COALESCE(?, status), serial_number = COALESCE(?, serial_number),
     installed_date = COALESCE(?, installed_date)
     WHERE id = ?`,
    [code, name, category, roomId, status ? status.toUpperCase() : null,
     serial_number, installed_date, req.params.id]
  );
  const [rows] = await pool.query(
    `SELECT e.*, r.room_code, r.room_name FROM room_equipment e
     LEFT JOIN rooms r ON r.id = e.room_id WHERE e.id = ?`,
    [req.params.id]
  );
  if (!rows.length) return error(res, 404, "EQUIPMENT_NOT_FOUND", "Không tìm thấy thiết bị");
  return ok(res, rows[0], "Cập nhật thiết bị thành công");
}

async function deleteEquipment(req, res) {
  const [result] = await pool.query("DELETE FROM room_equipment WHERE id = ?", [req.params.id]);
  if (!result.affectedRows) return error(res, 404, "EQUIPMENT_NOT_FOUND", "Không tìm thấy thiết bị");
  return ok(res, null, "Xóa thiết bị thành công");
}

async function getUsageStatistics(_req, res) {
  const [[totals]] = await pool.query(
    `SELECT
       COUNT(*) AS total_bookings,
       COALESCE(SUM(TIMESTAMPDIFF(MINUTE, start_time, end_time)), 0) / 60 AS total_hours,
       COALESCE(AVG(CASE WHEN status IN ('CHECKED_IN','COMPLETED') THEN 100 ELSE 0 END), 0) AS average_occupancy_rate
     FROM bookings`
  );
  const [departments] = await pool.query(
    `SELECT COALESCE(u.department_name, 'Chưa phân khoa') AS department_name,
            COUNT(*) AS usage_count
     FROM bookings b JOIN users u ON u.id = b.user_id
     GROUP BY u.department_name
     ORDER BY usage_count DESC LIMIT 10`
  );
  const grandTotal = departments.reduce((sum, row) => sum + Number(row.usage_count), 0);
  const topDepartments = departments.map(row => ({
    department_name: row.department_name,
    usage_count: Number(row.usage_count),
    percentage: grandTotal ? Number((Number(row.usage_count) * 100 / grandTotal).toFixed(2)) : 0
  }));
  const [[noShows]] = await pool.query(
    "SELECT COUNT(*) AS no_show_count FROM bookings WHERE status = 'NO_SHOW'"
  );
  return ok(res, {
    total_bookings: Number(totals.total_bookings),
    total_hours: Number(totals.total_hours),
    average_occupancy_rate: Number(totals.average_occupancy_rate),
    no_show_count: Number(noShows.no_show_count),
    top_departments: topDepartments
  });
}

async function getIssueStatistics(_req, res) {
  const [[totals]] = await pool.query(
    `SELECT COUNT(*) AS total_issues,
            SUM(status = 'OPEN') AS open_issues,
            SUM(status = 'RESOLVED') AS resolved_issues,
            COALESCE(AVG(CASE WHEN resolved_at IS NOT NULL
                              THEN TIMESTAMPDIFF(MINUTE, created_at, resolved_at) / 60 END), 0)
              AS average_resolution_hours
     FROM room_issues`
  );
  const [categories] = await pool.query(
    `SELECT COALESCE(e.category, 'Khác') AS category, COUNT(*) AS count
     FROM room_issues i
     LEFT JOIN room_equipment e ON e.id = i.equipment_id
     GROUP BY e.category`
  );
  const categoryBreakdown = {};
  categories.forEach(row => { categoryBreakdown[row.category] = Number(row.count); });
  return ok(res, {
    total_issues: Number(totals.total_issues),
    open_issues: Number(totals.open_issues || 0),
    resolved_issues: Number(totals.resolved_issues || 0),
    average_resolution_hours: Number(totals.average_resolution_hours),
    category_breakdown: categoryBreakdown
  });
}

function mapIssue(row) {
  let images = row.images;
  if (typeof images === "string") {
    try { images = JSON.parse(images); } catch (_error) { images = []; }
  }
  return {
    id: row.id,
    code: row.code,
    room_code: row.room_code,
    room_name: row.room_name,
    title: row.title,
    description: row.description,
    severity: row.severity,
    status: row.status,
    reporter_name: row.reporter_name,
    assigned_to: row.assigned_to || null,
    resolution_note: row.resolution_note || null,
    images: images || [],
    created_at: row.created_at
  };
}

module.exports = {
  scanCheckIn,
  checkOut,
  createIssue,
  getIssues,
  assignIssue,
  resolveIssue,
  createRating,
  getEquipment,
  createEquipment,
  updateEquipment,
  deleteEquipment,
  getUsageStatistics,
  getIssueStatistics
};
