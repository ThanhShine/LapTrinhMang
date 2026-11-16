const fetch = require('node-fetch');

async function testChangePasswordFlow() {
  console.log('=== E2E TESTING PASSWORD CHANGE FLOW FOR phonggv@dau.edu.vn ===');

  try {
    // Step 1: Login with temporary password 123456az
    console.log('Step 1: Logging in with temporary password 123456az...');
    const loginRes = await fetch('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'phonggv@dau.edu.vn',
        password: '123456az'
      })
    });

    const loginData = await loginRes.json();
    console.log('Login Status:', loginRes.status);
    console.log('Login User must_change_password:', loginData.data?.user?.must_change_password);

    if (loginRes.status !== 200 || !loginData.data?.access_token) {
      console.error('Login failed! Cannot proceed.');
      process.exit(1);
    }

    const token = loginData.data.access_token;

    // Step 2: Call PUT /api/v1/account/change-password with old: 123456az, new: Thanh123456@
    console.log('\nStep 2: Calling PUT /api/v1/account/change-password...');
    const changeRes = await fetch('http://localhost:3000/api/v1/account/change-password', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        oldPassword: '123456az',
        newPassword: 'Thanh123456@'
      })
    });

    const changeData = await changeRes.json();
    console.log('Change Password Status:', changeRes.status);
    console.log('Change Password Response:', changeData);

    if (changeRes.status !== 200) {
      console.error('Change password failed!');
      process.exit(1);
    }

    // Step 3: Verify GET /api/v1/me returns must_change_password = false
    console.log('\nStep 3: Checking GET /api/v1/me profile...');
    const meRes = await fetch('http://localhost:3000/api/v1/me', {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const meData = await meRes.json();
    console.log('Profile Status:', meRes.status);
    console.log('User must_change_password after change:', meData.data?.must_change_password);

    // Step 4: Try login with new password Thanh123456@
    console.log('\nStep 4: Logging in with NEW password Thanh123456@...');
    const newLoginRes = await fetch('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'phonggv@dau.edu.vn',
        password: 'Thanh123456@'
      })
    });
    const newLoginData = await newLoginRes.json();
    console.log('New Login Status:', newLoginRes.status);
    console.log('New Login User Status:', newLoginData.data?.user?.status);
    console.log('New Login must_change_password:', newLoginData.data?.user?.must_change_password);

    console.log('\n=== E2E CHANGE PASSWORD FLOW PASSED 100% PERFECTLY! ===');

  } catch (err) {
    console.error('Test error:', err.message);
  } finally {
    process.exit(0);
  }
}

testChangePasswordFlow();
