const express = require('express');
const router = express.Router();
const bookingController = require('../controllers/booking.controller');
const { authenticate, enforcePasswordChanged } = require('../middlewares/auth.middleware');
const { requireRoles, requirePermission } = require('../middlewares/rbac.middleware');

router.use(authenticate, enforcePasswordChanged);

// PH2: Tra cứu phòng học, tìm phòng trống, xem lịch & đánh dấu yêu thích
router.get('/rooms', requirePermission('ROOM_VIEW'), bookingController.getRooms);
router.post('/rooms/search-available', requirePermission('ROOM_VIEW'), bookingController.searchAvailableRooms);
router.get('/rooms/:id', requirePermission('ROOM_VIEW'), bookingController.getRoomDetail);
router.get('/rooms/:id/schedule', requirePermission('ROOM_VIEW'), bookingController.getRoomSchedule);
router.post('/rooms/:id/favorite', requirePermission('ROOM_VIEW'), bookingController.toggleFavorite);

// PH2: Đặt phòng & quản lý đơn đặt phòng của tôi
router.post('/bookings', requirePermission('BOOKING_CREATE'), bookingController.createBooking);
router.get('/bookings/my-bookings', bookingController.getMyBookings);
router.put('/bookings/:id', requirePermission('BOOKING_EDIT_OWN'), bookingController.updateBooking);
router.post('/bookings/:id/cancel', requirePermission('BOOKING_CANCEL_OWN'), bookingController.cancelBooking);

// PH5: Quản trị danh mục Tòa nhà & Loại phòng
router.get('/buildings', bookingController.getBuildings);
router.post('/buildings', requireRoles('ADMIN', 'ROOM_MANAGER', 'TRAINING_OFFICER'), bookingController.createBuilding);
router.delete('/buildings/:id', requireRoles('ADMIN', 'ROOM_MANAGER', 'TRAINING_OFFICER'), bookingController.deleteBuilding);

router.get('/room-types', bookingController.getRoomTypes);
router.post('/room-types', requireRoles('ADMIN', 'ROOM_MANAGER', 'TRAINING_OFFICER'), bookingController.createRoomType);
router.delete('/room-types/:id', requireRoles('ADMIN', 'ROOM_MANAGER', 'TRAINING_OFFICER'), bookingController.deleteRoomType);

module.exports = router;
