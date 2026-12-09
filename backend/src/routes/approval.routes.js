const express = require('express');
const router = express.Router();
const approvalController = require('../controllers/approval.controller');
const { authenticate, enforcePasswordChanged } = require('../middlewares/auth.middleware');
const { requireRoles, requirePermission } = require('../middlewares/rbac.middleware');

router.use(authenticate, enforcePasswordChanged);

// 1-9. PH3: Phê duyệt đơn đặt phòng, Điều phối lịch toàn trường, Khóa phòng, Quy tắc duyệt & Nhắc duyệt
router.get('/approvals/pending', requirePermission('BOOKING_APPROVE'), approvalController.getPendingApprovals);
router.post('/approvals/:id/decide', requirePermission('BOOKING_APPROVE'), approvalController.decideApproval);
router.post('/approvals/batch-decide', requirePermission('BOOKING_APPROVE'), approvalController.batchDecide);
router.get('/approvals/campus-schedule', requirePermission('ROOM_VIEW'), approvalController.getCampusSchedule);
router.put('/approvals/schedules/:id/adjust', requirePermission('BOOKING_APPROVE'), approvalController.adjustSchedule);
router.post('/approvals/rooms/:id/lock', requirePermission('ROOM_LOCK'), approvalController.lockRoomSlot);
router.get('/approvals/rules', requirePermission('BOOKING_APPROVE'), approvalController.getApprovalRules);
router.put('/approvals/rules/:id', requirePermission('BOOKING_APPROVE'), approvalController.updateApprovalRule);
router.post('/approvals/remind/:id', requirePermission('BOOKING_APPROVE'), approvalController.sendReminder);

// 10-13. PH5: CRUD Danh mục phòng (Room Categories)
router.get('/admin/room-categories', approvalController.getRoomCategories);
router.post(
  '/admin/room-categories',
  requireRoles('ADMIN', 'ROOM_MANAGER', 'TRAINING_OFFICER'),
  approvalController.createRoomCategory
);
router.put(
  '/admin/room-categories/:id',
  requireRoles('ADMIN', 'ROOM_MANAGER', 'TRAINING_OFFICER'),
  approvalController.updateRoomCategory
);
router.delete(
  '/admin/room-categories/:id',
  requireRoles('ADMIN', 'ROOM_MANAGER', 'TRAINING_OFFICER'),
  approvalController.deleteRoomCategory
);

module.exports = router;
