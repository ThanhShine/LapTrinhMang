package com.example.laptrinhmang.feature.checkin.data

import com.example.laptrinhmang.core.model.ApiError
import com.example.laptrinhmang.core.model.NetworkResult
import com.example.laptrinhmang.core.model.ApiResponse
import com.example.laptrinhmang.core.network.BuildConfig
import com.example.laptrinhmang.feature.checkin.domain.model.CheckInResult
import com.example.laptrinhmang.feature.checkin.domain.model.CheckOutResult
import com.example.laptrinhmang.feature.checkin.domain.model.DepartmentUsage
import com.example.laptrinhmang.feature.checkin.domain.model.EquipmentStatus
import com.example.laptrinhmang.feature.checkin.domain.model.IssueSeverity
import com.example.laptrinhmang.feature.checkin.domain.model.IssueStatistics
import com.example.laptrinhmang.feature.checkin.domain.model.IssueStatus
import com.example.laptrinhmang.feature.checkin.domain.model.RoomEquipment
import com.example.laptrinhmang.feature.checkin.domain.model.RoomIssue
import com.example.laptrinhmang.feature.checkin.domain.model.RoomRating
import com.example.laptrinhmang.feature.checkin.domain.model.UsageStatistics
import com.example.laptrinhmang.feature.checkin.domain.repository.CheckInRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import com.google.gson.Gson
import retrofit2.Response
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class CheckInRepositoryImpl @Inject constructor(
    private val api: CheckInApi,
    private val mockDataSource: CheckInMockDataSource,
    private val gson: Gson = Gson()
) : CheckInRepository {

    private fun errorResult(msg: String, statusCode: Int = 400) =
        NetworkResult.Error(ApiError(statusCode = statusCode, message = msg))

    private fun <T> parseResponse(
        response: Response<ApiResponse<T>>,
        fallbackMessage: String
    ): NetworkResult<T> {
        if (response.isSuccessful) {
            val data = response.body()?.data
            if (data != null) return NetworkResult.Success(data)
        }

        val rawError = response.errorBody()?.string()
        val apiError = if (!rawError.isNullOrBlank()) {
            val parsed = runCatching {
                gson.fromJson(rawError, ApiResponse::class.java)
            }.getOrNull()
            if (parsed != null) {
                ApiError(
                    statusCode = response.code(),
                    code = parsed.code,
                    message = parsed.message ?: fallbackMessage,
                    errors = parsed.errors
                )
            } else {
                ApiError(response.code(), message = fallbackMessage)
            }
        } else {
            val body = response.body()
            ApiError(
                statusCode = response.code(),
                code = body?.code,
                message = body?.message ?: fallbackMessage
            )
        }
        return NetworkResult.Error(apiError)
    }

    private fun exceptionError(e: Exception, fallbackMessage: String): NetworkResult.Error {
        return errorResult(
            msg = e.message?.takeIf { it.isNotBlank() } ?: fallbackMessage,
            statusCode = 500
        )
    }

    override suspend fun checkIn(qrCode: String, bookingId: Long?): NetworkResult<CheckInResult> {
        if (BuildConfig.USE_MOCK_DATA) {
            return try {
                val response = mockDataSource.performCheckIn(CheckInRequest(qrCode = qrCode, bookingId = bookingId))
                NetworkResult.Success(CheckInResult(
                    bookingId = response.bookingId,
                    roomCode = response.roomCode,
                    roomName = response.roomName,
                    checkInTime = response.checkInTime,
                    expectedEndTime = response.expectedEndTime,
                    status = response.status
                ))
            } catch (e: Exception) {
                exceptionError(e, "Lỗi thực hiện check-in")
            }
        }
        return try {
            val result = parseResponse(
                api.checkIn(CheckInRequest(qrCode = qrCode, bookingId = bookingId)),
                "Check-in thất bại"
            )
            when (result) {
                is NetworkResult.Success -> NetworkResult.Success(CheckInResult(
                    bookingId = result.data.bookingId,
                    roomCode = result.data.roomCode,
                    roomName = result.data.roomName,
                    checkInTime = result.data.checkInTime,
                    expectedEndTime = result.data.expectedEndTime,
                    status = result.data.status
                ))
                is NetworkResult.Error -> result
                NetworkResult.Loading -> errorResult("Đang xử lý check-in")
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi thực hiện check-in")
        }
    }

    override suspend fun checkOut(bookingId: Long, note: String?): NetworkResult<CheckOutResult> {
        if (BuildConfig.USE_MOCK_DATA) {
            return try {
                val response = mockDataSource.performCheckOut(CheckOutRequest(bookingId = bookingId, note = note))
                NetworkResult.Success(CheckOutResult(
                    bookingId = response.bookingId,
                    roomCode = response.roomCode,
                    checkOutTime = response.checkOutTime,
                    durationMinutes = response.durationMinutes,
                    status = response.status
                ))
            } catch (e: Exception) {
                exceptionError(e, "Lỗi thực hiện trả phòng")
            }
        }
        return try {
            val result = parseResponse(api.checkOut(CheckOutRequest(bookingId, note)), "Trả phòng thất bại")
            when (result) {
                is NetworkResult.Success -> NetworkResult.Success(CheckOutResult(
                    result.data.bookingId, result.data.roomCode, result.data.checkOutTime,
                    result.data.durationMinutes, result.data.status
                ))
                is NetworkResult.Error -> result
                NetworkResult.Loading -> errorResult("Đang xử lý trả phòng")
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi thực hiện trả phòng")
        }
    }

    override suspend fun createIssue(
        roomCode: String,
        title: String,
        description: String,
        severity: IssueSeverity,
        images: List<String>
    ): NetworkResult<RoomIssue> {
        val request = CreateIssueRequest(
            roomId = null,
            roomCode = roomCode,
            title = title,
            description = description,
            severity = severity.name,
            images = images
        )
        if (BuildConfig.USE_MOCK_DATA) {
            return try {
                NetworkResult.Success(mockDataSource.createIssue(request).toDomain())
            } catch (e: Exception) {
                exceptionError(e, "Lỗi gửi báo cáo sự cố")
            }
        }
        return try {
            val result = parseResponse(api.createIssue(request), "Gửi báo cáo sự cố thất bại")
            when (result) {
                is NetworkResult.Success -> NetworkResult.Success(result.data.toDomain())
                is NetworkResult.Error -> result
                NetworkResult.Loading -> errorResult("Đang gửi báo cáo")
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi gửi báo cáo sự cố")
        }
    }

    override fun getIssues(status: String?, severity: String?, search: String?): Flow<NetworkResult<List<RoomIssue>>> = flow {
        emit(NetworkResult.Loading)
        if (BuildConfig.USE_MOCK_DATA) {
            try {
                emit(NetworkResult.Success(mockDataSource.getIssues(status, severity, search).map { it.toDomain() }))
            } catch (e: Exception) {
                emit(exceptionError(e, "Lỗi tải danh sách sự cố"))
            }
            return@flow
        }
        try {
            val result = parseResponse(api.getIssues(status, severity, search), "Không tải được danh sách sự cố")
            emit(when (result) {
                is NetworkResult.Success -> NetworkResult.Success(result.data.map { it.toDomain() })
                is NetworkResult.Error -> result
                NetworkResult.Loading -> errorResult("Đang tải danh sách sự cố")
            })
        } catch (e: Exception) {
            emit(exceptionError(e, "Lỗi tải danh sách sự cố"))
        }
    }

    override suspend fun assignIssue(
        issueId: Long,
        technicianId: Long,
        technicianName: String,
        note: String?
    ): NetworkResult<RoomIssue> {
        return try {
            val request = AssignIssueRequest(technicianId = technicianId, technicianName = technicianName, note = note)
            if (BuildConfig.USE_MOCK_DATA) {
                NetworkResult.Success(mockDataSource.assignIssue(issueId, request).toDomain())
            } else {
                val result = parseResponse(api.assignIssue(issueId, request), "Phân công xử lý thất bại")
                when (result) {
                    is NetworkResult.Success -> NetworkResult.Success(result.data.toDomain())
                    is NetworkResult.Error -> result
                    NetworkResult.Loading -> errorResult("Đang phân công")
                }
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi phân công xử lý sự cố")
        }
    }

    override suspend fun resolveIssue(
        issueId: Long,
        resolutionNote: String,
        acceptedBy: String
    ): NetworkResult<RoomIssue> {
        return try {
            val request = ResolveIssueRequest(resolutionNote = resolutionNote, acceptedBy = acceptedBy)
            if (BuildConfig.USE_MOCK_DATA) {
                NetworkResult.Success(mockDataSource.resolveIssue(issueId, request).toDomain())
            } else {
                val result = parseResponse(api.resolveIssue(issueId, request), "Nghiệm thu sự cố thất bại")
                when (result) {
                    is NetworkResult.Success -> NetworkResult.Success(result.data.toDomain())
                    is NetworkResult.Error -> result
                    NetworkResult.Loading -> errorResult("Đang nghiệm thu")
                }
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi nghiệm thu sự cố")
        }
    }

    override suspend fun submitRating(rating: RoomRating): NetworkResult<Unit> {
        return try {
            val request = CreateRatingRequest(
                bookingId = rating.bookingId,
                roomId = null,
                cleanlinessScore = rating.cleanlinessScore,
                equipmentScore = rating.equipmentScore,
                lightingScore = rating.lightingScore,
                overallScore = rating.overallScore,
                comment = rating.comment
            )
            if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.submitRating(request)
                NetworkResult.Success(Unit)
            } else {
                val response = api.submitRating(request)
                if (response.isSuccessful) {
                    NetworkResult.Success(Unit)
                } else {
                    val error = parseResponse(response, "Gửi đánh giá thất bại")
                    when (error) {
                        is NetworkResult.Error -> error
                        else -> errorResult("Gửi đánh giá thất bại", response.code())
                    }
                }
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi gửi đánh giá phòng")
        }
    }

    override fun getEquipment(roomCode: String?, status: String?): Flow<NetworkResult<List<RoomEquipment>>> = flow {
        emit(NetworkResult.Loading)
        if (BuildConfig.USE_MOCK_DATA) {
            try {
                emit(NetworkResult.Success(mockDataSource.getEquipment(roomCode, status).map { it.toDomain() }))
            } catch (e: Exception) {
                emit(exceptionError(e, "Lỗi tải danh sách thiết bị"))
            }
            return@flow
        }
        try {
            val result = parseResponse(api.getEquipment(roomCode, status), "Không tải được danh sách thiết bị")
            emit(when (result) {
                is NetworkResult.Success -> NetworkResult.Success(result.data.map { it.toDomain() })
                is NetworkResult.Error -> result
                NetworkResult.Loading -> errorResult("Đang tải thiết bị")
            })
        } catch (e: Exception) {
            emit(exceptionError(e, "Lỗi tải danh sách thiết bị"))
        }
    }

    override suspend fun createEquipment(equipment: RoomEquipment): NetworkResult<RoomEquipment> {
        return try {
            val dto = RoomEquipmentDto(
                id = equipment.id,
                code = equipment.code,
                name = equipment.name,
                category = equipment.category,
                roomCode = equipment.roomCode,
                roomName = equipment.roomName,
                status = equipment.status.name,
                serialNumber = equipment.serialNumber,
                installedDate = equipment.installedDate
            )
            if (BuildConfig.USE_MOCK_DATA) {
                NetworkResult.Success(mockDataSource.createEquipment(dto).toDomain())
            } else {
                val result = parseResponse(api.createEquipment(dto), "Tạo thiết bị thất bại")
                when (result) {
                    is NetworkResult.Success -> NetworkResult.Success(result.data.toDomain())
                    is NetworkResult.Error -> result
                    NetworkResult.Loading -> errorResult("Đang tạo thiết bị")
                }
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi tạo thiết bị")
        }
    }

    override suspend fun updateEquipment(equipment: RoomEquipment): NetworkResult<RoomEquipment> {
        return try {
            val dto = RoomEquipmentDto(
                id = equipment.id,
                code = equipment.code,
                name = equipment.name,
                category = equipment.category,
                roomCode = equipment.roomCode,
                roomName = equipment.roomName,
                status = equipment.status.name,
                serialNumber = equipment.serialNumber,
                installedDate = equipment.installedDate
            )
            if (BuildConfig.USE_MOCK_DATA) {
                NetworkResult.Success(mockDataSource.updateEquipment(equipment.id, dto).toDomain())
            } else {
                val result = parseResponse(api.updateEquipment(equipment.id, dto), "Cập nhật thiết bị thất bại")
                when (result) {
                    is NetworkResult.Success -> NetworkResult.Success(result.data.toDomain())
                    is NetworkResult.Error -> result
                    NetworkResult.Loading -> errorResult("Đang cập nhật thiết bị")
                }
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi cập nhật thiết bị")
        }
    }

    override suspend fun deleteEquipment(id: Long): NetworkResult<Unit> {
        return try {
            if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.deleteEquipment(id)
                NetworkResult.Success(Unit)
            } else {
                val response = api.deleteEquipment(id)
                if (response.isSuccessful) {
                    NetworkResult.Success(Unit)
                } else {
                    val error = parseResponse(response, "Xóa thiết bị thất bại")
                    when (error) {
                        is NetworkResult.Error -> error
                        else -> errorResult("Xóa thiết bị thất bại", response.code())
                    }
                }
            }
        } catch (e: Exception) {
            exceptionError(e, "Lỗi xóa thiết bị")
        }
    }

    override fun getUsageStatistics(): Flow<NetworkResult<UsageStatistics>> = flow {
        emit(NetworkResult.Loading)
        try {
            val dto = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.getUsageStatistics()
            } else {
                val result = parseResponse(api.getUsageStatistics(), "Không tải được thống kê sử dụng")
                when (result) {
                    is NetworkResult.Success -> result.data
                    is NetworkResult.Error -> {
                        emit(result)
                        return@flow
                    }
                    NetworkResult.Loading -> {
                        emit(errorResult("Đang tải thống kê"))
                        return@flow
                    }
                }
            }
            val domain = UsageStatistics(
                totalBookings = dto.totalBookings,
                totalHours = dto.totalHours,
                averageOccupancyRate = dto.averageOccupancyRate,
                topDepartments = dto.topDepartments.map {
                    DepartmentUsage(it.departmentName, it.usageCount, it.percentage)
                }
            )
            emit(NetworkResult.Success(domain))
        } catch (e: Exception) {
            emit(errorResult(e.message ?: "Lỗi tải thống kê sử dụng"))
        }
    }

    override fun getIssueStatistics(): Flow<NetworkResult<IssueStatistics>> = flow {
        emit(NetworkResult.Loading)
        try {
            val dto = if (BuildConfig.USE_MOCK_DATA) {
                mockDataSource.getIssueStatistics()
            } else {
                val result = parseResponse(api.getIssueStatistics(), "Không tải được thống kê sự cố")
                when (result) {
                    is NetworkResult.Success -> result.data
                    is NetworkResult.Error -> {
                        emit(result)
                        return@flow
                    }
                    NetworkResult.Loading -> {
                        emit(errorResult("Đang tải thống kê sự cố"))
                        return@flow
                    }
                }
            }
            val domain = IssueStatistics(
                totalIssues = dto.totalIssues,
                openIssues = dto.openIssues,
                resolvedIssues = dto.resolvedIssues,
                averageResolutionHours = dto.averageResolutionHours,
                categoryBreakdown = dto.categoryBreakdown
            )
            emit(NetworkResult.Success(domain))
        } catch (e: Exception) {
            emit(errorResult(e.message ?: "Lỗi tải thống kê sự cố"))
        }
    }

    private fun RoomIssueDto.toDomain() = RoomIssue(
        id = id,
        code = code,
        roomCode = roomCode,
        roomName = roomName,
        title = title,
        description = description,
        severity = when (severity.uppercase()) {
            "CRITICAL" -> IssueSeverity.CRITICAL
            "HIGH" -> IssueSeverity.HIGH
            "MEDIUM" -> IssueSeverity.MEDIUM
            else -> IssueSeverity.LOW
        },
        status = when (status.uppercase()) {
            "ASSIGNED" -> IssueStatus.ASSIGNED
            "RESOLVED" -> IssueStatus.RESOLVED
            "CLOSED" -> IssueStatus.CLOSED
            else -> IssueStatus.OPEN
        },
        reporterName = reporterName,
        assignedTo = assignedTo,
        resolutionNote = resolutionNote,
        images = images ?: emptyList(),
        createdAt = createdAt ?: ""
    )

    private fun RoomEquipmentDto.toDomain() = RoomEquipment(
        id = id,
        code = code,
        name = name,
        category = category,
        roomCode = roomCode,
        roomName = roomName,
        status = when (status.uppercase()) {
            "MAINTENANCE" -> EquipmentStatus.MAINTENANCE
            "BROKEN" -> EquipmentStatus.BROKEN
            else -> EquipmentStatus.ACTIVE
        },
        serialNumber = serialNumber ?: "",
        installedDate = installedDate ?: ""
    )
}
