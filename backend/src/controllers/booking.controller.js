const { pool } = require('../config/db');
const { sendSuccess, sendError, buildPagination } = require('../utils/response');
const { writeAuditLog } = require('../utils/audit');

let schemaChecked = false;

async function ensureBookingSchema() {
  if (schemaChecked) return;
  try {
    const [cols] = await pool.query("SHOW COLUMNS FROM bookings LIKE 'is_recurring'");
    if (cols.length === 0) {
      await pool.query(
        'ALTER TABLE bookings ADD COLUMN is_recurring TINYINT(1) NOT NULL DEFAULT 0 AFTER cancel_reason'
      );
    }
    const [ruleCols] = await pool.query("SHOW COLUMNS FROM bookings LIKE 'recurring_rule'");
    if (ruleCols.length === 0) {
      await pool.query(
        'ALTER TABLE bookings ADD COLUMN recurring_rule VARCHAR(100) NULL AFTER is_recurring'
      );
    }
    schemaChecked = true;
  } catch (err) {
    console.warn('[Booking] Kiểm tra cột recurring không thành công:', err.message);
  }
}

function toIsoVn(mysqlDt) {
  if (!mysqlDt) return null;
  const str = String(mysqlDt).trim();
  if (!str) return null;
  if (str.includes('T')) return str;
  return `${str.replace(' ', 'T')}+07:00`;
}

function toMySqlDateTime(input) {
  if (!input) return null;
  let str = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
    return str;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str)) {
    str = `${str}:00+07:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(str)) {
    str = `${str}+07:00`;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}:${pad(vn.getUTCSeconds())}`;
}

function mapStatusForAndroid(status) {
  if (status === 'CHECKED_IN') return 'APPROVED';
  if (status === 'NO_SHOW') return 'CANCELLED';
  return status || 'PENDING';
}

function normalizeCode(text, fallback = 'CODE') {
  return (
    String(text || fallback)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase()
      .slice(0, 30) || fallback
  );
}

async function fetchAmenitiesMap(conn, rooms) {
  const map = new Map();
  if (!rooms || rooms.length === 0) return map;

  const roomIds = rooms.map((r) => Number(r.id));
  const placeholders = roomIds.map(() => '?').join(', ');
  const [equipRows] = await conn.query(
    `SELECT room_id, name
     FROM room_equipment
     WHERE room_id IN (${placeholders}) AND status = 'WORKING'
     ORDER BY id ASC`,
    roomIds
  );

  for (const row of equipRows) {
    const rid = Number(row.room_id);
    if (!map.has(rid)) map.set(rid, []);
    map.get(rid).push(row.name);
  }

  for (const r of rooms) {
    const rid = Number(r.id);
    const existing = map.get(rid) || [];
    if (existing.length === 0 && r.description) {
      const parsed = String(r.description)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      map.set(rid, parsed);
    } else if (!map.has(rid)) {
      map.set(rid, []);
    }
  }

  return map;
}

function mapRoomDto(row, amenities = []) {
  return {
    id: Number(row.id),
    room_code: row.room_code,
    room_name: row.room_name || row.name,
    building_id: row.building_id != null ? Number(row.building_id) : null,
    building_name: row.building_name || '',
    floor: Number(row.floor || 1),
    capacity: Number(row.capacity || 0),
    room_type_id: row.room_type_id != null ? Number(row.room_type_id) : null,
    room_type_name: row.room_type_name || '',
    status: row.status || 'AVAILABLE',
    amenities,
    description: row.description || null,
    image_url: row.image_url || null,
    is_favorite: Boolean(Number(row.is_favorite || 0))
  };
}

function mapBookingDto(row) {
  return {
    id: Number(row.id),
    booking_code: row.booking_code,
    room_id: Number(row.room_id),
    room_code: row.room_code || '',
    room_name: row.room_name || '',
    building_name: row.building_name || null,
    user_id: Number(row.user_id),
    user_full_name: row.user_full_name || '',
    user_phone: row.user_phone || null,
    start_time: toIsoVn(row.start_time),
    end_time: toIsoVn(row.end_time),
    purpose: row.purpose || row.title || '',
    attendee_count: Number(row.attendee_count || 1),
    status: mapStatusForAndroid(row.status),
    rejection_reason: row.reject_reason || row.cancel_reason || null,
    is_recurring: Boolean(Number(row.is_recurring || 0)),
    recurring_rule: row.recurring_rule || null,
    created_at: toIsoVn(row.created_at)
  };
}

