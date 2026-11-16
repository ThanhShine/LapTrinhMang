const { ForbiddenError } = require('../utils/errors');
const { getConnection } = require('../config/db');

function requirePermission(permissionCode, scopeResolver = null) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        throw new ForbiddenError();
      }

      // Admin role has implicit full access
      if (req.user.role_id === 'admin' || req.user.role === 'ADMIN') {
        return next();
      }

      const userPermissions = req.user.permissions || [];
      const hasPerm = userPermissions.some(p => p.toUpperCase() === permissionCode.toUpperCase());

      if (!hasPerm) {
        throw new ForbiddenError(`Bạn không có quyền: ${permissionCode}`);
      }

      // Optional scope check callback
      if (scopeResolver && typeof scopeResolver === 'function') {
        const isScopeAllowed = await scopeResolver(req);
        if (!isScopeAllowed) {
          throw new ForbiddenError('Không nằm trong phạm vi được phân công');
        }
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = {
  requirePermission
};
