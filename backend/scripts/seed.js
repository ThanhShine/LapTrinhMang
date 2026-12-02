require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function seed() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });

  try {
    const sqlPath = path.join(__dirname, '..', 'sql', 'dau_rms.sql');
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');
    console.log('[Seed] Đang thực thi dau_rms.sql...');
    await conn.query(sqlContent);

    const passwordHash = await bcrypt.hash('Password123@', 10);
    await conn.query(
      `UPDATE dau_rms.users
       SET password_hash = ?
       WHERE username IN ('admin', 'quanly', 'giangvien', '2051220001')`,
      [passwordHash]
    );

    const [tables] = await conn.query('SHOW TABLES FROM dau_rms');
    const [users] = await conn.query(
      'SELECT id, username, email, role_id, status, must_change_password FROM dau_rms.users ORDER BY id'
    );
    console.log(`[Seed] Thành công! Tổng số bảng trong dau_rms: ${tables.length}`);
    console.table(users);
  } finally {
    await conn.end();
  }
}

seed().catch((err) => {
  console.error('[Seed] Lỗi:', err.message);
  process.exit(1);
});
