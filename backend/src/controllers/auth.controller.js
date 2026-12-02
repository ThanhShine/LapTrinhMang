const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const { writeAuditLog } = require('../utils/audit');
const { getUserByIdWithPermissions } = require('../utils/userMapper');
const { JWT_SECRET } = require('../middlewares/auth.middleware');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'dau_rms_refresh_secret_key_2026';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

async function login(req, res) {
  try {
    const identifier = String(req.body.email || req.body.username || '').trim();
    const password = String(req.body.password || '');

    if (!identifier || !password) {
      return sendError(res, 400, 'Vui lòng nhập email/tên đăng nhập và mật khẩu', 'VALIDATION_ERROR');
    }

    const [rows] = await pool.query(
      `SELECT id, username, full_name, email, password_hash, status
       FROM users
       WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)
       LIMIT 1`,
      [identifier, identifier]
    );

    if (rows.length === 0) {
      return sendError(res, 401, 'Email/tên đăng nhập hoặc mật khẩu không chính xác', 'INVALID_CREDENTIALS');
    }

    const dbUser = rows[0];
    if (dbUser.status === 'LOCKED') {
      return sendError(res, 403, 'Tài khoản đã bị khóa. Vui lòng liên hệ Quản trị viên.', 'ACCOUNT_LOCKED');
    }

    const valid = await bcrypt.compare(password, dbUser.password_hash);
    if (!valid) {
      return sendError(res, 401, 'Email/tên đăng nhập hoặc mật khẩu không chính xác', 'INVALID_CREDENTIALS');
    }

    const user = await getUserByIdWithPermissions(dbUser.id);
    const accessToken = jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN
    });
    const refreshToken = jwt.sign({ sub: user.id, type: 'refresh' }, JWT_REFRESH_SECRET, {
      expiresIn: JWT_REFRESH_EXPIRES_IN
    });

    await writeAuditLog(req, user.id, user.full_name, 'AUTH_LOGIN', `Đăng nhập thành công (${user.username})`);

    return sendSuccess(
      res,
      {
        access_token: accessToken,
        refresh_token: refreshToken,
        user
      },
      'Đăng nhập thành công'
    );
  } catch (err) {
    console.error('[Auth] login error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi đăng nhập', 'INTERNAL_ERROR');
  }
}

async function logout(req, res) {
  try {
    if (req.user) {
      await pool.query('UPDATE users SET fcm_token = NULL WHERE id = ?', [req.user.id]);
      await writeAuditLog(req, req.user.id, req.user.full_name, 'AUTH_LOGOUT', 'Đăng xuất khỏi hệ thống');
    }
    return sendSuccess(res, null, 'Đăng xuất thành công');
  } catch (err) {
    console.error('[Auth] logout error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi đăng xuất', 'INTERNAL_ERROR');
  }
}

async function getProfile(req, res) {
  return sendSuccess(res, req.user, 'Lấy thông tin hồ sơ thành công');
}

async function updateProfile(req, res) {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const phone = req.body.phone != null ? String(req.body.phone).trim() : null;
    const avatarUrl = req.body.avatar_url != null ? String(req.body.avatar_url).trim() : null;

    if (!fullName) {
      return sendError(res, 400, 'Họ và tên không được để trống', 'VALIDATION_ERROR');
    }

    await pool.query(
      'UPDATE users SET full_name = ?, phone = ?, avatar_url = ? WHERE id = ?',
      [fullName, phone, avatarUrl, req.user.id]
    );

    const updated = await getUserByIdWithPermissions(req.user.id);
    await writeAuditLog(req, req.user.id, updated.full_name, 'PROFILE_UPDATE', 'Cập nhật hồ sơ cá nhân');
    return sendSuccess(res, updated, 'Cập nhật hồ sơ thành công');
  } catch (err) {
    console.error('[Auth] updateProfile error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi cập nhật hồ sơ', 'INTERNAL_ERROR');
  }
}

async function changePassword(req, res) {
  try {
    const oldPassword = String(req.body.old_password || '');
    const newPassword = String(req.body.new_password || '');

    if (!oldPassword || !newPassword) {
      return sendError(res, 400, 'Vui lòng nhập đầy đủ mật khẩu cũ và mật khẩu mới', 'VALIDATION_ERROR');
    }
    if (newPassword.length < 8) {
      return sendError(res, 400, 'Mật khẩu mới phải có tối thiểu 8 ký tự', 'VALIDATION_ERROR');
    }
    if (oldPassword === newPassword) {
      return sendError(res, 400, 'Mật khẩu mới không được trùng mật khẩu cũ', 'VALIDATION_ERROR');
    }

    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    if (rows.length === 0) {
      return sendError(res, 404, 'Không tìm thấy tài khoản', 'NOT_FOUND');
    }

    const matches = await bcrypt.compare(oldPassword, rows[0].password_hash);
    if (!matches) {
      return sendError(res, 400, 'Mật khẩu hiện tại không chính xác', 'INVALID_OLD_PASSWORD');
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      `UPDATE users
       SET password_hash = ?, must_change_password = 0, status = 'ACTIVE'
       WHERE id = ?`,
      [newHash, req.user.id]
    );

    await writeAuditLog(req, req.user.id, req.user.full_name, 'CHANGE_PASSWORD', 'Đổi mật khẩu thành công');
    return sendSuccess(res, null, 'Đổi mật khẩu thành công');
  } catch (err) {
    console.error('[Auth] changePassword error:', err);
    return sendError(res, 500, 'Lỗi máy chủ khi đổi mật khẩu', 'INTERNAL_ERROR');
  }
}

module.exports = { login, logout, getProfile, updateProfile, changePassword };
