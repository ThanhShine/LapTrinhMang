# BÁO CÁO KẾT THÚC MÔN — THÀNH VIÊN 2 (TRƯƠNG THỊ LAN TRINH)
**Đề tài:** Hệ thống Quản lý & Đặt phòng học Đại học Kiến trúc Đà Nẵng (**DAU RMS**)  
**Phạm vi phụ trách:** **Phân hệ 2 (Tra cứu phòng, Đặt phòng & Lịch phòng)** và **Quản trị Tòa nhà / Loại phòng (PH5)**  
**Sinh viên thực hiện:** Trương Thị Lan Trinh

---

## 1. Giới thiệu phân hệ (PH2: Tra cứu & Đặt phòng)

Thành viên 2 phụ trách xây dựng **Phân hệ 2 (PH2 — Tra cứu & Đặt phòng học)** kết hợp phần **Quản trị danh mục Tòa nhà, Tầng & Loại phòng (PH5)** xuyên suốt 3 tầng của hệ thống DAU RMS: Ứng dụng Android (`:feature:booking`), RESTful API Backend (`Node.js / Express`), và Cơ sở dữ liệu giao dịch MySQL 8 (`dau_rms`).

- **Mục tiêu nghiệp vụ:**
  - Cho phép **Sinh viên (`STUDENT`)**, **Giảng viên (`LECTURER`)**, **Cán bộ Đào tạo (`TRAINING_OFFICER`)**, **Cán bộ Khảo thí (`EXAM_OFFICE`)** và **Quản trị viên (`ADMIN`)** tra cứu nhanh phòng học theo tòa nhà, loại phòng, sức chứa, tiện ích và tìm phòng trống theo khung giờ thực tế.
  - Chuẩn hóa quy trình đặt phòng trực tuyến: kiểm tra trùng lịch và khung giờ tạm khóa ngay trong **MySQL Transaction**, tự động áp dụng quy tắc duyệt (`approval_rules`) để chuyển trạng thái `APPROVED` (ví dụ Giảng viên đặt phòng lý thuyết trong giới hạn thời lượng) hoặc `PENDING` (chờ Ban quản lý phê duyệt), đồng thời ghi nhận lịch sử và thông báo người dùng.
  - Hỗ trợ đầy đủ vòng đời đơn đặt phòng cá nhân: xem đơn theo trạng thái, chỉnh sửa đơn khi còn `PENDING`, hủy đơn có lý do, đặt phòng lặp lại (`is_recurring`, `recurring_rule`), lưu danh sách phòng yêu thích (`room_favorites`), xem lịch phòng theo ngày và chia sẻ thông tin đơn.
- **Chuyển đổi Mock → Backend thật (`devDebug`):**
  - Sửa lỗi trùng lặp prefix `api/v1/` trong `BookingApi.kt` (chuyển `@GET("api/v1/rooms")` $\rightarrow$ `@GET("rooms")`, đồng bộ cho toàn bộ 15 endpoint vì `BuildConfig.BASE_URL` đã kết thúc bằng `/api/v1/`).
  - Chuẩn hóa `BookingRepositoryImpl.kt`: chỉ sử dụng `BookingMockDataSource` khi `BuildConfig.USE_MOCK_DATA == true` (`mockDebug`). Khi chạy `devDebug` (`USE_MOCK_DATA == false`), gọi trực tiếp `BookingApi` qua Retrofit/OkHttp và trả `NetworkResult.Error` kèm mã lỗi thật (400/401/403/404/409/503) — **không âm thầm fallback về dữ liệu mock**.

---

## 2. Chức năng theo phân hệ

Giao diện màn hình chính `BookingScreen.kt` tổ chức thành **5 Tab nghiệp vụ** kết hợp các Dialog tương tác (`RoomDetailDialog`, `CreateBookingDialog`, `EditBookingDialog`, `ShareBookingDialog`, `DauConfirmDialog`), kết nối đầy đủ 15 RESTful API:

