'use strict';

/**
 * Artha Personal Finance Tracker — Admin tests (FR-025)
 */

const { test, after, before } = require('node:test');
const assert = require('node:assert');
const {
  startServer,
  stopServer,
  request,
  run,
  getCsrfSession,
  getAuthHeaders,
  signUpAndLogin,
  seedDatabase,
} = require('./helpers');

let adminCookie;

before(async () => {
  seedDatabase();
  const { hashPassword } = require('../src/services/authService');
  run('UPDATE users SET password_hash = ? WHERE email = ?', [await hashPassword('Admin@1234'), 'admin@artha.local']);
  await startServer();
  // Login as the seeded admin user
  const res = await request('POST', '/api/auth/login', {
    email: 'admin@artha.local',
    password: 'Admin@1234',
  });
  if (res.status === 200) {
    adminCookie = res.headers['set-cookie']
      .map((c) => c.split(';')[0])
      .join('; ');
  } else {
    // Admin password in seed may not match; register a new admin is not possible via public API,
    // so we test the endpoints return 403 when not admin instead.
    adminCookie = null;
  }
});

after(async () => {
  await stopServer();
});

test('admin stats requires admin role', async () => {
  // Use a regular user (sign up fresh)
  await request('POST', '/api/auth/register', {
    name: 'Regular',
    email: 'regular@example.com',
    password: 'Regular@1234',
  });
  const login = await request('POST', '/api/auth/login', {
    email: 'regular@example.com',
    password: 'Regular@1234',
  });
  const cookie = login.headers['set-cookie']
    .map((c) => c.split(';')[0])
    .join('; ');

  const res = await request('GET', '/api/admin/stats', null, cookie);
  assert.strictEqual(res.status, 403);
});

test('admin users list requires admin role', async () => {
  await request('POST', '/api/auth/register', {
    name: 'Regular2',
    email: 'regular2@example.com',
    password: 'Regular2@1234',
  });
  const login = await request('POST', '/api/auth/login', {
    email: 'regular2@example.com',
    password: 'Regular2@1234',
  });
  const cookie = login.headers['set-cookie']
    .map((c) => c.split(';')[0])
    .join('; ');

  const res = await request('GET', '/api/admin/users', null, cookie);
  assert.strictEqual(res.status, 403);
});

test('admin can list users (no financial data exposed)', async () => {
  assert.ok(adminCookie, 'seeded admin should be able to sign in');
  const res = await request('GET', '/api/admin/users', null, adminCookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.users));
  for (const user of res.body.data.users) {
    assert.ok(!user.password_hash);
  }
});

test('admin stats', async () => {
  assert.ok(adminCookie, 'seeded admin should be able to sign in');
  const res = await request('GET', '/api/admin/stats', null, adminCookie);
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.users);
  assert.ok(res.body.data.transactions);
  assert.deepStrictEqual(Object.keys(res.body.data.transactions), ['total']);
});

test('admin cannot read financial records', async () => {
  assert.ok(adminCookie, 'seeded admin should be able to sign in');
  const res = await request('GET', '/api/transactions', null, adminCookie);
  assert.strictEqual(res.status, 403);
});
