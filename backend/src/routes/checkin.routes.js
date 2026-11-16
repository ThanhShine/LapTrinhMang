const express = require('express');
const router = express.Router();
const checkInService = require('../modules/checkins/checkin.service');
const { authenticateToken, checkMustChangePassword } = require('../middleware/auth');
const { apiWriteLimiter } = require('../middleware/rateLimiter');

router.use(authenticateToken, checkMustChangePassword);

router.post('/checkins/scan', apiWriteLimiter, async (req, res, next) => {
  try {
    const { booking_id, qr_code } = req.body;
    const result = await checkInService.scanCheckIn(req.user, { bookingId: booking_id, qrCode: qr_code });
    res.status(200).json({ status: 200, message: result.message, data: result.checkin });
  } catch (error) {
    next(error);
  }
});

router.post('/checkins/:bookingId/checkout', apiWriteLimiter, async (req, res, next) => {
  try {
    const result = await checkInService.checkOut(req.user, req.params.bookingId);
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
