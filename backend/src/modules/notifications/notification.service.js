const { getConnection } = require('../../config/db');

async function getNotifications(userId, isRead, page = 1, limit = 20) {
  const conn = await getConnection();
  try {
    const offset = (page - 1) * limit;
    let whereClause = 'WHERE user_id = ?';
    const params = [userId];

    if (isRead !== undefined && isRead !== null) {
      whereClause += ' AND is_read = ?';
      params.push(isRead ? 1 : 0);
    }

    const [countRows] = await conn.query(
      `SELECT COUNT(*) as total FROM notifications ${whereClause}`,
      params
    );
    const totalItems = countRows[0].total;

    const queryParams = [...params, limit, offset];
    const [items] = await conn.query(
      `SELECT id, title, message, is_read, target_screen, target_id, created_at
       FROM notifications ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      queryParams
    );

    const formattedItems = items.map(item => ({
      id: item.id,
      title: item.title,
      message: item.message,
      is_read: Boolean(item.is_read),
      target_screen: item.target_screen,
      target_id: item.target_id,
      created_at: item.created_at
    }));

    return {
      items: formattedItems,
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

async function markAsRead(userId, notificationId) {
  const conn = await getConnection();
  try {
    await conn.query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [notificationId, userId]
    );
    return { message: 'Đã đánh dấu là đã đọc' };
  } finally {
    conn.release();
  }
}

async function markAllAsRead(userId) {
  const conn = await getConnection();
  try {
    await conn.query(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ?',
      [userId]
    );
    return { message: 'Đã đánh dấu đọc tất cả' };
  } finally {
    conn.release();
  }
}

async function registerDeviceToken(userId, fcmToken) {
  const conn = await getConnection();
  try {
    await conn.query(
      `INSERT INTO device_tokens (user_id, fcm_token) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)`,
      [userId, fcmToken]
    );
    return { message: 'Đăng ký thiết bị thành công' };
  } finally {
    conn.release();
  }
}

async function unregisterDeviceToken(userId, fcmToken) {
  const conn = await getConnection();
  try {
    await conn.query(
      'DELETE FROM device_tokens WHERE user_id = ? AND fcm_token = ?',
      [userId, fcmToken]
    );
    return { message: 'Đã hủy đăng ký thiết bị' };
  } finally {
    conn.release();
  }
}

module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
  registerDeviceToken,
  unregisterDeviceToken
};
