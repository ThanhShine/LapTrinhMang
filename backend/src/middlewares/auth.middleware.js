const jwt = require('jsonwebtoken');
const { sendError } = require('../utils/response');
const { getUserByIdWithPermissions } = require('../utils/userMapper');

const JWT_SECRET = process.env.JWT_SECRET || 'dau_rms_super_secret_jwt_key_2026';

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return sendError(res, 401, 'Thiếu token xác thực (Bearer Token)', 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, JWT_SECRET);

    const user = await getUserByIdWithPermissions(decoded.sub);
    if (!user) {
      return sendError(res, 401, 'Tài khoản không tồn tại hoặc đã bị xóa', 'UNAUTHORIZED');
    }
    if (user.status === 'LOCKED') {
      return sendError(res, 403, 'Tài khoản đã bị khóa, vui lòng liên hệ Quản trị viên', 'ACCOUNT_LOCKED');
    }

    req.user = user;
    next();
  } catch (err) {
    return sendError(res, 401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn', 'TOKEN_EXPIRED');
  }
}

function enforcePasswordChanged(req, res, next) {
  if (req.user && req.user.must_change_password) {
    return sendError(
      res,
      403,
      'Bạn phải đổi mật khẩu tạm thời ở lần đăng nhập đầu tiên trước khi sử dụng hệ thống.',
      'PASSWORD_CHANGE_REQUIRED'
    );
  }
  return next();
}

module.exports = { authenticate, enforcePasswordChanged, JWT_SECRET };
