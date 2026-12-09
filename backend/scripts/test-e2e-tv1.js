require('dotenv').config();
const assert = require('assert');
const http = require('http');
const app = require('../src/app');
const { pool } = require('../src/config/db');

async function requestJson(baseUrl, method, path, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function runE2E() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  let createdUserId = null;

  try {
    console.log(`=== BẮT ĐẦU KIỂM THỬ END-TO-END TV1 (${baseUrl}) ===`);

    // 1. Health check (Server + MySQL)
    const health = await requestJson(baseUrl, 'GET', '/health');
    assert.strictEqual(health.status, 200, 'Health check phải trả 200');
    console.log('1. [PASS] GET /health ->', health.json.data);

    // 2. Đăng nhập tài khoản Admin
    const adminLogin = await requestJson(baseUrl, 'POST', '/auth/login', {
      email: 'admin',
      password: 'Password123@'
    });
    assert.strictEqual(adminLogin.status, 200, 'Admin login phải trả 200');
    const adminToken = adminLogin.json.data.access_token;
    assert.ok(adminToken, 'Phải có access_token');
    console.log('2. [PASS] POST /auth/login (admin) -> role:', adminLogin.json.data.user.role);

    // 3. Admin tạo tài khoản mới (must_change_password = 1)
    const testEmail = `e2e_tv1_${Date.now()}@dau.edu.vn`;
    const createRes = await requestJson(
      baseUrl,
      'POST',
      '/admin/users',
      {
        email: testEmail,
        full_name: 'Sinh Viên Test E2E',
        role: 'STUDENT',
        department_id: 4
      },
      adminToken
    );
    assert.strictEqual(createRes.status, 201, 'Tạo user phải trả 201');
    createdUserId = createRes.json.data.user_id;
    const tempPassword = createRes.json.data.temporary_password;
    console.log(`3. [PASS] POST /admin/users -> user_id=${createdUserId}, temp_pass=${tempPassword}`);

    // 4. Kiểm tra bản ghi thực tế trong MySQL
    const [dbRows] = await pool.query(
      'SELECT id, email, status, must_change_password FROM users WHERE id = ?',
      [createdUserId]
    );
    assert.strictEqual(dbRows.length, 1);
    assert.strictEqual(dbRows[0].must_change_password, 1);
    console.log('4. [PASS] MySQL verify -> must_change_password = 1');

    // 5. User mới đăng nhập bằng mật khẩu tạm -> bị chặn 403 PASSWORD_CHANGE_REQUIRED khi gọi /account/profile
    const userLogin = await requestJson(baseUrl, 'POST', '/auth/login', {
      email: testEmail,
      password: tempPassword
    });
    assert.strictEqual(userLogin.status, 200);
    assert.strictEqual(userLogin.json.data.user.must_change_password, true);
    const userToken = userLogin.json.data.access_token;

    const blockedProfile = await requestJson(baseUrl, 'GET', '/account/profile', null, userToken);
    assert.strictEqual(blockedProfile.status, 403, 'Phải bị chặn 403 khi chưa đổi mật khẩu tạm');
    assert.strictEqual(blockedProfile.json.code, 'PASSWORD_CHANGE_REQUIRED');
    console.log('5. [PASS] GET /account/profile bị chặn 403 PASSWORD_CHANGE_REQUIRED');

    // 6. User mới đổi mật khẩu
    const changePass = await requestJson(
      baseUrl,
      'PUT',
      '/account/change-password',
      {
        old_password: tempPassword,
        new_password: 'NewPassword123@'
      },
      userToken
    );
    assert.strictEqual(changePass.status, 200);
    console.log('6. [PASS] PUT /account/change-password -> 200 OK');

    // 7. Gọi lại /account/profile -> thành công 200 OK & must_change_password = false
    const allowedProfile = await requestJson(baseUrl, 'GET', '/account/profile', null, userToken);
    assert.strictEqual(allowedProfile.status, 200);
    assert.strictEqual(allowedProfile.json.data.must_change_password, false);
    console.log('7. [PASS] GET /account/profile sau khi đổi mật khẩu -> 200 OK, status:', allowedProfile.json.data.status);

    // 8. Admin kiểm tra Audit Logs, Roles, Departments, Notifications
    const rolesRes = await requestJson(baseUrl, 'GET', '/admin/roles', null, adminToken);
    assert.strictEqual(rolesRes.status, 200);
    assert.ok(rolesRes.json.data.length >= 9);

    const deptsRes = await requestJson(baseUrl, 'GET', '/admin/departments', null, adminToken);
    assert.strictEqual(deptsRes.status, 200);
    assert.ok(deptsRes.json.data.length >= 1);

    const auditRes = await requestJson(baseUrl, 'GET', '/admin/audit-logs?action=ADMIN_CREATE_USER', null, adminToken);
    assert.strictEqual(auditRes.status, 200);
    assert.ok(auditRes.json.data.items.length >= 1);

    const notifRes = await requestJson(baseUrl, 'GET', '/notifications', null, adminToken);
    assert.strictEqual(notifRes.status, 200);
    console.log(
      `8. [PASS] Admin APIs OK (roles=${rolesRes.json.data.length}, audit_logs=${auditRes.json.data.pagination.total_items}, notifications=${notifRes.json.data.pagination.total_items})`
    );

    console.log('=== TẤT CẢ 8 BƯỚC KIỂM THỬ END-TO-END TV1 ĐẠT 100% PASS ===');
  } finally {
    if (createdUserId) {
      await pool.query('DELETE FROM users WHERE id = ?', [createdUserId]);
    }
    server.close();
    await pool.end();
  }
}

runE2E().catch((err) => {
  console.error('[E2E FAILED]', err);
  process.exit(1);
});
