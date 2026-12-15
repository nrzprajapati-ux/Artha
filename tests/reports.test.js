'use strict';

/**
 * Artha Personal Finance Tracker — Report tests (FR-015)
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

before(async () => {
  seedDatabase();
  await startServer();
  const { cookie: c } = await signUpAndLogin('report@example.com', 'Report@1234');
  cookie = c;
});

after(async () => {
  await stopServer();
});

test('report summary for a date range', async () => {
  const res = await request(
    'GET',
    '/api/reports/summary?from=2026-01-01&to=2026-12-31',
    null,
    cookie
  );
  assert.strictEqual(res.status, 200);
  assert.ok(typeof res.body.data.total_income === 'number');
  assert.ok(typeof res.body.data.total_expense === 'number');
  assert.ok(typeof res.body.data.net === 'number');
  assert.ok(Array.isArray(res.body.data.by_category));
});

test('export CSV', async () => {
  const res = await request(
    'GET',
    '/api/reports/export/csv?from=2026-01-01&to=2026-12-31',
    null,
    cookie
  );
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data || typeof res.body === 'string');
});

test('export PDF (HTML fallback)', async () => {
  const res = await request(
    'GET',
    '/api/reports/export/pdf?from=2026-01-01&to=2026-12-31',
    null,
    cookie
  );
  assert.strictEqual(res.status, 200);
});
