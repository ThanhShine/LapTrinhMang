# BÁO CÁO KẾT THÚC MÔN — THÀNH VIÊN 3 (NGUYỄN DƯƠNG PHONG)
**Đề tài:** Hệ thống Quản lý & Đặt phòng học Đại học Kiến trúc Đà Nẵng (**DAU RMS**)  
**Phạm vi phụ trách:** **Phân hệ 3 (Phê duyệt đơn đặt phòng, Điều phối lịch toàn trường & Quy tắc duyệt)** và **Quản lý Danh mục phòng (PH5)**  
**Sinh viên thực hiện:** Nguyễn Dương Phong

---

## 1. Giới thiệu phân hệ (Nhóm chức năng)

Thành viên 3 chịu trách nhiệm xây dựng **Phân hệ 3 (PH3 — Phê duyệt & Điều phối lịch phòng)** cùng phần **Quản lý danh mục phòng (PH5)** trên cả ứng dụng Android (`:feature:approval`), RESTful API phía Server (`Node.js/Express`), và đồng bộ dữ liệu giao dịch trên MySQL 8 (`dau_rms`):

- **Phân hệ 3 (PH3 — Phê duyệt & Điều phối lịch toàn trường):**
  - Giúp **Quản lý phòng (`ROOM_MANAGER`)**, **Cán bộ Đào tạo (`TRAINING_OFFICER`)**, **Người phê duyệt (`APPROVER`)**, **Trưởng khoa (`DEAN`)** và **Quản trị viên (`ADMIN`)** xử lý tập trung các yêu cầu đặt phòng đang ở trạng thái `PENDING`.
  - Kiểm soát chặt chẽ **xung đột lịch** và **trạng thái khóa phòng** ở tầng Server thông qua MySQL Transaction trước khi chuyển đơn sang `APPROVED`, đồng thời bắt buộc nhập lý do khi `REJECT` (`400 REASON_REQUIRED`).
  - Hỗ trợ điều phối tổng thể: **duyệt/từ chối hàng loạt**, **xem lịch sử dụng phòng toàn trường theo ngày và tòa nhà**, **điều chuyển phòng/giờ cho đơn đã duyệt**, **tạm khóa khung giờ phòng phục vụ bảo trì** (trả về danh sách đơn bị ảnh hưởng mà không tự ý hủy lịch của người dùng), **cấu hình quy tắc duyệt tự động** và **gửi nhắc duyệt**.
  - Mọi quyết định duyệt, từ chối, điều chuyển hay khóa phòng đều được ghi vết vào bảng `approval_logs`, `audit_logs` và tự động chèn bản ghi vào bảng `notifications` để người đặt nhận thông báo ngay trên ứng dụng.
- **Phần mở rộng Phân hệ 5 (PH5 — Quản lý danh mục phòng):**
  - Cho phép tạo mới, cập nhật, xóa và thống kê số lượng phòng theo từng nhóm danh mục (`room_categories`: Phòng dùng chung, Phòng chuyên dụng, Phòng sự kiện...).
- **Chuyển đổi Mock → Backend thật (`devDebug`):**
  - Cập nhật `ApprovalRepositoryImpl.kt` kiểm tra `com.example.laptrinhmang.core.network.BuildConfig.USE_MOCK_DATA`: giữ nguyên dữ liệu giả khi chạy `mockDebug` và gọi trực tiếp Retrofit `ApprovalApiService` kết hợp bắt lỗi `HttpException`/`IOException` khi chạy `devDebug`.

---

## 2. Chức năng theo phân hệ

Giao diện màn hình chính `ApprovalScreen.kt` được tổ chức thành **4 Tab chuyên biệt**, đáp ứng 13 endpoint RESTful:

### 2.1. Tab 1 — Đơn chờ duyệt & Duyệt hàng loạt (`PendingApprovalsTab.kt`)

