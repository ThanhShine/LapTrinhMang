# BÁO CÁO KẾT THÚC MÔN — THÀNH VIÊN 1 (NGUYỄN HỮU THÀNH)
**Đề tài:** Hệ thống Quản lý & Đặt phòng học Đại học Kiến trúc Đà Nẵng (**DAU RMS**)  
**Phạm vi phụ trách:** Nền tảng lõi (`Core`), **Phân hệ 1 (Tài khoản & Thông báo)** và **Phân hệ 5 (Quản trị hệ thống)**  
**Sinh viên thực hiện:** Nguyễn Hữu Thành — MSSV: `2351220108`

---

## 1. Giới thiệu phân hệ (Nhóm chức năng)

Thành viên 1 chịu trách nhiệm xây dựng **kiến trúc nền tảng Multi-Module (Client Android + Backend Node.js/Express + CSDL MySQL 8)** dùng chung cho cả 4 thành viên, đồng thời trực tiếp triển khai hai phân hệ trụ cột về bảo mật và quản trị:

- **Nền tảng dùng chung (`Core` & `Backend Core`):**
  - Thiết lập chuẩn giao tiếp Client–Server qua REST API JSON (`ApiResponse<T>`, `PaginatedData<T>`), xác thực JWT (`Bearer Token`), cơ chế tự động chặn các yêu cầu chưa đổi mật khẩu tạm (`HTTP 403 PASSWORD_CHANGE_REQUIRED`), kiểm soát phân quyền theo vai trò và quyền hạn (RBAC — 9 vai trò, 12 quyền).
  - Thiết kế lược đồ cơ sở dữ liệu MySQL `dau_rms.sql` gồm **20 bảng nghiệp vụ** phục vụ đồng bộ cả 4 thành viên (PH1–PH5).
  - Cấu hình 2 biến thể build trên Android (`mockDebug` chạy dữ liệu giả, `devDebug` kết nối máy chủ thật tại `http://10.0.2.2:3000/api/v1/`).
- **Phân hệ 1 (PH1 — Tài khoản & Thông báo):**
  - Quản lý toàn bộ vòng đời phiên đăng nhập của người dùng (Sinh viên, Giảng viên, Quản lý phòng, Quản trị viên...). Hệ thống áp dụng chính sách **không tự đăng ký công khai**; tài khoản do Quản trị viên cấp và **bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên**.
  - Cung cấp chức năng quản lý hồ sơ cá nhân, đổi mật khẩu, xem và đánh dấu đã đọc thông báo nội bộ, đăng ký FCM Token để nhận thông báo đẩy.
- **Phân hệ 5 (PH5 — Quản trị hệ thống):**
  - Cung cấp công cụ quản trị tập trung cho vai trò `ADMIN`: tạo tài khoản đơn lẻ hoặc import hàng loạt từ CSV (tự sinh mật khẩu tạm), khóa/mở khóa tài khoản, đặt lại mật khẩu, gán ma trận quyền hạn (RBAC) cho 9 vai trò, quản lý cơ cấu cây đơn vị (Khoa/Phòng ban) và tra cứu nhật ký kiểm toán (`Audit Log`) toàn hệ thống.

---

## 2. Chức năng theo phân hệ

### 2.1. Phân hệ 1 — Tài khoản & Thông báo (`:feature:account`)

| Mã CN | Tên chức năng | Quyền / Vai trò | Mô tả chi tiết |
|---|---|---|---|
| `PH1-01` | Đăng nhập hệ thống | Công khai | Đăng nhập bằng email hoặc tên đăng nhập (`username`) và mật khẩu; cấp `access_token` (JWT) và `refresh_token`. |
| `PH1-02` | Bắt buộc đổi mật khẩu lần đầu | Tài khoản `must_change_password = 1` | Chặn mọi API nghiệp vụ bằng `403 PASSWORD_CHANGE_REQUIRED` cho đến khi người dùng đặt mật khẩu mới đạt chuẩn tối thiểu 8 ký tự. |
| `PH1-03` | Đăng xuất | Đã đăng nhập | Xóa `fcm_token` phía Server, xóa JWT trong `EncryptedSharedPreferences`/DataStore trên Client, ghi Audit Log. |
| `PH1-04` | Xem & Cập nhật hồ sơ | Đã đăng nhập | Xem thông tin vai trò, đơn vị, danh sách quyền hạn; cập nhật họ tên, số điện thoại, ảnh đại diện. |
| `PH1-05` | Đổi mật khẩu chủ động | Đã đăng nhập | Xác thực mật khẩu cũ qua `bcryptjs`, băm mật khẩu mới và lưu MySQL. |
| `PH1-06` | Quản lý Thông báo & FCM | Đã đăng nhập | Xem danh sách thông báo phân trang, lọc chưa đọc, đánh dấu đã đọc 1 mục / tất cả, đồng bộ `fcm_token`. |

