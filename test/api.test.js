import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

process.env.JWT_SECRET ??= 'test-secret-that-is-long-enough-to-pass-validation';
process.env.DB_PASSWORD ??= 'test-only-password';
process.env.NODE_ENV = 'test';

const { app } = await import('../src/app.js');
const { pool } = await import('../src/db/pool.js');

after(async () => {
  await pool.end();
});

test('liveness endpoint works without a database connection', async () => {
  const response = await request(app).get('/api/v1/health/live');
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, { status: 'ok' });
});

test('protected endpoint rejects missing bearer token', async () => {
  const response = await request(app).get('/api/v1/users/me');
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test('registration validates input before database access', async () => {
  const response = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: 'not-an-email', password: 'short', role: 'admin' });
  assert.equal(response.status, 422);
  assert.equal(response.body.success, false);
  assert.ok(Array.isArray(response.body.error.details));
});

test('unknown route returns a structured 404 response', async () => {
  const response = await request(app).get('/not-a-route');
  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
});

test('Swagger OpenAPI document is served with core marketplace routes', async () => {
  const response = await request(app).get('/api-docs.json');
  assert.equal(response.status, 200);
  assert.equal(response.body.openapi, '3.0.3');
  assert.ok(response.body.paths['/products']);
  assert.ok(response.body.paths['/orders/{id}/status']);

  const uiResponse = await request(app).get('/api-docs/');
  assert.equal(uiResponse.status, 200);
  assert.match(uiResponse.text, /swagger-ui-bundle\.js/);
});

test('malformed JSON returns a client error instead of an internal error', async () => {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .set('Content-Type', 'application/json')
    .send('{"broken":');
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('invalid product search query is rejected before database access', async () => {
  const response = await request(app).get('/api/v1/products?page=0');
  assert.equal(response.status, 422);
  assert.equal(response.body.success, false);
});
