const jwt = require('jsonwebtoken');
const { getConnection } = require('../config/db');
const { UnauthorizedError, PasswordChangeRequiredError } = require('../utils/errors');

const JWT_SECRET = process.env.JWT_SECRET || 'dau_rms_secure_jwt_secret_key_minimum_32_chars_length_123456789';

async function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      throw new UnauthorizedError('Vui lòng đăng nhập để thực hiện thao tác này');
    }

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET || 'dau_rms_secure_jwt_secret_key_minimum_32_chars_length_123456789');
    } catch (err) {
      throw new UnauthorizedError('Token không hợp lệ hoặc đã hết hạn');
    }

    // Check if token jti is revoked
    if (decoded.jti) {
      const conn = await getConnection();
      try {
        const [rows] = await conn.query('SELECT id FROM revoked_tokens WHERE jti = ?', [decoded.jti]);
        if (rows.length > 0) {
          throw new UnauthorizedError('Phiên đăng nhập đã bị hủy');
        }
      } finally {
        conn.release();
      }
    }

    req.user = decoded;
    next();
  } catch (error) {
    next(error);
  }
}

function checkMustChangePassword(req, res, next) {
  if (!req.user) {
    return next(new UnauthorizedError());
  }

  if (req.user.must_change_password === 1 || req.user.must_change_password === true) {
    const path = (req.baseUrl + req.path).toLowerCase();
    const method = req.method;

    // Allowed endpoints when password change is required
    const isAllowed = (
      (method === 'GET' && (path.endsWith('/me') || path.endsWith('/account/profile'))) ||
      (method === 'PUT' && (path.endsWith('/me/password') || path.endsWith('/me/change-password') || path.endsWith('/account/change-password') || path.endsWith('/change-password'))) ||
      (method === 'POST' && (path.endsWith('/auth/logout') || path.endsWith('/logout')))
    );

    if (!isAllowed) {
      return next(new PasswordChangeRequiredError());
    }
  }

  next();
}

module.exports = {
  authenticateToken,
  checkMustChangePassword
};
