const request = require('supertest');
const app = require('../src/app');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dau_rms_secure_jwt_secret_key_minimum_32_chars_length_123456789';

describe('DAU RMS Backend Core API Unit & Integration Tests', () => {

  test('GET /health should return 200 OK without sensitive info', async () => {
    const res = await request(app).get('/health');
    expect(res.statusCode).toEqual(200);
    expect(res.body.status).toEqual('OK');
    expect(res.body.service).toEqual('DAU RMS Backend API');
    expect(res.body).not.toHaveProperty('password');
    expect(res.body).not.toHaveProperty('db_password');
  });

  test('POST /api/v1/auth/login without body returns 400 Bad Request', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({});
    expect(res.statusCode).toEqual(400);
    expect(res.body.code).toEqual('BAD_REQUEST');
  });

  test('Protected endpoint without token returns 401 Unauthorized', async () => {
    const res = await request(app).get('/api/v1/me');
    expect(res.statusCode).toEqual(401);
    expect(res.body.code).toEqual('UNAUTHORIZED');
  });

});
