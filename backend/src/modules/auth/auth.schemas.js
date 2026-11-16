const { z } = require('zod');

const loginSchema = z.object({
  email: z.string().email('Email không đúng định dạng trường (@dau.edu.vn)'),
  password: z.string().min(1, 'Mật khẩu không được để trống')
});

const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại'),
  newPassword: z.string()
    .min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự')
    .refine(val => /[a-zA-Z]/.test(val) && /[\d\W]/.test(val), {
      message: 'Mật khẩu mới phải bao gồm cả chữ cái và chữ số hoặc ký tự đặc biệt'
    })
});

const updateProfileSchema = z.object({
  fullName: z.string().min(1, 'Họ và tên không được để trống').optional(),
  phone: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional()
});

const registerDeviceSchema = z.object({
  fcmToken: z.string().min(1, 'Token thiết bị FCM không được để trống')
});

module.exports = {
  loginSchema,
  changePasswordSchema,
  updateProfileSchema,
  registerDeviceSchema
};
