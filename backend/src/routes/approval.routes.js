const express = require('express');
const router = express.Router();
const approvalService = require('../modules/approvals/approval.service');
const { authenticateToken, checkMustChangePassword } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');
const { apiWriteLimiter } = require('../middleware/rateLimiter');

router.use(authenticateToken, checkMustChangePassword);

router.get('/approvals/pending', requirePermission('BOOKING_APPROVE'), async (req, res, next) => {
  try {
    const { page, limit, building_id } = req.query;
    const result = await approvalService.getPendingApprovals(req.user, { page, limit, buildingId: building_id });
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/approvals/:id/approve', apiWriteLimiter, requirePermission('BOOKING_APPROVE'), async (req, res, next) => {
  try {
    const result = await approvalService.approveBooking(req.user, req.params.id);
    res.status(200).json({ status: 200, message: result.message, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/approvals/:id/reject', apiWriteLimiter, requirePermission('BOOKING_APPROVE'), async (req, res, next) => {
  try {
    const { reason } = req.body;
    const result = await approvalService.rejectBooking(req.user, req.params.id, reason);
    res.status(200).json({ status: 200, message: result.message, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/approvals/bulk', apiWriteLimiter, requirePermission('BOOKING_APPROVE'), async (req, res, next) => {
  try {
    const { items } = req.body;
    const result = await approvalService.bulkApprove(req.user, items);
    res.status(200).json({ status: 200, message: 'Xử lý lô hoàn tất', data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/rooms/:id/locks', apiWriteLimiter, requirePermission('ROOM_LOCK'), async (req, res, next) => {
  try {
    const { start_time, end_time, reason } = req.body;
    const result = await approvalService.lockRoom(req.user, req.params.id, {
      startTime: start_time, endTime: end_time, reason
    });
    res.status(201).json({ status: 201, message: 'Đã tạo lệnh khóa phòng học', data: result });
  } catch (error) {
    next(error);
  }
});

router.delete('/rooms/:id/locks/:lockId', apiWriteLimiter, requirePermission('ROOM_LOCK'), async (req, res, next) => {
  try {
    const result = await approvalService.unlockRoom(req.user, req.params.id, req.params.lockId);
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
