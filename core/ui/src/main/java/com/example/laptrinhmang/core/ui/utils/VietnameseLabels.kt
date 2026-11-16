package com.example.laptrinhmang.core.ui.utils

import com.example.laptrinhmang.core.model.Role
import com.example.laptrinhmang.core.model.UserStatus

object VietnameseLabels {

    fun getRoleLabel(roleCode: String?): String {
        if (roleCode.isNullOrBlank()) return "Không xác định"
        return when (roleCode.trim().uppercase()) {
            "ADMIN" -> "Quản trị hệ thống"
            "ROOM_MANAGER" -> "Quản lý phòng"
            "TRAINING_OFFICER" -> "Cán bộ Phòng Đào tạo"
            "LECTURER" -> "Giảng viên"
            "STUDENT" -> "Sinh viên"
            "DEAN" -> "Trưởng khoa"
            "APPROVER" -> "Người phê duyệt"
            "TECHNICIAN" -> "Kỹ thuật viên"
            "EXAM_OFFICE" -> "Phòng khảo thí"
            else -> "Không xác định"
        }
    }

    fun getRoleLabel(role: Role?): String {
        if (role == null) return "Không xác định"
        return role.displayName
    }

    fun getUserStatusLabel(status: String?): String {
        if (status.isNullOrBlank()) return "Không xác định"
        return when (status.trim().uppercase()) {
            "ACTIVE" -> "Đã kích hoạt"
            "LOCKED" -> "Đã khóa"
            "PENDING" -> "Chờ kích hoạt"
            else -> "Không xác định"
        }
    }

    fun getUserStatusLabel(status: UserStatus?): String {
        if (status == null) return "Không xác định"
        return when (status) {
            UserStatus.ACTIVE -> "Đã kích hoạt"
            UserStatus.LOCKED -> "Đã khóa"
            UserStatus.PENDING -> "Chờ kích hoạt"
        }
    }

    fun getBookingStatusLabel(status: String?): String {
        if (status.isNullOrBlank()) return "Không xác định"
        return when (status.trim().uppercase()) {
            "PENDING" -> "Chờ phê duyệt"
            "APPROVED" -> "Đã phê duyệt"
            "REJECTED" -> "Đã từ chối"
            "CANCELLED" -> "Đã hủy"
            else -> "Không xác định"
        }
    }

    fun getRoomStatusLabel(status: String?): String {
        if (status.isNullOrBlank()) return "Không xác định"
        return when (status.trim().uppercase()) {
            "AVAILABLE" -> "Sẵn sàng"
            "MAINTENANCE" -> "Đang bảo trì"
            "INACTIVE" -> "Ngừng hoạt động"
            else -> "Không xác định"
        }
    }

    fun getIssueSeverityLabel(severity: String?): String {
        if (severity.isNullOrBlank()) return "Không xác định"
        return when (severity.trim().uppercase()) {
            "LOW" -> "Thấp"
            "MEDIUM" -> "Trung bình"
            "HIGH" -> "Cao"
            "CRITICAL" -> "Khẩn cấp"
            else -> "Không xác định"
        }
    }

    fun getIssueStatusLabel(status: String?): String {
        if (status.isNullOrBlank()) return "Không xác định"
        return when (status.trim().uppercase()) {
            "PENDING" -> "Chờ tiếp nhận"
            "ASSIGNED" -> "Đã phân công"
            "IN_PROGRESS" -> "Đang xử lý"
            "RESOLVED" -> "Đã giải quyết"
            "CLOSED" -> "Đã nghiệm thu"
            else -> "Không xác định"
        }
    }

    fun getCheckInStatusLabel(status: String?): String {
        if (status.isNullOrBlank()) return "Không xác định"
        return when (status.trim().uppercase()) {
            "CHECKED_IN" -> "Đã nhận phòng"
            "CHECKED_OUT" -> "Đã trả phòng"
            "AUTO_CLOSED" -> "Tự động đóng phiên"
            "NO_SHOW" -> "Không đến nhận phòng"
            else -> "Không xác định"
        }
    }
}
