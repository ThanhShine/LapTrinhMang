-- =============================================================================
-- DAU RMS (Da Nang Architecture University - Room Management System)
-- MySQL 8.0+ Schema & Seed Data (Phục vụ đầy đủ 4 thành viên: PH1 -> PH5)
-- =============================================================================

CREATE DATABASE IF NOT EXISTS dau_rms
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE dau_rms;

SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------------------
-- 1. PHÂN HỆ 1 & 5: ĐƠN VỊ, VAI TRÒ, QUYỀN, NGƯỜI DÙNG, THÔNG BÁO, NHẬT KÝ
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS departments (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    parent_id BIGINT NULL,
    status ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_departments_parent FOREIGN KEY (parent_id) REFERENCES departments(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS roles (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS permissions (
    code VARCHAR(60) PRIMARY KEY,
    description VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id VARCHAR(50) NOT NULL,
    permission_code VARCHAR(60) NOT NULL,
    PRIMARY KEY (role_id, permission_code),
    CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_perm FOREIGN KEY (permission_code) REFERENCES permissions(code) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    phone VARCHAR(30) NULL,
    password_hash VARCHAR(255) NOT NULL,
    role_id VARCHAR(50) NOT NULL DEFAULT 'STUDENT',
    department_id BIGINT NULL,
    avatar_url VARCHAR(500) NULL,
    fcm_token VARCHAR(500) NULL,
    status ENUM('PENDING', 'ACTIVE', 'LOCKED') NOT NULL DEFAULT 'ACTIVE',
    must_change_password TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id),
    CONSTRAINT fk_users_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    target_screen VARCHAR(100) NULL,
    target_id VARCHAR(100) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_notif_user_read (user_id, is_read),
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NULL,
    user_name VARCHAR(150) NOT NULL,
    action VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    ip_address VARCHAR(64) NOT NULL DEFAULT '127.0.0.1',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_action_time (action, created_at),
    CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 2. PHÂN HỆ 2: TÒA NHÀ, LOẠI PHÒNG, DANH MỤC PHÒNG, PHÒNG HỌC, ĐẶT PHÒNG
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS buildings (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    address VARCHAR(255) NULL,
    total_floors INT NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS room_types (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS room_categories (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(255) NULL,
    requires_approval TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rooms (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    room_code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    building_id BIGINT NOT NULL,
    room_type_id BIGINT NOT NULL,
    category_id BIGINT NULL,
    floor INT NOT NULL DEFAULT 1,
    capacity INT NOT NULL DEFAULT 30,
    qr_code VARCHAR(150) NOT NULL UNIQUE,
    status ENUM('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'LOCKED') NOT NULL DEFAULT 'AVAILABLE',
    description TEXT NULL,
    image_url VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_rooms_building FOREIGN KEY (building_id) REFERENCES buildings(id),
    CONSTRAINT fk_rooms_type FOREIGN KEY (room_type_id) REFERENCES room_types(id),
    CONSTRAINT fk_rooms_cat FOREIGN KEY (category_id) REFERENCES room_categories(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS room_favorites (
    user_id BIGINT NOT NULL,
    room_id BIGINT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, room_id),
    CONSTRAINT fk_fav_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_fav_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bookings (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    booking_code VARCHAR(50) NOT NULL UNIQUE,
    room_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    title VARCHAR(200) NOT NULL,
    purpose TEXT NULL,
    attendee_count INT NOT NULL DEFAULT 1,
    start_time DATETIME NOT NULL,
    end_time DATETIME NOT NULL,
    status ENUM('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW') NOT NULL DEFAULT 'PENDING',
    reject_reason VARCHAR(500) NULL,
    cancel_reason VARCHAR(500) NULL,
    is_recurring TINYINT(1) NOT NULL DEFAULT 0,
    recurring_rule VARCHAR(100) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_bookings_room_time (room_id, start_time, end_time, status),
    INDEX idx_bookings_user (user_id, status),
    CONSTRAINT fk_bookings_room FOREIGN KEY (room_id) REFERENCES rooms(id),
    CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 3. PHÂN HỆ 3: PHÊ DUYỆT, QUY TẮC TỰ ĐỘNG DUYỆT, KHÓA KHUNG GIỜ PHÒNG
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS approval_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    booking_id BIGINT NOT NULL,
    approver_id BIGINT NOT NULL,
    action ENUM('APPROVE', 'REJECT', 'ADJUST') NOT NULL,
    reason VARCHAR(500) NULL,
    note VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_applog_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    CONSTRAINT fk_applog_user FOREIGN KEY (approver_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS approval_rules (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    role_id VARCHAR(50) NULL,
    room_type_id BIGINT NULL,
    auto_approve TINYINT(1) NOT NULL DEFAULT 0,
    max_duration_minutes INT NOT NULL DEFAULT 180,
    advance_days_limit INT NOT NULL DEFAULT 14,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_rule_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE SET NULL,
    CONSTRAINT fk_rule_roomtype FOREIGN KEY (room_type_id) REFERENCES room_types(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS room_locks (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    room_id BIGINT NOT NULL,
    locked_by BIGINT NOT NULL,
    start_time DATETIME NOT NULL,
    end_time DATETIME NOT NULL,
    reason VARCHAR(300) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_lock_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
    CONSTRAINT fk_lock_user FOREIGN KEY (locked_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 4. PHÂN HỆ 4: CHECK-IN QR, SỰ CỐ PHÒNG, ĐÁNH GIÁ, THIẾT BỊ PHÒNG
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS checkins (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    booking_id BIGINT NOT NULL UNIQUE,
    user_id BIGINT NOT NULL,
    room_id BIGINT NOT NULL,
    qr_code_scanned VARCHAR(150) NOT NULL,
    check_in_time DATETIME NOT NULL,
    check_out_time DATETIME NULL,
    duration_minutes INT NULL,
    checkout_note VARCHAR(500) NULL,
    status ENUM('CHECKED_IN', 'CHECKED_OUT', 'LATE_CHECKOUT') NOT NULL DEFAULT 'CHECKED_IN',
    CONSTRAINT fk_checkin_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    CONSTRAINT fk_checkin_user FOREIGN KEY (user_id) REFERENCES users(id),
    CONSTRAINT fk_checkin_room FOREIGN KEY (room_id) REFERENCES rooms(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS room_issues (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    room_id BIGINT NOT NULL,
    reporter_id BIGINT NOT NULL,
    assigned_to BIGINT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    severity ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'MEDIUM',
    status ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    images_json JSON NULL,
    resolution_note TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME NULL,
    CONSTRAINT fk_issue_room FOREIGN KEY (room_id) REFERENCES rooms(id),
    CONSTRAINT fk_issue_reporter FOREIGN KEY (reporter_id) REFERENCES users(id),
    CONSTRAINT fk_issue_assignee FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS room_ratings (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    booking_id BIGINT NOT NULL,
    room_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    rating TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rating_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    CONSTRAINT fk_rating_room FOREIGN KEY (room_id) REFERENCES rooms(id),
    CONSTRAINT fk_rating_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS room_equipment (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    room_id BIGINT NOT NULL,
    equipment_code VARCHAR(60) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(100) NULL,
    quantity INT NOT NULL DEFAULT 1,
    status ENUM('WORKING', 'BROKEN', 'MAINTENANCE') NOT NULL DEFAULT 'WORKING',
    note VARCHAR(300) NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_equip_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;

-- =============================================================================
-- SEED DATA MẪU CHO CẢ 4 THÀNH VIÊN
-- =============================================================================

INSERT IGNORE INTO departments (id, name, parent_id, status) VALUES
(1, 'Ban Giám hiệu', NULL, 'ACTIVE'),
(2, 'Phòng Đào tạo', 1, 'ACTIVE'),
(3, 'Phòng Quản trị Cơ sở Vật chất', 1, 'ACTIVE'),
(4, 'Khoa Công nghệ Thông tin', 1, 'ACTIVE'),
(5, 'Khoa Kiến trúc', 1, 'ACTIVE'),
(6, 'Khoa Xây dựng', 1, 'ACTIVE');

INSERT IGNORE INTO roles (id, name, description) VALUES
('ADMIN', 'Quản trị hệ thống', 'Toàn quyền quản trị hệ thống DAU RMS'),
('ROOM_MANAGER', 'Quản lý phòng', 'Quản lý phòng học, khóa phòng và sự cố'),
('TRAINING_OFFICER', 'Cán bộ Phòng Đào tạo', 'Điều phối lịch học và phê duyệt đặt phòng'),
('LECTURER', 'Giảng viên', 'Đặt phòng giảng dạy, check-in và báo sự cố'),
('STUDENT', 'Sinh viên', 'Tra cứu, đặt phòng học nhóm, check-in và báo sự cố'),
('DEAN', 'Trưởng khoa', 'Phê duyệt đơn cấp khoa và xem báo cáo'),
('APPROVER', 'Người phê duyệt', 'Phê duyệt đơn đặt phòng và đề xuất phòng thay thế'),
('TECHNICIAN', 'Kỹ thuật viên', 'Tiếp nhận và xử lý sự cố thiết bị phòng học'),
('EXAM_OFFICE', 'Cán bộ Khảo thí', 'Đặt phòng thi và quản lý lịch khảo thí');

INSERT IGNORE INTO permissions (code, description) VALUES
('ROOM_VIEW', 'Xem danh sách và thông tin phòng học'),
('BOOKING_CREATE', 'Tạo đơn đặt phòng'),
('BOOKING_EDIT_OWN', 'Sửa đơn đặt phòng của chính mình'),
('BOOKING_CANCEL_OWN', 'Hủy đơn đặt phòng của chính mình'),
('BOOKING_APPROVE', 'Phê duyệt / Từ chối đơn đặt phòng'),
('BOOKING_PROPOSE', 'Đề xuất phòng thay thế'),
('ROOM_LOCK', 'Khóa / Mở khóa phòng học'),
('ISSUE_ASSIGN', 'Phân công xử lý sự cố'),
('ISSUE_UPDATE', 'Cập nhật trạng thái sự cố'),
('ISSUE_ACCEPT', 'Nghiệm thu sự cố'),
('REPORT_EXPORT', 'Xuất báo cáo thống kê'),
('AUDIT_VIEW', 'Xem lịch sử thao tác hệ thống');

-- Gán quyền mặc định khớp Permission.kt
INSERT IGNORE INTO role_permissions (role_id, permission_code) VALUES
('ADMIN', 'ROOM_VIEW'), ('ADMIN', 'BOOKING_CREATE'), ('ADMIN', 'BOOKING_EDIT_OWN'),
('ADMIN', 'BOOKING_CANCEL_OWN'), ('ADMIN', 'BOOKING_APPROVE'), ('ADMIN', 'BOOKING_PROPOSE'),
('ADMIN', 'ROOM_LOCK'), ('ADMIN', 'ISSUE_ASSIGN'), ('ADMIN', 'ISSUE_UPDATE'),
('ADMIN', 'ISSUE_ACCEPT'), ('ADMIN', 'REPORT_EXPORT'), ('ADMIN', 'AUDIT_VIEW'),
('ROOM_MANAGER', 'ROOM_VIEW'), ('ROOM_MANAGER', 'ROOM_LOCK'), ('ROOM_MANAGER', 'ISSUE_ASSIGN'),
('ROOM_MANAGER', 'ISSUE_UPDATE'), ('ROOM_MANAGER', 'ISSUE_ACCEPT'), ('ROOM_MANAGER', 'REPORT_EXPORT'),
('ROOM_MANAGER', 'BOOKING_APPROVE'),
('TRAINING_OFFICER', 'ROOM_VIEW'), ('TRAINING_OFFICER', 'BOOKING_CREATE'),
('TRAINING_OFFICER', 'BOOKING_EDIT_OWN'), ('TRAINING_OFFICER', 'BOOKING_CANCEL_OWN'),
('TRAINING_OFFICER', 'BOOKING_APPROVE'), ('TRAINING_OFFICER', 'BOOKING_PROPOSE'),
('LECTURER', 'ROOM_VIEW'), ('LECTURER', 'BOOKING_CREATE'), ('LECTURER', 'BOOKING_EDIT_OWN'), ('LECTURER', 'BOOKING_CANCEL_OWN'),
('STUDENT', 'ROOM_VIEW'), ('STUDENT', 'BOOKING_CREATE'), ('STUDENT', 'BOOKING_EDIT_OWN'), ('STUDENT', 'BOOKING_CANCEL_OWN'),
('DEAN', 'ROOM_VIEW'), ('DEAN', 'BOOKING_APPROVE'), ('DEAN', 'REPORT_EXPORT'),
('APPROVER', 'ROOM_VIEW'), ('APPROVER', 'BOOKING_APPROVE'), ('APPROVER', 'BOOKING_PROPOSE'),
('TECHNICIAN', 'ROOM_VIEW'), ('TECHNICIAN', 'ISSUE_UPDATE'),
('EXAM_OFFICE', 'ROOM_VIEW'), ('EXAM_OFFICE', 'BOOKING_CREATE'), ('EXAM_OFFICE', 'BOOKING_EDIT_OWN'), ('EXAM_OFFICE', 'BOOKING_CANCEL_OWN');

-- 4 tài khoản mẫu (mật khẩu mặc định sẽ được đồng bộ bcrypt "Password123@" qua npm run seed)
-- Hash bcrypt chuẩn 10 rounds của "Password123@":
INSERT IGNORE INTO users (id, username, full_name, email, phone, password_hash, role_id, department_id, status, must_change_password) VALUES
(1, 'admin', 'Nguyễn Hữu Thành', 'admin@dau.edu.vn', '0905000001', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1K6E4jX3p9P5F1sH6g8K0mJ4qO2S', 'ADMIN', 3, 'ACTIVE', 0),
(2, 'quanly', 'Nguyễn Dương Phong', 'quanly@dau.edu.vn', '0905000002', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1K6E4jX3p9P5F1sH6g8K0mJ4qO2S', 'ROOM_MANAGER', 2, 'ACTIVE', 0),
(3, 'giangvien', 'Trương Thị Lan Trinh', 'giangvien@dau.edu.vn', '0905000003', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1K6E4jX3p9P5F1sH6g8K0mJ4qO2S', 'LECTURER', 4, 'ACTIVE', 0),
(4, '2051220001', 'Nguyễn Hoàng Gia Bảo', '2051220001@dau.edu.vn', '0905000004', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1K6E4jX3p9P5F1sH6g8K0mJ4qO2S', 'STUDENT', 4, 'ACTIVE', 0);

INSERT IGNORE INTO buildings (id, code, name, address, total_floors) VALUES
(1, 'A', 'Tòa nhà A - Khu Giảng đường chính', '566 Núi Thành, Hải Châu, Đà Nẵng', 7),
(2, 'B', 'Tòa nhà B - Khu Thực hành & Lab', '566 Núi Thành, Hải Châu, Đà Nẵng', 5),
(3, 'C', 'Tòa nhà C - Hội trường & Studio', '566 Núi Thành, Hải Châu, Đà Nẵng', 4);

INSERT IGNORE INTO room_types (id, code, name, description) VALUES
(1, 'THEORY', 'Phòng học lý thuyết', 'Trang bị máy chiếu, loa, bảng trắng'),
(2, 'COMPUTER_LAB', 'Phòng máy tính', '40-50 máy tính cấu hình cao, mạng LAN'),
(3, 'STUDIO', 'Phòng đồ án Kiến trúc', 'Bàn vẽ khổ lớn, đèn chuyên dụng'),
(4, 'AUDITORIUM', 'Hội trường', 'Sức chứa > 150 người, âm thanh ánh sáng');

INSERT IGNORE INTO room_categories (id, code, name, description, requires_approval) VALUES
(1, 'GENERAL', 'Phòng dùng chung', 'Phòng lý thuyết tiêu chuẩn', 0),
(2, 'SPECIALIZED', 'Phòng chuyên dụng', 'Lab CNTT, Studio đồ án', 1),
(3, 'EVENT', 'Phòng sự kiện', 'Hội trường tổ chức hội thảo', 1);

INSERT IGNORE INTO rooms (id, room_code, name, building_id, room_type_id, category_id, floor, capacity, qr_code, status, description) VALUES
(1, 'A301', 'Phòng lý thuyết A301', 1, 1, 1, 3, 60, 'DAU-QR-A301', 'AVAILABLE', 'Máy chiếu Epson, 2 điều hòa, micro không dây'),
(2, 'A302', 'Phòng lý thuyết A302', 1, 1, 1, 3, 50, 'DAU-QR-A302', 'AVAILABLE', 'Máy chiếu, bảng tương tác thông minh'),
(3, 'B201', 'Phòng Lab Lập trình mạng B201', 2, 2, 2, 2, 45, 'DAU-QR-B201', 'AVAILABLE', '45 PC Core i7, Switch Cisco, màn hình lớn'),
(4, 'B202', 'Phòng Lab AI & Data B202', 2, 2, 2, 2, 40, 'DAU-QR-B202', 'AVAILABLE', '40 PC GPU RTX, mạng tốc độ cao'),
(5, 'C101', 'Hội trường C101', 3, 4, 3, 1, 200, 'DAU-QR-C101', 'AVAILABLE', 'Âm thanh hội trường, màn hình LED 4K');

INSERT IGNORE INTO approval_rules (id, name, role_id, room_type_id, auto_approve, max_duration_minutes, advance_days_limit, is_active) VALUES
(1, 'Tự động duyệt Giảng viên đặt phòng lý thuyết', 'LECTURER', 1, 1, 240, 30, 1),
(2, 'Sinh viên đặt phòng Lab cần phê duyệt', 'STUDENT', 2, 0, 180, 7, 1),
(3, 'Hội trường bắt buộc phê duyệt cấp quản lý', NULL, 4, 0, 360, 30, 1);

INSERT IGNORE INTO room_equipment (id, room_id, equipment_code, name, category, quantity, status, note) VALUES
(1, 1, 'EQ-A301-01', 'Máy chiếu Epson EB-X51', 'Trình chiếu', 1, 'WORKING', 'Hoạt động ổn định'),
(2, 3, 'EQ-B201-01', 'Bộ Switch Cisco 24-Port', 'Thiết bị mạng', 2, 'WORKING', 'Dành cho thực hành Lập trình mạng'),
(3, 5, 'EQ-C101-01', 'Hệ thống Micro không dây Shure', 'Âm thanh', 4, 'WORKING', 'Đủ pin sạc');

INSERT IGNORE INTO notifications (id, user_id, title, message, is_read, target_screen, target_id) VALUES
(1, 1, 'Chào mừng đến với DAU RMS', 'Hệ thống quản lý phòng học Đại học Kiến trúc Đà Nẵng đã kết nối MySQL thành công.', 0, 'admin', NULL),
(2, 4, 'Hướng dẫn đặt phòng', 'Bạn có thể tra cứu phòng trống và đặt phòng học nhóm ngay trên ứng dụng.', 0, 'booking', NULL);

INSERT IGNORE INTO audit_logs (id, user_id, user_name, action, description, ip_address) VALUES
(1, 1, 'Nguyễn Hữu Thành', 'SYSTEM_INIT', 'Khởi tạo hệ thống CSDL DAU RMS với 20 bảng nghiệp vụ', '127.0.0.1');

-- Dữ liệu đặt phòng & khóa khung giờ mẫu (phục vụ kiểm thử & demo PH2/PH3/PH4)
INSERT IGNORE INTO bookings (id, booking_code, room_id, user_id, title, purpose, attendee_count, start_time, end_time, status) VALUES
(1, 'BK-2026-001', 1, 4, 'Học bù môn Lập trình mạng', 'Học bù môn Lập trình mạng', 45, '2026-11-20 08:00:00', '2026-11-20 11:30:00', 'PENDING'),
(2, 'BK-2026-002', 3, 3, 'Thi kết thúc học phần An toàn thông tin', 'Thi kết thúc học phần An toàn thông tin', 40, '2026-11-20 13:30:00', '2026-11-20 16:45:00', 'PENDING'),
(3, 'BK-2026-003', 5, 3, 'Tọa đàm Sinh viên khởi nghiệp ĐH Kiến Trúc', 'Tọa đàm Sinh viên khởi nghiệp ĐH Kiến Trúc', 150, '2026-11-22 14:00:00', '2026-11-22 17:30:00', 'PENDING'),
(4, 'BK-2026-090', 2, 3, 'Giảng dạy Kiến trúc máy tính', 'Giảng dạy Kiến trúc máy tính', 40, '2026-11-20 07:30:00', '2026-11-20 11:00:00', 'APPROVED'),
(5, 'BK-2026-088', 4, 4, 'Sinh hoạt Câu lạc bộ Lập trình', 'Sinh hoạt Câu lạc bộ Lập trình', 35, '2026-11-20 14:00:00', '2026-11-20 17:00:00', 'APPROVED');

INSERT IGNORE INTO room_locks (id, room_id, locked_by, start_time, end_time, reason) VALUES
(1, 2, 2, '2026-11-20 11:30:00', '2026-11-20 13:00:00', 'Bảo trì hệ thống điện tổng tòa nhà A');
