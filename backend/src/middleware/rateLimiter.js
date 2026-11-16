const rateLimit = require('express-rate-limit');

const loginLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // 10 requests per IP per minute
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'TOO_MANY_REQUESTS',
    message: 'Quá nhiều lần thử đăng nhập, vui lòng đợi 1 phút.'
  }
});

const apiWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'TOO_MANY_REQUESTS',
    message: 'Thao tác quá nhanh, vui lòng thử lại sau giây lát.'
  }
});

module.exports = {
  loginLimiter,
  apiWriteLimiter
};
