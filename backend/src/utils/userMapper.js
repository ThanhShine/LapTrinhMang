const { pool } = require('../config/db');

async function getPermissionsForRole(roleId) {
  const [rows] = await pool.query(
    'SELECT permission_code FROM role_permissions WHERE role_id = ? ORDER BY permission_code',
    [roleId]
  );
  return rows.map((r) => r.permission_code);
}

function mapUserRow(row, permissions = []) {
  return {
    id: Number(row.id),
    username: row.username,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone || null,
    role: row.role_id,
    permissions,
    department_id: row.department_id != null ? Number(row.department_id) : null,
    department_name: row.department_name || null,
    avatar_url: row.avatar_url || null,
    status: row.status,
    must_change_password: Boolean(row.must_change_password)
  };
}

async function getUserByIdWithPermissions(userId) {
  const [rows] = await pool.query(
    `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.role_id,
            u.department_id, d.name AS department_name, u.avatar_url,
            u.status, u.must_change_password
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.id = ?
     LIMIT 1`,
    [userId]
  );
  if (rows.length === 0) return null;
  const permissions = await getPermissionsForRole(rows[0].role_id);
  return mapUserRow(rows[0], permissions);
}

module.exports = {
  getPermissionsForRole,
  mapUserRow,
  getUserByIdWithPermissions
};