async function fetchBookingDtoById(conn, bookingId) {
  const [rows] = await conn.query(
    `SELECT b.*,
            r.room_code,
            r.name AS room_name,
            bldg.name AS building_name,
            u.full_name AS user_full_name,
            u.phone AS user_phone
     FROM bookings b
     JOIN rooms r ON r.id = b.room_id
     LEFT JOIN buildings bldg ON bldg.id = r.building_id
     JOIN users u ON u.id = b.user_id
     WHERE b.id = ?
     LIMIT 1`,
    [bookingId]
  );
  return rows[0] ? mapBookingDto(rows[0]) : null;
}

async function checkRoomConflict(conn, roomId, startMySql, endMySql, excludeBookingId = null) {
  const [locks] = await conn.query(
    `SELECT id, reason, start_time, end_time
     FROM room_locks
     WHERE room_id = ? AND start_time < ? AND end_time > ?
     LIMIT 1`,
    [roomId, endMySql, startMySql]
  );
  if (locks.length > 0) {
    const lock = locks[0];
    return {
      code: 'BOOKING_CONFLICT',
      message: `Phòng đang tạm khóa trong khung giờ này: ${lock.reason}`,
      errors: {
        conflict_time: `${String(lock.start_time).slice(11, 16)} - ${String(lock.end_time).slice(11, 16)}`,
        reason: lock.reason
      }
    };
  }

  const params = [roomId, endMySql, startMySql];
  let excludeSql = '';
  if (excludeBookingId != null) {
    excludeSql = ' AND id <> ?';
    params.push(excludeBookingId);
  }

  const [conflicts] = await conn.query(
    `SELECT id, booking_code, start_time, end_time
     FROM bookings
     WHERE room_id = ?
       AND status IN ('APPROVED', 'CHECKED_IN')
       AND start_time < ? AND end_time > ?${excludeSql}
     LIMIT 1`,
    params
  );

  if (conflicts.length > 0) {
    const c = conflicts[0];
    const conflictTime = `${String(c.start_time).slice(11, 16)} - ${String(c.end_time).slice(11, 16)}`;
    return {
      code: 'BOOKING_CONFLICT',
      message: `Khung giờ bạn chọn đã bị trùng với lịch đặt phòng ${c.booking_code} (${conflictTime}).`,
      errors: {
        conflict_booking_id: String(c.booking_code || c.id),
        conflict_time: conflictTime
      }
    };
  }

  return null;
}

