const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notification.controller');
const { authenticate, enforcePasswordChanged } = require('../middlewares/auth.middleware');

router.use(authenticate, enforcePasswordChanged);

router.get('/notifications', notificationController.getNotifications);
router.put('/notifications/read-all', notificationController.markAllAsRead);
router.put('/notifications/:id/read', notificationController.markAsRead);
router.post('/notifications/fcm-token', notificationController.saveFcmToken);

module.exports = router;
