'use strict';

/**
 * Artha Personal Finance Tracker — Auth tests (FR-001, 002, 016, 017, 018)
 */

const { test, after, before } = require('node:test');
const assert = require('node:assert');
const { startServer, stopServer, request, getCsrfSession, getAuthHeaders, signUpAndLogin, seedDatabase } = require('./helpers');

let cookie;

before(async () => {
  seedDatabase();
  await startServer();
});

after(async () => {
  await stopServer();
});

test('register a new user', async () => {
  const res = await request('POST', '/api/auth/register', {
    name: 'Alice',
    email: 'alice@example.com',
    password: 'Alice@1234',
  });
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.success, true);
  assert.ok(res.body.data.user.id);
  assert.strictEqual(res.body.data.user.email, 'alice@example.com');
});

test('reject duplicate registration', async () => {
  const res = await request('POST', '/api/auth/register', {
    name: 'Alice Dup',
    email: 'alice@example.com',
    password: 'Alice@1234',
  });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.success, false);
});

test('reject weak password', async () => {
  const res = await request('POST', '/api/auth/register', {
    name: 'Weak',
    email: 'weak@example.com',
    password: 'short',
  });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.success, false);
});

test('login with valid credentials', async () => {
  const { cookie: c } = await signUpAndLogin('loginuser@example.com', 'Login@1234');
  assert.ok(c);
  cookie = c;
});

test('reject wrong password', async () => {
  const res = await request('POST', '/api/auth/login', {
    email: 'loginuser@example.com',
    password: 'Wrong@1234',
  });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.success, false);
});

test('get current user profile (auth/me)', async () => {
  const res = await request('GET', '/api/auth/me', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.success, true);
  assert.strictEqual(res.body.data.user.email, 'loginuser@example.com');
});

test('reject unauthenticated access to /api/auth/me', async () => {
  const res = await request('GET', '/api/auth/me');
  assert.strictEqual(res.status, 401);
});

test('update profile', async () => {
  const { csrfToken } = await getCsrfSession(cookie);
  const res = await request(
    'PUT',
    '/api/auth/me',
    { name: 'Updated Name' },
    cookie,
    csrfToken
  );
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.user.name, 'Updated Name');
});

test('change password requires current password', async () => {
  const { csrfToken } = await getCsrfSession(cookie);
  const res = await request(
    'PUT',
    '/api/auth/me',
    { newPassword: 'NewPass@1234' },
    cookie,
    csrfToken
  );
  assert.strictEqual(res.status, 400);
});

test('logout', async () => {
  const res = await request('POST', '/api/auth/logout', null, cookie);
  assert.strictEqual(res.status, 200);
  // Session should be destroyed now
  const res2 = await request('GET', '/api/auth/me', null, cookie);
  assert.strictEqual(res2.status, 401);
});

test('password reset flow (forgot + reset)', async () => {
  // Forgot — always returns success generically
  const forgot = await request('POST', '/api/auth/forgot', {
    email: 'loginuser@example.com',
  });
  assert.strictEqual(forgot.status, 200);

  // In development, the token is returned; use it to reset
  if (forgot.body.data.token) {
    const reset = await request('POST', '/api/auth/reset', {
      token: forgot.body.data.token,
      password: 'ResetPass@1234',
    });
    assert.strictEqual(reset.status, 200);
  }
});

test('rejected reset with invalid token', async () => {
  const res = await request('POST', '/api/auth/reset', {
    token: 'invalid-token',
    password: 'ResetPass@1234',
  });
  assert.strictEqual(res.status, 400);
});