// 1. GET /api/v1/rooms
async function getRooms(req, res) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const offset = (page - 1) * limit;

    const search = req.query.search ? String(req.query.search).trim() : '';
    const buildingId = req.query.building_id ? Number(req.query.building_id) : null;
    const roomTypeId = req.query.room_type_id ? Number(req.query.room_type_id) : null;
    const minCapacity = req.query.min_capacity ? Number(req.query.min_capacity) : null;
    const status = req.query.status ? String(req.query.status).trim().toUpperCase() : null;
    const isFavoriteParam = req.query.is_favorite;

    const whereClauses = [];
    const filterParams = [];

    if (search) {
      const like = `%${search.toLowerCase()}%`;
      whereClauses.push(
        `(LOWER(r.room_code) LIKE ? OR LOWER(r.name) LIKE ? OR LOWER(COALESCE(r.description, '')) LIKE ? OR LOWER(COALESCE(bldg.name, '')) LIKE ? OR EXISTS (SELECT 1 FROM room_equipment re WHERE re.room_id = r.id AND LOWER(re.name) LIKE ?))`
      );
      filterParams.push(like, like, like, like, like);
    }
    if (buildingId) {
      whereClauses.push('r.building_id = ?');
      filterParams.push(buildingId);
    }
    if (roomTypeId) {
      whereClauses.push('r.room_type_id = ?');
      filterParams.push(roomTypeId);
    }
    if (minCapacity) {
      whereClauses.push('r.capacity >= ?');
      filterParams.push(minCapacity);
    }
    if (status) {
      whereClauses.push('r.status = ?');
      filterParams.push(status);
    }
    if (isFavoriteParam === 'true' || isFavoriteParam === true) {
      whereClauses.push('rf.user_id IS NOT NULL');
    } else if (isFavoriteParam === 'false' || isFavoriteParam === false) {
      whereClauses.push('rf.user_id IS NULL');
    }

    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM rooms r
       LEFT JOIN buildings bldg ON bldg.id = r.building_id
       LEFT JOIN room_favorites rf ON rf.room_id = r.id AND rf.user_id = ?
       ${whereSql}`,
      [req.user.id, ...filterParams]
    );

    const [rows] = await pool.query(
      `SELECT r.*,
              r.name AS room_name,
              bldg.name AS building_name,
              rt.name AS room_type_name,
              CASE WHEN rf.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_favorite
       FROM rooms r
       LEFT JOIN buildings bldg ON bldg.id = r.building_id
       LEFT JOIN room_types rt ON rt.id = r.room_type_id
       LEFT JOIN room_favorites rf ON rf.room_id = r.id AND rf.user_id = ?
       ${whereSql}
       ORDER BY r.id ASC
       LIMIT ? OFFSET ?`,
      [req.user.id, ...filterParams, limit, offset]
    );

    const amenitiesMap = await fetchAmenitiesMap(pool, rows);
    const items = rows.map((row) => mapRoomDto(row, amenitiesMap.get(Number(row.id)) || []));

    return sendSuccess(
      res,
      {
        items,
        pagination: buildPagination(page, limit, countRow.total)
      },
      'Lấy danh sách phòng học thành công'
    );
  } catch (err) {
    console.error('[Booking] getRooms error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải danh sách phòng học', 'INTERNAL_ERROR');
  }
}

// 2. GET /api/v1/rooms/:id
async function getRoomDetail(req, res) {
  try {
    const key = String(req.params.id || '').trim();
    const isNumeric = /^\d+$/.test(key);
    const whereClause = isNumeric ? '(r.id = ? OR r.room_code = ?)' : 'r.room_code = ?';
    const params = isNumeric ? [req.user.id, Number(key), key] : [req.user.id, key];

    const [rows] = await pool.query(
      `SELECT r.*,
              r.name AS room_name,
              bldg.name AS building_name,
              rt.name AS room_type_name,
              CASE WHEN rf.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_favorite
       FROM rooms r
       LEFT JOIN buildings bldg ON bldg.id = r.building_id
       LEFT JOIN room_types rt ON rt.id = r.room_type_id
       LEFT JOIN room_favorites rf ON rf.room_id = r.id AND rf.user_id = ?
       WHERE ${whereClause}
       LIMIT 1`,
      params
    );

    if (rows.length === 0) {
      return sendError(res, 404, `Không tìm thấy phòng học ${key}`, 'ROOM_NOT_FOUND');
    }

    const amenitiesMap = await fetchAmenitiesMap(pool, rows);
    const dto = mapRoomDto(rows[0], amenitiesMap.get(Number(rows[0].id)) || []);
    return sendSuccess(res, dto, 'Lấy chi tiết phòng học thành công');
  } catch (err) {
    console.error('[Booking] getRoomDetail error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải chi tiết phòng học', 'INTERNAL_ERROR');
  }
}

// 3. POST /api/v1/rooms/search-available
async function searchAvailableRooms(req, res) {
  try {
    const startMySql = toMySqlDateTime(req.body.start_time);
    const endMySql = toMySqlDateTime(req.body.end_time);

    if (!startMySql || !endMySql || endMySql <= startMySql) {
      return sendError(
        res,
        400,
        'Khung giờ tìm kiếm không hợp lệ (giờ kết thúc phải sau giờ bắt đầu)',
        'VALIDATION_ERROR'
      );
    }

    const buildingId = req.body.building_id ? Number(req.body.building_id) : null;
    const roomTypeId = req.body.room_type_id ? Number(req.body.room_type_id) : null;
    const minCapacity = req.body.min_capacity ? Number(req.body.min_capacity) : null;
    const requiredAmenities = Array.isArray(req.body.amenities)
      ? req.body.amenities.map((a) => String(a).trim().toLowerCase()).filter(Boolean)
      : [];

    const whereClauses = [
      "r.status = 'AVAILABLE'",
      `NOT EXISTS (
        SELECT 1 FROM bookings b
        WHERE b.room_id = r.id
          AND b.status IN ('APPROVED', 'CHECKED_IN')
          AND b.start_time < ? AND b.end_time > ?
      )`,
      `NOT EXISTS (
        SELECT 1 FROM room_locks rl
        WHERE rl.room_id = r.id
          AND rl.start_time < ? AND rl.end_time > ?
      )`
    ];
    const params = [req.user.id, endMySql, startMySql, endMySql, startMySql];

    if (buildingId) {
      whereClauses.push('r.building_id = ?');
      params.push(buildingId);
    }
    if (roomTypeId) {
      whereClauses.push('r.room_type_id = ?');
      params.push(roomTypeId);
    }
    if (minCapacity) {
      whereClauses.push('r.capacity >= ?');
      params.push(minCapacity);
    }

    const [rows] = await pool.query(
      `SELECT r.*,
              r.name AS room_name,
              bldg.name AS building_name,
              rt.name AS room_type_name,
              CASE WHEN rf.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_favorite
       FROM rooms r
       LEFT JOIN buildings bldg ON bldg.id = r.building_id
       LEFT JOIN room_types rt ON rt.id = r.room_type_id
       LEFT JOIN room_favorites rf ON rf.room_id = r.id AND rf.user_id = ?
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY r.capacity ASC, r.room_code ASC`,
      params
    );

    const amenitiesMap = await fetchAmenitiesMap(pool, rows);
    let items = rows.map((row) => mapRoomDto(row, amenitiesMap.get(Number(row.id)) || []));

    if (requiredAmenities.length > 0) {
      items = items.filter((room) => {
        const haystack = [
          ...room.amenities.map((a) => a.toLowerCase()),
          String(room.description || '').toLowerCase()
        ].join(' | ');
        return requiredAmenities.every((reqAm) => haystack.includes(reqAm));
      });
    }

    return sendSuccess(res, items, 'Tìm kiếm phòng trống thành công');
  } catch (err) {
    console.error('[Booking] searchAvailableRooms error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tìm kiếm phòng trống', 'INTERNAL_ERROR');
  }
}

// 4. GET /api/v1/rooms/:id/schedule?date=YYYY-MM-DD
async function getRoomSchedule(req, res) {
  try {
    const roomId = Number(req.params.id);
    if (!roomId) {
      return sendError(res, 400, 'Mã phòng không hợp lệ', 'VALIDATION_ERROR');
    }

    const dateStr = String(req.query.date || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return sendError(res, 400, 'Định dạng ngày phải là YYYY-MM-DD', 'VALIDATION_ERROR');
    }

    const dayStart = `${dateStr} 00:00:00`;
    const dayEnd = `${dateStr} 23:59:59`;

    const [rows] = await pool.query(
      `SELECT b.id AS booking_id,
              b.start_time,
              b.end_time,
              COALESCE(b.purpose, b.title) AS purpose,
              u.full_name AS user_full_name,
              b.status
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       WHERE b.room_id = ?
         AND b.status IN ('PENDING', 'APPROVED', 'CHECKED_IN', 'COMPLETED')
         AND b.start_time <= ? AND b.end_time >= ?
       ORDER BY b.start_time ASC`,
      [roomId, dayEnd, dayStart]
    );

    const items = rows.map((row) => ({
      booking_id: Number(row.booking_id),
      start_time: toIsoVn(row.start_time),
      end_time: toIsoVn(row.end_time),
      purpose: row.purpose || '',
      user_full_name: row.user_full_name || '',
      status: mapStatusForAndroid(row.status)
    }));

    return sendSuccess(res, items, 'Lấy lịch sử dụng phòng thành công');
  } catch (err) {
    console.error('[Booking] getRoomSchedule error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải lịch sử dụng phòng', 'INTERNAL_ERROR');
  }
}

// 5. POST /api/v1/rooms/:id/favorite
async function toggleFavorite(req, res) {
  try {
    const roomId = Number(req.params.id);
    const [rooms] = await pool.query('SELECT id FROM rooms WHERE id = ? LIMIT 1', [roomId]);
    if (rooms.length === 0) {
      return sendError(res, 404, `Không tìm thấy phòng học #${roomId}`, 'ROOM_NOT_FOUND');
    }

    const [existing] = await pool.query(
      'SELECT room_id FROM room_favorites WHERE user_id = ? AND room_id = ? LIMIT 1',
      [req.user.id, roomId]
    );

    let isFavorite;
    if (existing.length > 0) {
      await pool.query('DELETE FROM room_favorites WHERE user_id = ? AND room_id = ?', [req.user.id, roomId]);
      isFavorite = false;
    } else {
      await pool.query('INSERT INTO room_favorites (user_id, room_id) VALUES (?, ?)', [req.user.id, roomId]);
      isFavorite = true;
    }

    return sendSuccess(
      res,
      { room_id: roomId, is_favorite: isFavorite },
      isFavorite ? 'Đã thêm vào danh sách yêu thích' : 'Đã xóa khỏi danh sách yêu thích'
    );
  } catch (err) {
    console.error('[Booking] toggleFavorite error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật phòng yêu thích', 'INTERNAL_ERROR');
  }
}

