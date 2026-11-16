const express = require('express');
const router = express.Router();
const authService = require('../modules/auth/auth.service');
const notificationService = require('../modules/notifications/notification.service');
const { authenticateToken, checkMustChangePassword } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimiter');
const validateRequest = require('../middleware/validate');
const { loginSchema, changePasswordSchema, updateProfileSchema, registerDeviceSchema } = require('../modules/auth/auth.schemas');

// Login
router.post('/auth/login', loginLimiter, validateRequest(loginSchema), async (req, res, next) => {
  try {
    const result = await authService.login(req.body.email, req.body.password);
    res.status(200).json({
      status: 200,
      message: 'Đăng nhập thành công',
      data: result
    });
  } catch (error) {
    next(error);
  }
});

// Logout
router.post('/auth/logout', authenticateToken, async (req, res, next) => {
  try {
    await authService.logout(req.user.jti, req.user.exp);
    res.status(200).json({
      status: 200,
      message: 'Đăng xuất thành công'
    });
  } catch (error) {
    next(error);
  }
});

// Profile endpoints (with checkMustChangePassword)
router.get('/me', authenticateToken, checkMustChangePassword, async (req, res, next) => {
  try {
    const profile = await authService.getProfile(req.user.id);
    res.status(200).json({
      status: 200,
      data: profile
    });
  } catch (error) {
    next(error);
  }
});

router.put('/me', authenticateToken, checkMustChangePassword, validateRequest(updateProfileSchema), async (req, res, next) => {
  try {
    const updated = await authService.updateProfile(req.user.id, req.body);
    res.status(200).json({
      status: 200,
      message: 'Cập nhật hồ sơ thành công',
      data: updated
    });
  } catch (error) {
    next(error);
  }
});

router.put('/me/password', authenticateToken, checkMustChangePassword, validateRequest(changePasswordSchema), async (req, res, next) => {
  try {
    const result = await authService.changePassword(req.user.id, req.body.oldPassword, req.body.newPassword);
    res.status(200).json({
      status: 200,
      message: result.message
    });
  } catch (error) {
    next(error);
  }
});

// Also support alias /account/change-password
router.put('/account/change-password', authenticateToken, checkMustChangePassword, validateRequest(changePasswordSchema), async (req, res, next) => {
  try {
    const result = await authService.changePassword(req.user.id, req.body.oldPassword, req.body.newPassword);
    res.status(200).json({
      status: 200,
      message: result.message
    });
  } catch (error) {
    next(error);
  }
});

// Notifications Endpoints
router.get('/notifications', authenticateToken, checkMustChangePassword, async (req, res, next) => {
  try {
    const isRead = req.query.is_read !== undefined ? (req.query.is_read === 'true') : undefined;
    const page = parseInt(req.query.page || '1', 10);
    const limit = parseInt(req.query.limit || '20', 10);

    const result = await notificationService.getNotifications(req.user.id, isRead, page, limit);
    res.status(200).json({
      status: 200,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.put('/notifications/:id/read', authenticateToken, checkMustChangePassword, async (req, res, next) => {
  try {
    const result = await notificationService.markAsRead(req.user.id, req.params.id);
    res.status(200).json({
      status: 200,
      message: result.message
    });
  } catch (error) {
    next(error);
  }
});

router.put('/notifications/read-all', authenticateToken, checkMustChangePassword, async (req, res, next) => {
  try {
    const result = await notificationService.markAllAsRead(req.user.id);
    res.status(200).json({
      status: 200,
      message: result.message
    });
  } catch (error) {
    next(error);
  }
});

router.post('/devices', authenticateToken, checkMustChangePassword, validateRequest(registerDeviceSchema), async (req, res, next) => {
  try {
    const result = await notificationService.registerDeviceToken(req.user.id, req.body.fcmToken);
    res.status(200).json({
      status: 200,
      message: result.message
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/devices/:token', authenticateToken, checkMustChangePassword, async (req, res, next) => {
  try {
    const result = await notificationService.unregisterDeviceToken(req.user.id, req.params.token);
    res.status(200).json({
      status: 200,
      message: result.message
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
