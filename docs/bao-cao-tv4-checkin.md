# Báo cáo phân hệ 4 - Check-in/Check-out QR, Sự cố, Thiết bị & Thống kê

## 1. Giới thiệu phân hệ

Phân hệ 4 (PH4) của DAU RMS thuộc trách nhiệm của TV4, bao gồm luồng check-in/check-out bằng mã QR, quản lý báo cáo và xử lý sự cố, đánh giá chất lượng phòng, quản trị thiết bị của phòng cùng các thống kê sử dụng và sự cố. Phân hệ được triển khai trên nhánh `feature/checkin-backend-integration`, tách riêng khỏi nhánh chính `develop`/`main`.

## 2. Chức năng theo phân hệ

### Tab Quét QR Check-in/Check-out
- Quét mã QR phòng hoặc nhập mã QR thủ công.
- Xác thực mã phòng và đơn đặt trạng thái `APPROVED` của người dùng hiện tại.
- Cho phép check-in từ 15 phút trước giờ bắt đầu đến 30 phút sau giờ bắt đầu.
- Lưu lượt check-in, cập nhật booking sang `CHECKED_IN`, sau đó ghi check-out, thời lượng sử dụng và trạng thái `COMPLETED`.

### Tab Báo cáo & Xử lý sự cố
- Tạo sự cố với mức `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`.
- Lọc và tìm kiếm sự cố theo trạng thái, mức độ và từ khóa.
- Phân công kỹ thuật viên và ghi nhận khắc phục/nghiệm thu.

### Tab Quản trị Thiết bị phòng
- Truy vấn, tạo, cập nhật và xóa thiết bị theo phòng.
- Quản lý trạng thái `ACTIVE`, `MAINTENANCE`, `BROKEN`, mã seri và ngày lắp đặt.

### Tab Thống kê sử dụng & sự cố
- Thống kê tổng đơn, tổng giờ sử dụng, tỷ lệ sử dụng, khoa sử dụng nhiều nhất và số no-show.
- Thống kê tổng số sự cố, sự cố mở/đã giải quyết, MTTR và phân loại theo thiết bị.

## 3. Mô đun thực hiện

- **Client:** module `:feature:checkin`, gồm `CheckInApi.kt`, `CheckInDtos.kt`, `CheckInRepositoryImpl.kt`, `CheckInViewModel.kt` và các tab Compose.
- **Server:** `backend/src/routes/checkin.routes.js` định tuyến 13 endpoint và `backend/src/controllers/checkin.controller.js` xử lý nghiệp vụ.
- **Cơ sở dữ liệu:** các bảng `checkins`, `room_issues`, `room_ratings`, `room_equipment`, `bookings`; đồng thời tham chiếu `rooms`, `users` và `room_equipment.equipment_id`.
- Cấu trúc mẫu MySQL được lưu tại `backend/database.sql`.

## 4. Luồng chính xử lý

1. Client quét mã QR rồi gửi `POST /api/v1/checkin/scan`.
2. Server khớp `rooms.qr_code`, xác định booking `APPROVED` của user hiện tại và kiểm tra khung giờ `start_time - 15 phút` đến `start_time + 30 phút`.
3. Server lưu `checkins`, cập nhật booking thành `CHECKED_IN` và trả thông tin phòng cho Client.
4. Khi kết thúc buổi sử dụng, Client gửi check-out; server ghi `check_out_time`, tính `duration_minutes` và cập nhật booking thành `COMPLETED`.
5. Người dùng có thể gửi đánh giá phòng hoặc báo sự cố cùng ảnh/minh chứng.
6. Quản lý phân công kỹ thuật viên; kỹ thuật viên cập nhật ghi chú khắc phục và trạng thái được nghiệm thu thành `RESOLVED`.

## 5. Hoạt động trên Client kết nối đến Server, Database

### Payload check-in

Request:
```json
{
  "qr_code": "DAU-ROOM-302",
  "booking_id": 1,
  "device_info": "Android App"
}
```

Response thành công:
```json
{
  "status": 200,
  "message": "Check-in thành công phòng P.302",
  "data": {
    "booking_id": 1,
    "room_id": 302,
    "room_code": "P.302",
    "room_name": "Phòng Lý thuyết 302",
    "user_id": 4,
    "user_name": "Nguyễn Văn Học",
    "check_in_time": "2026-12-08T08:00:00+07:00",
    "expected_end_time": "2026-12-08T11:30:00+07:00",
    "status": "CHECKED_IN"
  }
}
```

