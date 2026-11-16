class AppError extends Error {
  constructor(statusCode, code, message, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

class BadRequestError extends AppError {
  constructor(message = 'Dữ liệu không hợp lệ', details = null, code = 'BAD_REQUEST') {
    super(400, code, message, details);
  }
}

class UnauthorizedError extends AppError {
  constructor(message = 'Phiên đăng nhập hết hạn hoặc không hợp lệ, vui lòng đăng nhập lại', code = 'UNAUTHORIZED') {
    super(401, code, message);
  }
}

class ForbiddenError extends AppError {
  constructor(message = 'Bạn không có quyền thực hiện thao tác này', code = 'FORBIDDEN') {
    super(403, code, message);
  }
}

class PasswordChangeRequiredError extends AppError {
  constructor(message = 'Bạn phải đổi mật khẩu lần đầu trước khi tiếp tục sử dụng ứng dụng', code = 'PASSWORD_CHANGE_REQUIRED') {
    super(403, code, message);
  }
}

class ConflictError extends AppError {
  constructor(message = 'Trùng lịch hoặc dữ liệu đã bị thay đổi bởi thao tác khác, vui lòng tải lại', code = 'CONFLICT') {
    super(409, code, message);
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Không tìm thấy tài nguyên dữ liệu yêu cầu', code = 'NOT_FOUND') {
    super(404, code, message);
  }
}

module.exports = {
  AppError,
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  PasswordChangeRequiredError,
  ConflictError,
  NotFoundError
};
