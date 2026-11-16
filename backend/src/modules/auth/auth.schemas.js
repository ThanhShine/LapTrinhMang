const { z } = require('zod');

const loginSchema = z.object({
  email: z.string().email('Email không đúng định dạng trường (@dau.edu.vn)'),
  password: z.string().min(1, 'Mật khẩu không được để trống')
});

const changePasswordSchema = z.object({
  oldPassword: z.string().optional(),
  old_password: z.string().optional(),
  newPassword: z.string().optional(),
  new_password: z.string().optional()
}).transform(data => ({
  oldPassword: data.oldPassword || data.old_password,
  newPassword: data.newPassword || data.new_password
})).refine(data => Boolean(data.oldPassword && data.oldPassword.length > 0), {
  message: 'Vui lòng nhập mật khẩu hiện tại',
  path: ['oldPassword']
}).refine(data => Boolean(data.newPassword && data.newPassword.length >= 8 && /[a-zA-Z]/.test(data.newPassword) && /[\d\W]/.test(data.newPassword)), {
  message: 'Mật khẩu mới phải từ 8 ký tự trở lên, bao gồm chữ cái và số/ký tự đặc biệt',
  path: ['newPassword']
});

const updateProfileSchema = z.object({
  fullName: z.string().optional(),
  full_name: z.string().optional(),
  phone: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  avatar_url: z.string().nullable().optional()
}).transform(data => ({
  fullName: data.fullName || data.full_name,
  phone: data.phone,
  avatarUrl: data.avatarUrl || data.avatar_url
}));

const registerDeviceSchema = z.object({
  fcmToken: z.string().optional(),
  fcm_token: z.string().optional()
}).transform(data => ({
  fcmToken: data.fcmToken || data.fcm_token
}));

module.exports = {
  loginSchema,
  changePasswordSchema,
  updateProfileSchema,
  registerDeviceSchema
};
