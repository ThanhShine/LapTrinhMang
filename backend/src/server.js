require('dotenv').config();
const app = require('./app');
const { testConnection } = require('./config/db');

const PORT = Number(process.env.PORT || 3000);

async function start() {
  try {
    await testConnection();
    console.log('[DB] Kết nối MySQL thành công.');
  } catch (err) {
    console.warn('[DB] Cảnh báo: Chưa kết nối được MySQL khi khởi động:', err.message);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] DAU RMS Backend đang lắng nghe tại http://localhost:${PORT}/api/v1`);
    console.log(`[Android Emulator] Dùng địa chỉ: http://10.0.2.2:${PORT}/api/v1/`);
  });
}

start();