// 6. POST /api/v1/bookings
async function createBooking(req, res) {
  await ensureBookingSchema();
  const conn = await pool.getConnection();
  try {
    const roomId = Number(req.body.room_id);
    const startMySql = toMySqlDateTime(req.body.start_time);
    const endMySql = toMySqlDateTime(req.body.end_time);
    const purpose = String(req.body.purpose || '').trim();
    const attendeeCount = Math.max(1, Number(req.body.attendee_count || 1));
    const isRecurring = Boolean(req.body.is_recurring);
    const recurringRule = isRecurring && req.body.recurring_rule ? String(req.body.recurring_rule).trim() : null;

    if (!roomId || !startMySql || !endMySql || !purpose) {
      return sendError(
        res,
        400,
        'Vui lòng nhập đầy đủ phòng, thời gian bắt đầu/kết thúc và mục đích sử dụng',
        'VALIDATION_ERROR'
      );
    }

    if (endMySql <= startMySql) {
      return sendError(res, 400, 'Thời gian kết thúc phải sau thời gian bắt đầu', 'VALIDATION_ERROR');
    }

    await conn.beginTransaction();

    const [roomRows] = await conn.query(
      `SELECT r.*, bldg.name AS building_name
       FROM rooms r
       LEFT JOIN buildings bldg ON bldg.id = r.building_id
       WHERE r.id = ?
       LIMIT 1 FOR UPDATE`,
      [roomId]
    );

    if (roomRows.length === 0) {
      await conn.rollback();
      return sendError(res, 404, 'Không tìm thấy phòng học được chọn', 'ROOM_NOT_FOUND');
    }

    const room = roomRows[0];
    if (room.status !== 'AVAILABLE') {
      await conn.rollback();
      return sendError(
        res,
        409,
        `Phòng ${room.room_code} hiện đang ở trạng thái ${room.status}, không thể đặt.`,
        'ROOM_NOT_AVAILABLE'
      );
    }

    if (attendeeCount > Number(room.capacity || 0)) {
      await conn.rollback();
      return sendError(
        res,
        400,
        `Số người tham gia (${attendeeCount}) vượt quá sức chứa của phòng (${room.capacity} chỗ).`,
        'CAPACITY_EXCEEDED'
      );
    }

    const conflict = await checkRoomConflict(conn, roomId, startMySql, endMySql);
    if (conflict) {
      await conn.rollback();
      return sendError(res, 409, conflict.message, conflict.code, conflict.errors);
    }

    // Áp dụng quy tắc duyệt tự động từ bảng approval_rules
    const startMs = new Date(`${startMySql.replace(' ', 'T')}+07:00`).getTime();
    const endMs = new Date(`${endMySql.replace(' ', 'T')}+07:00`).getTime();
    const durationMinutes = Math.round((endMs - startMs) / 60000);
    const advanceDays = (startMs - Date.now()) / 86400000;

    const [ruleRows] = await conn.query(
      `SELECT *
       FROM approval_rules
       WHERE is_active = 1
         AND (role_id IS NULL OR role_id = ?)
         AND (room_type_id IS NULL OR room_type_id = ?)
       ORDER BY (role_id IS NOT NULL) DESC, (room_type_id IS NOT NULL) DESC, id ASC
       LIMIT 1`,
      [req.user.role, room.room_type_id]
    );

    let initialStatus = 'PENDING';
    if (ruleRows.length > 0) {
      const rule = ruleRows[0];
      const withinDuration = durationMinutes <= Number(rule.max_duration_minutes || 180);
      const withinAdvance = advanceDays <= Number(rule.advance_days_limit || 30);
      if (Number(rule.auto_approve) === 1 && withinDuration && withinAdvance) {
        initialStatus = 'APPROVED';
      }
    }

    const tempCode = `BK-TMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const title = purpose.slice(0, 200);

    const [insertRes] = await conn.query(
      `INSERT INTO bookings (booking_code, room_id, user_id, title, purpose, attendee_count, start_time, end_time, status, is_recurring, recurring_rule)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tempCode,
        roomId,
        req.user.id,
        title,
        purpose,
        attendeeCount,
        startMySql,
        endMySql,
        initialStatus,
        isRecurring ? 1 : 0,
        recurringRule
      ]
    );

    const newId = Number(insertRes.insertId);
    const year = new Date().getFullYear();
    const bookingCode = `BK-${year}-${String(newId).padStart(4, '0')}`;
    await conn.query('UPDATE bookings SET booking_code = ? WHERE id = ?', [bookingCode, newId]);

    if (initialStatus === 'APPROVED') {
      await conn.query(
        `INSERT INTO approval_logs (booking_id, approver_id, action, reason, note)
         VALUES (?, ?, 'APPROVE', NULL, 'Hệ thống tự động duyệt theo approval_rules')`,
        [newId, req.user.id]
      );
    }

    const notifTitle =
      initialStatus === 'APPROVED'
        ? `Đơn ${bookingCode} đã được tự động phê duyệt`
        : `Đã tiếp nhận đơn đặt phòng ${bookingCode}`;
    const notifMessage =
      initialStatus === 'APPROVED'
        ? `Đơn đặt phòng ${room.room_code} (${startMySql.slice(0, 16)}) đã được tự động phê duyệt theo quy định.`
        : `Yêu cầu đặt phòng ${room.room_code} (${startMySql.slice(0, 16)}) đang chờ quản lý phê duyệt.`;

    await conn.query(
      `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
       VALUES (?, ?, ?, 'booking', ?)`,
      [req.user.id, notifTitle, notifMessage, bookingCode]
    );

    const createdDto = await fetchBookingDtoById(conn, newId);
    await conn.commit();

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'BOOKING_CREATE',
      `Tạo đơn ${bookingCode} phòng ${room.room_code} (${startMySql} -> ${endMySql}), trạng thái ${initialStatus}`
    );

    return sendSuccess(
      res,
      createdDto,
      initialStatus === 'APPROVED'
        ? 'Đặt phòng thành công! Đơn đã được tự động phê duyệt.'
        : 'Tạo yêu cầu đặt phòng thành công. Đang chờ phê duyệt.',
      201
    );
  } catch (err) {
    await conn.rollback();
    console.error('[Booking] createBooking error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tạo yêu cầu đặt phòng', 'INTERNAL_ERROR');
  } finally {
    conn.release();
  }
}

