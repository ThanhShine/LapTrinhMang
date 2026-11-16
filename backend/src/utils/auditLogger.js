const { getConnection } = require('../config/db');

async function logAudit(connection, actor, action, targetType = null, targetId = null, beforeData = null, afterData = null, ipAddress = null, reason = null) {
  const conn = connection || await getConnection();
  const shouldRelease = !connection;
  try {
    const actorId = actor ? (actor.id || null) : null;
    const actorName = actor ? (actor.full_name || actor.email || actor.username || 'System') : 'System';

    await conn.query(
      `INSERT INTO audit_logs (actor_id, actor_name, action, target_type, target_id, before_data, after_data, ip_address, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        actorId,
        actorName,
        action,
        targetType,
        targetId ? String(targetId) : null,
        beforeData ? JSON.stringify(beforeData) : null,
        afterData ? JSON.stringify(afterData) : null,
        ipAddress || null,
        reason || null
      ]
    );
  } catch (err) {
    console.error('Failed to insert audit log:', err.message);
  } finally {
    if (shouldRelease && conn) conn.release();
  }
}

module.exports = {
  logAudit
};