Response lỗi thực tế ví dụ:
```json
{
  "status": 400,
  "code": "CHECKIN_TOO_EARLY",
  "message": "Chưa đến khung giờ cho phép check-in"
}
```

### Payload sự cố

Request:
```json
{
  "room_id": 302,
  "room_code": "P.302",
  "title": "Máy chiếu không lên nguồn",
  "description": "Đèn nguồn nhấp nháy đỏ",
  "severity": "HIGH",
  "images": ["https://example.local/issue.jpg"]
}
```

Response:
```json
{
  "status": 201,
  "message": "Đã gửi báo cáo sự cố thành công",
  "data": {
    "id": 501,
    "code": "ISS-...",
    "room_code": "P.302",
    "room_name": "Phòng Lý thuyết 302",
    "title": "Máy chiếu không lên nguồn",
    "severity": "HIGH",
    "status": "OPEN",
    "reporter_name": "Nguyễn Văn Học",
    "images": ["https://example.local/issue.jpg"]
  }
}
```

### Payload thống kê sử dụng

Response:
```json
{
  "status": 200,
  "data": {
    "total_bookings": 142,
    "total_hours": 486,
    "average_occupancy_rate": 78.5,
    "no_show_count": 8,
    "top_departments": [
      {
        "department_name": "Khoa Công nghệ thông tin",
        "usage_count": 64,
        "percentage": 45.07
      }
    ]
  }
}
```

### Câu lệnh SQL tổng hợp

```sql
SELECT
  COUNT(*) AS total_bookings,
  COALESCE(SUM(TIMESTAMPDIFF(MINUTE, start_time, end_time)), 0) / 60 AS total_hours,
  COALESCE(AVG(CASE WHEN status IN ('CHECKED_IN','COMPLETED') THEN 100 ELSE 0 END), 0)
    AS average_occupancy_rate
FROM bookings;

SELECT COALESCE(u.department_name, 'Chưa phân khoa') AS department_name,
       COUNT(*) AS usage_count
FROM bookings b
JOIN users u ON u.id = b.user_id
GROUP BY u.department_name
ORDER BY usage_count DESC;

SELECT COUNT(*) AS total_issues,
       SUM(status = 'OPEN') AS open_issues,
       SUM(status = 'RESOLVED') AS resolved_issues,
       COALESCE(AVG(CASE WHEN resolved_at IS NOT NULL
                         THEN TIMESTAMPDIFF(MINUTE, created_at, resolved_at) / 60 END), 0)
         AS average_resolution_hours
FROM room_issues;

SELECT COALESCE(e.category, 'Khác') AS category, COUNT(*) AS issue_count
FROM room_issues i
LEFT JOIN room_equipment e ON e.id = i.equipment_id
GROUP BY e.category;
```

### Kịch bản demo trực tiếp trên `devDebug`

1. Sao chép `.env.example` thành `.env`, tạo MySQL bằng `backend/database.sql`, rồi chạy `cd backend && npm install && npm start`.
2. Chạy Android bằng biến thể `devDebug`; cấu hình BASE_URL trỏ tới `http://10.0.2.2:3000/api/v1/` và `USE_MOCK_DATA=false`.
3. Gửi Bearer Token hợp lệ hoặc header demo `x-user-id: 4`.
4. Đảm bảo dữ liệu test có booking `APPROVED`, phòng `P.302`, `rooms.qr_code = DAU-ROOM-302` và `start_time` nằm trong khung 15 phút trước/30 phút sau.
5. Quét mã QR để kiểm chứng booking chuyển sang `CHECKED_IN`, sau đó gọi check-out để kiểm chứng booking chuyển sang `COMPLETED`.
6. Tạo sự cố, phân công, khắc phục rồi kiểm tra dữ liệu ở `room_issues`.
7. Tạo đánh giá và kiểm tra `room_ratings`; kiểm tra CRUD thiết bị trong `room_equipment`.
8. Gọi hai API thống kê và đối chiếu kết quả bằng các truy vấn SQL ở trên trong MySQL.