// 7. GET /api/v1/bookings/my-bookings
async function getMyBookings(req, res) {
  await ensureBookingSchema();
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const status = req.query.status ? String(req.query.status).trim().toUpperCase() : null;

    const whereClauses = ['b.user_id = ?'];
    const params = [req.user.id];

    if (status && status !== 'ALL') {
      whereClauses.push('b.status = ?');
      params.push(status);
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total FROM bookings b ${whereSql}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT b.*,
              r.room_code,
              r.name AS room_name,
              bldg.name AS building_name,
              u.full_name AS user_full_name,
              u.phone AS user_phone
       FROM bookings b
       JOIN rooms r ON r.id = b.room_id
       LEFT JOIN buildings bldg ON bldg.id = r.building_id
       JOIN users u ON u.id = b.user_id
       ${whereSql}
       ORDER BY b.created_at DESC, b.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const items = rows.map(mapBookingDto);
    return sendSuccess(
      res,
      {
        items,
        pagination: buildPagination(page, limit, countRow.total)
      },
      'Lấy danh sách đơn đặt phòng của tôi thành công'
    );
  } catch (err) {
    console.error('[Booking] getMyBookings error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải đơn đặt phòng', 'INTERNAL_ERROR');
  }
}

// 8. PUT /api/v1/bookings/:id
async function updateBooking(req, res) {
  await ensureBookingSchema();
  const conn = await pool.getConnection();
  try {
    const bookingId = Number(req.params.id);
    const startMySql = toMySqlDateTime(req.body.start_time);
    const endMySql = toMySqlDateTime(req.body.end_time);
    const purpose = String(req.body.purpose || '').trim();
    const attendeeCount = Math.max(1, Number(req.body.attendee_count || 1));

    if (!bookingId || !startMySql || !endMySql || !purpose) {
      return sendError(res, 400, 'Thông tin cập nhật đơn đặt phòng không hợp lệ', 'VALIDATION_ERROR');
    }
    if (endMySql <= startMySql) {
      return sendError(res, 400, 'Thời gian kết thúc phải sau thời gian bắt đầu', 'VALIDATION_ERROR');
    }

    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT b.*, r.capacity
       FROM bookings b
       JOIN rooms r ON r.id = b.room_id
       WHERE b.id = ?
       LIMIT 1 FOR UPDATE`,
      [bookingId]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return sendError(res, 404, 'Không tìm thấy đơn đặt phòng', 'BOOKING_NOT_FOUND');
    }

    const current = rows[0];
    if (Number(current.user_id) !== Number(req.user.id) && req.user.role !== 'ADMIN') {
      await conn.rollback();
      return sendError(res, 403, 'Bạn không có quyền chỉnh sửa đơn của người khác', 'FORBIDDEN');
    }

    if (current.status !== 'PENDING') {
      await conn.rollback();
      return sendError(
        res,
        400,
        'Chỉ có thể chỉnh sửa đơn khi đang ở trạng thái Chờ duyệt (PENDING)',
        'INVALID_BOOKING_STATUS'
      );
    }

    if (attendeeCount > Number(current.capacity || 0)) {
      await conn.rollback();
      return sendError(
        res,
        400,
        `Số người tham gia (${attendeeCount}) vượt quá sức chứa phòng (${current.capacity})`,
        'CAPACITY_EXCEEDED'
      );
    }

    const conflict = await checkRoomConflict(conn, current.room_id, startMySql, endMySql, current.id);
    if (conflict) {
      await conn.rollback();
      return sendError(res, 409, conflict.message, conflict.code, conflict.errors);
    }

    await conn.query(
      `UPDATE bookings
       SET title = ?, purpose = ?, attendee_count = ?, start_time = ?, end_time = ?
       WHERE id = ?`,
      [purpose.slice(0, 200), purpose, attendeeCount, startMySql, endMySql, current.id]
    );

    const updatedDto = await fetchBookingDtoById(conn, current.id);
    await conn.commit();

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'BOOKING_UPDATE',
      `Cập nhật đơn ${current.booking_code} (${startMySql} -> ${endMySql})`
    );

    return sendSuccess(res, updatedDto, 'Cập nhật yêu cầu đặt phòng thành công');
  } catch (err) {
    await conn.rollback();
    console.error('[Booking] updateBooking error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật đơn đặt phòng', 'INTERNAL_ERROR');
  } finally {
    conn.release();
  }
}

// 9. POST /api/v1/bookings/:id/cancel
async function cancelBooking(req, res) {
  await ensureBookingSchema();
  const conn = await pool.getConnection();
  try {
    const bookingId = Number(req.params.id);
    const reason = String(req.body.reason || 'Người dùng chủ động hủy').trim();

    await conn.beginTransaction();

    const [rows] = await conn.query(
      'SELECT * FROM bookings WHERE id = ? LIMIT 1 FOR UPDATE',
      [bookingId]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return sendError(res, 404, 'Không tìm thấy đơn đặt phòng', 'BOOKING_NOT_FOUND');
    }

    const current = rows[0];
    if (Number(current.user_id) !== Number(req.user.id) && req.user.role !== 'ADMIN') {
      await conn.rollback();
      return sendError(res, 403, 'Bạn không có quyền hủy đơn của người khác', 'FORBIDDEN');
    }

    if (!['PENDING', 'APPROVED'].includes(current.status)) {
      await conn.rollback();
      return sendError(res, 400, 'Không thể hủy đơn ở trạng thái hiện tại', 'INVALID_BOOKING_STATUS');
    }

    await conn.query(
      `UPDATE bookings SET status = 'CANCELLED', cancel_reason = ? WHERE id = ?`,
      [reason, current.id]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
       VALUES (?, ?, ?, 'booking', ?)`,
      [
        current.user_id,
        `Đơn ${current.booking_code} đã bị hủy`,
        `Đơn đặt phòng ${current.booking_code} đã được hủy. Lý do: ${reason}`,
        current.booking_code
      ]
    );

    await conn.commit();

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'BOOKING_CANCEL',
      `Hủy đơn ${current.booking_code}: ${reason}`
    );

    return sendSuccess(res, null, 'Đã hủy đơn đặt phòng thành công');
  } catch (err) {
    await conn.rollback();
    console.error('[Booking] cancelBooking error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi hủy đơn đặt phòng', 'INTERNAL_ERROR');
  } finally {
    conn.release();
  }
}

