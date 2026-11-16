const express = require('express');
const router = express.Router();
const bookingService = require('../modules/bookings/booking.service');
const { authenticateToken, checkMustChangePassword } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');
const { apiWriteLimiter } = require('../middleware/rateLimiter');

router.use(authenticateToken, checkMustChangePassword);

router.post('/bookings', apiWriteLimiter, requirePermission('BOOKING_CREATE'), async (req, res, next) => {
  try {
    const { room_id, title, purpose, start_time, end_time } = req.body;
    const result = await bookingService.createBooking(req.user, {
      roomId: room_id, title, purpose, startTime: start_time, endTime: end_time
    });
    res.status(201).json({ status: 201, message: 'Tạo đơn đặt phòng thành công', data: result });
  } catch (error) {
    next(error);
  }
});

router.put('/bookings/:id', apiWriteLimiter, requirePermission('BOOKING_EDIT_OWN'), async (req, res, next) => {
  try {
    const { title, purpose, start_time, end_time, version } = req.body;
    const result = await bookingService.updateBooking(req.user, req.params.id, {
      title, purpose, startTime: start_time, endTime: end_time, version
    });
    res.status(200).json({ status: 200, message: result.message, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/bookings/:id/cancel', apiWriteLimiter, requirePermission('BOOKING_CANCEL_OWN'), async (req, res, next) => {
  try {
    const { reason } = req.body;
    const result = await bookingService.cancelBooking(req.user, req.params.id, reason);
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

router.delete('/bookings/:id', apiWriteLimiter, requirePermission('BOOKING_CANCEL_OWN'), async (req, res, next) => {
  try {
    const { reason } = req.body;
    const result = await bookingService.cancelBooking(req.user, req.params.id, reason);
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

router.get('/bookings/mine', async (req, res, next) => {
  try {
    const { status, page, limit } = req.query;
    const result = await bookingService.getMyBookings(req.user.id, { status, page, limit });
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/bookings/:id', async (req, res, next) => {
  try {
    const result = await bookingService.getBookingById(req.params.id);
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
