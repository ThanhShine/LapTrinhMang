const readline = require('readline');
const bcrypt = require('bcrypt');
const { getConnection } = require('../src/config/db');

function promptMasked(query) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function isValidPassword(password) {
  if (password.length < 8) return false;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigitOrSpecial = /[\d\W]/.test(password);
  return hasLetter && hasDigitOrSpecial;
}

async function ensureUserColumns(connection) {
  try {
    const [cols] = await connection.query('SHOW COLUMNS FROM users');
    const colNames = cols.map(c => c.Field);

    if (!colNames.includes('must_change_password')) {
      await connection.query('ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 1');
    }
    if (!colNames.includes('failed_login_count')) {
      await connection.query('ALTER TABLE users ADD COLUMN failed_login_count INT NOT NULL DEFAULT 0');
    }
    if (!colNames.includes('locked_until')) {
      await connection.query('ALTER TABLE users ADD COLUMN locked_until DATETIME NULL');
    }
  } catch (err) {
    console.error('Warning auto-creating columns:', err.message);
  }
}

async function createAdmin() {
  console.log('=== DAU RMS Admin Account Setup ===');

  const email = await promptMasked('Nhập Email Admin (@dau.edu.vn): ');
  if (!email || !email.includes('@')) {
    console.error('Lỗi: Email không hợp lệ');
    process.exit(1);
  }

  const fullName = await promptMasked('Nhập Họ và Tên Admin: ');
  if (!fullName) {
    console.error('Lỗi: Họ tên không được để trống');
    process.exit(1);
  }

  const password = await promptMasked('Nhập Mật khẩu Admin (ẩn khi gõ): ');
  if (!isValidPassword(password)) {
    console.error('Lỗi: Mật khẩu phải từ 8 ký tự trở lên, chứa chữ cái và số/ký tự đặc biệt.');
    process.exit(1);
  }

  const confirmPassword = await promptMasked('Nhập lại Mật khẩu Admin để xác nhận: ');
  if (password !== confirmPassword) {
    console.error('Lỗi: Mật khẩu xác nhận không khớp.');
    process.exit(1);
  }

  let connection;
  try {
    connection = await getConnection();
    await ensureUserColumns(connection);

    const passwordHash = await bcrypt.hash(password, 10);
    const username = email.split('@')[0];

    const [existing] = await connection.query('SELECT id FROM users WHERE email = ? OR username = ?', [email, username]);

    if (existing.length > 0) {
      await connection.query(
        `UPDATE users SET full_name = ?, password_hash = ?, role_id = 'admin', status = 'active', must_change_password = 0 WHERE email = ?`,
        [fullName, passwordHash, email]
      );
      console.log(`Đã cập nhật tài khoản Admin thành công cho email: ${email}`);
    } else {
      await connection.query(
        `INSERT INTO users (username, full_name, email, password_hash, role_id, status, must_change_password) VALUES (?, ?, ?, ?, 'admin', 'active', 0)`,
        [username, fullName, email, passwordHash]
      );
      console.log(`Đã tạo mới tài khoản Admin thành công cho email: ${email}`);
    }
  } catch (err) {
    console.error('Lỗi tạo tài khoản Admin:', err.message);
    process.exit(1);
  } finally {
    if (connection) connection.release();
    process.exit(0);
  }
}

createAdmin();