// 10. GET /api/v1/buildings
async function getBuildings(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT id, name, code, total_floors AS floors_count, address AS description
       FROM buildings
       ORDER BY id ASC`
    );
    const items = rows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      code: r.code,
      floors_count: Number(r.floors_count || 1),
      description: r.description || null
    }));
    return sendSuccess(res, items, 'Lấy danh sách tòa nhà thành công');
  } catch (err) {
    console.error('[Booking] getBuildings error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải danh sách tòa nhà', 'INTERNAL_ERROR');
  }
}

// 11. POST /api/v1/buildings
async function createBuilding(req, res) {
  try {
    const name = String(req.body.name || '').trim();
    let code = normalizeCode(req.body.code || name, 'BLDG').slice(0, 20);
    const floorsCount = Math.max(1, Number(req.body.floors_count || 1));
    const description = req.body.description != null ? String(req.body.description).trim() : null;

    if (!name) {
      return sendError(res, 400, 'Tên tòa nhà không được để trống', 'VALIDATION_ERROR');
    }

    const [dup] = await pool.query('SELECT id FROM buildings WHERE code = ? LIMIT 1', [code]);
    if (dup.length > 0) {
      code = `${code.slice(0, 14)}_${Date.now().toString().slice(-4)}`;
    }

    const [result] = await pool.query(
      `INSERT INTO buildings (code, name, address, total_floors)
       VALUES (?, ?, ?, ?)`,
      [code, name, description, floorsCount]
    );

    const newBuilding = {
      id: Number(result.insertId),
      name,
      code,
      floors_count: floorsCount,
      description
    };

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'BUILDING_CREATE',
      `Tạo tòa nhà mới: ${name} (${code}, ${floorsCount} tầng)`
    );

    return sendSuccess(res, newBuilding, 'Tạo tòa nhà mới thành công', 201);
  } catch (err) {
    console.error('[Booking] createBuilding error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tạo tòa nhà', 'INTERNAL_ERROR');
  }
}

// 12. DELETE /api/v1/buildings/:id
async function deleteBuilding(req, res) {
  try {
    const id = Number(req.params.id);
    const [existing] = await pool.query('SELECT * FROM buildings WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      return sendError(res, 404, `Không tìm thấy tòa nhà #${id}`, 'BUILDING_NOT_FOUND');
    }

    const [[roomRef]] = await pool.query('SELECT COUNT(*) AS cnt FROM rooms WHERE building_id = ?', [id]);
    if (Number(roomRef.cnt) > 0) {
      return sendError(
        res,
        409,
        `Không thể xóa tòa nhà ${existing[0].name} vì đang có ${roomRef.cnt} phòng học trực thuộc.`,
        'BUILDING_IN_USE'
      );
    }

    await pool.query('DELETE FROM buildings WHERE id = ?', [id]);
    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'BUILDING_DELETE',
      `Xóa tòa nhà #${id} (${existing[0].name})`
    );

    return sendSuccess(res, null, 'Đã xóa tòa nhà thành công');
  } catch (err) {
    console.error('[Booking] deleteBuilding error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi xóa tòa nhà', 'INTERNAL_ERROR');
  }
}

