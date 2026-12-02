const { pool } = require('../config/db');
const { sendSuccess, sendError, buildPagination } = require('../utils/response');

async function getNotifications(req, res) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const conditions = ['user_id = ?'];
    const params = [req.user.id];

    if (req.query.is_read !== undefined && req.query.is_read !== '') {
      const isReadVal = req.query.is_read === 'true' || req.query.is_read === '1' ? 1 : 0;
      conditions.push('is_read = ?');
      params.push(isReadVal);
    }

    const whereClause = conditions.join(' AND ');

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total FROM notifications WHERE ${whereClause}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT id, title, message, is_read, target_screen, target_id, created_at
       FROM notifications
       WHERE ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const items = rows.map((r) => ({
      id: Number(r.id),
      title: r.title,
      message: r.message,
      is_read: Boolean(r.is_read),
      target_screen: r.target_screen || null,
      target_id: r.target_id || null,
      created_at: r.created_at
    }));

    return sendSuccess(
      res,
      {
        items,
        pagination: buildPagination(page, limit, countRow.total)
      },
      'Lấy danh sách thông báo thành công'
    );
  } catch (err) {
    console.error('[Notification] getNotifications error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tải thông báo', 'INTERNAL_ERROR');
  }
}

async function markAsRead(req, res) {
  try {
    const id = Number(req.params.id);
    await pool.query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    return sendSuccess(res, null, 'Đã đánh dấu thông báo đã đọc');
  } catch (err) {
    console.error('[Notification] markAsRead error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật thông báo', 'INTERNAL_ERROR');
  }
}

async function markAllAsRead(req, res) {
  try {
    await pool.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    return sendSuccess(res, null, 'Đã đánh dấu tất cả thông báo là đã đọc');
  } catch (err) {
    console.error('[Notification] markAllAsRead error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật thông báo', 'INTERNAL_ERROR');
  }
}

async function saveFcmToken(req, res) {
  try {
    const fcmToken = String(req.body.fcm_token || '').trim();
    if (!fcmToken) {
      return sendError(res, 400, 'Thiếu fcm_token', 'VALIDATION_ERROR');
    }
    await pool.query('UPDATE users SET fcm_token = ? WHERE id = ?', [fcmToken, req.user.id]);
    return sendSuccess(res, null, 'Lưu FCM token thành công');
  } catch (err) {
    console.error('[Notification] saveFcmToken error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi lưu FCM token', 'INTERNAL_ERROR');
  }
}

module.exports = { getNotifications, markAsRead, markAllAsRead, saveFcmToken };
