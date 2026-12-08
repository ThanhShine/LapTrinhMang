Bạn là kỹ sư Full-stack phụ trách Phân hệ 4 (Check-in/Check-out QR, Quản lý Sự cố, Quản trị Thiết bị & Thống kê báo cáo) cho đồ án DAU RMS tại repo d:\LapTrinhMang (làm trên nhánh `feature/checkin-backend-integration` tách từ `develop` sau khi TV1 đã merge khung `backend/`).

MỤC TIÊU: Hoàn thiện toàn bộ Backend API + truy vấn MySQL cho PH4, nối Client `:feature:checkin` gọi API thật qua Retrofit khi chạy `devDebug`, và xuất tài liệu báo cáo đúng 5 mục.

YÊU CẦU KỸ THUẬT:
1. Backend (`backend/src/routes/checkin.routes.js`, `backend/src/controllers/checkin.controller.js`):
   - Triển khai đầy đủ 13 endpoint khớp 100% với `CheckInApi.kt` và `CheckInDtos.kt`:
     * POST `/api/v1/checkin/scan` (kiểm tra mã QR khớp `rooms.qr_code`, xác thực đơn `APPROVED` của user hiện tại nằm trong khung giờ cho phép từ -15 phút đến +30 phút so với `start_time`, lưu vào bảng `checkins`, cập nhật `bookings.status = 'CHECKED_IN'`).
     * POST `/api/v1/checkin/checkout` (ghi nhận `check_out_time`, tính `duration_minutes`, kiểm tra ân hạn 15 phút, cập nhật `bookings.status = 'COMPLETED'`).
     * POST `/api/v1/issues` (tạo báo cáo sự cố theo 4 mức `LOW/MEDIUM/HIGH/CRITICAL`, lưu bảng `room_issues`), GET `/api/v1/issues` (lọc theo status, severity, search).
     * PUT `/api/v1/issues/:id/assign` (phân công nhân viên kỹ thuật xử lý), PUT `/api/v1/issues/:id/resolve` (cập nhật đã khắc phục & ghi chú xử lý).
     * POST `/api/v1/ratings` (lưu đánh giá sao & nhận xét chất lượng phòng vào bảng `room_ratings`).
     * CRUD Thiết bị phòng (PH5): GET/POST `/api/v1/admin/equipment`, PUT/DELETE `/api/v1/admin/equipment/:id` (bảng `room_equipment`).
     * Thống kê tổng hợp từ DB thật (SQL `COUNT/GROUP BY`): GET `/api/v1/reports/usage-statistics` (tỷ lệ sử dụng phòng theo khoa/đơn vị, số lượt check-in/no-show), GET `/api/v1/reports/issues-statistics` (thống kê sự cố theo mức độ và trạng thái).
2. Sửa Client Android (`:feature:checkin`):
   - Sửa `CheckInRepositoryImpl.kt`: kiểm tra `com.example.laptrinhmang.core.network.BuildConfig.USE_MOCK_DATA`. Nếu `true` thì dùng `mockDataSource`; nếu `false` (`devDebug`) thì gọi trực tiếp `api` (`CheckInApi`) qua Retrofit và trả lỗi thực tế nếu thất bại (ví dụ: sai mã QR, quá giờ check-in).
   - Đảm bảo `CheckInViewModelTest` vẫn PASS 100%.

ĐẦU RA BÁO CÁO BẮT BUỘC (lưu file `docs/bao-cao-tv4-checkin.md`) theo đúng 5 mục:
1. Giới thiệu phân hệ (PH4: Check-in QR, Sự cố, Thiết bị & Thống kê).
2. Chức năng theo phân hệ (4 tab: Quét QR Check-in/Check-out, Báo cáo & Xử lý sự cố, Quản trị Thiết bị phòng, Thống kê sử dụng & sự cố).
3. Mô đun thực hiện (Client `:feature:checkin` — Server `checkin.routes.js`/`checkin.controller.js` — Bảng MySQL `checkins`, `room_issues`, `room_ratings`, `room_equipment`, `bookings`).
4. Luồng chính xử lý (Quét QR -> Xác thực khung giờ & đơn đặt -> Cập nhật trạng thái phòng -> Trả phòng & Đánh giá / Báo sự cố -> Phân công & Khắc phục).
5. Hoạt động trên Client kết nối đến Server, Database (payload JSON Request/Response thật của `checkin/scan`, `issues`, `reports/usage-statistics`, câu lệnh SQL tổng hợp thống kê, kịch bản demo trực tiếp trên `devDebug` + kiểm chứng dữ liệu trong MySQL).