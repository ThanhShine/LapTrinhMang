# DAU RMS Backend REST API Service

Hệ thống REST API Backend hoàn chỉnh cho ứng dụng **DAU RMS** (Hệ thống quản lý phòng học - Trường Đại học Kiến trúc Đà Nẵng).

---

## 1. Công nghệ & Thư viện (Tech Stack)

- **Node.js**: v20.x
- **Framework**: Express.js 4.x
- **Database**: MySQL 8.x (dùng driver `mysql2/promise` connection pool)
- **Xác thực & Bảo mật**: `jsonwebtoken`, `bcrypt` (cost 10), `helmet`, `express-rate-limit`
- **Kiểm tra dữ liệu**: `zod`
- **File Upload**: `multer`
- **Background Jobs**: `node-cron`
- **Xuất Báo cáo**: `pdfkit` (PDF), `exceljs` (Excel)
- **Testing**: `jest` + `supertest`

---

## 2. Hướng dẫn Cài đặt & Khởi chạy (Setup Guide)

### Bước 1: Tạo Database & User riêng trong MySQL
Đăng nhập vào MySQL Workbench / Terminal bằng user `root` và chạy lệnh SQL:
```sql
CREATE DATABASE IF NOT EXISTS dau_rms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'dau_rms_user'@'localhost' IDENTIFIED BY 'dau_rms_secret_password';
GRANT ALL PRIVILEGES ON dau_rms.* TO 'dau_rms_user'@'localhost';
FLUSH PRIVILEGES;
```

### Bước 2: Cài đặt Dependencies & Cấu hình File `.env`
1. Di chuyển vào thư mục backend:
   ```bash
   cd backend
   ```
2. Cài đặt các thư viện Node.js:
   ```bash
   npm install
   ```
3. Tạo file `.env` từ `.env.example`:
   ```bash
   cp .env.example .env
   ```
4. Đảm bảo cấu hình `JWT_SECRET` trong `.env` có độ dài tối thiểu **32 ký tự**.

### Bước 3: Thức thi Migrations CSDL
Chạy lệnh migration để tự động tạo 27 bảng và dữ liệu cấu hình ban đầu:
```bash
npm run migrate
```

### Bước 4: Tạo Tài khoản Admin Đầu tiên
Chạy CLI tương tác để khởi tạo Admin:
```bash
npm run create-admin
```
*(CLI sẽ hỏi Email, Họ tên và Mật khẩu ẩn khi gõ. Tài khoản Admin tạo ra có `must_change_password = 0`)*

### Bước 5: Khởi chạy Server Backend
```bash
# Chạy ở chế độ Production
npm start

# Hoặc chế độ Development với nodemon
npm run dev
```
Server sẽ khởi chạy tại port 3000 (URL: `http://localhost:3000`).

---

## 3. Chạy Kiểm thử (Automated Tests)

Chạy bộ test tự động bằng Jest + Supertest:
```bash
npm test
```

---

## 4. Tài liệu OpenAPI Spec

Toàn bộ mô tả API RESTful, định dạng Request/Response, Security Schemes và mã lỗi được lưu tại:
👉 **[`docs/openapi.yaml`](docs/openapi.yaml)**

Các ghi chú kiến trúc và đồng bộ hợp đồng lưu tại:
👉 **[`docs/api-backend-notes.md`](docs/api-backend-notes.md)**
