require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/db');

async function createAdmin() {
  const email = process.env.ADMIN_EMAIL || 'admin@dau.edu.vn';
  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'Password123@';
  const fullName = process.env.ADMIN_NAME || 'Nguyễn Hữu Thành';

  const hash = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO users (username, full_name, email, password_hash, role_id, department_id, status, must_change_password)
     VALUES (?, ?, ?, ?, 'ADMIN', 3, 'ACTIVE', 0)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role_id = 'ADMIN', status = 'ACTIVE', must_change_password = 0`,
    [username, fullName, email, hash]
  );

  console.log(`[create-admin] Tài khoản ADMIN sẵn sàng: ${username} / ${email} (mật khẩu: ${password})`);
  await pool.end();
}

createAdmin().catch((err) => {
  console.error('[create-admin] Lỗi:', err.message);
  process.exit(1);
});