| Mã CN | Tên chức năng | Quyền / Vai trò | Endpoint & Mô tả chi tiết |
|---|---|---|---|
| `PH3-01` | Xem & tìm kiếm đơn chờ duyệt | `BOOKING_APPROVE` | `GET /api/v1/approvals/pending`: Lấy danh sách đơn `PENDING` từ `bookings` join `rooms`, `buildings`, `users`, `departments`, `room_equipment`; hỗ trợ lọc theo từ khóa và phân trang. |
| `PH3-02` | Phê duyệt / Từ chối đơn lẻ | `BOOKING_APPROVE` | `POST /api/v1/approvals/:id/decide`: Phê duyệt (`APPROVE`) hoặc từ chối (`REJECT` bắt buộc có `reason`). Chạy Transaction cập nhật `bookings`, ghi `approval_logs` và chèn thông báo vào `notifications`. |
| `PH3-03` | Duyệt / Từ chối hàng loạt | `BOOKING_APPROVE` | `POST /api/v1/approvals/batch-decide`: Xử lý nhiều mã đơn trong một lần gửi; kiểm tra trùng lịch từng đơn và trả về báo cáo tổng hợp (`total`, `success_count`, `failure_count`, `results`). |
| `PH3-04` | Gửi nhắc duyệt | `BOOKING_APPROVE` | `POST /api/v1/approvals/remind/:id`: Tạo thông báo nhắc xử lý lịch trong bảng `notifications` và ghi nhận `APPROVAL_REMIND` vào `audit_logs`. |

### 2.2. Tab 2 — Lịch toàn trường & Khóa phòng (`CampusScheduleTab.kt`)

| Mã CN | Tên chức năng | Quyền / Vai trò | Endpoint & Mô tả chi tiết |
|---|---|---|---|
| `PH3-05` | Xem lịch toàn trường theo ngày/tòa nhà | `ROOM_VIEW` | `GET /api/v1/approvals/campus-schedule`: Tổng hợp lịch các phòng đã duyệt (`bookings`) và khung giờ tạm khóa (`room_locks`) theo `date`, lọc theo `building`, `floor`, `room_category_id`. |
| `PH3-06` | Điều chỉnh lịch đã duyệt | `BOOKING_APPROVE` | `PUT /api/v1/approvals/schedules/:id/adjust`: Chuyển phòng hoặc khung giờ mới cho đơn đã duyệt; kiểm tra trùng lịch/phòng khóa trước khi cập nhật, ghi `approval_logs` (`ADJUST`) và báo cho người đặt. |
| `PH3-07` | Tạm khóa khung giờ phòng | `ROOM_LOCK` | `POST /api/v1/approvals/rooms/:id/lock`: Lưu khung giờ khóa vào `room_locks`, rà soát các đơn bị trùng giờ để trả về `affected_bookings` (`is_cancelled = false`, không tự xóa lịch) và gửi thông báo cảnh báo. |

### 2.3. Tab 3 — Quy tắc duyệt tự động (`ApprovalRulesTab.kt`)

| Mã CN | Tên chức năng | Quyền / Vai trò | Endpoint & Mô tả chi tiết |
|---|---|---|---|
| `PH3-08` | Xem danh sách quy tắc duyệt | `BOOKING_APPROVE` | `GET /api/v1/approvals/rules`: Lấy các quy tắc từ bảng `approval_rules` kết hợp `room_types` (vai trò áp dụng, chế độ tự động duyệt, thời lượng tối đa, số ngày đặt trước). |
| `PH3-09` | Bật/tắt & cập nhật quy tắc | `BOOKING_APPROVE` | `PUT /api/v1/approvals/rules/:id`: Cập nhật `is_active`, `auto_approve`, `role_id`, `max_duration_minutes`, `advance_days_limit` trong MySQL và ghi Audit Log. |

### 2.4. Tab 4 — Quản lý Danh mục phòng (`RoomCategoryCrudTab.kt`)

