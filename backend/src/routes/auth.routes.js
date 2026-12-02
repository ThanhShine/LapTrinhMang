const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { authenticate, enforcePasswordChanged } = require('../middlewares/auth.middleware');

// Auth endpoints
router.post('/auth/login', authController.login);
router.post('/auth/logout', authenticate, authController.logout);

// Account endpoints
router.put('/account/change-password', authenticate, authController.changePassword);
router.get('/account/profile', authenticate, enforcePasswordChanged, authController.getProfile);
router.put('/account/profile', authenticate, enforcePasswordChanged, authController.updateProfile);

module.exports = router;