### 2.2. Phân hệ 5 — Quản trị hệ thống (`:feature:admin`)

| Mã CN | Tên chức năng | Quyền / Vai trò | Mô tả chi tiết |
|---|---|---|---|
| `PH5-01` | Tra cứu danh sách tài khoản | `ADMIN` | Tìm kiếm theo tên/email/username, lọc theo vai trò, đơn vị, trạng thái (`PENDING`, `ACTIVE`, `LOCKED`), có phân trang. |
| `PH5-02` | Cấp tài khoản mới | `ADMIN` | Tạo tài khoản với `status = PENDING`, `must_change_password = 1`, tự sinh mật khẩu tạm trả về cho Quản trị viên. |
| `PH5-03` | Import tài khoản hàng loạt CSV | `ADMIN` | Phân tích chuỗi CSV (`email,full_name,role,department_id`), tạo hàng loạt và trả báo cáo chi tiết từng dòng thành công/thất bại. |
| `PH5-04` | Sửa thông tin / Khóa / Mở khóa | `ADMIN` | Cập nhật họ tên, vai trò, đơn vị; chuyển trạng thái `LOCKED` để chặn đăng nhập ngay lập tức. |
| `PH5-05` | Đặt lại mật khẩu người dùng | `ADMIN` | Sinh mật khẩu tạm mới và bật lại cờ `must_change_password = 1`. |
| `PH5-06` | Quản lý Vai trò & Phân quyền RBAC | `ADMIN` | Xem 9 vai trò và 12 quyền; cập nhật tập quyền của từng vai trò trong Transaction MySQL. |
| `PH5-07` | Quản lý Đơn vị (Khoa / Phòng ban) | `ADMIN` (tạo), Đã đăng nhập (xem) | Hiển thị cơ cấu đơn vị dạng cây cha–con (`children`) và thêm mới đơn vị. |
| `PH5-08` | Tra cứu Nhật ký hoạt động (Audit Log) | Quyền `AUDIT_VIEW` / `ADMIN` | Truy vết mọi thao tác quan trọng (`AUTH_LOGIN`, `ADMIN_CREATE_USER`, `CHANGE_PASSWORD`...) kèm IP và thời gian. |

---

## 3. Mô đun thực hiện

### 3.1. Phía Client (Android — Kotlin, Jetpack Compose, MVVM, Hilt)
- **`:app`**: `DauApplication.kt`, `MainActivity.kt`, `app/build.gradle` (cấu hình flavor `mock` / `dev`), `app/src/dev/AndroidManifest.xml` (bật `usesCleartextTraffic="true"`).
- **`:core:model`**: `User.kt`, `Role.kt` (9 vai trò), `Permission.kt` (12 quyền), `NetworkResult.kt` (`ApiResponse<T>`, `PaginatedData<T>`, `ApiError`).
- **`:core:network`**: `NetworkModule.kt`, `AuthInterceptor.kt` (tự đính kèm `Authorization: Bearer <token>`), `ErrorInterceptor.kt` (bắt `401/403/409`), `TokenManager.kt`, `SessionManager.kt`, `MockDataInterceptor.kt`.
- **`:core:ui`**: `RequirePermission.kt` (ẩn/hiện UI theo quyền RBAC), `DauNavigation.kt`, `GenericCrudScreen.kt`, `DauConfirmDialog.kt`, `DauStates.kt`.
- **`:feature:account`**: `AuthApi.kt`, `NotificationApi.kt`, `AuthDtos.kt`, `NotificationDtos.kt`, `AuthRepository.kt`, `NotificationRepository.kt`, `LoginScreen.kt`, `ForceChangePasswordScreen.kt`, `ProfileScreen.kt`, `NotificationScreen.kt`, `DauFcmService.kt`.
- **`:feature:admin`**: `AdminApi.kt`, `AdminDtos.kt`, `AdminRepository.kt`, `AdminHomeScreen.kt` và các màn hình quản lý Users, Roles, Departments, Audit Logs.