| Mã CN | Tên chức năng | Quyền / Vai trò | Endpoint & Mô tả chi tiết |
|---|---|---|---|
| `PH5-09` | Xem danh mục phòng | Đã đăng nhập | `GET /api/v1/admin/room-categories`: Truy vấn `room_categories` kèm tổng số phòng (`room_count`) đang gán từng danh mục. |
| `PH5-10` | Tạo danh mục phòng mới | `ADMIN` / `ROOM_MANAGER` / `TRAINING_OFFICER` | `POST /api/v1/admin/room-categories`: Thêm mới danh mục vào `room_categories`, tự sinh mã `code` duy nhất. |
| `PH5-11` | Cập nhật danh mục phòng | `ADMIN` / `ROOM_MANAGER` / `TRAINING_OFFICER` | `PUT /api/v1/admin/room-categories/:id`: Sửa tên và mô tả danh mục trong MySQL. |
| `PH5-12` | Xóa danh mục phòng | `ADMIN` / `ROOM_MANAGER` / `TRAINING_OFFICER` | `DELETE /api/v1/admin/room-categories/:id`: Xóa danh mục khỏi `room_categories` (giữ toàn vẹn khóa ngoại `rooms.category_id ON DELETE SET NULL`). |

---

## 3. Mô đun thực hiện

### 3.1. Phía Client (Android — `:feature:approval`)
- **Tầng Data (`data/`):**
  - `ApprovalApiService.kt`: Interface Retrofit khai báo đầy đủ 13 endpoint (`approvals/*` và `admin/room-categories/*`).
  - `ApprovalDtos.kt`: Các DTO ánh xạ JSON snake_case (`ApprovalItemDto`, `ApprovalDecisionRequest`, `BatchApprovalRequest`, `BatchApprovalResponseDto`, `CampusScheduleResponseDto`, `AdjustScheduleRequest`, `LockScheduleRequest`, `LockScheduleResponseDto`, `ApprovalRuleDto`, `RoomCategoryDto`, `ApiResponse<T>`).
  - `MockApprovalDataSource.kt`: Nguồn dữ liệu giả lập phục vụ build variant `mockDebug`.
  - `ApprovalRepositoryImpl.kt`: Kiểm tra `BuildConfig.USE_MOCK_DATA` để điều hướng giữa `mockDataSource` (`mockDebug`) và `apiService` (`devDebug`); chuyển đổi DTO → Domain Model và bắt `HttpException` / `IOException` để trích xuất mã lỗi và thông báo tiếng Việt từ JSON Server.
- **Tầng DI & Domain (`di/`, `domain/`):**
  - `ApprovalModule.kt`: Hilt module cung cấp `ApprovalApiService` và bind `ApprovalRepositoryImpl` vào `ApprovalRepository`.
  - `domain/model/` & `domain/usecase/ApprovalUseCases.kt`: Các Domain model (`ApprovalItem`, `CampusSchedule`, `ApprovalRule`, `BatchApprovalResult`, `LockedSlotResult`, `RoomCategory`) và UseCase nghiệp vụ.
- **Tầng UI & Test (`ui/`, `src/test/`):**
  - `ApprovalScreen.kt`, `ApprovalViewModel.kt`, `ApprovalUiState.kt`, `PendingApprovalsTab.kt`, `CampusScheduleTab.kt`, `ApprovalRulesTab.kt`, `RoomCategoryCrudTab.kt`, `ApprovalDialogs.kt`, `PendingApprovalCard.kt`.
  - `ApprovalViewModelTest.kt`: Kiểm thử đơn vị chạy PASS 100% trên cả `testMockDebugUnitTest` và `testDevDebugUnitTest`.

### 3.2. Phía Server (Backend Node.js/Express — `backend/`)
- **`backend/src/routes/approval.routes.js`**: Khai báo 13 route PH3 & PH5 danh mục phòng, gắn chuỗi middleware `authenticate` → `enforcePasswordChanged` → `requirePermission('BOOKING_APPROVE' | 'ROOM_LOCK' | 'ROOM_VIEW')` / `requireRoles(...)`; được `app.js` tự động mount tại `/api/v1`.
- **`backend/src/controllers/approval.controller.js`**: Xử lý logic nghiệp vụ, chuẩn hóa múi giờ `+07:00` (`toIsoVn`, `toMySqlDateTime`), kiểm tra xung đột phòng/khóa phòng (`checkRoomConflict`), thực thi giao dịch MySQL (`beginTransaction` / `commit` / `rollback`), chèn thông báo vào `notifications` và ghi nhật ký qua `writeAuditLog`.
- **`backend/scripts/test-e2e-tv3.js`**: Kịch bản kiểm thử tự động End-to-End cho cả 13 endpoint kết nối trực tiếp MySQL thật.

