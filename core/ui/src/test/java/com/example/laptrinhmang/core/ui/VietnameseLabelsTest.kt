package com.example.laptrinhmang.core.ui

import com.example.laptrinhmang.core.model.UserStatus
import com.example.laptrinhmang.core.ui.utils.VietnameseLabels
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class VietnameseLabelsTest {

    @Test
    fun role_labels_return_valid_vietnamese_text() {
        val roles = listOf("ADMIN", "ROOM_MANAGER", "TRAINING_OFFICER", "LECTURER", "STUDENT", "DEAN", "APPROVER", "TECHNICIAN", "EXAM_OFFICE")
        roles.forEach { roleCode ->
            val label = VietnameseLabels.getRoleLabel(roleCode)
            assertNotEquals("Không xác định", label)
            assertNotEquals("", label)
            assertNotEquals(roleCode, label)
        }
    }

    @Test
    fun unknown_role_returns_khong_xac_dinh() {
        assertEquals("Không xác định", VietnameseLabels.getRoleLabel("UNKNOWN_ROLE_CODE"))
        assertEquals("Không xác định", VietnameseLabels.getRoleLabel(null as String?))
    }

    @Test
    fun user_status_labels_return_valid_vietnamese_text() {
        assertEquals("Đã kích hoạt", VietnameseLabels.getUserStatusLabel("ACTIVE"))
        assertEquals("Đã khóa", VietnameseLabels.getUserStatusLabel("LOCKED"))
        assertEquals("Chờ kích hoạt", VietnameseLabels.getUserStatusLabel("PENDING"))
        assertEquals("Đã kích hoạt", VietnameseLabels.getUserStatusLabel(UserStatus.ACTIVE))
        assertEquals("Không xác định", VietnameseLabels.getUserStatusLabel("RANDOM"))
    }

    @Test
    fun booking_status_labels_return_valid_vietnamese_text() {
        assertEquals("Chờ phê duyệt", VietnameseLabels.getBookingStatusLabel("PENDING"))
        assertEquals("Đã phê duyệt", VietnameseLabels.getBookingStatusLabel("APPROVED"))
        assertEquals("Đã từ chối", VietnameseLabels.getBookingStatusLabel("REJECTED"))
        assertEquals("Đã hủy", VietnameseLabels.getBookingStatusLabel("CANCELLED"))
        assertEquals("Không xác định", VietnameseLabels.getBookingStatusLabel("UNKNOWN"))
    }

    @Test
    fun room_status_labels_return_valid_vietnamese_text() {
        assertEquals("Sẵn sàng", VietnameseLabels.getRoomStatusLabel("AVAILABLE"))
        assertEquals("Đang bảo trì", VietnameseLabels.getRoomStatusLabel("MAINTENANCE"))
        assertEquals("Ngừng hoạt động", VietnameseLabels.getRoomStatusLabel("INACTIVE"))
        assertEquals("Không xác định", VietnameseLabels.getRoomStatusLabel(null))
    }

    @Test
    fun issue_severity_and_status_labels_return_valid_vietnamese_text() {
        assertEquals("Thấp", VietnameseLabels.getIssueSeverityLabel("LOW"))
        assertEquals("Khẩn cấp", VietnameseLabels.getIssueSeverityLabel("CRITICAL"))
        assertEquals("Đang xử lý", VietnameseLabels.getIssueStatusLabel("IN_PROGRESS"))
        assertEquals("Đã nghiệm thu", VietnameseLabels.getIssueStatusLabel("CLOSED"))
    }

    @Test
    fun checkin_status_labels_return_valid_vietnamese_text() {
        assertEquals("Đã nhận phòng", VietnameseLabels.getCheckInStatusLabel("CHECKED_IN"))
        assertEquals("Tự động đóng phiên", VietnameseLabels.getCheckInStatusLabel("AUTO_CLOSED"))
        assertEquals("Không xác định", VietnameseLabels.getCheckInStatusLabel("INVALID"))
    }
}
