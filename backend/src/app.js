const express = require('express');
const helmet = require('helmet');
const path = require('path');
const errorHandler = require('./middleware/errorHandler');
const { startCronJobs } = require('./jobs/cronJobs');
const { logInfo } = require('./utils/logger');
require('dotenv').config();

const app = express();

// Security headers
app.use(helmet());

// Body Parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health Check Endpoint (No auth required, no sensitive data)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    service: 'DAU RMS Backend API',
    timestamp: new Date().toISOString()
  });
});

// API v1 Routes
const authRoutes = require('./routes/auth.routes');
const adminRoutes = require('./routes/admin.routes');
const roomRoutes = require('./routes/room.routes');
const bookingRoutes = require('./routes/booking.routes');
const approvalRoutes = require('./routes/approval.routes');
const checkinRoutes = require('./routes/checkin.routes');
const issueRoutes = require('./routes/issue.routes');
const reportRoutes = require('./routes/report.routes');

app.use('/api/v1', authRoutes);
app.use('/api/v1', adminRoutes);
app.use('/api/v1', roomRoutes);
app.use('/api/v1', bookingRoutes);
app.use('/api/v1', approvalRoutes);
app.use('/api/v1', checkinRoutes);
app.use('/api/v1', issueRoutes);
app.use('/api/v1', reportRoutes);

// App Error Handler
app.use(errorHandler);

const PORT = process.env.PORT || 3000;

if (process.env.NODE_ENV !== 'test') {
  startCronJobs();
  app.listen(PORT, () => {
    logInfo(`DAU RMS Backend API listening on port ${PORT}`);
  });
}

module.exports = app;
