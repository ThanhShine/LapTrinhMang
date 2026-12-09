const express = require('express');
const router = express.Router();
const adminController = require('../controllers/admin.controller');
const { authenticate, enforcePasswordChanged } = require('../middlewares/auth.middleware');
const { requireRoles, requirePermission } = require('../middlewares/rbac.middleware');

router.use(authenticate, enforcePasswordChanged);

// Quản lý người dùng (Chỉ ADMIN)
router.get('/admin/users', requireRoles('ADMIN'), adminController.getUsers);
router.post('/admin/users', requireRoles('ADMIN'), adminController.createUser);
router.post('/admin/users/import-csv', requireRoles('ADMIN'), adminController.importUsersCsv);
router.put('/admin/users/:id', requireRoles('ADMIN'), adminController.updateUser);
router.put('/admin/users/:id/status', requireRoles('ADMIN'), adminController.updateUserStatus);
router.post('/admin/users/:id/reset-password', requireRoles('ADMIN'), adminController.resetUserPassword);

// Quản lý vai trò & phân quyền RBAC
router.get('/admin/roles', requireRoles('ADMIN'), adminController.getRoles);
router.put('/admin/roles/:roleId/permissions', requireRoles('ADMIN'), adminController.updateRolePermissions);

// Quản lý đơn vị (Khoa / Phòng ban)
router.get('/admin/departments', adminController.getDepartments);
router.post('/admin/departments', requireRoles('ADMIN'), adminController.createDepartment);

// Nhật ký hoạt động (Audit Log)
router.get('/admin/audit-logs', requirePermission('AUDIT_VIEW'), adminController.getAuditLogs);

module.exports = router;
