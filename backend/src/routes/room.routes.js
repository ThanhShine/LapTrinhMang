const express = require('express');
const router = express.Router();
const roomService = require('../modules/rooms/room.service');
const { authenticateToken, checkMustChangePassword } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');

router.use(authenticateToken, checkMustChangePassword);

router.get('/rooms', requirePermission('ROOM_VIEW'), async (req, res, next) => {
  try {
    const { page, limit, search, building_id, floor_id, room_type_id, status } = req.query;
    const result = await roomService.getRooms({
      page, limit, search, buildingId: building_id, floorId: floor_id, roomTypeId: room_type_id, status
    });
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/rooms/available', requirePermission('ROOM_VIEW'), async (req, res, next) => {
  try {
    const { start_time, end_time, capacity, building_id, room_type_id } = req.query;
    if (!start_time || !end_time) {
      return res.status(400).json({ code: 'BAD_REQUEST', message: 'Vui lòng cung cấp start_time và end_time' });
    }
    const result = await roomService.getAvailableRooms({
      startTime: start_time, endTime: end_time, capacity, buildingId: building_id, roomTypeId: room_type_id
    });
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/rooms/:id', requirePermission('ROOM_VIEW'), async (req, res, next) => {
  try {
    const result = await roomService.getRoomById(req.params.id);
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/rooms/:id/schedule', requirePermission('ROOM_VIEW'), async (req, res, next) => {
  try {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const result = await roomService.getRoomSchedule(req.params.id, date);
    res.status(200).json({ status: 200, data: result });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
