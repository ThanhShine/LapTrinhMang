package com.example.laptrinhmang.feature.approval.data.repository

import com.example.laptrinhmang.core.model.ApiError
import com.example.laptrinhmang.core.model.NetworkResult
import com.example.laptrinhmang.core.network.BuildConfig
import com.example.laptrinhmang.feature.approval.data.model.AdjustScheduleRequest
import com.example.laptrinhmang.feature.approval.data.model.ApiResponse
import com.example.laptrinhmang.feature.approval.data.model.ApprovalDecisionRequest
import com.example.laptrinhmang.feature.approval.data.model.ApprovalItemDto
import com.example.laptrinhmang.feature.approval.data.model.ApprovalRuleDto
import com.example.laptrinhmang.feature.approval.data.model.BatchApprovalRequest
import com.example.laptrinhmang.feature.approval.data.model.BatchApprovalResponseDto
import com.example.laptrinhmang.feature.approval.data.model.CampusScheduleResponseDto
import com.example.laptrinhmang.feature.approval.data.model.LockScheduleRequest
import com.example.laptrinhmang.feature.approval.data.model.LockScheduleResponseDto
import com.example.laptrinhmang.feature.approval.data.model.RoomCategoryDto
import com.example.laptrinhmang.feature.approval.data.remote.ApprovalApiService
import com.example.laptrinhmang.feature.approval.data.remote.MockApprovalDataSource
import com.example.laptrinhmang.feature.approval.domain.model.AffectedBooking
import com.example.laptrinhmang.feature.approval.domain.model.ApprovalItem
import com.example.laptrinhmang.feature.approval.domain.model.ApprovalPriority
import com.example.laptrinhmang.feature.approval.domain.model.ApprovalRule
import com.example.laptrinhmang.feature.approval.domain.model.ApprovalStatus
import com.example.laptrinhmang.feature.approval.domain.model.BatchApprovalResult
import com.example.laptrinhmang.feature.approval.domain.model.BatchApprovalSingleResult
import com.example.laptrinhmang.feature.approval.domain.model.CampusSchedule
import com.example.laptrinhmang.feature.approval.domain.model.LockedSlotResult
import com.example.laptrinhmang.feature.approval.domain.model.RoomCategory
import com.example.laptrinhmang.feature.approval.domain.model.RoomSchedule
import com.example.laptrinhmang.feature.approval.domain.model.RoomTimeSlot
import com.example.laptrinhmang.feature.approval.domain.repository.ApprovalRepository
import com.google.gson.Gson
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import retrofit2.HttpException
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ApprovalRepositoryImpl @Inject constructor(
    private val apiService: ApprovalApiService,
    private val mockDataSource: MockApprovalDataSource
) : ApprovalRepository {

    private val gson = Gson()

    private data class ServerErrorBody(
        val status: Int? = null,
        val code: String? = null,
        val message: String? = null
    )

    private fun errorResult(msg: String, statusCode: Int = 400, code: String? = null) =
        NetworkResult.Error(ApiError(statusCode = statusCode, code = code, message = msg))

    private fun mapException(e: Exception, fallbackMsg: String): NetworkResult.Error {
        return when (e) {
            is HttpException -> {
                val statusCode = e.code()
                val rawBody = runCatching { e.response()?.errorBody()?.string() }.getOrNull()
                val parsed = if (!rawBody.isNullOrBlank()) {
                    runCatching { gson.fromJson(rawBody, ServerErrorBody::class.java) }.getOrNull()
                } else {
                    null
                }
                val message = parsed?.message?.takeIf { it.isNotBlank() }
                    ?: when (statusCode) {
                        401 -> "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại"
                        403 -> "Bạn không có quyền thực hiện thao tác này"
                        404 -> "Không tìm thấy dữ liệu yêu cầu"
                        409 -> "Xung đột lịch hoặc phòng đang bị khóa"
                        else -> "$fallbackMsg (HTTP $statusCode)"
                    }
                errorResult(message, statusCode = statusCode, code = parsed?.code)
            }
            is IOException -> errorResult(
                msg = "Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.",
                statusCode = 503,
                code = "NETWORK_ERROR"
            )
            else -> errorResult(e.message ?: fallbackMsg)
        }
    }

    private fun <T> requireData(response: ApiResponse<T>, fallbackMsg: String): T {
        if (response.status !in 200..299) {
            throw IllegalStateException(response.message ?: fallbackMsg)
        }
        return response.data ?: throw IllegalStateException(response.message ?: fallbackMsg)
    }

    override fun getPendingApprovals(search: String?): Flow<NetworkResult<List<ApprovalItem>>> = flow {
        emit(NetworkResult.Loading)
        try {
            val dtoList = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.getPendingApprovals(search)
            } else {
                val cleanSearch = search?.takeIf { it.isNotBlank() }
                requireData(
                    apiService.getPendingApprovals(search = cleanSearch),
                    "Lỗi tải danh sách phê duyệt"
                )
            }
            emit(NetworkResult.Success(dtoList.map { it.toDomain() }))
        } catch (e: Exception) {
            emit(mapException(e, "Lỗi tải danh sách phê duyệt"))
        }
    }

    override suspend fun decideApproval(
        id: String,
        isApproved: Boolean,
        reason: String?,
        note: String?
    ): NetworkResult<ApprovalItem> {
        return try {
            val action = if (isApproved) "APPROVE" else "REJECT"
            val request = ApprovalDecisionRequest(action = action, reason = reason, note = note)
            val updatedDto = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.decideApproval(id, request)
            } else {
                requireData(
                    apiService.decideApproval(id, request),
                    "Lỗi phê duyệt đơn"
                )
            }
            NetworkResult.Success(updatedDto.toDomain())
        } catch (e: Exception) {
            mapException(e, "Lỗi phê duyệt đơn")
        }
    }

    override suspend fun batchDecide(
        bookingIds: List<String>,
        isApproved: Boolean,
        reason: String?
    ): NetworkResult<BatchApprovalResult> {
        return try {
            val action = if (isApproved) "APPROVE" else "REJECT"
            val request = BatchApprovalRequest(action = action, bookingIds = bookingIds, reason = reason)
            val responseDto = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.batchDecide(request)
            } else {
                requireData(
                    apiService.batchDecide(request),
                    "Lỗi xử lý duyệt hàng loạt"
                )
            }
            NetworkResult.Success(responseDto.toDomain())
        } catch (e: Exception) {
            mapException(e, "Lỗi xử lý duyệt hàng loạt")
        }
    }

    override fun getCampusSchedule(date: String, building: String?): Flow<NetworkResult<CampusSchedule>> = flow {
        emit(NetworkResult.Loading)
        try {
            val responseDto = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.getCampusSchedule(date, building)
            } else {
                val cleanBuilding = building?.takeIf { it.isNotBlank() && it != "Tất cả" }
                requireData(
                    apiService.getCampusSchedule(date = date, building = cleanBuilding),
                    "Lỗi tải lịch toàn trường"
                )
            }
            emit(NetworkResult.Success(responseDto.toDomain()))
        } catch (e: Exception) {
            emit(mapException(e, "Lỗi tải lịch toàn trường"))
        }
    }

    override suspend fun adjustSchedule(
        bookingId: String,
        newRoomId: String,
        newStartTime: String,
        newEndTime: String,
        adjustmentReason: String
    ): NetworkResult<ApprovalItem> {
        return try {
            val request = AdjustScheduleRequest(
                newRoomId = newRoomId,
                newStartTime = newStartTime,
                newEndTime = newEndTime,
                adjustmentReason = adjustmentReason
            )
            val updated = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.adjustSchedule(bookingId, request)
            } else {
                requireData(
                    apiService.adjustSchedule(bookingId, request),
                    "Lỗi điều chỉnh lịch đã duyệt"
                )
            }
            NetworkResult.Success(updated.toDomain())
        } catch (e: Exception) {
            mapException(e, "Lỗi điều chỉnh lịch đã duyệt")
        }
    }

    override suspend fun lockRoomSlot(
        roomId: String,
        startTime: String,
        endTime: String,
        reason: String,
        notifyAffected: Boolean
    ): NetworkResult<LockedSlotResult> {
        return try {
            val request = LockScheduleRequest(
                roomId = roomId,
                startTime = startTime,
                endTime = endTime,
                reason = reason,
                notifyAffectedUsers = notifyAffected
            )
            val res = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.lockRoomSlot(roomId, request)
            } else {
                requireData(
                    apiService.lockRoomSlot(roomId, request),
                    "Lỗi khóa khung giờ phòng"
                )
            }
            NetworkResult.Success(res.toDomain())
        } catch (e: Exception) {
            mapException(e, "Lỗi khóa khung giờ phòng")
        }
    }

    override fun getApprovalRules(): Flow<NetworkResult<List<ApprovalRule>>> = flow {
        emit(NetworkResult.Loading)
        try {
            val list = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.getRules()
            } else {
                requireData(
                    apiService.getApprovalRules(),
                    "Lỗi tải quy trình duyệt"
                )
            }
            emit(NetworkResult.Success(list.map { it.toDomain() }))
        } catch (e: Exception) {
            emit(mapException(e, "Lỗi tải quy trình duyệt"))
        }
    }

    override suspend fun updateApprovalRule(rule: ApprovalRule): NetworkResult<ApprovalRule> {
        return try {
            val dto = ApprovalRuleDto(
                id = rule.id,
                name = rule.name,
                description = rule.description,
                isEnabled = rule.isEnabled,
                targetRole = rule.targetRole,
                maxCapacity = rule.maxCapacity,
                autoApprove = rule.autoApprove,
                escalationHours = rule.escalationHours
            )
            val updated = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.updateRule(rule.id, dto)
            } else {
                requireData(
                    apiService.updateApprovalRule(rule.id, dto),
                    "Lỗi cập nhật cấu hình duyệt"
                )
            }
            NetworkResult.Success(updated.toDomain())
        } catch (e: Exception) {
            mapException(e, "Lỗi cập nhật cấu hình duyệt")
        }
    }

    override suspend fun sendReminder(bookingId: String): NetworkResult<Unit> {
        return try {
            if (BuildConfig.USE_MOCK_DATA) {
                NetworkResult.Success(Unit)
            } else {
                val res = apiService.sendReminder(bookingId)
                if (res.status in 200..299) {
                    NetworkResult.Success(Unit)
                } else {
                    errorResult(res.message ?: "Lỗi gửi thông báo nhắc duyệt", statusCode = res.status)
                }
            }
        } catch (e: Exception) {
            mapException(e, "Lỗi gửi thông báo nhắc duyệt")
        }
    }

    override fun getRoomCategories(): Flow<NetworkResult<List<RoomCategory>>> = flow {
        emit(NetworkResult.Loading)
        try {
            val list = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.getCategories()
            } else {
                requireData(
                    apiService.getRoomCategories(),
                    "Lỗi tải danh mục phòng"
                )
            }
            emit(NetworkResult.Success(list.map { it.toDomain() }))
        } catch (e: Exception) {
            emit(mapException(e, "Lỗi tải danh mục phòng"))
        }
    }

    override suspend fun createRoomCategory(name: String, description: String): NetworkResult<RoomCategory> {
        return try {
            val body = RoomCategoryDto(id = "", name = name, description = description)
            val created = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.createCategory(body)
            } else {
                requireData(
                    apiService.createRoomCategory(body),
                    "Lỗi tạo danh mục phòng"
                )
            }
            NetworkResult.Success(created.toDomain())
        } catch (e: Exception) {
            mapException(e, "Lỗi tạo danh mục phòng")
        }
    }

    override suspend fun updateRoomCategory(id: String, name: String, description: String): NetworkResult<RoomCategory> {
        return try {
            val body = RoomCategoryDto(id = id, name = name, description = description)
            val updated = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.updateCategory(id, body)
            } else {
                requireData(
                    apiService.updateRoomCategory(id, body),
                    "Lỗi cập nhật danh mục phòng"
                )
            }
            NetworkResult.Success(updated.toDomain())
        } catch (e: Exception) {
            mapException(e, "Lỗi cập nhật danh mục phòng")
        }
    }

    override suspend fun deleteRoomCategory(id: String): NetworkResult<Unit> {
        return try {
            if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.deleteCategory(id)
                NetworkResult.Success(Unit)
            } else {
                val res = apiService.deleteRoomCategory(id)
                if (res.status in 200..299) {
                    NetworkResult.Success(Unit)
                } else {
                    errorResult(res.message ?: "Lỗi xóa danh mục phòng", statusCode = res.status)
                }
            }
        } catch (e: Exception) {
            mapException(e, "Lỗi xóa danh mục phòng")
        }
    }

    // Mapper helpers
    private fun ApprovalItemDto.toDomain() = ApprovalItem(
        id = id,
        roomId = roomId,
        roomName = roomName,
        capacity = capacity,
        requesterId = requesterId,
        requesterName = requesterName,
        requesterRole = requesterRole,
        departmentName = departmentName,
        purpose = purpose,
        attendeesCount = attendeesCount,
        startTime = startTime,
        endTime = endTime,
        status = parseStatus(status),
        priority = parsePriority(priority),
        requiredEquipment = requiredEquipment ?: emptyList(),
        rejectionReason = rejectionReason,
        decidedBy = approvedBy,
        createdAt = createdAt ?: ""
    )

    private fun BatchApprovalResponseDto.toDomain() = BatchApprovalResult(
        total = total,
        successCount = successCount,
        failureCount = failureCount,
        results = results.map {
            BatchApprovalSingleResult(
                bookingId = it.bookingId,
                success = it.success,
                status = parseStatus(it.status),
                message = it.message
            )
        }
    )

    private fun CampusScheduleResponseDto.toDomain() = CampusSchedule(
        date = date,
        schedules = schedules.map { schedDto ->
            RoomSchedule(
                roomId = schedDto.roomId,
                roomName = schedDto.roomName,
                building = schedDto.building,
                floor = schedDto.floor ?: 1,
                timeSlots = schedDto.timeSlots.map { slotDto ->
                    RoomTimeSlot(
                        bookingId = slotDto.bookingId,
                        purpose = slotDto.purpose,
                        requesterName = slotDto.requesterName,
                        startTime = slotDto.startTime,
                        endTime = slotDto.endTime,
                        status = parseStatus(slotDto.status),
                        isLocked = slotDto.isLocked ?: false,
                        lockReason = slotDto.lockReason
                    )
                }
            )
        }
    )

    private fun LockScheduleResponseDto.toDomain() = LockedSlotResult(
        lockId = lockId,
        roomId = roomId,
        startTime = startTime,
        endTime = endTime,
        reason = reason,
        affectedBookings = affectedBookings?.map {
            AffectedBooking(
                bookingId = it.bookingId,
                requesterName = it.requesterName,
                requesterPhone = it.requesterPhone ?: "",
                purpose = it.purpose,
                status = parseStatus(it.status),
                isCancelled = it.isCancelled ?: false
            )
        } ?: emptyList()
    )

    private fun ApprovalRuleDto.toDomain() = ApprovalRule(
        id = id,
        name = name,
        description = description,
        isEnabled = isEnabled,
        targetRole = targetRole,
        maxCapacity = maxCapacity,
        autoApprove = autoApprove,
        escalationHours = escalationHours
    )

    private fun RoomCategoryDto.toDomain() = RoomCategory(
        id = id,
        name = name,
        description = description,
        roomCount = roomCount ?: 0
    )

    private fun parseStatus(status: String?): ApprovalStatus {
        return when (status?.uppercase()) {
            "APPROVED" -> ApprovalStatus.APPROVED
            "REJECTED" -> ApprovalStatus.REJECTED
            "CANCELLED" -> ApprovalStatus.CANCELLED
            "LOCKED" -> ApprovalStatus.LOCKED
            else -> ApprovalStatus.PENDING
        }
    }

    private fun parsePriority(priority: String?): ApprovalPriority {
        return when (priority?.uppercase()) {
            "URGENT" -> ApprovalPriority.URGENT
            "HIGH" -> ApprovalPriority.HIGH
            else -> ApprovalPriority.NORMAL
        }
    }
}
