const { pool } = require('../config/db');

async function writeAuditLog(req, userId, userName, action, description) {
  try {
    const ip =
      (req && req.headers && req.headers['x-forwarded-for']
        ? String(req.headers['x-forwarded-for']).split(',')[0].trim()
        : null) ||
      (req && (req.ip || (req.socket && req.socket.remoteAddress))) ||
      '127.0.0.1';

    await pool.query(
      `INSERT INTO audit_logs (user_id, user_name, action, description, ip_address)
       VALUES (?, ?, ?, ?, ?)`,
      [userId || null, userName || 'System', action, description, ip]
    );
  } catch (err) {
    console.error('[AuditLog] Không thể ghi nhật ký:', err.message);
  }
}

module.exports = { writeAuditLog };