| STT | Tab / Nhóm chức năng | Mã CN | Tên chức năng & Mô tả chi tiết | Endpoint Backend |
|---|---|---|---|---|
| 1 | **Phòng học** (`ROOMS`) | `PH2-01` | Tra cứu danh sách phòng học: tìm theo từ khóa (mã phòng, tên, tiện ích), lọc theo tòa nhà, loại phòng, sức chứa tối thiểu, phân trang `PaginatedData`. | `GET /api/v1/rooms` |
| 1 | **Phòng học** (`ROOMS`) | `PH2-02` | Xem chi tiết phòng học: sức chứa, vị trí tòa/tầng, trạng thái và danh sách thiết bị đang hoạt động (`room_equipment`). | `GET /api/v1/rooms/:id` |
| 2 | **Tìm phòng trống & Đặt phòng** | `PH2-03` | Tìm phòng trống theo khung giờ `[start_time, end_time]`: loại bỏ phòng đang bảo trì/khóa, phòng có lịch `APPROVED`/`CHECKED_IN` hoặc nằm trong `room_locks`. | `POST /api/v1/rooms/search-available` |
| 2 | **Tìm phòng trống & Đặt phòng** | `PH2-04` | Tạo yêu cầu đặt phòng (đơn lẻ hoặc định kỳ `is_recurring`): chạy Transaction kiểm tra sức chứa, xung đột lịch (`409 BOOKING_CONFLICT`), áp dụng `approval_rules` (`PENDING`/`APPROVED`), ghi thông báo. | `POST /api/v1/bookings` |
| 3 | **Đơn của tôi** (`MY_BOOKINGS`) | `PH2-05` | Xem danh sách đơn đặt phòng của bản thân, lọc theo trạng thái (`ALL`, `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`). | `GET /api/v1/bookings/my-bookings` |
| 3 | **Đơn của tôi** (`MY_BOOKINGS`) | `PH2-06` | Chỉnh sửa đơn đặt phòng khi còn trạng thái `PENDING` (cập nhật giờ, mục đích, số lượng người; kiểm tra lại trùng lịch). | `PUT /api/v1/bookings/:id` |
| 3 | **Đơn của tôi** (`MY_BOOKINGS`) | `PH2-07` | Hủy đơn đặt phòng của chính mình kèm lý do hủy, cập nhật trạng thái `CANCELLED` và thông báo xác nhận. | `POST /api/v1/bookings/:id/cancel` |
| 3 | **Đơn của tôi** (`MY_BOOKINGS`) | `PH2-08` | Chia sẻ nhanh thông tin đặt phòng (mã đơn, phòng, khung giờ, mục đích) qua Clipboard (`ShareBookingDialog`). | Xử lý trên Client |
| 4 | **Yêu thích** (`FAVORITES`) | `PH2-09` | Đánh dấu / bỏ đánh dấu phòng học yêu thích lưu bền vững theo `user_id` trong bảng `room_favorites`. | `POST /api/v1/rooms/:id/favorite` |
| 4 | **Lịch phòng** (`SCHEDULE`) | `PH2-10` | Xem lịch sử dụng chi tiết của một phòng học theo ngày (`YYYY-MM-DD`). | `GET /api/v1/rooms/:id/schedule` |
| 5 | **Quản trị Tòa nhà / Loại phòng** (`MANAGEMENT` — PH5) | `PH5-01`..`04` | Xem danh sách, thêm mới và xóa Tòa nhà & Tầng; xem danh sách, thêm mới và xóa Loại phòng (yêu cầu vai trò `ADMIN` / `ROOM_MANAGER` / `TRAINING_OFFICER`, chặn xóa `409` nếu đang có phòng trực thuộc). | `GET/POST /api/v1/buildings`, `DELETE /api/v1/buildings/:id`, `GET/POST /api/v1/room-types`, `DELETE /api/v1/room-types/:id` |

---

## 3. Mô đun thực hiện

