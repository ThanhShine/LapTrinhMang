package com.example.laptrinhmang.feature.admin.ui.users

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.FileUpload
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.LockReset
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.laptrinhmang.core.model.User
import com.example.laptrinhmang.core.model.UserStatus
import com.example.laptrinhmang.core.ui.components.DauEmptyState
import com.example.laptrinhmang.core.ui.components.DauErrorState
import com.example.laptrinhmang.core.ui.components.DauLoadingState
import com.example.laptrinhmang.core.ui.utils.VietnameseLabels
import com.example.laptrinhmang.feature.admin.data.ImportCsvResult

@Composable
fun AdminUsersScreen(
    uiState: AdminUsersUiState,
    onSearchChanged: (String) -> Unit,
    onOpenAddDialog: () -> Unit,
    onCloseAddDialog: () -> Unit,
    onCreateUser: (email: String, fullName: String, role: String, deptId: Long) -> Unit,
    onOpenImportCsvDialog: () -> Unit,
    onCloseImportCsvDialog: () -> Unit,
    onImportCsv: (csvContent: String) -> Unit,
    onDismissTempPassword: () -> Unit,
    onToggleLock: (User) -> Unit,
    onResetPassword: (User) -> Unit,
    modifier: Modifier = Modifier
) {
    Scaffold(
        floatingActionButton = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onOpenImportCsvDialog) {
                    Icon(imageVector = Icons.Default.FileUpload, contentDescription = null)
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Nhập từ file CSV")
                }
                FloatingActionButton(onClick = onOpenAddDialog) {
                    Icon(imageVector = Icons.Default.Add, contentDescription = "Thêm người dùng")
                }
            }
        },
        modifier = modifier
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(16.dp)
        ) {
            OutlinedTextField(
                value = uiState.searchQuery,
                onValueChange = onSearchChanged,
                label = { Text("Tìm kiếm theo email hoặc họ tên") },
                leadingIcon = { Icon(imageVector = Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(16.dp))

            when {
                uiState.isLoading -> DauLoadingState()
                uiState.errorMessage != null -> DauErrorState(message = uiState.errorMessage)
                uiState.users.isEmpty() -> DauEmptyState(message = "Không tìm thấy người dùng nào")
                else -> {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(uiState.users, key = { it.id }) { user ->
                            val isLocked = user.status == UserStatus.LOCKED
                            val containerColor = if (isLocked) {
                                MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.3f)
                            } else {
                                MaterialTheme.colorScheme.surface
                            }

                            Card(
                                colors = CardDefaults.cardColors(containerColor = containerColor),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(16.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(text = user.fullName, style = MaterialTheme.typography.titleMedium)
                                        Text(
                                            text = "${user.email} | ${VietnameseLabels.getRoleLabel(user.role)}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                        if (user.mustChangePassword) {
                                            Text(
                                                text = "Yêu cầu đổi mật khẩu lần đầu",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.error
                                            )
                                        }
                                    }

                                    Row {
                                        IconButton(onClick = { onToggleLock(user) }) {
                                            Icon(
                                                imageVector = if (isLocked) Icons.Default.LockOpen else Icons.Default.Lock,
                                                contentDescription = if (isLocked) "Mở khóa" else "Khóa",
                                                tint = if (isLocked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
                                            )
                                        }
                                        IconButton(onClick = { onResetPassword(user) }) {
                                            Icon(
                                                imageVector = Icons.Default.LockReset,
                                                contentDescription = "Đặt lại mật khẩu"
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (uiState.showAddDialog) {
        AddUserDialog(onDismiss = onCloseAddDialog, onSave = onCreateUser)
    }

    if (uiState.showImportCsvDialog) {
        ImportCsvDialog(
            result = uiState.csvImportResult,
            onDismiss = onCloseImportCsvDialog,
            onImport = onImportCsv
        )
    }

    uiState.createdTempPassword?.let { tempPass ->
        TempPasswordDialog(
            title = "Tài khoản đã tạo thành công",
            message = "Mật khẩu tạm đã được tạo cho người dùng mới. Vui lòng sao chép và cung cấp cho người dùng. Mật khẩu này chỉ hiển thị đúng MỘT lần:",
            tempPassword = tempPass,
            onDismiss = onDismissTempPassword
        )
    }

    uiState.resetTempPassword?.let { tempPass ->
        TempPasswordDialog(
            title = "Đặt lại mật khẩu thành công",
            message = "Mật khẩu tạm mới đã được tạo. Vui lòng sao chép và cung cấp cho người dùng. Mật khẩu chỉ hiển thị đúng MỘT lần:",
            tempPassword = tempPass,
            onDismiss = onDismissTempPassword
        )
    }
}

@Composable
private fun AddUserDialog(
    onDismiss: () -> Unit,
    onSave: (email: String, fullName: String, role: String, deptId: Long) -> Unit
) {
    var fullName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var selectedRoleCode by remember { mutableStateOf("STUDENT") }
    var roleDropdownExpanded by remember { mutableStateOf(false) }

    val roleOptions = listOf(
        "STUDENT" to "Sinh viên",
        "LECTURER" to "Giảng viên",
        "ROOM_MANAGER" to "Quản lý phòng",
        "TRAINING_OFFICER" to "Cán bộ Phòng Đào tạo",
        "DEAN" to "Trưởng khoa",
        "APPROVER" to "Người phê duyệt",
        "TECHNICIAN" to "Kỹ thuật viên",
        "EXAM_OFFICE" to "Phòng khảo thí",
        "ADMIN" to "Quản trị hệ thống"
    )

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Thêm tài khoản mới (Cấp mật khẩu tạm)") },
        text = {
            Column {
                OutlinedTextField(
                    value = fullName,
                    onValueChange = { fullName = it },
                    label = { Text("Họ và tên") },
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("Email trường (@dau.edu.vn)") },
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(8.dp))

                // Role Dropdown with Overlay Box for Reliable Click Capture
                Box(modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = roleOptions.find { it.first == selectedRoleCode }?.second ?: "Sinh viên",
                        onValueChange = {},
                        enabled = false,
                        label = { Text("Vai trò") },
                        trailingIcon = {
                            IconButton(onClick = { roleDropdownExpanded = true }) {
                                Icon(imageVector = Icons.Default.ArrowDropDown, contentDescription = "Chọn vai trò")
                            }
                        },
                        colors = OutlinedTextFieldDefaults.colors(
                            disabledTextColor = MaterialTheme.colorScheme.onSurface,
                            disabledBorderColor = MaterialTheme.colorScheme.outline,
                            disabledLabelColor = MaterialTheme.colorScheme.onSurfaceVariant,
                            disabledTrailingIconColor = MaterialTheme.colorScheme.onSurfaceVariant
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .clickable { roleDropdownExpanded = true }
                    )
                    DropdownMenu(
                        expanded = roleDropdownExpanded,
                        onDismissRequest = { roleDropdownExpanded = false }
                    ) {
                        roleOptions.forEach { (code, label) ->
                            DropdownMenuItem(
                                text = { Text(label) },
                                onClick = {
                                    selectedRoleCode = code
                                    roleDropdownExpanded = false
                                }
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "* Hệ thống sẽ tự động sinh mật khẩu tạm ngẫu nhiên và bắt buộc người dùng đổi mật khẩu khi đăng nhập lần đầu.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onSave(email, fullName, selectedRoleCode, 10L) },
                enabled = email.isNotBlank() && fullName.isNotBlank()
            ) {
                Text("Tạo tài khoản")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Hủy") }
        }
    )
}

@Composable
private fun ImportCsvDialog(
    result: ImportCsvResult?,
    onDismiss: () -> Unit,
    onImport: (csvContent: String) -> Unit
) {
    var csvText by remember {
        mutableStateOf(
            "email,full_name,role,department_id\n" +
            "sv.2051220091@dau.edu.vn,Nguyễn Văn Sinh,STUDENT,10\n" +
            "gv.tranvan@dau.edu.vn,Trần Văn Giảng,LECTURER,10"
        )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Nhập danh sách tài khoản từ file CSV") },
        text = {
            Column {
                if (result == null) {
                    Text(
                        text = "Cấu trúc CSV (Dòng đầu là tiêu đề):\nemail,full_name,role,department_id",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = csvText,
                        onValueChange = { csvText = it },
                        label = { Text("Nội dung dữ liệu CSV") },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(180.dp)
                    )
                } else {
                    Text(
                        text = "Kết quả nhập CSV (${result.successCount}/${result.totalRows} dòng thành công):",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    LazyColumn(modifier = Modifier.height(200.dp)) {
                        items(result.results) { item ->
                            val isSuccess = item.status == "SUCCESS"
                            Column(modifier = Modifier.padding(vertical = 4.dp)) {
                                Text(
                                    text = "Dòng ${item.line}: ${item.email} - ${if (isSuccess) "THÀNH CÔNG" else "THẤT BẠI"}",
                                    fontWeight = FontWeight.Bold,
                                    color = if (isSuccess) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                                    style = MaterialTheme.typography.bodySmall
                                )
                                if (isSuccess && item.temporaryPassword != null) {
                                    Text(
                                        text = "Mật khẩu tạm: ${item.temporaryPassword}",
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                }
                                if (!isSuccess && item.errorMessage != null) {
                                    Text(
                                        text = "Lỗi: ${item.errorMessage}",
                                        color = MaterialTheme.colorScheme.error,
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            if (result == null) {
                TextButton(
                    onClick = { onImport(csvText) },
                    enabled = csvText.isNotBlank()
                ) {
                    Text("Bắt đầu nhập")
                }
            } else {
                TextButton(onClick = onDismiss) {
                    Text("Đóng")
                }
            }
        },
        dismissButton = {
            if (result == null) {
                TextButton(onClick = onDismiss) { Text("Hủy") }
            }
        }
    )
}

@Composable
private fun TempPasswordDialog(
    title: String,
    message: String,
    tempPassword: String,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column {
                Text(text = message, style = MaterialTheme.typography.bodyMedium)
                Spacer(modifier = Modifier.height(16.dp))
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = tempPassword,
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            }
        },
        confirmButton = {
            Button(onClick = onDismiss) { Text("Đã sao chép & Đóng") }
        }
    )
}
