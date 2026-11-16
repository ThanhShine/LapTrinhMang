function sanitizeData(data) {
  if (!data || typeof data !== 'object') return data;
  const sanitized = { ...data };
  const sensitiveKeys = ['password', 'oldPassword', 'newPassword', 'token', 'accessToken', 'refreshToken', 'otpCode', 'fcm_token'];

  for (const key of Object.keys(sanitized)) {
    if (sensitiveKeys.some(k => key.toLowerCase().includes(k.toLowerCase()))) {
      sanitized[key] = '***REDACTED***';
    } else if (typeof sanitized[key] === 'object') {
      sanitized[key] = sanitizeData(sanitized[key]);
    }
  }
  return sanitized;
}

function logInfo(message, meta = null) {
  if (process.env.NODE_ENV !== 'test') {
    const time = new Date().toISOString();
    console.log(`[${time}] [INFO] ${message}`, meta ? sanitizeData(meta) : '');
  }
}

function logError(message, error = null) {
  if (process.env.NODE_ENV !== 'test') {
    const time = new Date().toISOString();
    console.error(`[${time}] [ERROR] ${message}`, error ? (error.message || error) : '');
  }
}

module.exports = {
  logInfo,
  logError,
  sanitizeData
};