### 3.2. Phía Server (Backend — Node.js 22, Express, MySQL2, JWT, Bcrypt)
- **`backend/src/config/db.js`**: Connection Pool `mysql2/promise` tới CSDL `dau_rms`.
- **`backend/src/middlewares/auth.middleware.js`**: Xác thực JWT (`authenticate`) và ép đổi mật khẩu lần đầu (`enforcePasswordChanged`).
- **`backend/src/middlewares/rbac.middleware.js`**: Middleware `requireRoles(...)` và `requirePermission(...)`.
- **`backend/src/utils/`**: `response.js` (chuẩn JSON `ApiResponse`), `userMapper.js` (map bản ghi MySQL sang `User` DTO + mảng `permissions`), `audit.js` (ghi bảng `audit_logs`).
- **`backend/src/routes/` & `backend/src/controllers/`**:
  - `auth.routes.js` & `auth.controller.js` (5 endpoints PH1 Auth/Profile).
  - `notification.routes.js` & `notification.controller.js` (4 endpoints PH1 Notification).
  - `admin.routes.js` & `admin.controller.js` (11 endpoints PH5 Admin).
  - `app.js`: Tự động mount các route của TV2 (`booking.routes.js`), TV3 (`approval.routes.js`), TV4 (`checkin.routes.js`) để tránh xung đột Git.

### 3.3. Phía Cơ sở dữ liệu (`backend/sql/dau_rms.sql` — MySQL 8)
- **Bảng do TV1 vận hành trực tiếp (7 bảng):** `users`, `roles`, `permissions`, `role_permissions`, `departments`, `notifications`, `audit_logs`.
- **Bảng tạo sẵn cho TV2, TV3, TV4 (13 bảng):** `buildings`, `room_types`, `room_categories`, `rooms`, `room_favorites`, `bookings`, `approval_logs`, `approval_rules`, `room_locks`, `checkins`, `room_issues`, `room_ratings`, `room_equipment`.

---

## 4. Luồng chính xử lý

### 4.1. Luồng 1: Đăng nhập & Bắt buộc đổi mật khẩu lần đầu (PH1)
1. Người dùng nhập tài khoản và mật khẩu trên `LoginScreen` → `LoginViewModel` gọi `AuthRepository.login()`.
2. Retrofit gửi `POST /api/v1/auth/login` đến Express Server.
3. `auth.controller.login` truy vấn bảng `users` theo `email` hoặc `username`, kiểm tra `status != 'LOCKED'`, so khớp mật khẩu qua `bcrypt.compare()`.
4. Server tải mảng quyền từ `role_permissions`, ký `access_token` (JWT), ghi bản ghi `AUTH_LOGIN` vào `audit_logs` và trả JSON về Client.
5. Client lưu token vào `TokenManager`. Nếu `user.must_change_password == true`, ứng dụng điều hướng cưỡng bức sang `ForceChangePasswordScreen`.
6. Nếu người dùng cố gọi bất kỳ API nào khác trước khi đổi mật khẩu, middleware `enforcePasswordChanged` trên Server lập tức từ chối bằng **HTTP 403** (`code: "PASSWORD_CHANGE_REQUIRED"`).
7. Người dùng đổi mật khẩu qua `PUT /api/v1/account/change-password` → Server cập nhật `password_hash`, đặt `must_change_password = 0`, `status = 'ACTIVE'` → người dùng vào màn hình chính bình thường.

### 4.2. Luồng 2: Quản trị viên cấp tài khoản mới & Ghi Audit Log (PH5)
1. Quản trị viên mở màn hình Quản lý người dùng, nhập `email`, `full_name`, `role`, `department_id` và nhấn **Tạo tài khoản**.
2. `AuthInterceptor` tự động gắn header `Authorization: Bearer <admin_jwt>` và gửi `POST /api/v1/admin/users`.
3. Server chạy chuỗi middleware: `authenticate` → `enforcePasswordChanged` → `requireRoles('ADMIN')`.
4. `admin.controller.createUser` kiểm tra trùng email (trả `409 DUPLICATE_EMAIL` nếu trùng), sinh mật khẩu tạm ngẫu nhiên (ví dụ `Dau@A1B2C31`), băm bcrypt, `INSERT INTO users (... status='PENDING', must_change_password=1)`.
5. Server gọi `writeAuditLog()` lưu hành động `ADMIN_CREATE_USER` vào `audit_logs`, trả `HTTP 201` kèm `{ user_id, temporary_password }` để Quản trị viên gửi cho người dùng mới.

