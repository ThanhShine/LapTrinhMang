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

async function runE2ETv2() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const createdBookingIds = [];
  let createdBuildingId = null;
  let createdRoomTypeId = null;

  try {
    console.log(`=== BẮT ĐẦU KIỂM THỬ END-TO-END TV2 BOOKING (${baseUrl}) ===`);

    // 1. Health check
    const health = await requestJson(baseUrl, 'GET', '/health');
    assert.strictEqual(health.status, 200);
    console.log('1. [PASS] GET /health -> MySQL CONNECTED');

    // 2. Đăng nhập 3 tài khoản (ADMIN, LECTURER, STUDENT)
    const adminLogin = await requestJson(baseUrl, 'POST', '/auth/login', {
      email: 'admin',
      password: 'Password123@'
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.json.data.access_token;

    const lecturerLogin = await requestJson(baseUrl, 'POST', '/auth/login', {
      email: 'giangvien',
      password: 'Password123@'
    });
    assert.strictEqual(lecturerLogin.status, 200);
    const lecturerToken = lecturerLogin.json.data.access_token;

    const studentLogin = await requestJson(baseUrl, 'POST', '/auth/login', {
      email: '2051220001',
      password: 'Password123@'
    });
    assert.strictEqual(studentLogin.status, 200);
    const studentToken = studentLogin.json.data.access_token;
    console.log('2. [PASS] Đăng nhập admin, giangvien (LECTURER), 2051220001 (STUDENT)');

    // 3. GET /rooms (phân trang + lọc)
    const roomsRes = await requestJson(baseUrl, 'GET', '/rooms?building_id=1&min_capacity=50', null, studentToken);
    assert.strictEqual(roomsRes.status, 200);
    assert.ok(Array.isArray(roomsRes.json.data.items) && roomsRes.json.data.items.length >= 2);
    assert.ok(roomsRes.json.data.pagination.total_items >= 2);
    console.log('3. [PASS] GET /rooms -> PaginatedData hợp lệ, count =', roomsRes.json.data.items.length);

    // 4. GET /rooms/:id
    const detailRes = await requestJson(baseUrl, 'GET', '/rooms/1', null, studentToken);
    assert.strictEqual(detailRes.status, 200);
    assert.strictEqual(detailRes.json.data.room_code, 'A301');
    assert.ok(Array.isArray(detailRes.json.data.amenities) && detailRes.json.data.amenities.length > 0);
    console.log('4. [PASS] GET /rooms/1 -> room_code:', detailRes.json.data.room_code);

    // 5. POST /rooms/:id/favorite (bật rồi tắt)
    const favOn = await requestJson(baseUrl, 'POST', '/rooms/1/favorite', {}, studentToken);
    assert.strictEqual(favOn.status, 200);
    assert.strictEqual(favOn.json.data.is_favorite, true);
    const favList = await requestJson(baseUrl, 'GET', '/rooms?is_favorite=true', null, studentToken);
    assert.ok(favList.json.data.items.some((r) => r.id === 1));
    const favOff = await requestJson(baseUrl, 'POST', '/rooms/1/favorite', {}, studentToken);
    assert.strictEqual(favOff.status, 200);
    assert.strictEqual(favOff.json.data.is_favorite, false);
    console.log('5. [PASS] POST /rooms/1/favorite -> Toggle thêm/xóa room_favorites thành công');

    // 6. GET /rooms/:id/schedule?date=2026-11-20
    const schedRes = await requestJson(baseUrl, 'GET', '/rooms/2/schedule?date=2026-11-20', null, studentToken);
    assert.strictEqual(schedRes.status, 200);
    assert.ok(Array.isArray(schedRes.json.data) && schedRes.json.data.length >= 1);
    console.log('6. [PASS] GET /rooms/2/schedule?date=2026-11-20 -> items:', schedRes.json.data.length);

    // 7. POST /rooms/search-available (loại phòng 2 đang có đơn APPROVED 07:30-11:00 ngày 2026-11-20)
    const availRes = await requestJson(
      baseUrl,
      'POST',
      '/rooms/search-available',
      {
        start_time: '2026-11-20T08:00:00+07:00',
        end_time: '2026-11-20T10:00:00+07:00',
        min_capacity: 40
      },
      studentToken
    );
    assert.strictEqual(availRes.status, 200);
    assert.ok(!availRes.json.data.some((r) => r.id === 2), 'Phòng A302 đang có lịch APPROVED phải bị loại');
    assert.ok(availRes.json.data.some((r) => r.id === 1), 'Phòng A301 trống phải xuất hiện');
    console.log('7. [PASS] POST /rooms/search-available -> lọc chính xác phòng trống theo khung giờ');

    // 8. POST /bookings (STUDENT đặt phòng A301 -> PENDING + notifications)
    const createPendingRes = await requestJson(
      baseUrl,
      'POST',
      '/bookings',
      {
        room_id: 1,
        start_time: '2026-12-26T08:00:00+07:00',
        end_time: '2026-12-26T10:30:00+07:00',
        purpose: 'Ôn tập Lập trình mạng E2E',
        attendee_count: 25,
        is_recurring: true,
        recurring_rule: 'WEEKLY_UNTIL_SEMESTER_END'
      },
      studentToken
    );
    assert.strictEqual(createPendingRes.status, 201);
    assert.strictEqual(createPendingRes.json.data.status, 'PENDING');
    assert.strictEqual(createPendingRes.json.data.is_recurring, true);
    const studentBookingId = createPendingRes.json.data.id;
    createdBookingIds.push(studentBookingId);
    console.log('8. [PASS] POST /bookings (STUDENT) -> 201 Created, status = PENDING, code =', createPendingRes.json.data.booking_code);

    // 9. POST /bookings (LECTURER đặt phòng A301 - THEORY -> tự động APPROVED theo approval_rules)
    const createAutoRes = await requestJson(
      baseUrl,
      'POST',
      '/bookings',
      {
        room_id: 1,
        start_time: '2026-12-26T13:30:00+07:00',
        end_time: '2026-12-26T15:30:00+07:00',
        purpose: 'Giảng dạy chuyên đề Socket',
        attendee_count: 45,
        is_recurring: false,
        recurring_rule: null
      },
      lecturerToken
    );
    assert.strictEqual(createAutoRes.status, 201);
    assert.strictEqual(createAutoRes.json.data.status, 'APPROVED');
    const autoBookingId = createAutoRes.json.data.id;
    createdBookingIds.push(autoBookingId);
    console.log('9. [PASS] POST /bookings (LECTURER) -> 201 Created, auto-approve = APPROVED, code =', createAutoRes.json.data.booking_code);

    // 10. POST /bookings trùng lịch với đơn APPROVED của giảng viên -> 409 BOOKING_CONFLICT
    const conflictRes = await requestJson(
      baseUrl,
      'POST',
      '/bookings',
      {
        room_id: 1,
        start_time: '2026-12-26T14:00:00+07:00',
        end_time: '2026-12-26T16:00:00+07:00',
        purpose: 'Đặt trùng lịch kiểm chứng 409',
        attendee_count: 20,
        is_recurring: false,
        recurring_rule: null
      },
      studentToken
    );
    assert.strictEqual(conflictRes.status, 409);
    assert.strictEqual(conflictRes.json.code, 'BOOKING_CONFLICT');
    assert.ok(conflictRes.json.errors && conflictRes.json.errors.conflict_booking_id);
    console.log('10. [PASS] POST /bookings (trùng lịch) -> 409 BOOKING_CONFLICT:', conflictRes.json.message);

    // 11. POST /bookings trùng room_locks -> 409 BOOKING_CONFLICT
    const lockConflictRes = await requestJson(
      baseUrl,
      'POST',
      '/bookings',
      {
        room_id: 2,
        start_time: '2026-11-20T12:00:00+07:00',
        end_time: '2026-11-20T12:30:00+07:00',
        purpose: 'Test phòng đang bị khóa',
        attendee_count: 15,
        is_recurring: false
      },
      studentToken
    );
    assert.strictEqual(lockConflictRes.status, 409);
    assert.strictEqual(lockConflictRes.json.code, 'BOOKING_CONFLICT');
    console.log('11. [PASS] POST /bookings (trùng room_locks) -> 409 BOOKING_CONFLICT');

    // 12. GET /bookings/my-bookings
    const myRes = await requestJson(baseUrl, 'GET', '/bookings/my-bookings?status=PENDING', null, studentToken);
    assert.strictEqual(myRes.status, 200);
    assert.ok(myRes.json.data.items.some((b) => b.id === studentBookingId));
    console.log('12. [PASS] GET /bookings/my-bookings -> tìm thấy đơn PENDING mới tạo');

    // 13. PUT /bookings/:id
    const updateRes = await requestJson(
      baseUrl,
      'PUT',
      `/bookings/${studentBookingId}`,
      {
        start_time: '2026-12-26T08:30:00+07:00',
        end_time: '2026-12-26T11:00:00+07:00',
        purpose: 'Ôn tập Lập trình mạng (Đã cập nhật giờ)',
        attendee_count: 30
      },
      studentToken
    );
    assert.strictEqual(updateRes.status, 200);
    assert.strictEqual(updateRes.json.data.attendee_count, 30);
    console.log('13. [PASS] PUT /bookings/:id -> cập nhật thành công');

    // 14. POST /bookings/:id/cancel
    const cancelRes = await requestJson(
      baseUrl,
      'POST',
      `/bookings/${studentBookingId}/cancel`,
      { reason: 'Thay đổi kế hoạch học nhóm' },
      studentToken
    );
    assert.strictEqual(cancelRes.status, 200);
    const [[dbCancelled]] = await pool.query('SELECT status, cancel_reason FROM bookings WHERE id = ?', [studentBookingId]);
    assert.strictEqual(dbCancelled.status, 'CANCELLED');
    console.log('14. [PASS] POST /bookings/:id/cancel -> DB status = CANCELLED');

    // 15. CRUD Buildings & RoomTypes (PH5) + kiểm tra phân quyền 403 đối với STUDENT
    const forbiddenBuild = await requestJson(
      baseUrl,
      'POST',
      '/buildings',
      { name: 'Tòa test 403', code: 'T403', floors_count: 2 },
      studentToken
    );
    assert.strictEqual(forbiddenBuild.status, 403);

    const createBldg = await requestJson(
      baseUrl,
      'POST',
      '/buildings',
      { name: 'Tòa nhà E (E2E)', code: 'E2E_B', floors_count: 5, description: 'Tòa nhà test E2E' },
      adminToken
    );
    assert.strictEqual(createBldg.status, 201);
    createdBuildingId = createBldg.json.data.id;

    const getBldgs = await requestJson(baseUrl, 'GET', '/buildings', null, studentToken);
    assert.strictEqual(getBldgs.status, 200);
    assert.ok(getBldgs.json.data.some((b) => b.id === createdBuildingId));

    const delBldg = await requestJson(baseUrl, 'DELETE', `/buildings/${createdBuildingId}`, null, adminToken);
    assert.strictEqual(delBldg.status, 200);
    createdBuildingId = null;

    const createRt = await requestJson(
      baseUrl,
      'POST',
      '/room-types',
      { name: 'Phòng E2E', code: 'E2E_RT', description: 'Loại phòng test E2E' },
      adminToken
    );
    assert.strictEqual(createRt.status, 201);
    createdRoomTypeId = createRt.json.data.id;

    const getRts = await requestJson(baseUrl, 'GET', '/room-types', null, studentToken);
    assert.strictEqual(getRts.status, 200);
    assert.ok(getRts.json.data.some((rt) => rt.id === createdRoomTypeId));

    const delRt = await requestJson(baseUrl, 'DELETE', `/room-types/${createdRoomTypeId}`, null, adminToken);
    assert.strictEqual(delRt.status, 200);
    createdRoomTypeId = null;

    console.log('15. [PASS] CRUD Buildings & RoomTypes + RBAC 403 đạt 100%');
    console.log('=== TẤT CẢ 15 KỊCH BẢN E2E TV2 BOOKING ĐỀU PASS 100% ===');
  } finally {
    if (createdBookingIds.length > 0) {
      const ph = createdBookingIds.map(() => '?').join(', ');
      await pool.query(`DELETE FROM approval_logs WHERE booking_id IN (${ph})`, createdBookingIds);
      await pool.query(`DELETE FROM bookings WHERE id IN (${ph})`, createdBookingIds);
    }
    await pool.query("DELETE FROM notifications WHERE message LIKE '%E2E%' OR title LIKE '%BK-%'");
    await pool.query("DELETE FROM audit_logs WHERE description LIKE '%E2E%' OR action LIKE 'BUILDING_%' OR action LIKE 'ROOM_TYPE_%' OR action LIKE 'BOOKING_%'");
    if (createdBuildingId) await pool.query('DELETE FROM buildings WHERE id = ?', [createdBuildingId]);
    if (createdRoomTypeId) await pool.query('DELETE FROM room_types WHERE id = ?', [createdRoomTypeId]);

    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

runE2ETv2().catch((err) => {
  console.error('[E2E TV2 FAIL]', err);
  process.exit(1);
});