### 3.1. Phía Client (Android — `:feature:booking`)
- **Tầng Data (`feature/booking/src/main/java/.../data/`):**
  - `BookingApi.kt`: Interface Retrofit khai báo 15 endpoint tương ứng `rooms/*`, `bookings/*`, `buildings/*`, `room-types/*` (đã loại bỏ tiền tố `api/v1/` trùng lặp).
  - `BookingDtos.kt`: Các Request/Response DTO ánh xạ JSON snake_case (`CreateBookingRequest`, `UpdateBookingRequest`, `CancelBookingRequest`, `SearchAvailableRoomsRequest`, `ToggleFavoriteResponse`, `CreateBuildingRequest`, `CreateRoomTypeRequest`).
  - `BookingMockDataSource.kt`: Nguồn dữ liệu giả lập phục vụ variant `mockDebug` (hỗ trợ cả `searchAvailableRooms`).
  - `BookingRepository.kt` & `BookingRepositoryImpl.kt`: Rẽ nhánh theo `BuildConfig.USE_MOCK_DATA`; ở `devDebug`, gọi `bookingApi`, đọc `response.errorBody()` vào `ServerErrorBody` để giữ nguyên `statusCode`, `code` (như `BOOKING_CONFLICT`) và `errors` trả về `NetworkResult.Error`.
- **Tầng DI & UI (`di/`, `ui/`, `BookingScreen.kt`):**
  - `BookingModule.kt`: Hilt module cung cấp `BookingApi` và bind `BookingRepositoryImpl`.
  - `BookingViewModel.kt`: Quản lý `BookingUiState` qua `StateFlow`, xử lý 5 tab, bộ lọc phòng trống theo giờ, tạo/sửa/hủy đơn, quản trị danh mục và hiển thị thông báo lỗi/thành công chính xác từ Server.
  - `BookingScreen.kt` & `ui/components/`: `RoomCard`, `RoomDetailDialog`, `BookingCard`, `CreateBookingDialog`, `EditBookingDialog`, `ShareBookingDialog`.
- **Kiểm thử (`src/test/`):**
  - `BookingViewModelTest.kt`: Kiểm thử đơn vị bao gồm tải dữ liệu ban đầu, chuyển tab, toggle yêu thích, tìm kiếm phòng, tìm phòng trống loại trừ khung giờ trùng, tạo đơn thành công, xử lý lỗi trùng lịch 409 và hủy đơn.

### 3.2. Phía Server (Node.js / Express — `backend/`)
- **`backend/src/routes/booking.routes.js`**: Khai báo 15 route PH2 & PH5, gắn middleware `authenticate`, `enforcePasswordChanged`, `requirePermission(...)` (`ROOM_VIEW`, `BOOKING_CREATE`, `BOOKING_EDIT_OWN`, `BOOKING_CANCEL_OWN`) và `requireRoles(...)` cho CRUD tòa nhà/loại phòng; được `backend/src/app.js` mount tại prefix `/api/v1`.
- **`backend/src/controllers/booking.controller.js`**: Xử lý truy vấn lọc/phân trang, chuẩn hóa múi giờ `+07:00` (`toIsoVn`, `toMySqlDateTime`), truy vấn thiết bị phòng, thực thi Transaction kiểm tra trùng lịch (`checkRoomConflict`), áp dụng `approval_rules`, sinh mã đơn `BK-YYYY-NNNN`, ghi `notifications`, `approval_logs` và `audit_logs`.
- **`backend/scripts/test-e2e-tv2.js`**: Bộ kiểm thử tự động End-to-End cho cả 15 endpoint PH2 & PH5 kết nối trực tiếp MySQL thật.

