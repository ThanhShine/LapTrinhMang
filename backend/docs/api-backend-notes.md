# DAU RMS Backend Architectural Notes & Contract Synchronization

## 1. Ghi chú Kiến trúc & Khác biệt Hợp đồng (Differences & Proposals)

1. **Chính sách Cấp tài khoản (No Self-Registration & No OTP)**:
   - Hệ thống bỏ chức năng tự đăng ký và gửi OTP.
   - Tài khoản được Quản trị viên (Admin) tạo thủ công hoặc nhập từ CSV.
   - Khi tạo mới, `must_change_password = 1` và backend sinh mật khẩu tạm ngẫu nhiên >= 10 ký tự, trả về đúng MỘT LẦN cho Admin.

2. **Bắt buộc Đổi Mật khẩu Lần đầu (`must_change_password = 1`)**:
   - Khi người dùng chưa đổi mật khẩu tạm (`must_change_password = 1`), middleware `checkMustChangePassword` sẽ chặn toàn bộ các API ngoại trừ:
     - `GET /api/v1/me`
     - `PUT /api/v1/me/password` (hoặc `/account/change-password`)
     - `POST /api/v1/auth/logout`
   - Bất kỳ API nào khác sẽ trả về HTTP 403 với mã lỗi `PASSWORD_CHANGE_REQUIRED`.

3. **Chống Xung đột Đặt phòng & Phiên giao dịch (Transactions & Optimistic Locking)**:
   - Các API tạo đơn (`POST /bookings`), duyệt đơn (`POST /approvals/:id/approve`), khóa phòng (`POST /rooms/:id/locks`), nghiệm thu sự cố (`POST /issues/:id/accept`) đều được thực thi bên trong **MySQL Transaction** kèm `SELECT ... FOR UPDATE` khóa dòng phòng.
   - Sửa đơn đặt phòng (`PUT /bookings/:id`) áp dụng **Optimistic Locking** dựa trên trường `version`. Nếu `version` gửi lên không khớp với phiên bản trong CSDL, trả về HTTP 409 với mã `VERSION_CONFLICT`.

4. **Quản lý Khóa phòng Khẩn cấp (`ROOM_LOCK`)**:
   - Khi tạo lệnh khóa phòng (`POST /rooms/:id/locks`), hệ thống **TRẢ VỀ DANH SÁCH** các lịch đã được duyệt bị ảnh hưởng để Cán bộ có thẩm quyền chủ động điều chỉnh hoặc hủy từng đơn.
   - **Tuyệt đối không tự động xóa hoặc hủy đơn đã duyệt.**

5. **Nhật ký Hệ thống (Audit Log)**:
   - Bảng `audit_logs` ghi lại mọi hành vi nhạy cảm (Đăng nhập/Đăng xuất, Tạo/Sửa/Hủy booking, Duyệt/Từ chối, Khóa phòng, Đổi RBAC, Tạo tài khoản, Reset mật khẩu, Nhập CSV, Phân công/Nghiệm thu sự cố, Xuất báo cáo, Xem Audit log).
   - Tuyệt đối KHÔNG có API nào cho phép sửa hoặc xóa bản ghi `audit_logs`.
