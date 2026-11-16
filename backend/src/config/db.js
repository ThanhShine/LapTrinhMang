const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'dau_rms_user',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'dau_rms',
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  timezone: '+07:00',
  dateStrings: true
});

// Helper to set time_zone on connection checkout
async function getConnection() {
  const connection = await pool.getConnection();
  await connection.query("SET time_zone = '+07:00'");
  return connection;
}

// Transaction wrapper helper
async function withTransaction(callback) {
  const connection = await getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  pool,
  getConnection,
  withTransaction
};
