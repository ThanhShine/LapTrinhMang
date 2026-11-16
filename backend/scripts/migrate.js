const fs = require('fs');
const path = require('path');
const { getConnection } = require('../src/config/db');

async function ensureUserColumns(connection) {
  try {
    const [cols] = await connection.query('SHOW COLUMNS FROM users');
    const colNames = cols.map(c => c.Field);

    if (!colNames.includes('must_change_password')) {
      console.log('Adding column must_change_password to users table...');
      await connection.query('ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 1');
    }
    if (!colNames.includes('failed_login_count')) {
      console.log('Adding column failed_login_count to users table...');
      await connection.query('ALTER TABLE users ADD COLUMN failed_login_count INT NOT NULL DEFAULT 0');
    }
    if (!colNames.includes('locked_until')) {
      console.log('Adding column locked_until to users table...');
      await connection.query('ALTER TABLE users ADD COLUMN locked_until DATETIME NULL');
    }
  } catch (err) {
    console.error('Warning checking user columns:', err.message);
  }
}

async function ensureDefaultDepartments(connection) {
  try {
    const [depts] = await connection.query('SELECT COUNT(*) as count FROM departments');
    if (depts[0].count === 0) {
      console.log('Seeding initial default departments...');
      await connection.query(`
        INSERT INTO departments (id, name, parent_id, status) VALUES
        (1, 'Trường ĐH Kiến trúc Đà Nẵng', NULL, 'ACTIVE'),
        (2, 'Phòng Cơ sở vật chất', 1, 'ACTIVE'),
        (3, 'Phòng Đào tạo', 1, 'ACTIVE'),
        (10, 'Khoa Công nghệ thông tin', 1, 'ACTIVE')
        ON DUPLICATE KEY UPDATE name=VALUES(name)
      `);
    }
  } catch (err) {
    console.error('Warning seeding default departments:', err.message);
  }
}

async function runMigrations() {
  console.log('--- DAU RMS Database Migration ---');
  let connection;
  try {
    connection = await getConnection();
    const migrationsDir = path.join(__dirname, '../migrations');
    const files = fs.readdirSync(migrationsDir)
      .filter(f => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      console.log(`Executing migration: ${file}...`);
      const filePath = path.join(migrationsDir, file);
      const sqlContent = fs.readFileSync(filePath, 'utf8');

      const statements = sqlContent
        .split(';')
        .map(s => s.trim())
        .filter(s => s.length > 0);

      for (const statement of statements) {
        try {
          await connection.query(statement);
        } catch (stmtErr) {
          if (stmtErr.code !== 'ER_DUP_FIELDNAME' && stmtErr.code !== 'ER_DUP_KEYNAME') {
            throw stmtErr;
          }
        }
      }
      console.log(`Successfully applied: ${file}`);
    }

    // Ensure user table columns & default departments are present
    await ensureUserColumns(connection);
    await ensureDefaultDepartments(connection);

    console.log('--- All Migrations Completed Successfully! ---');
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exit(1);
  } finally {
    if (connection) connection.release();
    process.exit(0);
  }
}

runMigrations();
