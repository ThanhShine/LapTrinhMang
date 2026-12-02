const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { pool } = require('../config/db');
const { sendSuccess, sendError, buildPagination } = require('../utils/response');
const { writeAuditLog } = require('../utils/audit');
const { getPermissionsForRole, mapUserRow } = require('../utils/userMapper');

function generateTemporaryPassword() {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `Dau@${rand}1`;
}

function deriveUsernameFromEmail(email) {
  const prefix = String(email).split('@')[0].trim().toLowerCase();
  return prefix.replace(/[^a-z0-9._-]/g, '') || `user_${Date.now()}`;
}

async function getUsers(req, res) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const conditions = ['1 = 1'];
    const params = [];

    if (req.query.search) {
      const kw = `%${String(req.query.search).trim()}%`;
      conditions.push('(u.username LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)');
      params.push(kw, kw, kw);
    }
    if (req.query.role) {
      conditions.push('u.role_id = ?');
      params.push(String(req.query.role).trim().toUpperCase());
    }
    if (req.query.department_id) {
      conditions.push('u.department_id = ?');
      params.push(Number(req.query.department_id));
    }
    if (req.query.status) {
      conditions.push('u.status = ?');
      params.push(String(req.query.status).trim().toUpperCase());
    }

    const whereClause = conditions.join(' AND ');

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total FROM users u WHERE ${whereClause}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.role_id,
              u.department_id, d.name AS department_name, u.avatar_url,
              u.status, u.must_change_password
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE ${whereClause}
       ORDER BY u.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const rolePermCache = {};
    const items = [];
    for (const row of rows) {
      if (!rolePermCache[row.role_id]) {
        rolePermCache[row.role_id] = await getPermissionsForRole(row.role_id);
      }
      items.push(mapUserRow(row, rolePermCache[row.role_id]));
    }

    return sendSuccess(
      res,
      {
        items,
        pagination: buildPagination(page, limit, countRow.total)
      },
      'Lấy danh sách người dùng thành công'
    );
  } catch (err) {
    console.error('[Admin] getUsers error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi lấy danh sách người dùng', 'INTERNAL_ERROR');
  }
}

async function createUser(req, res) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const fullName = String(req.body.full_name || '').trim();
    const role = String(req.body.role || 'STUDENT').trim().toUpperCase();
    const departmentId = req.body.department_id != null ? Number(req.body.department_id) : null;

    if (!email || !fullName) {
      return sendError(res, 400, 'Email và họ tên không được để trống', 'VALIDATION_ERROR');
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [email]);
    if (existing.length > 0) {
      return sendError(res, 409, 'Email đã tồn tại trong hệ thống', 'DUPLICATE_EMAIL');
    }

    let username = deriveUsernameFromEmail(email);
    const [uCheck] = await pool.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
    if (uCheck.length > 0) {
      username = `${username}_${Math.floor(100 + Math.random() * 900)}`;
    }

    const tempPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    const [result] = await pool.query(
      `INSERT INTO users (username, full_name, email, password_hash, role_id, department_id, status, must_change_password)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 1)`,
      [username, fullName, email, passwordHash, role, departmentId]
    );

    const newUserId = Number(result.insertId);
    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ADMIN_CREATE_USER',
      `Tạo tài khoản #${newUserId} (${email}, role=${role})`
    );

    return sendSuccess(
      res,
      {
        user_id: newUserId,
        temporary_password: tempPassword
      },
      'Tạo tài khoản thành công',
      201
    );
  } catch (err) {
    console.error('[Admin] createUser error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tạo tài khoản', 'INTERNAL_ERROR');
  }
}