### 3.3. Phía Cơ sở dữ liệu (MySQL 8 — `backend/sql/dau_rms.sql`)
- **`bookings`**: Lưu thông tin đơn đặt phòng (`booking_code`, `room_id`, `user_id`, `start_time`, `end_time`, `status`, `reject_reason`).
- **`approval_logs`**: Lưu lịch sử thao tác duyệt/từ chối/điều chuyển của người có thẩm quyền (`booking_id`, `approver_id`, `action`, `reason`, `note`).
- **`approval_rules`**: Cấu hình quy tắc tự động duyệt theo vai trò (`role_id`) và loại phòng (`room_type_id`).
- **`room_locks`**: Lưu khung giờ tạm khóa phòng (`room_id`, `locked_by`, `start_time`, `end_time`, `reason`).
- **`room_categories`**: Danh mục phân loại phòng cho giai đoạn PH5.
- **`notifications` & `audit_logs`**: Lưu thông báo trả về cho người đặt phòng và nhật ký kiểm toán hệ thống.

---

## 4. Luồng chính xử lý

Luồng xử lý cốt lõi từ khi Quản lý phòng mở ứng dụng đến khi người đặt nhận thông báo kết quả:

1. **Tải danh sách đơn chờ duyệt:**
   - Quản lý phòng (`quanly`) mở tab **Phê duyệt** → `ApprovalViewModel` gọi `GetPendingApprovalsUseCase`.
   - Khi `BuildConfig.USE_MOCK_DATA == false` (`devDebug`), `ApprovalRepositoryImpl` gọi `GET /api/v1/approvals/pending` kèm header `Authorization: Bearer <JWT>`.
   - `approval.controller.getPendingApprovals` truy vấn các đơn có `status = 'PENDING'` từ `bookings` kết hợp `rooms`, `buildings`, `users`, `departments`, `room_equipment` và trả JSON `ApprovalItemDto[]` về Android hiển thị lên `PendingApprovalsTab`.
2. **Kiểm tra điều kiện & xung đột lịch:**
   - Quản lý nhấn **Phê duyệt** (`APPROVE`) hoặc **Từ chối** (`REJECT` kèm lý do bắt buộc trên `RejectReasonDialog`) → Client gửi `POST /api/v1/approvals/:id/decide`.
   - Server mở MySQL Transaction (`SELECT ... FOR UPDATE` trên `bookings`) kiểm tra:
     - Nếu `REJECT` mà thiếu `reason` → trả `400 REASON_REQUIRED`.
     - Nếu đơn không còn ở trạng thái `PENDING` → trả `400 INVALID_STATUS_TRANSITION`.
     - Nếu `APPROVE`: kiểm tra trùng lịch trong `room_locks` (`409 ROOM_LOCKED`) và các đơn `APPROVED` / `CHECKED_IN` khác cùng phòng trong `bookings` (`409 SCHEDULE_CONFLICT`).
3. **Cập nhật DB, ghi log & đẩy thông báo:**
   - Nếu hợp lệ, Transaction thực hiện tuần tự:
     1. `UPDATE bookings SET status = 'APPROVED' | 'REJECTED', reject_reason = ...`
     2. `INSERT INTO approval_logs (booking_id, approver_id, action, reason, note)`
     3. `INSERT INTO notifications (user_id, title, message, target_screen, target_id)` cho chính `user_id` đã đặt đơn.
   - Commit Transaction, ghi thêm `audit_logs` và trả về JSON `ApprovalItemDto` đã cập nhật.
4. **Phản hồi trên Client:**
   - `ApprovalViewModel` cập nhật thông báo thành công, tự động làm mới lại danh sách đơn chờ và tab **Lịch toàn trường**.
   - Ở phía người đặt phòng (Sinh viên / Giảng viên), khi mở màn hình Thông báo (`GET /api/v1/notifications`), thông báo kết quả duyệt xuất hiện ngay lập tức.

