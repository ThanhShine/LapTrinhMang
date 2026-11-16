const { AppError } = require('../utils/errors');
const { logError } = require('../utils/logger');

function errorHandler(err, req, res, next) {
  logError(`Unhandled Error at ${req.method} ${req.path}`, err);

  if (err instanceof AppError) {
    const response = {
      code: err.code,
      message: err.message
    };
    if (err.details) {
      response.details = err.details;
    }
    return res.status(err.statusCode).json(response);
  }

  // Generic internal server error (never leak stack trace)
  return res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'Lỗi hệ thống máy chủ, vui lòng thử lại sau'
  });
}

module.exports = errorHandler;
