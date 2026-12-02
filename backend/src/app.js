const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { testConnection } = require('./config/db');
const { sendSuccess, sendError } = require('./utils/response');

// TV1 Routes (Core, PH1 Account/Notification, PH5 Admin)
const authRoutes = require('./routes/auth.routes');
const notificationRoutes = require('./routes/notification.routes');
const adminRoutes = require('./routes/admin.routes');

const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check endpoint (kiểm tra trạng thái Server + MySQL)
app.get('/api/v1/health', async (req, res) => {
  try {
    await testConnection();
    return sendSuccess(res, { server: 'UP', database: 'CONNECTED' }, 'DAU RMS Backend hoạt động bình thường');
  } catch (err) {
    return sendError(res, 503, `Không thể kết nối MySQL: ${err.message}`, 'DB_UNAVAILABLE');
  }
});

// Mount TV1 routes
app.use('/api/v1', authRoutes);
app.use('/api/v1', notificationRoutes);
app.use('/api/v1', adminRoutes);

// Điểm mount sạch cho TV2 (booking), TV3 (approval), TV4 (checkin) — tránh conflict Git
const optionalTeamRoutes = [
  { name: 'TV2 Booking', file: './routes/booking.routes.js' },
  { name: 'TV3 Approval', file: './routes/approval.routes.js' },
  { name: 'TV4 CheckIn', file: './routes/checkin.routes.js' }
];

for (const item of optionalTeamRoutes) {
  const fullPath = path.join(__dirname, item.file);
  if (fs.existsSync(fullPath)) {
    app.use('/api/v1', require(fullPath));
    console.log(`[Router] Đã mount ${item.name} (${item.file})`);
  }
}

// 404 handler
app.use((req, res) => {
  return sendError(res, 404, `Không tìm thấy endpoint ${req.method} ${req.originalUrl}`, 'NOT_FOUND');
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[Express] Unhandled error:', err);
  return sendError(res, 500, 'Lỗi nội bộ máy chủ', 'INTERNAL_ERROR');
});

module.exports = app;
