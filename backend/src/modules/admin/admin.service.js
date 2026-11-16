const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { getConnection } = require('../../config/db');
const { BadRequestError, NotFoundError, ConflictError, ForbiddenError } = require('../../utils/errors');

const ROLE_DISPLAY_NAMES_VI = {
  admin: 'Quản trị hệ thống',
  room_manager: 'Quản lý phòng',
  training_officer: 'Cán bộ Phòng Đào tạo',
  lecturer: 'Giảng viên',
  student: 'Sinh viên',
  dean: 'Trưởng khoa',
  approver: 'Người phê duyệt',
  technician: 'Kỹ thuật viên',
  exam_office: 'Phòng khảo thí'
};

function generateRandomPassword(length = 10) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  let password = '';
  password += 'A';
  password += 'a';
  password += '1';
  password += '!';
  for (let i = 4; i < length; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password.split('').sort(() => 0.5 - Math.random()).join('');
}

// User Management
async function getUsers({ page = 1, limit = 20, search, role, departmentId, status }) {
  const conn = await getConnection();
  try {
    const offset = (page - 1) * limit;
    const where = [];
    const params = [];

    if (search) {
      where.push('(u.email LIKE ? OR u.full_name LIKE ? OR u.username LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (role) {
      where.push('u.role_id = ?');
      params.push(role.toLowerCase());
    }
    if (departmentId) {
      where.push('u.department_id = ?');
      params.push(departmentId);
    }
    if (status) {
      where.push('u.status = ?');
      params.push(status.toLowerCase());
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const [countRows] = await conn.query(`SELECT COUNT(*) as total FROM users u ${whereClause}`, params);
    const totalItems = countRows[0].total;

    const queryParams = [...params, parseInt(limit, 10), parseInt(offset, 10)];
    const [items] = await conn.query(
      `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.role_id, u.department_id,
              u.status, u.avatar_url, u.must_change_password, u.created_at, d.name as department_name
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       ${whereClause}
       ORDER BY u.id DESC
       LIMIT ? OFFSET ?`,
      queryParams
    );

    return {
      items: items.map(u => ({
        id: u.id,
        username: u.username,
        full_name: u.full_name,
        email: u.email,
        phone: u.phone,
        role: u.role_id.toUpperCase(),
        department_id: u.department_id,
        department_name: u.department_name,
        avatar_url: u.avatar_url,
        status: u.status.toUpperCase(),
        must_change_password: Boolean(u.must_change_password),
        created_at: u.created_at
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

async function createUser(actorUser, { email, fullName, roleId, departmentId, username }) {
  const targetRole = (roleId || 'student').toLowerCase();
  if (!ROLE_DISPLAY_NAMES_VI[targetRole]) {
    throw new BadRequestError(`Mã vai trò '${roleId}' không hợp lệ trên hệ thống`, null, 'INVALID_ROLE');
  }

  if (targetRole === 'admin' && actorUser.role_id !== 'admin') {
    throw new ForbiddenError('Chỉ Quản trị viên hệ thống mới có quyền cấp vai trò Admin');
  }

  const conn = await getConnection();
  try {
    let validDeptId = null;
    if (departmentId) {
      const [depts] = await conn.query('SELECT id FROM departments WHERE id = ?', [departmentId]);
      if (depts.length > 0) {
        validDeptId = departmentId;
      } else {
        const [firstDept] = await conn.query('SELECT id FROM departments ORDER BY id ASC LIMIT 1');
        if (firstDept.length > 0) {
          validDeptId = firstDept[0].id;
        }
      }
    }

    const finalUsername = username || email.split('@')[0];
    const [existing] = await conn.query('SELECT id FROM users WHERE email = ? OR username = ?', [email, finalUsername]);
    if (existing.length > 0) {
      throw new ConflictError('Email hoặc tên đăng nhập đã được sử dụng trên hệ thống', 'EMAIL_ALREADY_EXISTS');
    }

    const tempPassword = generateRandomPassword(12);
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    const [result] = await conn.query(
      `INSERT INTO users (username, full_name, email, password_hash, role_id, department_id, status, must_change_password)
       VALUES (?, ?, ?, ?, ?, ?, 'active', 1)`,
      [finalUsername, fullName, email, passwordHash, targetRole, validDeptId]
    );

    return {
      user_id: result.insertId,
      email,
      full_name: fullName,
      role: targetRole.toUpperCase(),
      temporary_password: tempPassword
    };
  } finally {
    conn.release();
  }
}

async function updateUser(actorUser, targetUserId, { fullName, roleId, departmentId }) {
  const conn = await getConnection();
  try {
    if (roleId && !ROLE_DISPLAY_NAMES_VI[roleId.toLowerCase()]) {
      throw new BadRequestError(`Mã vai trò '${roleId}' không hợp lệ trên hệ thống`, null, 'INVALID_ROLE');
    }

    if (parseInt(actorUser.id, 10) === parseInt(targetUserId, 10) && roleId && roleId.toLowerCase() !== actorUser.role_id) {
      throw new ForbiddenError('Bạn không thể tự thay đổi vai trò của chính mình');
    }

    if (roleId && roleId.toLowerCase() !== 'admin') {
      const [adminCount] = await conn.query("SELECT COUNT(*) as count FROM users WHERE role_id = 'admin' AND status = 'active'");
      const [targetUser] = await conn.query("SELECT role_id FROM users WHERE id = ?", [targetUserId]);
      if (targetUser.length > 0 && targetUser[0].role_id === 'admin' && adminCount[0].count <= 1) {
        throw new ForbiddenError('Không thể hạ quyền của Quản trị viên cuối cùng trong hệ thống');
      }
    }

    const updates = [];
    const params = [];

    if (fullName) {
      updates.push('full_name = ?');
      params.push(fullName);
    }
    if (roleId) {
      updates.push('role_id = ?');
      params.push(roleId.toLowerCase());
    }
    if (departmentId !== undefined) {
      updates.push('department_id = ?');
      params.push(departmentId || null);
    }

    if (updates.length > 0) {
      params.push(targetUserId);
      await conn.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    }

    return { message: 'Cập nhật thông tin tài khoản thành công' };
  } finally {
    conn.release();
  }
}

async function lockUser(actorUser, targetUserId) {
  const conn = await getConnection();
  try {
    if (parseInt(actorUser.id, 10) === parseInt(targetUserId, 10)) {
      throw new ForbiddenError('Bạn không thể tự khóa tài khoản của chính mình');
    }

    const [targetUser] = await conn.query("SELECT role_id FROM users WHERE id = ?", [targetUserId]);
    if (targetUser.length > 0 && targetUser[0].role_id === 'admin') {
      const [adminCount] = await conn.query("SELECT COUNT(*) as count FROM users WHERE role_id = 'admin' AND status = 'active'");
      if (adminCount[0].count <= 1) {
        throw new ForbiddenError('Không thể khóa Quản trị viên cuối cùng trong hệ thống');
      }
    }

    await conn.query("UPDATE users SET status = 'locked' WHERE id = ?", [targetUserId]);
    return { message: 'Đã khóa tài khoản thành công' };
  } finally {
    conn.release();
  }
}

async function unlockUser(targetUserId) {
  const conn = await getConnection();
  try {
    await conn.query("UPDATE users SET status = 'active', failed_login_count = 0, locked_until = NULL WHERE id = ?", [targetUserId]);
    return { message: 'Đã mở khóa tài khoản thành công' };
  } finally {
    conn.release();
  }
}

async function resetUserPassword(targetUserId) {
  const conn = await getConnection();
  try {
    const tempPassword = generateRandomPassword(12);
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    await conn.query(
      'UPDATE users SET password_hash = ?, must_change_password = 1, failed_login_count = 0, locked_until = NULL WHERE id = ?',
      [passwordHash, targetUserId]
    );

    return {
      user_id: targetUserId,
      temporary_password: tempPassword
    };
  } finally {
    conn.release();
  }
}

async function importUsersCsv(actorUser, csvContent) {
  if (!csvContent || typeof csvContent !== 'string') {
    throw new BadRequestError('Nội dung file CSV không hợp lệ');
  }

  const lines = csvContent.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length < 2) {
    throw new BadRequestError('File CSV phải chứa ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu');
  }

  const results = [];
  let successCount = 0;
  let failureCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const lineNum = i;
    const parts = lines[i].split(',').map(p => p.trim());
    const [email, fullName, role, deptIdStr] = parts;

    if (!email || !fullName || !role) {
      results.push({ line: lineNum, email: email || '', status: 'FAILED', error_message: 'Thiếu thông tin bắt buộc (email, họ tên, vai trò)' });
      failureCount++;
      continue;
    }

    try {
      const res = await createUser(actorUser, {
        email,
        fullName,
        roleId: role.toLowerCase(),
        departmentId: deptIdStr ? parseInt(deptIdStr, 10) : null
      });
      results.push({
        line: lineNum,
        email,
        status: 'SUCCESS',
        temporary_password: res.temporary_password
      });
      successCount++;
    } catch (err) {
      results.push({
        line: lineNum,
        email,
        status: 'FAILED',
        error_message: err.message
      });
      failureCount++;
    }
  }

  return {
    total_rows: lines.length - 1,
    success_count: successCount,
    failure_count: failureCount,
    results
  };
}

async function getRoles() {
  const conn = await getConnection();
  try {
    const [roles] = await conn.query('SELECT * FROM roles ORDER BY id ASC');
    const [rpRows] = await conn.query(
      `SELECT rp.role_id, p.code
       FROM role_permissions rp
       JOIN permissions p ON rp.permission_id = p.id`
    );

    const permsMap = {};
    rpRows.forEach(row => {
      if (!permsMap[row.role_id]) permsMap[row.role_id] = [];
      permsMap[row.role_id].push(row.code);
    });

    return roles.map(r => {
      const roleIdLower = r.id.toLowerCase();
      return {
        id: r.id.toUpperCase(),
        name: r.role_name,
        display_name_vi: ROLE_DISPLAY_NAMES_VI[roleIdLower] || r.role_name,
        description: r.description,
        permissions: permsMap[r.id] || []
      };
    });
  } finally {
    conn.release();
  }
}

// Categories Management
async function getDepartments() {
  const conn = await getConnection();
  try {
    const [rows] = await conn.query('SELECT * FROM departments ORDER BY id ASC');
    const deptMap = {};
    rows.forEach(d => {
      deptMap[d.id] = { ...d, children: [] };
    });

    const roots = [];
    rows.forEach(d => {
      if (d.parent_id && deptMap[d.parent_id]) {
        deptMap[d.parent_id].children.push(deptMap[d.id]);
      } else {
        roots.push(deptMap[d.id]);
      }
    });

    return roots;
  } finally {
    conn.release();
  }
}

async function createDepartment({ name, parentId }) {
  const conn = await getConnection();
  try {
    const [res] = await conn.query('INSERT INTO departments (name, parent_id) VALUES (?, ?)', [name, parentId || null]);
    return { id: res.insertId, name, parent_id: parentId };
  } finally {
    conn.release();
  }
}

async function updateDepartment(id, { name, parentId, status }) {
  const conn = await getConnection();
  try {
    await conn.query(
      'UPDATE departments SET name = COALESCE(?, name), parent_id = ?, status = COALESCE(?, status) WHERE id = ?',
      [name, parentId || null, status, id]
    );
    return { message: 'Cập nhật đơn vị thành công' };
  } finally {
    conn.release();
  }
}

async function deleteDepartment(id) {
  const conn = await getConnection();
  try {
    const [users] = await conn.query('SELECT COUNT(*) as count FROM users WHERE department_id = ?', [id]);
    if (users[0].count > 0) {
      throw new ConflictError(`Không thể xóa đơn vị vì đang có ${users[0].count} người dùng trực thuộc. Khuyên nên đổi trạng thái sang INACTIVE.`);
    }

    const [children] = await conn.query('SELECT COUNT(*) as count FROM departments WHERE parent_id = ?', [id]);
    if (children[0].count > 0) {
      throw new ConflictError(`Không thể xóa đơn vị vì còn ${children[0].count} đơn vị con trực thuộc.`);
    }

    await conn.query('DELETE FROM departments WHERE id = ?', [id]);
    return { message: 'Xóa đơn vị thành công' };
  } finally {
    conn.release();
  }
}

module.exports = {
  getUsers,
  createUser,
  updateUser,
  lockUser,
  unlockUser,
  resetUserPassword,
  importUsersCsv,
  getRoles,
  getDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment
};
