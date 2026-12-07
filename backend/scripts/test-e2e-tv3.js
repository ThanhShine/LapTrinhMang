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

async function runE2ETv3() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const createdBookingIds = [];
  let createdLockId = null;
  let createdCategoryId = null;
  let originalRuleState = null;

  try {
    console.log(`=== BẮT ĐẦU KIỂM THỬ END-TO-END TV3 APPROVAL (${baseUrl}) ===`);

    // 1. Đăng nhập tài khoản Quản lý phòng (quanly) và Sinh viên (2051220001)
    const managerLogin = await requestJson(baseUrl, 'POST', '/auth/login', {
      email: 'quanly',
      password: 'Password123@'
    });
    assert.strictEqual(managerLogin.status, 200, 'Login quanly phải trả 200');
    const managerToken = managerLogin.json.data.access_token;

    const studentLogin = await requestJson(baseUrl, 'POST', '/auth/login', {
      email: '2051220001',
      password: 'Password123@'
    });
    assert.strictEqual(studentLogin.status, 200, 'Login student phải trả 200');
    const studentToken = studentLogin.json.data.access_token;
    const studentId = studentLogin.json.data.user.id;
    console.log('1. [PASS] Đăng nhập quanly (ROOM_MANAGER) & student (STUDENT)');

    // Chèn 3 đơn test tạm thời để kiểm thử đầy đủ Transaction duyệt/từ chối/duyệt hàng loạt/trùng lịch
    const code1 = `BK-E2E-${Date.now()}-1`;
    const code2 = `BK-E2E-${Date.now()}-2`;
    const code3 = `BK-E2E-${Date.now()}-3`; // Trùng giờ với code2 để test conflict batch-decide

    const [ins1] = await pool.query(
      `INSERT INTO bookings (booking_code, room_id, user_id, title, purpose, attendee_count, start_time, end_time, status)
       VALUES (?, 1, ?, 'E2E Test Đơn 1', 'Học nhóm E2E 1', 25, '2026-12-25 08:00:00', '2026-12-25 10:00:00', 'PENDING')`,
      [code1, studentId]
    );
    const [ins2] = await pool.query(
      `INSERT INTO bookings (booking_code, room_id, user_id, title, purpose, attendee_count, start_time, end_time, status)
       VALUES (?, 1, ?, 'E2E Test Đơn 2', 'Học nhóm E2E 2', 30, '2026-12-25 13:00:00', '2026-12-25 15:00:00', 'PENDING')`,
      [code2, studentId]
    );
    const [ins3] = await pool.query(
      `INSERT INTO bookings (booking_code, room_id, user_id, title, purpose, attendee_count, start_time, end_time, status)
       VALUES (?, 1, ?, 'E2E Test Đơn 3 (Conflict)', 'Học nhóm E2E 3', 35, '2026-12-25 14:00:00', '2026-12-25 16:00:00', 'PENDING')`,
      [code3, studentId]
    );
    createdBookingIds.push(ins1.insertId, ins2.insertId, ins3.insertId);

    // 2. GET /approvals/pending
    const pendingRes = await requestJson(baseUrl, 'GET', `/approvals/pending?search=${encodeURIComponent(code1)}`, null, managerToken);
    assert.strictEqual(pendingRes.status, 200);
    assert.ok(Array.isArray(pendingRes.json.data) && pendingRes.json.data.length === 1);
    assert.strictEqual(pendingRes.json.data[0].id, code1);
    console.log('2. [PASS] GET /approvals/pending?search=... -> trả đúng danh sách Array DTO');

    // 3. POST /approvals/:id/decide (REJECT không lý do -> 400 REASON_REQUIRED)
    const badReject = await requestJson(baseUrl, 'POST', `/approvals/${code1}/decide`, { action: 'REJECT', reason: '' }, managerToken);
    assert.strictEqual(badReject.status, 400);
    assert.strictEqual(badReject.json.code, 'REASON_REQUIRED');

    // POST /approvals/:id/decide (APPROVE thành công -> cập nhật DB + approval_logs + notifications)
    const approveRes = await requestJson(
      baseUrl,
      'POST',
      `/approvals/${code1}/decide`,
      { action: 'APPROVE', note: 'Đồng ý cấp phòng A301' },
      managerToken
    );
    assert.strictEqual(approveRes.status, 200);
    assert.strictEqual(approveRes.json.data.status, 'APPROVED');

    // Kiểm tra DB bảng bookings, approval_logs, notifications
    const [[bkRow]] = await pool.query('SELECT status FROM bookings WHERE id = ?', [ins1.insertId]);
    assert.strictEqual(bkRow.status, 'APPROVED');
    const [logRows] = await pool.query("SELECT action FROM approval_logs WHERE booking_id = ? AND action = 'APPROVE'", [ins1.insertId]);
    assert.strictEqual(logRows.length, 1);
    const notifStudentRes = await requestJson(baseUrl, 'GET', '/notifications', null, studentToken);
    assert.strictEqual(notifStudentRes.status, 200);
    assert.ok(notifStudentRes.json.data.items.some((n) => n.target_id === code1));
    console.log('3. [PASS] POST /approvals/:id/decide (Transaction bookings + approval_logs + notifications cho sinh viên)');

    // 4. POST /approvals/batch-decide (1 thành công, 1 xung đột)
    const batchRes = await requestJson(
      baseUrl,
      'POST',
      '/approvals/batch-decide',
      { action: 'APPROVE', booking_ids: [code2, code3] },
      managerToken
    );
    assert.strictEqual(batchRes.status, 200);
    assert.strictEqual(batchRes.json.data.total, 2);
    assert.strictEqual(batchRes.json.data.success_count, 1);
    assert.strictEqual(batchRes.json.data.failure_count, 1);
    console.log('4. [PASS] POST /approvals/batch-decide -> success=1, failure=1 (chặn trùng lịch đơn 3)');

    // 5. GET /approvals/campus-schedule
    const schedRes = await requestJson(baseUrl, 'GET', '/approvals/campus-schedule?date=2026-12-25&building=Nhà%20A', null, managerToken);
    assert.strictEqual(schedRes.status, 200);
    const a301 = schedRes.json.data.schedules.find((s) => s.room_id === 'A301');
    assert.ok(a301 && a301.time_slots.some((t) => t.booking_id === code1));
    console.log('5. [PASS] GET /approvals/campus-schedule?date=2026-12-25 -> hiển thị đúng slot đã duyệt');

    // 6. PUT /approvals/schedules/:id/adjust (Điều chuyển code1 sang phòng A302)
    const adjustRes = await requestJson(
      baseUrl,
      'PUT',
      `/approvals/schedules/${code1}/adjust`,
      {
        new_room_id: 'A302',
        new_start_time: '2026-12-25T08:30:00+07:00',
        new_end_time: '2026-12-25T10:30:00+07:00',
        adjustment_reason: 'Bảo trì máy chiếu A301'
      },
      managerToken
    );
    assert.strictEqual(adjustRes.status, 200);
    assert.strictEqual(adjustRes.json.data.room_id, 'A302');
    console.log('6. [PASS] PUT /approvals/schedules/:id/adjust -> điều chuyển sang A302 thành công');

    // 7. POST /approvals/rooms/:id/lock (Khóa phòng A302 trùng giờ code1 -> trả về affected_bookings và is_cancelled=false)
    const lockRes = await requestJson(
      baseUrl,
      'POST',
      '/approvals/rooms/A302/lock',
      {
        room_id: 'A302',
        start_time: '2026-12-25T08:00:00+07:00',
        end_time: '2026-12-25T11:00:00+07:00',
        reason: 'Sửa điều hòa A302',
        notify_affected_users: true
      },
      managerToken
    );
    assert.strictEqual(lockRes.status, 200);
    createdLockId = Number(String(lockRes.json.data.lock_id).replace('LOCK-', ''));
    const affected = lockRes.json.data.affected_bookings.find((b) => b.booking_id === code1);
    assert.ok(affected && affected.is_cancelled === false);
    console.log('7. [PASS] POST /approvals/rooms/A302/lock -> khóa thành công, giữ nguyên lịch bị ảnh hưởng');

    // 8. GET & PUT /approvals/rules
    const rulesRes = await requestJson(baseUrl, 'GET', '/approvals/rules', null, managerToken);
    assert.strictEqual(rulesRes.status, 200);
    assert.ok(rulesRes.json.data.length >= 1);
    const firstRule = rulesRes.json.data[0];
    originalRuleState = firstRule.is_enabled;
    const updRule = await requestJson(
      baseUrl,
      'PUT',
      `/approvals/rules/${firstRule.id}`,
      { ...firstRule, is_enabled: !originalRuleState },
      managerToken
    );
    assert.strictEqual(updRule.status, 200);
    assert.strictEqual(updRule.json.data.is_enabled, !originalRuleState);
    // Khôi phục rule
    await requestJson(baseUrl, 'PUT', `/approvals/rules/${firstRule.id}`, firstRule, managerToken);
    console.log('8. [PASS] GET/PUT /approvals/rules -> bật/tắt quy tắc trong MySQL');

    // 9. POST /approvals/remind/:id
    const remindRes = await requestJson(baseUrl, 'POST', `/approvals/remind/${code3}`, {}, managerToken);
    assert.strictEqual(remindRes.status, 200);
    console.log('9. [PASS] POST /approvals/remind/:id -> gửi thông báo nhắc duyệt thành công');

    // 10-13. CRUD /admin/room-categories
    const listCat1 = await requestJson(baseUrl, 'GET', '/admin/room-categories', null, managerToken);
    assert.strictEqual(listCat1.status, 200);

    const createCat = await requestJson(
      baseUrl,
      'POST',
      '/admin/room-categories',
      { name: 'Phòng Studio E2E', description: 'Test E2E PH5' },
      managerToken
    );
    assert.strictEqual(createCat.status, 201);
    createdCategoryId = createCat.json.data.id;

    const updateCat = await requestJson(
      baseUrl,
      'PUT',
      `/admin/room-categories/${createdCategoryId}`,
      { id: createdCategoryId, name: 'Phòng Studio E2E Updated', description: 'Đã cập nhật' },
      managerToken
    );
    assert.strictEqual(updateCat.status, 200);
    assert.strictEqual(updateCat.json.data.name, 'Phòng Studio E2E Updated');

    const delCat = await requestJson(baseUrl, 'DELETE', `/admin/room-categories/${createdCategoryId}`, null, managerToken);
    assert.strictEqual(delCat.status, 200);
    createdCategoryId = null;
    console.log('10. [PASS] CRUD /admin/room-categories (GET, POST, PUT, DELETE) hoàn tất');

    console.log('=== TẤT CẢ 13 ENDPOINT TV3 APPROVAL ĐẠT 100% PASS ===');
  } finally {
    if (createdLockId) {
      await pool.query('DELETE FROM room_locks WHERE id = ?', [createdLockId]);
    }
    if (createdCategoryId) {
      await pool.query('DELETE FROM room_categories WHERE id = ?', [createdCategoryId]);
    }
    if (createdBookingIds.length > 0) {
      const ph = createdBookingIds.map(() => '?').join(', ');
      await pool.query(`DELETE FROM approval_logs WHERE booking_id IN (${ph})`, createdBookingIds);
      await pool.query(`DELETE FROM bookings WHERE id IN (${ph})`, createdBookingIds);
    }
    await pool.query("DELETE FROM notifications WHERE target_id LIKE 'BK-E2E-%'");
    server.close();
    await pool.end();
  }
}

runE2ETv3().catch((err) => {
  console.error('[E2E TV3 FAILED]', err);
  process.exit(1);
});
