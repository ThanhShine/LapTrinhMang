package com.example.laptrinhmang.feature.account

import com.example.laptrinhmang.core.model.ApiError
import com.example.laptrinhmang.core.model.NetworkResult
import com.example.laptrinhmang.core.model.Role
import com.example.laptrinhmang.core.model.User
import com.example.laptrinhmang.feature.account.data.AuthRepository
import com.example.laptrinhmang.feature.account.ui.login.LoginViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class LoginViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var fakeRepository: FakeAuthRepository
    private lateinit var viewModel: LoginViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        fakeRepository = FakeAuthRepository()
        viewModel = LoginViewModel(fakeRepository)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun login_with_empty_email_shows_error() = runTest {
        viewModel.onEmailChanged("")
        viewModel.onPasswordChanged("Password123@")
        viewModel.login()

        assertEquals("Vui lòng nhập Email trường.", viewModel.uiState.value.errorMessage)
    }

    @Test
    fun login_with_empty_password_shows_error() = runTest {
        viewModel.onEmailChanged("admin@dau.edu.vn")
        viewModel.onPasswordChanged("")
        viewModel.login()

        assertEquals("Vui lòng nhập mật khẩu.", viewModel.uiState.value.errorMessage)
    }

    @Test
    fun login_success_without_must_change_password_flag() = runTest {
        viewModel.onEmailChanged("admin@dau.edu.vn")
        viewModel.onPasswordChanged("Password123@")
        viewModel.login()

        testDispatcher.scheduler.advanceUntilIdle()

        assertNull(viewModel.uiState.value.errorMessage)
        assertNotNull(viewModel.uiState.value.loggedInUser)
        assertEquals("admin@dau.edu.vn", viewModel.uiState.value.loggedInUser?.email)
        assertEquals(Role.ADMIN, viewModel.uiState.value.loggedInUser?.role)
        assertFalse(viewModel.uiState.value.loggedInUser!!.mustChangePassword)
    }

    @Test
    fun login_success_with_must_change_password_flag_true() = runTest {
        viewModel.onEmailChanged("newuser@dau.edu.vn")
        viewModel.onPasswordChanged("TempPass123@")
        viewModel.login()

        testDispatcher.scheduler.advanceUntilIdle()

        assertNull(viewModel.uiState.value.errorMessage)
        assertNotNull(viewModel.uiState.value.loggedInUser)
        assertEquals("newuser@dau.edu.vn", viewModel.uiState.value.loggedInUser?.email)
        assertTrue(viewModel.uiState.value.loggedInUser!!.mustChangePassword)
    }

    @Test
    fun login_fails_with_403_forbidden_error() = runTest {
        viewModel.onEmailChanged("locked@dau.edu.vn")
        viewModel.onPasswordChanged("Password123@")
        viewModel.login()

        testDispatcher.scheduler.advanceUntilIdle()

        assertNotNull(viewModel.uiState.value.errorMessage)
        assertEquals("Tài khoản bị khóa hoặc cần đổi mật khẩu", viewModel.uiState.value.errorMessage)
    }

    @Test
    fun fill_mock_role_credentials_populates_correctly() {
        viewModel.fillMockRoleCredentials("ROOM_MANAGER")
        assertEquals("quanly@dau.edu.vn", viewModel.uiState.value.email)
        assertEquals("Password123@", viewModel.uiState.value.password)
    }
}

private class FakeAuthRepository : AuthRepository {
    override val currentUserFlow: Flow<User?> = flowOf(null)

    override suspend fun login(email: String, password: String): NetworkResult<User> {
        if (email.contains("locked")) {
            return NetworkResult.Error(ApiError(403, "PASSWORD_CHANGE_REQUIRED", "Tài khoản bị khóa hoặc cần đổi mật khẩu"))
        }

        val mustChangePass = email.contains("newuser")
        val user = User(
            id = 1,
            username = "user123",
            fullName = "Fake User",
            email = email,
            role = if (email.contains("admin")) Role.ADMIN else Role.STUDENT,
            mustChangePassword = mustChangePass
        )
        return NetworkResult.Success(user)
    }

    override suspend fun logout(): NetworkResult<Unit> = NetworkResult.Success(Unit)

    override suspend fun getProfile(): NetworkResult<User> {
        return NetworkResult.Success(
            User(id = 1, username = "test", fullName = "Test User", email = "test@dau.edu.vn", role = Role.STUDENT)
        )
    }

    override suspend fun updateProfile(fullName: String, phone: String?, avatarUrl: String?): NetworkResult<User> {
        return NetworkResult.Success(
            User(id = 1, username = "test", fullName = fullName, email = "test@dau.edu.vn", role = Role.STUDENT, phone = phone, avatarUrl = avatarUrl)
        )
    }

    override suspend fun changePassword(oldPassword: String, newPassword: String): NetworkResult<Unit> = NetworkResult.Success(Unit)
}
