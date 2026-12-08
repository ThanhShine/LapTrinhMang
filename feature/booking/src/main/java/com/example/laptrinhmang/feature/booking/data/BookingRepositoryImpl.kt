package com.example.laptrinhmang.feature.booking.data

import com.example.laptrinhmang.core.model.ApiError
import com.example.laptrinhmang.core.model.ApiResponse
import com.example.laptrinhmang.core.model.Booking
import com.example.laptrinhmang.core.model.Building
import com.example.laptrinhmang.core.model.NetworkResult
import com.example.laptrinhmang.core.model.Room
import com.example.laptrinhmang.core.model.RoomScheduleItem
import com.example.laptrinhmang.core.model.RoomType
import com.example.laptrinhmang.core.network.BuildConfig
import com.example.laptrinhmang.core.network.TokenManager
import com.google.gson.Gson
import kotlinx.coroutines.flow.firstOrNull
import retrofit2.Response
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class BookingRepositoryImpl @Inject constructor(
    private val bookingApi: BookingApi,
    private val mockDataSource: BookingMockDataSource,
    private val tokenManager: TokenManager,
    private val gson: Gson
) : BookingRepository {

    private data class ServerErrorBody(
        val status: Int? = null,
        val code: String? = null,
        val message: String? = null,
        val errors: Map<String, String>? = null
    )

    override suspend fun getRooms(
        search: String?,
        buildingId: Long?,
        roomTypeId: Long?,
        minCapacity: Int?,
        status: String?,
        isFavorite: Boolean?
    ): NetworkResult<List<Room>> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(
                mockDataSource.getRooms(search, buildingId, roomTypeId, minCapacity, status, isFavorite)
            )
        }

        return try {
            val response = bookingApi.getRooms(
                search = search,
                buildingId = buildingId,
                roomTypeId = roomTypeId,
                minCapacity = minCapacity,
                status = status,
                isFavorite = isFavorite
            )
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!.items)
            } else {
                parseError(response, "Không thể tải danh sách phòng học")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tải danh sách phòng học")
        }
    }

    override suspend fun getRoomDetail(roomId: Long): NetworkResult<Room> {
        if (BuildConfig.USE_MOCK_DATA) {
            val room = mockDataSource.getRoomById(roomId)
            return if (room != null) NetworkResult.Success(room)
            else NetworkResult.Error(ApiError(404, message = "Không tìm thấy phòng."))
        }

        return try {
            val response = bookingApi.getRoomDetail(roomId)
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể tải chi tiết phòng học")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tải chi tiết phòng học")
        }
    }

    override suspend fun searchAvailableRooms(
        startTime: String,
        endTime: String,
        buildingId: Long?,
        roomTypeId: Long?,
        minCapacity: Int?,
        amenities: List<String>
    ): NetworkResult<List<Room>> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(
                mockDataSource.searchAvailableRooms(
                    startTime = startTime,
                    endTime = endTime,
                    buildingId = buildingId,
                    roomTypeId = roomTypeId,
                    minCapacity = minCapacity,
                    amenities = amenities
                )
            )
        }

        return try {
            val response = bookingApi.searchAvailableRooms(
                SearchAvailableRoomsRequest(
                    startTime = startTime,
                    endTime = endTime,
                    buildingId = buildingId,
                    roomTypeId = roomTypeId,
                    minCapacity = minCapacity,
                    amenities = amenities
                )
            )
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể tìm phòng trống")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tìm phòng trống")
        }
    }

    override suspend fun toggleFavorite(roomId: Long): NetworkResult<Boolean> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(mockDataSource.toggleFavorite(roomId))
        }

        return try {
            val response = bookingApi.toggleFavorite(roomId)
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!.isFavorite)
            } else {
                parseError(response, "Không thể cập nhật trạng thái yêu thích")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể cập nhật trạng thái yêu thích")
        }
    }

    override suspend fun getRoomSchedule(roomId: Long, date: String): NetworkResult<List<RoomScheduleItem>> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(mockDataSource.getRoomSchedule(roomId, date))
        }

        return try {
            val response = bookingApi.getRoomSchedule(roomId, date)
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể tải lịch sử dụng phòng")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tải lịch sử dụng phòng")
        }
    }

    override suspend fun createBooking(
        roomId: Long,
        startTime: String,
        endTime: String,
        purpose: String,
        attendeeCount: Int,
        isRecurring: Boolean,
        recurringRule: String?
    ): NetworkResult<Booking> {
        if (BuildConfig.USE_MOCK_DATA) {
            val currentUser = tokenManager.userFlow.firstOrNull()
            val userId = currentUser?.id ?: 4L
            val userFullName = currentUser?.fullName ?: "Nguyễn Văn Học (Sinh Viên)"
            return mockDataSource.createBooking(
                roomId = roomId,
                startTime = startTime,
                endTime = endTime,
                purpose = purpose,
                attendeeCount = attendeeCount,
                isRecurring = isRecurring,
                recurringRule = recurringRule,
                userId = userId,
                userFullName = userFullName
            )
        }

        return try {
            val response = bookingApi.createBooking(
                CreateBookingRequest(
                    roomId = roomId,
                    startTime = startTime,
                    endTime = endTime,
                    purpose = purpose,
                    attendeeCount = attendeeCount,
                    isRecurring = isRecurring,
                    recurringRule = recurringRule
                )
            )
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể tạo yêu cầu đặt phòng")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tạo yêu cầu đặt phòng")
        }
    }

    override suspend fun getMyBookings(status: String?): NetworkResult<List<Booking>> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(mockDataSource.getMyBookings(status))
        }

        return try {
            val response = bookingApi.getMyBookings(status)
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!.items)
            } else {
                parseError(response, "Không thể tải danh sách đơn đặt phòng")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tải danh sách đơn đặt phòng")
        }
    }

    override suspend fun updateBooking(
        bookingId: Long,
        startTime: String,
        endTime: String,
        purpose: String,
        attendeeCount: Int
    ): NetworkResult<Booking> {
        if (BuildConfig.USE_MOCK_DATA) {
            return mockDataSource.updateBooking(bookingId, startTime, endTime, purpose, attendeeCount)
        }

        return try {
            val response = bookingApi.updateBooking(
                bookingId,
                UpdateBookingRequest(startTime, endTime, purpose, attendeeCount)
            )
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể cập nhật yêu cầu đặt phòng")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể cập nhật yêu cầu đặt phòng")
        }
    }

    override suspend fun cancelBooking(bookingId: Long, reason: String): NetworkResult<Unit> {
        if (BuildConfig.USE_MOCK_DATA) {
            return mockDataSource.cancelBooking(bookingId, reason)
        }

        return try {
            val response = bookingApi.cancelBooking(bookingId, CancelBookingRequest(reason))
            if (response.isSuccessful) {
                NetworkResult.Success(Unit)
            } else {
                parseError(response, "Không thể hủy đơn đặt phòng")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể hủy đơn đặt phòng")
        }
    }

    override suspend fun getBuildings(): NetworkResult<List<Building>> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(mockDataSource.getBuildings())
        }

        return try {
            val response = bookingApi.getBuildings()
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể tải danh sách tòa nhà")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tải danh sách tòa nhà")
        }
    }

    override suspend fun createBuilding(name: String, code: String, floors: Int, desc: String?): NetworkResult<Building> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(mockDataSource.createBuilding(name, code, floors, desc))
        }

        return try {
            val response = bookingApi.createBuilding(CreateBuildingRequest(name, code, floors, desc))
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể tạo tòa nhà")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tạo tòa nhà")
        }
    }

    override suspend fun deleteBuilding(id: Long): NetworkResult<Unit> {
        if (BuildConfig.USE_MOCK_DATA) {
            mockDataSource.deleteBuilding(id)
            return NetworkResult.Success(Unit)
        }

        return try {
            val response = bookingApi.deleteBuilding(id)
            if (response.isSuccessful) {
                NetworkResult.Success(Unit)
            } else {
                parseError(response, "Không thể xóa tòa nhà")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể xóa tòa nhà")
        }
    }

    override suspend fun getRoomTypes(): NetworkResult<List<RoomType>> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(mockDataSource.getRoomTypes())
        }

        return try {
            val response = bookingApi.getRoomTypes()
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể tải danh sách loại phòng")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tải danh sách loại phòng")
        }
    }

    override suspend fun createRoomType(name: String, code: String, desc: String?): NetworkResult<RoomType> {
        if (BuildConfig.USE_MOCK_DATA) {
            return NetworkResult.Success(mockDataSource.createRoomType(name, code, desc))
        }

        return try {
            val response = bookingApi.createRoomType(CreateRoomTypeRequest(name, code, desc))
            if (response.isSuccessful && response.body()?.data != null) {
                NetworkResult.Success(response.body()!!.data!!)
            } else {
                parseError(response, "Không thể tạo loại phòng")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể tạo loại phòng")
        }
    }

    override suspend fun deleteRoomType(id: Long): NetworkResult<Unit> {
        if (BuildConfig.USE_MOCK_DATA) {
            mockDataSource.deleteRoomType(id)
            return NetworkResult.Success(Unit)
        }

        return try {
            val response = bookingApi.deleteRoomType(id)
            if (response.isSuccessful) {
                NetworkResult.Success(Unit)
            } else {
                parseError(response, "Không thể xóa loại phòng")
            }
        } catch (e: Exception) {
            mapException(e, "Không thể xóa loại phòng")
        }
    }

    private fun <T> parseError(response: Response<ApiResponse<T>>, fallbackMsg: String): NetworkResult.Error {
        val statusCode = response.code()
        val errorBody = runCatching { response.errorBody()?.string() }.getOrNull()
        val parsed = if (!errorBody.isNullOrBlank()) {
            runCatching { gson.fromJson(errorBody, ServerErrorBody::class.java) }.getOrNull()
        } else {
            null
        }
        val message = parsed?.message?.takeIf { it.isNotBlank() }
            ?: when (statusCode) {
                401 -> "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại"
                403 -> "Bạn không có quyền thực hiện thao tác này"
                404 -> "Không tìm thấy dữ liệu yêu cầu"
                409 -> "Khung giờ bạn chọn đã bị trùng lịch hoặc phòng đang tạm khóa"
                else -> "$fallbackMsg (HTTP $statusCode)"
            }
        return NetworkResult.Error(
            ApiError(
                statusCode = statusCode,
                code = parsed?.code,
                message = message,
                errors = parsed?.errors
            )
        )
    }

    private fun mapException(e: Exception, fallbackMsg: String): NetworkResult.Error {
        return when (e) {
            is IOException -> NetworkResult.Error(
                ApiError(
                    statusCode = 503,
                    code = "NETWORK_ERROR",
                    message = "Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng."
                )
            )
            else -> NetworkResult.Error(
                ApiError(
                    statusCode = 500,
                    code = "INTERNAL_ERROR",
                    message = e.localizedMessage ?: fallbackMsg
                )
            )
        }
    }
}
