const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const issueService = require('../modules/issues/issue.service');
const { authenticateToken, checkMustChangePassword } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');
const { apiWriteLimiter } = require('../middleware/rateLimiter');
const upload = require('../middleware/upload');
const { NotFoundError } = require('../utils/errors');

router.use(authenticateToken, checkMustChangePassword);

router.post('/issues', apiWriteLimiter, async (req, res, next) => {
  try {
    const { room_id, equipment_id, severity, title, description } = req.body;
    const result = await issueService.createIssue(req.user, {
      roomId: room_id, equipmentId: equipment_id, severity, title, description
    });
    res.status(201).json({ status: 201, message: 'Báo cáo sự cố đã được tạo', data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/issues/:id/attachments', apiWriteLimiter, upload.single('attachment'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ code: 'BAD_REQUEST', message: 'Vui lòng chọn tệp ảnh đính kèm' });
    }
    const result = await issueService.addAttachment(req.params.id, req.file.filename, req.file.mimetype);
    res.status(201).json({ status: 201, message: 'Tải ảnh đính kèm thành công', data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/issues/attachments/:filename', async (req, res, next) => {
  try {
    const filePath = path.join(__dirname, '../../uploads', req.params.filename);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundError('Tệp ảnh không tồn tại');
    }
    res.sendFile(filePath);
  } catch (error) {
    next(error);
  }
});

router.get('/issues', async (req, res, next) => {
  try {
    const { page, limit, status, severity, room_id, assigned_to } = req.query;
    // Technicians only see assigned issues
    const assignedFilter = req.user.role_id === 'technician' ? req.user.id : assigned_to;
    const result = await issueService.getIssues({
      page, limit, status, severity, roomId: room_id, assignedTo: assignedFilter
    });
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/issues/:id', async (req, res, next) => {
  try {
    const result = await issueService.getIssueById(req.params.id);
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/issues/:id/assign', apiWriteLimiter, requirePermission('ISSUE_ASSIGN'), async (req, res, next) => {
  try {
    const { technician_id, due_date } = req.body;
    const result = await issueService.assignIssue(req.user, req.params.id, {
      technicianId: technician_id, dueDate: due_date
    });
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

router.post('/issues/:id/accept', apiWriteLimiter, requirePermission('ISSUE_ACCEPT'), async (req, res, next) => {
  try {
    const result = await issueService.acceptIssue(req.user, req.params.id);
    res.status(200).json({ status: 200, message: result.message });
  } catch (error) {
    next(error);
  }
});

router.post('/reviews', apiWriteLimiter, async (req, res, next) => {
  try {
    const { booking_id, rating, comment } = req.body;
    const result = await issueService.createReview(req.user, { bookingId: booking_id, rating, comment });
    res.status(201).json({ status: 201, message: 'Đã gửi đánh giá thành công', data: result });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
