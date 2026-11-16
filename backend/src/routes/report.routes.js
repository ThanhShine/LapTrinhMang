const express = require('express');
const router = express.Router();
const reportService = require('../modules/reports/report.service');
const { authenticateToken, checkMustChangePassword } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');

router.use(authenticateToken, checkMustChangePassword);

router.get('/stats/usage', async (req, res, next) => {
  try {
    const { building_id, start_date, end_date } = req.query;
    const result = await reportService.getUsageStats({ buildingId: building_id, startDate: start_date, endDate: end_date });
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/stats/issues', async (req, res, next) => {
  try {
    const result = await reportService.getIssueStats();
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/reports/preview', requirePermission('REPORT_EXPORT'), async (req, res, next) => {
  try {
    const result = await reportService.getUsageStats(req.query);
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/reports/export', requirePermission('REPORT_EXPORT'), async (req, res, next) => {
  try {
    const format = (req.query.format || 'pdf').toLowerCase();
    const stats = await reportService.getUsageStats(req.query);

    if (format === 'xlsx' || format === 'excel') {
      await reportService.generateExcelReport(stats, res);
    } else {
      reportService.generatePdfReport(stats, res);
    }
  } catch (error) {
    next(error);
  }
});

router.get('/admin/audit-logs', requirePermission('AUDIT_VIEW'), async (req, res, next) => {
  try {
    const { page, limit, user_id, action, start_time, end_time } = req.query;
    const result = await reportService.getAuditLogs(req.user, {
      page, limit, userId: user_id, action, startTime: start_time, endTime: end_time
    });
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