async function importUsersCsv(req, res) {
  try {
    const csvContent = String(req.body.csv_content || '').trim();
    if (!csvContent) {
      return sendError(res, 400, 'Nội dung CSV trống', 'VALIDATION_ERROR');
    }

    const lines = csvContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const results = [];
    let successCount = 0;
    let failureCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const lineNumber = i + 1;
      const raw = lines[i].trim();
      if (i === 0 && raw.toLowerCase().includes('email') && raw.toLowerCase().includes('full_name')) {
        continue;
      }

      const parts = raw.split(',').map((s) => s.trim());
      const email = (parts[0] || '').toLowerCase();
      const fullName = parts[1] || '';
      const role = (parts[2] || 'STUDENT').toUpperCase();
      const departmentId = parts[3] ? Number(parts[3]) : null;

      if (!email || !fullName) {
        failureCount++;
        results.push({
          line: lineNumber,
          email: email || '(trống)',
          status: 'FAILED',
          temporary_password: null,
          error_message: 'Thiếu email hoặc họ tên'
        });
        continue;
      }

      try {
        const [dup] = await pool.query('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [email]);
        if (dup.length > 0) {
          failureCount++;
          results.push({
            line: lineNumber,
            email,
            status: 'FAILED',
            temporary_password: null,
            error_message: 'Email đã tồn tại'
          });
          continue;
        }

        let username = deriveUsernameFromEmail(email);
        const [uDup] = await pool.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
        if (uDup.length > 0) {
          username = `${username}_${Date.now().toString().slice(-4)}`;
        }

        const tempPassword = generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(tempPassword, 10);

        await pool.query(
          `INSERT INTO users (username, full_name, email, password_hash, role_id, department_id, status, must_change_password)
           VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 1)`,
          [username, fullName, email, passwordHash, role, departmentId]
        );

        successCount++;
        results.push({
          line: lineNumber,
          email,
          status: 'SUCCESS',
          temporary_password: tempPassword,
          error_message: null
        });
      } catch (rowErr) {
        failureCount++;
        results.push({
          line: lineNumber,
          email,
          status: 'FAILED',
          temporary_password: null,
          error_message: rowErr.message
        });
      }
    }

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ADMIN_IMPORT_CSV',
      `Import CSV: thành công ${successCount}, thất bại ${failureCount}`
    );

    return sendSuccess(
      res,
      {
        total_rows: successCount + failureCount,
        success_count: successCount,
        failure_count: failureCount,
        results
      },
      'Import CSV hoàn tất'
    );
  } catch (err) {
    console.error('[Admin] importUsersCsv error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi import CSV', 'INTERNAL_ERROR');
  }
}

async function updateUser(req, res) {
  try {
    const id = Number(req.params.id);
    const fullName = String(req.body.full_name || '').trim();
    const role = String(req.body.role || '').trim().toUpperCase();
    const departmentId = req.body.department_id != null ? Number(req.body.department_id) : null;

    if (!fullName || !role) {
      return sendError(res, 400, 'Thiếu họ tên hoặc vai trò', 'VALIDATION_ERROR');
    }

    const [result] = await pool.query(
      'UPDATE users SET full_name = ?, role_id = ?, department_id = ? WHERE id = ?',
      [fullName, role, departmentId, id]
    );
    if (result.affectedRows === 0) {
      return sendError(res, 404, 'Không tìm thấy người dùng', 'NOT_FOUND');
    }

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ADMIN_UPDATE_USER',
      `Cập nhật tài khoản #${id} (role=${role}, dept=${departmentId})`
    );
    return sendSuccess(res, null, 'Cập nhật tài khoản thành công');
  } catch (err) {
    console.error('[Admin] updateUser error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật người dùng', 'INTERNAL_ERROR');
  }
}

async function updateUserStatus(req, res) {
  try {
    const id = Number(req.params.id);
    const status = String(req.body.status || '').trim().toUpperCase();
    if (!['ACTIVE', 'LOCKED', 'PENDING'].includes(status)) {
      return sendError(res, 400, 'Trạng thái không hợp lệ', 'VALIDATION_ERROR');
    }

    const [result] = await pool.query('UPDATE users SET status = ? WHERE id = ?', [status, id]);
    if (result.affectedRows === 0) {
      return sendError(res, 404, 'Không tìm thấy người dùng', 'NOT_FOUND');
    }

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ADMIN_UPDATE_USER_STATUS',
      `Đổi trạng thái tài khoản #${id} thành ${status}`
    );
    return sendSuccess(res, null, 'Cập nhật trạng thái thành công');
  } catch (err) {
    console.error('[Admin] updateUserStatus error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi đổi trạng thái người dùng', 'INTERNAL_ERROR');
  }
}

async function resetUserPassword(req, res) {
  try {
    const id = Number(req.params.id);
    const newPassword = req.body.new_password
      ? String(req.body.new_password).trim()
      : generateTemporaryPassword();

    const hash = await bcrypt.hash(newPassword, 10);
    const [result] = await pool.query(
      'UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?',
      [hash, id]
    );
    if (result.affectedRows === 0) {
      return sendError(res, 404, 'Không tìm thấy người dùng', 'NOT_FOUND');
    }

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ADMIN_RESET_PASSWORD',
      `Đặt lại mật khẩu tạm thời cho tài khoản #${id}`
    );
    return sendSuccess(res, { temporary_password: newPassword }, 'Đặt lại mật khẩu thành công');
  } catch (err) {
    console.error('[Admin] resetUserPassword error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi đặt lại mật khẩu', 'INTERNAL_ERROR');
  }
}

async function getRoles(req, res) {
  try {
    const [roles] = await pool.query('SELECT id, name FROM roles ORDER BY id');
    const [rpRows] = await pool.query('SELECT role_id, permission_code FROM role_permissions');

    const permMap = {};
    for (const row of rpRows) {
      if (!permMap[row.role_id]) permMap[row.role_id] = [];
      permMap[row.role_id].push(row.permission_code);
    }

    const data = roles.map((r) => ({
      id: r.id,
      name: r.name,
      permissions: permMap[r.id] || []
    }));

    return sendSuccess(res, data, 'Lấy danh sách vai trò và phân quyền thành công');
  } catch (err) {
    console.error('[Admin] getRoles error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi lấy danh sách vai trò', 'INTERNAL_ERROR');
  }
}

