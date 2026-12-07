package com.example.laptrinhmang.feature.approval

import com.example.laptrinhmang.core.model.NetworkResult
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
import com.example.laptrinhmang.feature.approval.data.repository.ApprovalRepositoryImpl
import com.example.laptrinhmang.feature.approval.domain.model.ApprovalStatus
import com.example.laptrinhmang.feature.approval.domain.usecase.BatchDecideApprovalsUseCase
import com.example.laptrinhmang.feature.approval.domain.usecase.DecideApprovalUseCase
import com.example.laptrinhmang.feature.approval.domain.usecase.LockRoomSlotUseCase
import com.example.laptrinhmang.feature.approval.domain.usecase.RoomCategoryUseCases
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ApprovalViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    private lateinit var mockDataSource: MockApprovalDataSource
    private lateinit var fakeApiService: ApprovalApiService
    private lateinit var repository: ApprovalRepositoryImpl
    private lateinit var decideApprovalUseCase: DecideApprovalUseCase
    private lateinit var batchDecideApprovalsUseCase: BatchDecideApprovalsUseCase
    private lateinit var lockRoomSlotUseCase: LockRoomSlotUseCase
    private lateinit var roomCategoryUseCases: RoomCategoryUseCases

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        mockDataSource = MockApprovalDataSource()

        // Fake ApprovalApiService ủy quyền về MockApprovalDataSource giúp chạy được cả mockDebug & devDebug unit test
        fakeApiService = object : ApprovalApiService {
            override suspend fun getPendingApprovals(page: Int, limit: Int, search: String?): ApiResponse<List<ApprovalItemDto>> =
                ApiResponse(200, "Thành công", mockDataSource.getPendingApprovals(search))

            override suspend fun decideApproval(id: String, request: ApprovalDecisionRequest): ApiResponse<ApprovalItemDto> =
                ApiResponse(200, "Thành công", mockDataSource.decideApproval(id, request))

            override suspend fun batchDecide(request: BatchApprovalRequest): ApiResponse<BatchApprovalResponseDto> =
                ApiResponse(200, "Thành công", mockDataSource.batchDecide(request))

            override suspend fun getCampusSchedule(date: String, building: String?): ApiResponse<CampusScheduleResponseDto> =
                ApiResponse(200, "Thành công", mockDataSource.getCampusSchedule(date, building))

            override suspend fun adjustSchedule(bookingId: String, request: AdjustScheduleRequest): ApiResponse<ApprovalItemDto> =
                ApiResponse(200, "Thành công", mockDataSource.adjustSchedule(bookingId, request))

            override suspend fun lockRoomSlot(roomId: String, request: LockScheduleRequest): ApiResponse<LockScheduleResponseDto> =
                ApiResponse(200, "Thành công", mockDataSource.lockRoomSlot(roomId, request))

            override suspend fun getApprovalRules(): ApiResponse<List<ApprovalRuleDto>> =
                ApiResponse(200, "Thành công", mockDataSource.getRules())

            override suspend fun updateApprovalRule(ruleId: String, rule: ApprovalRuleDto): ApiResponse<ApprovalRuleDto> =
                ApiResponse(200, "Thành công", mockDataSource.updateRule(ruleId, rule))

            override suspend fun sendReminder(bookingId: String): ApiResponse<Unit> =
                ApiResponse(200, "Thành công", Unit)

            override suspend fun getRoomCategories(): ApiResponse<List<RoomCategoryDto>> =
                ApiResponse(200, "Thành công", mockDataSource.getCategories())

            override suspend fun createRoomCategory(category: RoomCategoryDto): ApiResponse<RoomCategoryDto> =
                ApiResponse(201, "Thành công", mockDataSource.createCategory(category))

            override suspend fun updateRoomCategory(id: String, category: RoomCategoryDto): ApiResponse<RoomCategoryDto> =
                ApiResponse(200, "Thành công", mockDataSource.updateCategory(id, category))

            override suspend fun deleteRoomCategory(id: String): ApiResponse<Unit> {
                mockDataSource.deleteCategory(id)
                return ApiResponse(200, "Thành công", Unit)
            }
        }

        repository = ApprovalRepositoryImpl(fakeApiService, mockDataSource)
        decideApprovalUseCase = DecideApprovalUseCase(repository)
        batchDecideApprovalsUseCase = BatchDecideApprovalsUseCase(repository)
        lockRoomSlotUseCase = LockRoomSlotUseCase(repository)
        roomCategoryUseCases = RoomCategoryUseCases(repository)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `reject booking without reason should return error`() = runTest {
        val result = decideApprovalUseCase(
            id = "BK-2026-001",
            isApproved = false,
            reason = "" // Empty reason
        )

        assertTrue(result is NetworkResult.Error)
        assertEquals("Bắt buộc phải nhập lý do khi từ chối đơn đặt phòng!", (result as NetworkResult.Error).apiError.message)
    }

    @Test
    fun `approve booking should succeed and update status to APPROVED`() = runTest {
        val result = decideApprovalUseCase(
            id = "BK-2026-001",
            isApproved = true
        )

        assertTrue(result is NetworkResult.Success)
        val data = (result as NetworkResult.Success).data
        assertEquals(ApprovalStatus.APPROVED, data.status)
    }

    @Test
    fun `batch approve should return report with each item result`() = runTest {
        val ids = listOf("BK-2026-002", "BK-2026-003")
        val result = batchDecideApprovalsUseCase(
            bookingIds = ids,
            isApproved = true
        )

        assertTrue(result is NetworkResult.Success)
        val report = (result as NetworkResult.Success).data
        assertEquals(2, report.total)
        assertEquals(2, report.successCount)
        assertEquals(2, report.results.size)
        assertTrue(report.results.all { it.success })
    }

    @Test
    fun `lock room time slot should return affected bookings without deleting them`() = runTest {
        val result = lockRoomSlotUseCase(
            roomId = "P.302",
            startTime = "2026-11-20T07:00:00+07:00",
            endTime = "2026-11-20T12:00:00+07:00",
            reason = "Bảo trì nguồn điện",
            notifyAffected = true
        )

        assertTrue(result is NetworkResult.Success)
        val lockedResult = (result as NetworkResult.Success).data
        assertEquals("P.302", lockedResult.roomId)
        assertNotNull(lockedResult.affectedBookings)
        // Check that affected bookings are marked as NOT cancelled (không tự xóa)
        lockedResult.affectedBookings.forEach { booking ->
            assertFalse(booking.isCancelled)
        }
    }

    @Test
    fun `create and delete room category should update categories list`() = runTest {
        val createResult = roomCategoryUseCases.createCategory(
            name = "Phòng Studio VR/AR",
            description = "Trang thiết bị kính thực tế ảo hiện đại"
        )
        assertTrue(createResult is NetworkResult.Success)
        val created = (createResult as NetworkResult.Success).data
        assertEquals("Phòng Studio VR/AR", created.name)

        val deleteResult = roomCategoryUseCases.deleteCategory(created.id)
        assertTrue(deleteResult is NetworkResult.Success)
    }
}