---

## 5. Hoạt động trên Client kết nối đến Server, Database

### 5.1. Cấu hình kết nối thực tế (`devDebug`)
- **Android Client (`devDebug`)**: `BuildConfig.USE_MOCK_DATA = false`, `BuildConfig.BASE_URL = "http://10.0.2.2:3000/api/v1/"`.
- **Express Server**: Lắng nghe tại `0.0.0.0:3000`, kết nối MySQL 8 qua `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME=dau_rms`.

### 5.2. Minh họa gói tin JSON Request / Response & SQL thực thi

#### (a) Đăng nhập — `POST /api/v1/auth/login`
- **Request JSON (từ Android Retrofit):**
```json
{
  "email": "admin",
  "password": "Password123@"
}
```
- **SQL thực thi trên MySQL:**
```sql
SELECT id, username, full_name, email, password_hash, status
FROM users
WHERE LOWER(email) = LOWER('admin') OR LOWER(username) = LOWER('admin')
LIMIT 1;
```
- **Response JSON (`HTTP 200 OK`):**
```json
{
  "status": 200,
  "success": true,
  "message": "Đăng nhập thành công",
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIs...",
    "refresh_token": "eyJhbGciOiJIUzI1NiIs...",
    "user": {
      "id": 1,
      "username": "admin",
      "full_name": "Nguyễn Hữu Thành",
      "email": "admin@dau.edu.vn",
      "role": "ADMIN",
      "permissions": ["AUDIT_VIEW", "BOOKING_APPROVE", "BOOKING_CREATE", "..."],
      "department_id": 3,
      "department_name": "Phòng Quản trị Cơ sở Vật chất",
      "status": "ACTIVE",
      "must_change_password": false
    }
  }
}
```

#### (b) Chặn truy cập khi chưa đổi mật khẩu tạm — `GET /api/v1/account/profile`
- **Response JSON (`HTTP 403 Forbidden`):**
```json
{
  "status": 403,
  "success": false,
  "message": "Bạn phải đổi mật khẩu tạm thời ở lần đăng nhập đầu tiên trước khi sử dụng hệ thống.",
  "data": null,
  "code": "PASSWORD_CHANGE_REQUIRED"
}
```

### 5.3. Kịch bản chạy Demo trực tiếp khi báo cáo môn học
1. **Khởi tạo CSDL & Server (Terminal 1):**
   ```bash
   cd backend
   copy .env.example .env   # Điền DB_PASSWORD của MySQL 8
   npm install
   npm run seed             # Tạo 20 bảng + 4 tài khoản mẫu trong MySQL
   npm start                # Server chạy tại cổng 3000
   ```
2. **Chạy kiểm thử End-to-End tự động (Terminal 2):**
   ```bash
   cd backend
   npm run test:e2e
   ```
   *Kết quả xác nhận tự động 8 bước: Health check → Admin Login → Tạo User mới → Kiểm tra `must_change_password = 1` trong MySQL → Bị chặn `403 PASSWORD_CHANGE_REQUIRED` → Đổi mật khẩu → Truy cập Profile `200 OK` → Kiểm tra `audit_logs` & `notifications`.*
3. **Demo trên Android Emulator (`devDebug`):**
   - Chọn Build Variant **`devDebug`** trong Android Studio và chạy ứng dụng.
   - Đăng nhập `admin` / `Password123@` → Mở tab **Quản trị** → Tạo tài khoản sinh viên mới → Nhận mật khẩu tạm.
   - Mở MySQL Workbench chạy `SELECT id, email, status, must_change_password FROM dau_rms.users ORDER BY id DESC LIMIT 5;` để chứng minh bản ghi vừa lưu thật.
   - Đăng xuất, đăng nhập bằng tài khoản vừa tạo → Ứng dụng tự chuyển sang màn hình **Bắt buộc đổi mật khẩu** → Đổi mật khẩu thành công → Kiểm tra lại MySQL thấy `must_change_password = 0`, `status = 'ACTIVE'` và bảng `audit_logs` đã ghi nhận đầy đủ thao tác.
