const { z } = require('zod');

const loginSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z.string().min(1, 'Mật khẩu không được để trống')
});

const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, 'Vui lòng nhập mật khẩu cũ'),
  newPassword: z.string().min(8, 'Mật khẩu mới phải tối thiểu 8 ký tự')
    .refine(val => /[a-zA-Z]/.test(val) && /[\d\W]/.test(val), {
      message: 'Mật khẩu mới phải bao gồm chữ cái và số/ký tự đặc biệt'
    })
});

const updateProfileSchema = z.object({
  fullName: z.string().min(1, 'Họ tên không được để trống').optional(),
  phone: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional()
});

const registerDeviceSchema = z.object({
  fcmToken: z.string().min(1, 'fcmToken không được để trống')
});

module.exports = {
  loginSchema,
  changePasswordSchema,
  updateProfileSchema,
  registerDeviceSchema
};