---

## 5. Hoạt động trên Client kết nối đến Server, Database

### 5.1. Cấu hình kết nối thực tế (`devDebug`)
- **Android Client (`devDebug`)**: `BuildConfig.USE_MOCK_DATA = false`, `BuildConfig.BASE_URL = "http://10.0.2.2:3000/api/v1/"`.
- **Server Express & MySQL**: Backend chạy tại cổng `3000`, kết nối MySQL 8 (`dau_rms`) qua `mysql2/promise` với `timezone: '+07:00'`.

### 5.2. Payload JSON thật & Truy vấn Transaction MySQL

#### (a) Phê duyệt đơn lẻ — `POST /api/v1/approvals/BK-SAMPLE-01/decide`
- **Request JSON (Client gửi lên Server):**
```json
{
  "action": "APPROVE",
  "note": "Đủ điều kiện cấp phòng A301"
}
```
- **Transaction SQL thực thi trên MySQL:**
```sql
START TRANSACTION;

SELECT b.*, r.room_code, r.name AS room_name
FROM bookings b
JOIN rooms r ON r.id = b.room_id
WHERE b.booking_code = 'BK-SAMPLE-01'
LIMIT 1 FOR UPDATE;

-- Kiểm tra không trùng lịch APPROVED/CHECKED_IN và không nằm trong room_locks
SELECT id FROM room_locks
WHERE room_id = 1 AND start_time < '2026-12-28 11:00:00' AND end_time > '2026-12-28 08:00:00' LIMIT 1;

SELECT id, booking_code FROM bookings
WHERE room_id = 1 AND status IN ('APPROVED', 'CHECKED_IN')
  AND start_time < '2026-12-28 11:00:00' AND end_time > '2026-12-28 08:00:00' AND id <> 1 LIMIT 1;

UPDATE bookings SET status = 'APPROVED', reject_reason = NULL WHERE id = 1;

INSERT INTO approval_logs (booking_id, approver_id, action, reason, note)
VALUES (1, 2, 'APPROVE', NULL, 'Đủ điều kiện cấp phòng A301');

INSERT INTO notifications (user_id, title, message, target_screen, target_id)
VALUES (4, 'Đơn BK-SAMPLE-01 đã được phê duyệt', 'Yêu cầu đặt phòng A301 (2026-12-28 08:00) đã được Nguyễn Dương Phong phê duyệt.', 'booking', 'BK-SAMPLE-01');

COMMIT;
```
- **Response JSON thực tế (`HTTP 200 OK`):**
```json
{
  "status": 200,
  "success": true,
  "message": "Đã cập nhật trạng thái đơn đặt phòng thành công",
  "data": {
    "id": "BK-SAMPLE-01",
    "room_id": "A301",
    "room_name": "Phòng lý thuyết A301 - Tòa nhà A - Khu Giảng đường chính",
    "capacity": 60,
    "requester_id": "2051220001",
    "requester_name": "Nguyễn Hoàng Gia Bảo",
    "requester_role": "STUDENT",
    "department_name": "Khoa Công nghệ Thông tin",
    "purpose": "Học bù môn Lập trình mạng",
    "attendees_count": 45,
    "start_time": "2026-12-28T08:00:00+07:00",
    "end_time": "2026-12-28T11:00:00+07:00",
    "status": "APPROVED",
    "priority": "HIGH",
    "required_equipment": [
      "Máy chiếu Epson EB-X51"
    ],
    "reason": null,
    "approved_by": "Nguyễn Dương Phong",
    "created_at": "2026-12-08T00:02:36+07:00"
  }
}
```