async function updateRolePermissions(req, res) {
  const conn = await pool.getConnection();
  try {
    const roleId = String(req.params.roleId || '').trim().toUpperCase();
    const permissions = Array.isArray(req.body.permissions) ? req.body.permissions : [];

    await conn.beginTransaction();
    await conn.query('DELETE FROM role_permissions WHERE role_id = ?', [roleId]);

    for (const code of permissions) {
      await conn.query(
        'INSERT IGNORE INTO role_permissions (role_id, permission_code) VALUES (?, ?)',
        [roleId, String(code).trim().toUpperCase()]
      );
    }

    await conn.commit();
    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ADMIN_UPDATE_ROLE_PERMISSIONS',
      `Cập nhật ${permissions.length} quyền cho vai trò ${roleId}`
    );
    return sendSuccess(res, null, 'Cập nhật phân quyền thành công');
  } catch (err) {
    await conn.rollback();
    console.error('[Admin] updateRolePermissions error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật phân quyền', 'INTERNAL_ERROR');
  } finally {
    conn.release();
  }
}

async function getDepartments(req, res) {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, parent_id, status FROM departments ORDER BY id ASC'
    );

    const nodeMap = {};
    for (const r of rows) {
      nodeMap[r.id] = {
        id: Number(r.id),
        name: r.name,
        parent_id: r.parent_id != null ? Number(r.parent_id) : null,
        status: r.status,
        children: []
      };
    }

    const roots = [];
    for (const node of Object.values(nodeMap)) {
      if (node.parent_id && nodeMap[node.parent_id]) {
        nodeMap[node.parent_id].children.push(node);
      } else {
        roots.push(node);
      }
    }

    return sendSuccess(res, roots, 'Lấy danh sách đơn vị thành công');
  } catch (err) {
    console.error('[Admin] getDepartments error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi lấy danh sách đơn vị', 'INTERNAL_ERROR');
  }
}

async function createDepartment(req, res) {
  try {
    const name = String(req.body.name || '').trim();
    const parentId = req.body.parent_id != null ? Number(req.body.parent_id) : null;

    if (!name) {
      return sendError(res, 400, 'Tên đơn vị không được để trống', 'VALIDATION_ERROR');
    }

    const [result] = await pool.query(
      'INSERT INTO departments (name, parent_id, status) VALUES (?, ?, "ACTIVE")',
      [name, parentId]
    );

    await writeAuditLog(
      req,
      req.user.id,
      req.user.full_name,
      'ADMIN_CREATE_DEPARTMENT',
      `Tạo đơn vị mới #${result.insertId}: ${name}`
    );
    return sendSuccess(res, null, 'Tạo đơn vị thành công', 201);
  } catch (err) {
    console.error('[Admin] createDepartment error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi tạo đơn vị', 'INTERNAL_ERROR');
  }
}

async function getAuditLogs(req, res) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const conditions = ['1 = 1'];
    const params = [];

    if (req.query.user_id) {
      conditions.push('user_id = ?');
      params.push(Number(req.query.user_id));
    }
    if (req.query.action) {
      conditions.push('action LIKE ?');
      params.push(`%${String(req.query.action).trim()}%`);
    }
    if (req.query.start_time) {
      conditions.push('created_at >= ?');
      params.push(String(req.query.start_time).trim());
    }
    if (req.query.end_time) {
      conditions.push('created_at <= ?');
      params.push(String(req.query.end_time).trim());
    }

    const whereClause = conditions.join(' AND ');

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total FROM audit_logs WHERE ${whereClause}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT id, user_id, user_name, action, description, ip_address, created_at
       FROM audit_logs
       WHERE ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const items = rows.map((r) => ({
      id: Number(r.id),
      user_id: r.user_id != null ? Number(r.user_id) : 0,
      user_name: r.user_name,
      action: r.action,
      description: r.description,
      ip_address: r.ip_address,
      created_at: r.created_at
    }));

    return sendSuccess(
      res,
      {
        items,
        pagination: buildPagination(page, limit, countRow.total)
      },
      'Lấy nhật ký hoạt động thành công'
    );
  } catch (err) {
    console.error('[Admin] getAuditLogs error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi lấy nhật ký hoạt động', 'INTERNAL_ERROR');
  }
}

module.exports = {
  getUsers,
  createUser,
  importUsersCsv,
  updateUser,
  updateUserStatus,
  resetUserPassword,
  getRoles,
  updateRolePermissions,
  getDepartments,
  createDepartment,
  getAuditLogs
};
