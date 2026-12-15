'use strict';

/**
 * Artha Personal Finance Tracker — Category tests (FR-019)
 */

const { test, after, before } = require('node:test');
const assert = require('node:assert');
const {
  startServer,
  stopServer,
  request,
  getCsrfSession,
  getAuthHeaders,
  signUpAndLogin,
  seedDatabase,
} = require('./helpers');

let cookie;
let csrfToken;

async function authHeaders() {
  return getAuthHeaders(cookie);
}

before(async () => {
  seedDatabase();
  await startServer();
  const { cookie: c, csrfToken } = await signUpAndLogin('cat@example.com', 'Cat@1234');
  cookie = c;
});

after(async () => {
  await stopServer();
});

test('list categories including defaults', async () => {
  const res = await request('GET', '/api/categories', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.categories));
  assert.ok(res.body.data.categories.length > 0);
});

test('list only expense categories', async () => {
  const res = await request('GET', '/api/categories?type=expense', null, cookie);
  assert.strictEqual(res.status, 200);
  for (const cat of res.body.data.categories) {
    assert.strictEqual(cat.type, 'expense');
  }
});

test('create a custom category', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/categories',
    { name: 'Gym', type: 'expense', colour: '#ff0000', icon: '🏋️' },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.data.category.name, 'Gym');
});

test('reject default category modification by non-admin', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'PUT',
    '/api/categories/1',
    { name: 'Modified Default' },
    c,
    t
  );
  assert.strictEqual(res.status, 400);
});
