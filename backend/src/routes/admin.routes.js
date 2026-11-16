const express = require('express');
const router = express.Router();
const adminService = require('../modules/admin/admin.service');
const { authenticateToken, checkMustChangePassword } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');
const { apiWriteLimiter } = require('../middleware/rateLimiter');

// All Admin routes require authentication + checkMustChangePassword + Admin role or permission
router.use(authenticateToken, checkMustChangePassword);

// User Admin Management
router.get('/admin/users', requirePermission('AUDIT_VIEW'), async (req, res, next) => {
  try {
    const { page, limit, search, role, department_id, status } = req.query;
    const result = await adminService.getUsers({
      page, limit, search, role, departmentId: department_id, status
    });
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/users', apiWriteLimiter, async (req, res, next) => {
  try {
    const { email, full_name, role, department_id, username } = req.body;
    const result = await adminService.createUser(req.user, {
      email, fullName: full_name, roleId: role || 'STUDENT', departmentId: department_id, username
    });
    res.status(201).json({
      status: 201,
      message: 'Tạo tài khoản thành công',
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/users/import-csv', apiWriteLimiter, async (req, res, next) => {
  try {
    const { csv_content } = req.body;
    const result = await adminService.importUsersCsv(req.user, csv_content);
    res.status(200).json({
      status: 200,
      message: 'Nhập danh sách từ CSV hoàn tất',
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.put('/admin/users/:id', apiWriteLimiter, async (req, res, next) => {
  try {
    const { full_name, role, department_id } = req.body;
    const result = await adminService.updateUser(req.user, req.params.id, {
      fullName: full_name, roleId: role, departmentId: department_id
    });
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/users/:id/lock', apiWriteLimiter, async (req, res, next) => {
  try {
    const result = await adminService.lockUser(req.user, req.params.id);
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/users/:id/unlock', apiWriteLimiter, async (req, res, next) => {
  try {
    const result = await adminService.unlockUser(req.params.id);
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/users/:id/reset-password', apiWriteLimiter, async (req, res, next) => {
  try {
    const result = await adminService.resetUserPassword(req.params.id);
    res.status(200).json({
      status: 200,
      message: 'Đặt lại mật khẩu thành công',
      data: result
    });
  } catch (error) {
    next(error);
  }
});

// Roles Management
router.get('/admin/roles', async (req, res, next) => {
  try {
    const result = await adminService.getRoles();
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

// Category Management: Departments
router.get('/admin/departments', async (req, res, next) => {
  try {
    const result = await adminService.getDepartments();
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/departments', apiWriteLimiter, async (req, res, next) => {
  try {
    const { name, parent_id } = req.body;
    const result = await adminService.createDepartment({ name, parentId: parent_id });
    res.status(201).json({ status: 201, message: 'Thêm đơn vị thành công', data: result });
  } catch (error) {
    next(error);
  }
});

router.put('/admin/departments/:id', apiWriteLimiter, async (req, res, next) => {
  try {
    const { name, parent_id, status } = req.body;
    const result = await adminService.updateDepartment(req.params.id, { name, parentId: parent_id, status });
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

router.delete('/admin/departments/:id', apiWriteLimiter, async (req, res, next) => {
  try {
    const result = await adminService.deleteDepartment(req.params.id);
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
