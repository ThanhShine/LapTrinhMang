const { sendError } = require('../utils/response');

function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 401, 'Chưa đăng nhập', 'UNAUTHORIZED');
    }
    if (req.user.role === 'ADMIN' || allowedRoles.includes(req.user.role)) {
      return next();
    }
    return sendError(res, 403, 'Bạn không có vai trò phù hợp để thực hiện thao tác này', 'FORBIDDEN');
  };
}

function requirePermission(permissionCode) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 401, 'Chưa đăng nhập', 'UNAUTHORIZED');
    }
    if (
      req.user.role === 'ADMIN' ||
      (Array.isArray(req.user.permissions) && req.user.permissions.includes(permissionCode))
    ) {
      return next();
    }
    return sendError(
      res,
      403,
      `Bạn thiếu quyền [${permissionCode}] để thực hiện thao tác này`,
      'FORBIDDEN'
    );
  };
}

module.exports = { requireRoles, requirePermission };
