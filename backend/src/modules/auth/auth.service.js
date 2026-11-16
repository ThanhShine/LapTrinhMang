const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { getConnection } = require('../../config/db');
const { UnauthorizedError, ForbiddenError, BadRequestError, NotFoundError } = require('../../utils/errors');

const JWT_SECRET = process.env.JWT_SECRET || 'dau_rms_secure_jwt_secret_key_minimum_32_chars_length_123456789';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

async function login(email, password) {
  const conn = await getConnection();
  try {
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPassword = (password || '').trim();

    // 1. Fetch user by email OR username (case-insensitive)
    const [users] = await conn.query(
      `SELECT u.*, r.role_name, d.name as department_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE LOWER(u.email) = LOWER(?) OR LOWER(u.username) = LOWER(?)`,
      [cleanEmail, cleanEmail]
    );

    if (users.length === 0) {
      throw new UnauthorizedError('Email hoặc mật khẩu không chính xác');
    }

    const user = users[0];

    // 2. Check if account is locked
    if (user.status === 'locked') {
      throw new ForbiddenError('Tài khoản đã bị khóa bởi Quản trị viên', 'ACCOUNT_LOCKED');
    }

    if (user.locked_until) {
      const now = new Date();
      const lockUntil = new Date(user.locked_until);
      if (lockUntil > now) {
        const remainingMinutes = Math.ceil((lockUntil - now) / 60000);
        throw new ForbiddenError(`Tài khoản tạm thời bị khóa do thử sai quá 5 lần. Thử lại sau ${remainingMinutes} phút.`, 'ACCOUNT_LOCKED');
      } else {
        // Lock expired -> reset counter
        await conn.query('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ?', [user.id]);
        user.failed_login_count = 0;
        user.locked_until = null;
      }
    }

    // 3. Verify password
    const isPasswordValid = await bcrypt.compare(cleanPassword, user.password_hash);
    if (!isPasswordValid) {
      const newFailedCount = user.failed_login_count + 1;
      if (newFailedCount >= 5) {
        const lockUntilDate = new Date(Date.now() + 15 * 60 * 1000); // lock 15 mins
        await conn.query(
          'UPDATE users SET failed_login_count = 0, locked_until = ? WHERE id = ?',
          [lockUntilDate, user.id]
        );
        throw new ForbiddenError('Nhập sai quá 5 lần, tài khoản bị tạm khóa 15 phút.', 'ACCOUNT_LOCKED');
      } else {
        await conn.query(
          'UPDATE users SET failed_login_count = ? WHERE id = ?',
          [newFailedCount, user.id]
        );
        throw new UnauthorizedError(`Email hoặc mật khẩu không chính xác. (Lần thử sai ${newFailedCount}/5)`);
      }
    }

    // Login success -> reset failed counter
    await conn.query('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ?', [user.id]);

    // 4. Fetch permissions for role
    const [perms] = await conn.query(
      `SELECT p.code FROM permissions p
       JOIN role_permissions rp ON p.id = rp.permission_id
       WHERE rp.role_id = ?`,
      [user.role_id]
    );
    const permissionCodes = perms.map(p => p.code);

    // 5. Generate JWT Token with unique jti
    const jti = crypto.randomUUID();
    const payload = {
      jti,
      id: user.id,
      username: user.username,
      email: user.email,
      role_id: user.role_id,
      role: user.role_id.toUpperCase(),
      must_change_password: Boolean(user.must_change_password),
      permissions: permissionCodes
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    // 6. Return response
    return {
      access_token: token,
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role_id.toUpperCase(),
        permissions: permissionCodes,
        department_id: user.department_id,
        department_name: user.department_name,
        avatar_url: user.avatar_url,
        status: user.status.toUpperCase(),
        must_change_password: Boolean(user.must_change_password)
      }
    };
  } finally {
    conn.release();
  }
}

async function logout(jti, exp) {
  if (!jti) return;
  const conn = await getConnection();
  try {
    const expiresAt = exp ? new Date(exp * 1000) : new Date(Date.now() + 24 * 3600 * 1000);
    await conn.query(
      'INSERT INTO revoked_tokens (jti, expires_at) VALUES (?, ?) ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at)',
      [jti, expiresAt]
    );
  } finally {
    conn.release();
  }
}

async function getProfile(userId) {
  const conn = await getConnection();
  try {
    const [users] = await conn.query(
      `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.role_id, u.department_id,
              u.status, u.avatar_url, u.must_change_password, d.name as department_name
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ?`,
      [userId]
    );

    if (users.length === 0) {
      throw new NotFoundError('Người dùng không tồn tại');
    }

    const user = users[0];

    const [perms] = await conn.query(
      `SELECT p.code FROM permissions p
       JOIN role_permissions rp ON p.id = rp.permission_id
       WHERE rp.role_id = ?`,
      [user.role_id]
    );
    const permissionCodes = perms.map(p => p.code);

    return {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role_id.toUpperCase(),
      permissions: permissionCodes,
      department_id: user.department_id,
      department_name: user.department_name,
      avatar_url: user.avatar_url,
      status: user.status.toUpperCase(),
      must_change_password: Boolean(user.must_change_password)
    };
  } finally {
    conn.release();
  }
}

async function updateProfile(userId, { fullName, phone, avatarUrl }) {
  const conn = await getConnection();
  try {
    const updates = [];
    const params = [];

    if (fullName !== undefined) {
      updates.push('full_name = ?');
      params.push(fullName);
    }
    if (phone !== undefined) {
      updates.push('phone = ?');
      params.push(phone);
    }
    if (avatarUrl !== undefined) {
      updates.push('avatar_url = ?');
      params.push(avatarUrl);
    }

    if (updates.length > 0) {
      params.push(userId);
      await conn.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    }

    return getProfile(userId);
  } finally {
    conn.release();
  }
}

async function changePassword(userId, oldPassword, newPassword) {
  const conn = await getConnection();
  try {
    const [users] = await conn.query('SELECT password_hash FROM users WHERE id = ?', [userId]);
    if (users.length === 0) {
      throw new NotFoundError('Người dùng không tồn tại');
    }

    const user = users[0];
    const isOldValid = await bcrypt.compare(oldPassword, user.password_hash);
    if (!isOldValid) {
      throw new BadRequestError('Mật khẩu hiện tại không chính xác', null, 'INVALID_OLD_PASSWORD');
    }

    const isSameAsOld = await bcrypt.compare(newPassword, user.password_hash);
    if (isSameAsOld) {
      throw new BadRequestError('Mật khẩu mới không được trùng với mật khẩu cũ', null, 'SAME_AS_OLD_PASSWORD');
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await conn.query(
      'UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?',
      [newHash, userId]
    );

    return { message: 'Đổi mật khẩu thành công' };
  } finally {
    conn.release();
  }
}

module.exports = {
  login,
  logout,
  getProfile,
  updateProfile,
  changePassword
};
