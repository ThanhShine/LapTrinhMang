CREATE DATABASE IF NOT EXISTS dau_rms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dau_rms;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT PRIMARY KEY,
  full_name VARCHAR(255) NOT NULL,
  department_name VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS rooms (
  id BIGINT PRIMARY KEY,
  room_code VARCHAR(50) NOT NULL UNIQUE,
  room_name VARCHAR(255) NOT NULL,
  qr_code VARCHAR(255) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS bookings (
  id BIGINT PRIMARY KEY,
  room_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  start_time DATETIME NOT NULL,
  end_time DATETIME NOT NULL,
  status VARCHAR(30) NOT NULL,
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS checkins (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT NOT NULL,
  room_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  check_in_time DATETIME NOT NULL,
  check_out_time DATETIME NULL,
  duration_minutes INT NULL,
  device_info VARCHAR(255),
  note TEXT,
  status VARCHAR(30) NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS room_issues (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  room_id BIGINT NOT NULL,
  equipment_id BIGINT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  severity VARCHAR(20) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  reporter_id BIGINT NOT NULL,
  assigned_to VARCHAR(255),
  assigned_technician_id BIGINT,
  priority VARCHAR(20),
  assigned_at DATETIME,
  resolution_note TEXT,
  resolved_at DATETIME,
  images JSON,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  FOREIGN KEY (reporter_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS room_ratings (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT NOT NULL,
  room_id BIGINT,
  user_id BIGINT NOT NULL,
  cleanliness_score TINYINT NOT NULL,
  equipment_score TINYINT NOT NULL,
  lighting_score TINYINT NOT NULL,
  overall_score TINYINT NOT NULL,
  comment TEXT,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS room_equipment (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  category VARCHAR(100) NOT NULL,
  room_id BIGINT NOT NULL,
  status VARCHAR(20) NOT NULL,
  serial_number VARCHAR(100),
  installed_date DATE,
  FOREIGN KEY (room_id) REFERENCES rooms(id)
);
