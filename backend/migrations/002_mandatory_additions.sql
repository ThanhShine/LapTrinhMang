-- Mandatory Additions Migration for DAU RMS

-- 1. Revoked Tokens Table
CREATE TABLE IF NOT EXISTS revoked_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  jti VARCHAR(64) UNIQUE NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Device Tokens Table (FCM)
CREATE TABLE IF NOT EXISTS device_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  fcm_token VARCHAR(255) UNIQUE NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Notification Outbox Table
CREATE TABLE IF NOT EXISTS notification_outbox (
  id INT AUTO_INCREMENT PRIMARY KEY,
  notification_id INT NULL,
  channel VARCHAR(50) NOT NULL,
  payload JSON NOT NULL,
  status ENUM('queued', 'sent', 'failed') NOT NULL DEFAULT 'queued',
  retry_count INT NOT NULL DEFAULT 0,
  next_try_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. App Settings Table
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(50) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  description VARCHAR(255) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Insert default app settings
INSERT INTO app_settings (setting_key, setting_value, description) VALUES
('CHECKIN_OPEN_BEFORE_MIN', '15', 'Cửa sổ mở cho phép check-in trước giờ bắt đầu (phút)'),
('CHECKIN_OPEN_AFTER_MIN', '30', 'Cửa sổ cho phép check-in trễ sau giờ bắt đầu (phút)'),
('CHECKOUT_GRACE_MIN', '15', 'Thời gian gia hạn tự động check-out sau khi hết giờ đặt (phút)'),
('JOB_INTERVAL_MIN', '2', 'Tần suất chạy các background cron job (phút)'),
('APPROVAL_DEADLINE_HOURS', '48', 'Thời hạn tối đa để người duyệt xử lý đơn đặt phòng (giờ)'),
('BOOKING_ADVANCE_DAYS', '30', 'Số ngày tối đa được đặt trước'),
('MAX_BOOKING_HOURS', '4', 'Thời lượng tối đa cho một lần đặt phòng (giờ)')
ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value);

-- Insert default departments
INSERT INTO departments (id, name, parent_id, status) VALUES
(1, 'Trường ĐH Kiến trúc Đà Nẵng', NULL, 'ACTIVE'),
(2, 'Phòng Cơ sở vật chất', 1, 'ACTIVE'),
(3, 'Phòng Đào tạo', 1, 'ACTIVE'),
(10, 'Khoa Công nghệ thông tin', 1, 'ACTIVE')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- Insert 9 standard roles
INSERT INTO roles (id, role_name, description) VALUES
('admin', 'Quản trị hệ thống', 'Quản trị viên có toàn quyền trên hệ thống'),
('room_manager', 'Quản lý phòng', 'Quản lý thông tin phòng, khóa phòng, phân công sự cố'),
('training_officer', 'Cán bộ Phòng Đào tạo', 'Có quyền đặt phòng và phê duyệt đơn đặt phòng'),
('lecturer', 'Giảng viên', 'Giảng viên đặt phòng học'),
('student', 'Sinh viên', 'Sinh viên đăng ký sử dụng phòng học'),
('dean', 'Trưởng khoa', 'Trưởng khoa phê duyệt đơn đặt phòng'),
('approver', 'Người phê duyệt', 'Cán bộ phê duyệt đơn đặt phòng'),
('technician', 'Kỹ thuật viên', 'Kỹ thuật viên xử lý và nghiệm thu sự cố'),
('exam_office', 'Phòng khảo thí', 'Cán bộ Khảo thí đặt phòng thi')
ON DUPLICATE KEY UPDATE role_name=VALUES(role_name);

-- Insert permissions
INSERT INTO permissions (code, name, description) VALUES
('ROOM_VIEW', 'Xem phòng', 'Xem danh sách và lịch phòng'),
('BOOKING_CREATE', 'Tạo đơn đặt phòng', 'Tạo đơn đặt phòng mới'),
('BOOKING_EDIT_OWN', 'Sửa đơn của mình', 'Sửa đơn đặt phòng do mình tạo'),
('BOOKING_CANCEL_OWN', 'Hủy đơn của mình', 'Hủy đơn đặt phòng do mình tạo'),
('BOOKING_APPROVE', 'Phê duyệt đơn', 'Phê duyệt hoặc từ chối đơn đặt phòng'),
('BOOKING_PROPOSE', 'Đề xuất phòng', 'Đề xuất phòng thay thế khi bị bận'),
('ROOM_LOCK', 'Khóa phòng', 'Khóa hoặc mở khóa phòng học'),
('ISSUE_ASSIGN', 'Phân công sự cố', 'Phân công kỹ thuật viên xử lý sự cố'),
('ISSUE_UPDATE', 'Cập nhật sự cố', 'Cập nhật tiến độ xử lý sự cố'),
('ISSUE_ACCEPT', 'Nghiệm thu sự cố', 'Nghiệm thu hoàn thành sự cố'),
('REPORT_EXPORT', 'Xuất báo cáo', 'Xuất báo cáo thống kê'),
('AUDIT_VIEW', 'Xem Audit Log', 'Xem nhật ký hệ thống')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- Assign default permissions to roles
INSERT INTO role_permissions (role_id, permission_id)
SELECT 'admin', id FROM permissions
ON DUPLICATE KEY UPDATE role_id=role_id;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'room_manager', id FROM permissions WHERE code IN ('ROOM_VIEW', 'ROOM_LOCK', 'ISSUE_ASSIGN', 'ISSUE_UPDATE', 'ISSUE_ACCEPT', 'REPORT_EXPORT')
ON DUPLICATE KEY UPDATE role_id=role_id;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'training_officer', id FROM permissions WHERE code IN ('ROOM_VIEW', 'BOOKING_CREATE', 'BOOKING_EDIT_OWN', 'BOOKING_CANCEL_OWN', 'BOOKING_APPROVE', 'BOOKING_PROPOSE')
ON DUPLICATE KEY UPDATE role_id=role_id;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'lecturer', id FROM permissions WHERE code IN ('ROOM_VIEW', 'BOOKING_CREATE', 'BOOKING_EDIT_OWN', 'BOOKING_CANCEL_OWN')
ON DUPLICATE KEY UPDATE role_id=role_id;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'student', id FROM permissions WHERE code IN ('ROOM_VIEW', 'BOOKING_CREATE', 'BOOKING_EDIT_OWN', 'BOOKING_CANCEL_OWN')
ON DUPLICATE KEY UPDATE role_id=role_id;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'dean', id FROM permissions WHERE code IN ('ROOM_VIEW', 'BOOKING_APPROVE', 'REPORT_EXPORT')
ON DUPLICATE KEY UPDATE role_id=role_id;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'approver', id FROM permissions WHERE code IN ('ROOM_VIEW', 'BOOKING_APPROVE', 'BOOKING_PROPOSE')
ON DUPLICATE KEY UPDATE role_id=role_id;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'technician', id FROM permissions WHERE code IN ('ROOM_VIEW', 'ISSUE_UPDATE')
ON DUPLICATE KEY UPDATE role_id=role_id;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'exam_office', id FROM permissions WHERE code IN ('ROOM_VIEW', 'BOOKING_CREATE', 'BOOKING_EDIT_OWN', 'BOOKING_CANCEL_OWN')
ON DUPLICATE KEY UPDATE role_id=role_id;