### 3.3. Phía Cơ sở dữ liệu (MySQL 8 — `backend/sql/dau_rms.sql`)
- **`rooms`**: Lưu thông tin phòng học (`room_code`, `name`, `building_id`, `room_type_id`, `floor`, `capacity`, `qr_code`, `status`, `description`, `image_url`).
- **`bookings`**: Lưu yêu cầu đặt phòng (`booking_code`, `room_id`, `user_id`, `title`, `purpose`, `attendee_count`, `start_time`, `end_time`, `status`, `reject_reason`, `cancel_reason`, `is_recurring`, `recurring_rule`), có index `idx_bookings_room_time (room_id, start_time, end_time, status)` tối ưu truy vấn trùng lịch.
- **`buildings`**: Danh mục tòa nhà & số tầng (`code`, `name`, `address`, `total_floors`).
- **`room_types`**: Danh mục loại phòng học (`code`, `name`, `description`).
- **`room_favorites`**: Bảng khóa chính kép `(user_id, room_id)` lưu phòng yêu thích của từng người dùng.
- **Các bảng liên kết nghiệp vụ:** `room_equipment`, `room_locks`, `approval_rules`, `approval_logs`, `notifications`, `audit_logs`.

---

## 4. Luồng chính xử lý

Luồng xử lý xuyên suốt từ khi người dùng tìm phòng trống đến khi tạo hoặc hủy đơn đặt phòng:

1. **Tìm phòng trống theo khung giờ (`POST /api/v1/rooms/search-available`):**
   - Người dùng chọn ngày và khung giờ `[start_time, end_time]` trên tab **Phòng học** (hoặc lọc theo tòa nhà, loại phòng, sức chứa) $\rightarrow$ `BookingViewModel.searchAvailableRooms` gửi request kèm JWT token.
   - `booking.controller.searchAvailableRooms` truy vấn bảng `rooms` với điều kiện `status = 'AVAILABLE'` và loại bỏ các phòng có bản ghi giao thời gian trong `bookings` (`APPROVED`, `CHECKED_IN`) hoặc `room_locks`.
   - Danh sách phòng khả dụng trả về hiển thị trên UI để người dùng bấm **Đặt ngay**.
2. **Kiểm tra trùng lịch & Tạo đơn đặt phòng (`POST /api/v1/bookings`):**
   - Người dùng điền mục đích, số người tham gia, tùy chọn đặt lặp lại trên `CreateBookingDialog` và gửi yêu cầu.
   - Server mở **MySQL Transaction**, khóa dòng phòng bằng `SELECT ... FROM rooms WHERE id = ? FOR UPDATE` để chống race condition khi nhiều người đặt cùng lúc.
   - Kiểm tra lần lượt: phòng tồn tại & `AVAILABLE` $\rightarrow$ `attendee_count <= capacity` $\rightarrow$ không trùng `room_locks` $\rightarrow$ không trùng các đơn `APPROVED`/`CHECKED_IN` khác (`409 BOOKING_CONFLICT` nếu trùng).
   - Đối chiếu bảng `approval_rules` (`is_active = 1`) theo `role_id` và `room_type_id`: nếu `auto_approve = 1` và nằm trong `max_duration_minutes`, `advance_days_limit` thì gán `APPROVED` (và ghi `approval_logs`); ngược lại gán `PENDING`.
   - Lưu bản ghi vào `bookings`, tạo thông báo trong `notifications`, commit Transaction, ghi `audit_logs` và trả `HTTP 201 Created`.
3. **Quản lý đơn & Hủy đơn (`PUT /api/v1/bookings/:id`, `POST /api/v1/bookings/:id/cancel`):**
   - Trên tab **Đơn của tôi**, người dùng có thể sửa giờ/mục đích của đơn `PENDING` (Server kiểm tra lại trùng lịch trước khi cập nhật) hoặc hủy đơn đang `PENDING`/`APPROVED` (chuyển sang `CANCELLED`, lưu `cancel_reason`, chèn thông báo và ghi `audit_logs`).

---

## 5. Hoạt động trên Client kết nối đến Server, Database

