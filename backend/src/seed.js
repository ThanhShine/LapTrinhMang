require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

async function seed() {
  const database = process.env.DB_NAME || "dau_rms";
  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new Error("DB_NAME chỉ được chứa chữ, số và dấu gạch dưới");
  }

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || ""
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await connection.query(`USE \`${database}\``);

    const schema = fs.readFileSync(path.join(__dirname, "..", "database.sql"), "utf8")
      .replace(/CREATE DATABASE IF NOT EXISTS[^;]+;/i, "")
      .replace(/USE\s+[^;]+;/i, "");
    for (const statement of schema.split(";").map(value => value.trim()).filter(Boolean)) {
      await connection.query(statement);
    }

    await connection.query(
      `INSERT INTO users (id, full_name, department_name)
       VALUES (4, 'Nguyễn Văn Học', 'Khoa Công nghệ thông tin')
       ON DUPLICATE KEY UPDATE full_name = VALUES(full_name),
                               department_name = VALUES(department_name)`
    );
    await connection.query(
      `INSERT INTO rooms (id, room_code, room_name, qr_code)
       VALUES (302, 'P.302', 'Phòng Lý thuyết 302', 'DAU-ROOM-302')
       ON DUPLICATE KEY UPDATE room_code = VALUES(room_code),
                               room_name = VALUES(room_name),
                               qr_code = VALUES(qr_code)`
    );
    await connection.query(
      `INSERT INTO bookings (id, room_id, user_id, start_time, end_time, status)
       VALUES (1, 302, 4, DATE_SUB(NOW(), INTERVAL 5 MINUTE),
               DATE_ADD(NOW(), INTERVAL 55 MINUTE), 'APPROVED')
       ON DUPLICATE KEY UPDATE room_id = VALUES(room_id),
                               user_id = VALUES(user_id),
                               start_time = VALUES(start_time),
                               end_time = VALUES(end_time),
                               status = VALUES(status)`
    );
    await connection.query(
      `INSERT INTO room_equipment
       (code, name, category, room_id, status, serial_number, installed_date)
       VALUES ('EQ-PRJ-302', 'Máy chiếu demo', 'Máy chiếu', 302, 'ACTIVE',
               'DEMO-302', CURRENT_DATE)
       ON DUPLICATE KEY UPDATE name = VALUES(name), room_id = VALUES(room_id),
                               status = VALUES(status)`
    );

    console.log(`Database '${database}' is ready with demo booking 1 and QR DAU-ROOM-302.`);
  } finally {
    await connection.end();
  }
}

seed().catch(error => {
  console.error("Database seed failed:", error.message);
  process.exitCode = 1;
});
