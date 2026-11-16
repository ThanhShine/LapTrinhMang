const { getConnection } = require('../../config/db');
const { NotFoundError } = require('../../utils/errors');

async function getRooms({ page = 1, limit = 20, search, buildingId, floorId, roomTypeId, status }) {
  const conn = await getConnection();
  try {
    const offset = (page - 1) * limit;
    const where = [];
    const params = [];

    if (search) {
      where.push('(r.name LIKE ? OR r.code LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (buildingId) {
      where.push('r.building_id = ?');
      params.push(buildingId);
    }
    if (floorId) {
      where.push('r.floor_id = ?');
      params.push(floorId);
    }
    if (roomTypeId) {
      where.push('r.room_type_id = ?');
      params.push(roomTypeId);
    }
    if (status) {
      where.push('r.status = ?');
      params.push(status.toLowerCase());
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const [countRows] = await conn.query(`SELECT COUNT(*) as total FROM rooms r ${whereClause}`, params);
    const totalItems = countRows[0].total;

    const queryParams = [...params, parseInt(limit, 10), parseInt(offset, 10)];
    const [items] = await conn.query(
      `SELECT r.*, b.name as building_name, f.name as floor_name, rt.name as room_type_name
       FROM rooms r
       JOIN buildings b ON r.building_id = b.id
       JOIN floors f ON r.floor_id = f.id
       JOIN room_types rt ON r.room_type_id = rt.id
       ${whereClause}
       ORDER BY r.code ASC
       LIMIT ? OFFSET ?`,
      queryParams
    );

    return {
      items: items.map(r => ({
        id: r.id,
        code: r.code,
        name: r.name,
        building_id: r.building_id,
        building_name: r.building_name,
        floor_id: r.floor_id,
        floor_name: r.floor_name,
        room_type_id: r.room_type_id,
        room_type_name: r.room_type_name,
        capacity: r.capacity,
        status: r.status,
        is_available: Boolean(r.is_available)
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

async function getRoomById(roomId) {
  const conn = await getConnection();
  try {
    const [rooms] = await conn.query(
      `SELECT r.*, b.name as building_name, f.name as floor_name, rt.name as room_type_name
       FROM rooms r
       JOIN buildings b ON r.building_id = b.id
       JOIN floors f ON r.floor_id = f.id
       JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.id = ?`,
      [roomId]
    );

    if (rooms.length === 0) {
      throw new NotFoundError('Phòng học không tồn tại');
    }

    const room = rooms[0];

    const [equipments] = await conn.query(
      `SELECT re.*, ec.name as category_name
       FROM room_equipments re
       JOIN equipment_categories ec ON re.category_id = ec.id
       WHERE re.room_id = ?`,
      [roomId]
    );

    return {
      ...room,
      is_available: Boolean(room.is_available),
      equipments
    };
  } finally {
    conn.release();
  }
}

async function getAvailableRooms({ startTime, endTime, capacity, buildingId, roomTypeId }) {
  const conn = await getConnection();
  try {
    const params = [startTime, endTime, startTime, endTime];
    let extraWhere = '';

    if (capacity) {
      extraWhere += ' AND r.capacity >= ?';
      params.push(parseInt(capacity, 10));
    }
    if (buildingId) {
      extraWhere += ' AND r.building_id = ?';
      params.push(buildingId);
    }
    if (roomTypeId) {
      extraWhere += ' AND r.room_type_id = ?';
      params.push(roomTypeId);
    }

    const [availableRooms] = await conn.query(
      `SELECT r.*, b.name as building_name, f.name as floor_name, rt.name as room_type_name
       FROM rooms r
       JOIN buildings b ON r.building_id = b.id
       JOIN floors f ON r.floor_id = f.id
       JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.status = 'available' AND r.is_available = 1 ${extraWhere}
       AND r.id NOT IN (
         -- Rooms with overlapping approved bookings
         SELECT room_id FROM bookings
         WHERE status = 'approved' AND start_time < ? AND end_time > ?
       )
       AND r.id NOT IN (
         -- Rooms with active room locks
         SELECT room_id FROM room_locks
         WHERE is_active = 1 AND start_time < ? AND end_time > ?
       )
       ORDER BY r.capacity ASC, r.code ASC`,
      [...params.slice(4), params[0], params[1], params[2], params[3]]
    );

    return availableRooms.map(r => ({
      id: r.id,
      code: r.code,
      name: r.name,
      building_id: r.building_id,
      building_name: r.building_name,
      floor_name: r.floor_name,
      room_type_name: r.room_type_name,
      capacity: r.capacity
    }));
  } finally {
    conn.release();
  }
}

async function getRoomSchedule(roomId, date) {
  const conn = await getConnection();
  try {
    const startOfDay = `${date} 00:00:00`;
    const endOfDay = `${date} 23:59:59`;

    const [bookings] = await conn.query(
      `SELECT id, request_code, title, start_time, end_time, status, user_id
       FROM bookings
       WHERE room_id = ? AND status = 'approved'
       AND start_time <= ? AND end_time >= ?`,
      [roomId, endOfDay, startOfDay]
    );

    const [locks] = await conn.query(
      `SELECT id, reason, start_time, end_time
       FROM room_locks
       WHERE room_id = ? AND is_active = 1
       AND start_time <= ? AND end_time >= ?`,
      [roomId, endOfDay, startOfDay]
    );

    return {
      room_id: roomId,
      date,
      bookings: bookings.map(b => ({
        id: b.id,
        title: b.title,
        start_time: b.start_time,
        end_time: b.end_time,
        status: 'BOOKED'
      })),
      locks: locks.map(l => ({
        id: l.id,
        reason: l.reason,
        start_time: l.start_time,
        end_time: l.end_time,
        status: 'MAINTENANCE'
      }))
    };
  } finally {
    conn.release();
  }
}

module.exports = {
  getRooms,
  getRoomById,
  getAvailableRooms,
  getRoomSchedule
};