### 5.1. Cấu hình kết nối (`devDebug`)
- **Android Client (`core/network/build.gradle` — flavor `dev`):**
  - `BuildConfig.USE_MOCK_DATA = false`
  - `BuildConfig.BASE_URL = "http://10.0.2.2:3000/api/v1/"`
- **Server Express & MySQL:** Backend lắng nghe cổng `3000`, kết nối CSDL `dau_rms` qua `mysql2/promise` với múi giờ chuẩn `+07:00`.

### 5.2. Câu lệnh SQL kiểm tra trùng lịch (Overlap Query)

Điều kiện giao nhau giữa hai khoảng thời gian $[S_{new}, E_{new}]$ và $[S_{old}, E_{old}]$ là `start_time < E_new AND end_time > S_new`. Truy vấn thực thi trong Transaction tại `checkRoomConflict`:

```sql
-- 1. Kiểm tra khung giờ phòng có đang bị tạm khóa (room_locks)
SELECT id, reason, start_time, end_time
FROM room_locks
WHERE room_id = ?
  AND start_time < ? AND end_time > ?
LIMIT 1;

-- 2. Kiểm tra trùng lịch với các đơn đã được duyệt hoặc đang sử dụng (bookings)
SELECT id, booking_code, start_time, end_time
FROM bookings
WHERE room_id = ?
  AND status IN ('APPROVED', 'CHECKED_IN')
  AND start_time < ? AND end_time > ?
LIMIT 1;
```

### 5.3. Payload JSON thật (Client $\leftrightarrow$ Server)

#### (a) Đặt phòng thành công — `POST /api/v1/bookings` (`HTTP 201 Created`)
- **Request JSON (Client gửi lên Server):**
```json
{
  "room_id": 1,
  "start_time": "2026-12-29T08:00:00+07:00",
  "end_time": "2026-12-29T10:30:00+07:00",
  "purpose": "Họp nhóm Đồ án Lập trình Mạng",
  "attendee_count": 25,
  "is_recurring": false,
  "recurring_rule": null
}
```
- **Response JSON thực tế từ Server (`201 Created`):**
```json
{
  "status": 201,
  "success": true,
  "message": "Tạo yêu cầu đặt phòng thành công. Đang chờ phê duyệt.",
  "data": {
    "id": 11,
    "booking_code": "BK-2026-0011",
    "room_id": 1,
    "room_code": "A301",
    "room_name": "Phòng lý thuyết A301",
    "building_name": "Tòa nhà A - Khu Giảng đường chính",
    "user_id": 4,
    "user_full_name": "Nguyễn Hoàng Gia Bảo",
    "user_phone": "0905000004",
    "start_time": "2026-12-29T08:00:00+07:00",
    "end_time": "2026-12-29T10:30:00+07:00",
    "purpose": "Họp nhóm Đồ án Lập trình Mạng",
    "attendee_count": 25,
    "status": "PENDING",
    "rejection_reason": null,
    "is_recurring": false,
    "recurring_rule": null,
    "created_at": "2026-12-08T08:26:55+07:00"
  }
}
```

#### (b) Đặt phòng bị trùng lịch — `POST /api/v1/bookings` (`HTTP 409 Conflict`)
- **Request JSON (Client gửi trùng khung giờ `07:30 - 11:00` của đơn `BK-2026-090` đã duyệt tại phòng `A302`, `room_id = 2`):**
```json
{
  "room_id": 2,
  "start_time": "2026-11-20T08:30:00+07:00",
  "end_time": "2026-11-20T10:30:00+07:00",
  "purpose": "Đặt trùng giờ phòng A302",
  "attendee_count": 30,
  "is_recurring": false,
  "recurring_rule": null
}
```
- **Response JSON thực tế từ Server (`409 Conflict`):**
```json
{
  "status": 409,
  "success": false,
  "message": "Khung giờ bạn chọn đã bị trùng với lịch đặt phòng BK-2026-090 (07:30 - 11:00).",
  "data": null,
  "code": "BOOKING_CONFLICT",
  "errors": {
    "conflict_booking_id": "BK-2026-090",
    "conflict_time": "07:30 - 11:00"
  }
}
```