#### (b) Duyệt hàng loạt có kiểm tra xung đột — `POST /api/v1/approvals/batch-decide`
- **Request JSON:**
```json
{
  "action": "APPROVE",
  "booking_ids": ["BK-SAMPLE-02", "BK-SAMPLE-03"]
}
```
- **Response JSON thực tế (`HTTP 200 OK` — Đơn 2 thành công, Đơn 3 bị chặn do trùng giờ phòng B201):**
```json
{
  "status": 200,
  "success": true,
  "message": "Xử lý duyệt hàng loạt hoàn tất",
  "data": {
    "total": 2,
    "success_count": 1,
    "failure_count": 1,
    "results": [
      {
        "booking_id": "BK-SAMPLE-02",
        "success": true,
        "status": "APPROVED",
        "message": "Phê duyệt thành công"
      },
      {
        "booking_id": "BK-SAMPLE-03",
        "success": false,
        "status": "PENDING",
        "message": "Xung đột lịch với đơn BK-SAMPLE-02 đã được duyệt trước đó"
      }
    ]
  }
}
```

### 5.3. Kịch bản Demo trực tiếp trên `devDebug` & Kiểm chứng MySQL
1. **Khởi động MySQL, nạp dữ liệu mẫu và chạy Server (Terminal 1):**
   ```powershell
   cd backend
   copy .env.example .env   # Điền DB_PASSWORD của MySQL 8
   npm install
   npm run seed             # Tạo 20 bảng + tài khoản mẫu + dữ liệu bookings/room_locks mẫu
   npm start                # Server lắng nghe tại cổng 3000
   ```
2. **Chạy kiểm thử tự động toàn bộ 13 API TV3 + Unit Test Client (Terminal 2):**
   ```powershell
   cd backend
   node scripts/test-e2e-tv3.js
   # Kết quả: TẤT CẢ 13 ENDPOINT TV3 APPROVAL ĐẠT 100% PASS
   cd ..
   .\gradlew :feature:approval:testMockDebugUnitTest :feature:approval:testDevDebugUnitTest :app:assembleDevDebug
   # Kết quả: BUILD SUCCESSFUL (PASS cả mockDebug & devDebug)
   ```
3. **Demo trực tiếp trên Emulator (`devDebug`):**
   - **Bước 1 (Quản lý phòng duyệt đơn):** Chạy biến thể `devDebug` trên Android Emulator, đăng nhập tài khoản `quanly` / `Password123@` (Nguyễn Dương Phong — `ROOM_MANAGER`).
   - **Bước 2 (Xử lý đơn & đối chiếu DB):** Mở tab **Phê duyệt** → thấy danh sách đơn `PENDING` lấy từ MySQL (như `BK-2026-001` của sinh viên `2051220001`). Nhấn **Duyệt** đơn `BK-2026-001` (hoặc chọn nhiều đơn nhấn **Duyệt nhiều**).
   - **Bước 3 (Kiểm tra MySQL Workbench):** Thực thi truy vấn để chứng minh trạng thái đã đổi thật và log/thông báo đã được ghi:
     ```sql
     SELECT booking_code, status, updated_at FROM dau_rms.bookings WHERE booking_code = 'BK-2026-001';
     SELECT booking_id, approver_id, action, created_at FROM dau_rms.approval_logs ORDER BY id DESC LIMIT 5;
     SELECT id, user_id, title, target_id, is_read FROM dau_rms.notifications ORDER BY id DESC LIMIT 5;
     ```
   - **Bước 4 (Kiểm chứng lịch toàn trường & khóa phòng):** Chuyển sang tab **Lịch toàn trường** (ngày `2026-11-20`) → thấy ngay đơn `BK-2026-001` đã xuất hiện trong lịch phòng `A301`. Nhấn **Tạm khóa phòng** nhập mã phòng `A301` → hệ thống lưu bản ghi vào `dau_rms.room_locks` và bật dialog cảnh báo danh sách đơn bị ảnh hưởng mà không xóa lịch đã duyệt.
   - **Bước 5 (Người đặt nhận thông báo ngay):** Đăng xuất tài khoản `quanly`, đăng nhập lại bằng tài khoản sinh viên `2051220001` / `Password123@` → mở biểu tượng **Thông báo**, thấy ngay thông báo *"Đơn BK-2026-001 đã được phê duyệt"* vừa được Server tạo trong bảng `notifications`.