// 13. GET /api/v1/room-types
async function getRoomTypes(req, res) {
  try {
    const [rows] = await pool.query('SELECT id, name, code, description FROM room_types ORDER BY id ASC');
    const items = rows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      code: r.code,
      description: r.description || null
    }));
    return sendSuccess(res, items, 'Lấy danh sách loại phòng thành công');
  } catch (err) {
    console.error('[Booking] getRoomTypes error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải danh sách loại phòng', 'INTERNAL_ERROR');
  }
}

// 14. POST /api/v1/room-types
async function createRoomType(req, res) {
  try {
    const name = String(req.body.name || '').trim();
    let code = normalizeCode(req.body.code || name, 'TYPE').slice(0, 30);
    const description = req.body.description != null ? String(req.body.description).trim() : null;

    if (!name) {
      return sendError(res, 400, 'Tên loại phòng không được để trống', 'VALIDATION_ERROR');
    }

    const [dup] = await pool.query('SELECT id FROM room_types WHERE code = ? LIMIT 1', [code]);
    if (dup.length > 0) {
      code = `${code.slice(0, 22)}_${Date.now().toString().slice(-4)}`;
    }

    const [result] = await pool.query(
      'INSERT INTO room_types (code, name, description) VALUES (?, ?, ?)',
      [code, name, description]
    );

    const created = {
      id: Number(result.insertId),
      name,
      code,
      description
    };

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ROOM_TYPE_CREATE',
      `Tạo loại phòng mới: ${name} (${code})`
    );

    return sendSuccess(res, created, 'Tạo loại phòng mới thành công', 201);
  } catch (err) {
    console.error('[Booking] createRoomType error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tạo loại phòng', 'INTERNAL_ERROR');
  }
}