### 5.4. Kịch bản Demo trực tiếp trên `devDebug` & Kiểm chứng MySQL

1. **Khởi động MySQL, nạp dữ liệu mẫu và bật Backend Server (Terminal 1):**
   ```powershell
   cd backend
   copy .env.example .env    # Điền DB_PASSWORD của MySQL 8
   npm install
   npm run seed              # Tạo 20 bảng + tài khoản & dữ liệu mẫu
   npm start                 # Lắng nghe tại http://127.0.0.1:3000
   ```
2. **Chạy kiểm thử tự động E2E Backend & Unit Test Android (Terminal 2):**
   ```powershell
   cd backend
   node scripts/test-e2e-tv2.js
   # Kết quả: TẤT CẢ 15 KỊCH BẢN E2E TV2 BOOKING ĐỀU PASS 100%

   cd ..
   .\gradlew.bat :feature:booking:testMockDebugUnitTest :feature:booking:testDevDebugUnitTest :app:assembleDevDebug
   # Kết quả: BUILD SUCCESSFUL
   ```
3. **Demo trực tiếp trên Android Emulator (Build Variant `devDebug`):**
   - **Bước 1 (Đăng nhập & tải danh sách phòng thật):** Mở app bản `devDebug`, đăng nhập tài khoản Sinh viên `2051220001` / `Password123@`. Vào tab **Phòng học** $\rightarrow$ quan sát 5 phòng thật (`A301`, `A302`, `B201`, `B202`, `C101`) tải từ MySQL, thử lọc theo tòa `A`, `B`, `C` và nhấn biểu tượng tim để lưu phòng yêu thích.
   - **Bước 2 (Tìm phòng trống & Đặt phòng 201):** Bấm biểu tượng lịch ở thanh tìm kiếm $\rightarrow$ nhập ngày `2026-11-20` khung `08:00` – `10:00` $\rightarrow$ nhấn **Tìm phòng trống**, phòng `A302` (đã có đơn `BK-2026-090`) tự động ẩn đi. Chọn phòng `A301` $\rightarrow$ bấm **Đặt ngay**, điền mục đích $\rightarrow$ nhấn **Gửi yêu cầu** $\rightarrow$ nhận thông báo thành công và thấy đơn mới xuất hiện ở tab **Đơn của tôi**.
   - **Bước 3 (Kiểm chứng chặn trùng lịch 409):** Thử đặt phòng `A302` vào ngày `2026-11-20`, khung `08:30` – `10:30` $\rightarrow$ Snackbar hiển thị lỗi từ Server: *"Khung giờ bạn chọn đã bị trùng với lịch đặt phòng BK-2026-090 (07:30 - 11:00)."*.
   - **Bước 4 (Kiểm chứng tự động duyệt & sửa/hủy đơn):** Đăng nhập tài khoản Giảng viên `giangvien` / `Password123@`, đặt phòng `A301` (Loại phòng Lý thuyết) trong thời lượng 2 giờ $\rightarrow$ đơn tự động chuyển trạng thái `APPROVED` theo `approval_rules`. Thực hiện sửa và hủy đơn `PENDING` ở tab **Đơn của tôi**.
   - **Bước 5 (Kiểm chứng trực tiếp trong bảng `bookings` và `room_favorites` trên MySQL):**
     ```sql
     SELECT id, booking_code, room_id, user_id, start_time, end_time, status, is_recurring, cancel_reason, created_at
     FROM dau_rms.bookings
     ORDER BY id DESC LIMIT 10;

     SELECT rf.user_id, u.username, rf.room_id, r.room_code, rf.created_at
     FROM dau_rms.room_favorites rf
     JOIN dau_rms.users u ON u.id = rf.user_id
     JOIN dau_rms.rooms r ON r.id = rf.room_id;
     ```