// 15. DELETE /api/v1/room-types/:id
async function deleteRoomType(req, res) {
  try {
    const id = Number(req.params.id);
    const [existing] = await pool.query('SELECT * FROM room_types WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      return sendError(res, 404, `Không tìm thấy loại phòng #${id}`, 'ROOM_TYPE_NOT_FOUND');
    }

    const [[roomRef]] = await pool.query('SELECT COUNT(*) AS cnt FROM rooms WHERE room_type_id = ?', [id]);
    if (Number(roomRef.cnt) > 0) {
      return sendError(
        res,
        409,
        `Không thể xóa loại phòng ${existing[0].name} vì đang có ${roomRef.cnt} phòng học sử dụng.`,
        'ROOM_TYPE_IN_USE'
      );
    }

    await pool.query('DELETE FROM room_types WHERE id = ?', [id]);
    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ROOM_TYPE_DELETE',
      `Xóa loại phòng #${id} (${existing[0].name})`
    );

    return sendSuccess(res, null, 'Đã xóa loại phòng thành công');
  } catch (err) {
    console.error('[Booking] deleteRoomType error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi xóa loại phòng', 'INTERNAL_ERROR');
  }
}

module.exports = {
  getRooms,
  getRoomDetail,
  searchAvailableRooms,
  getRoomSchedule,
  toggleFavorite,
  createBooking,
  getMyBookings,
  updateBooking,
  cancelBooking,
  getBuildings,
  createBuilding,
  deleteBuilding,
  getRoomTypes,
  createRoomType,
  deleteRoomType
};
