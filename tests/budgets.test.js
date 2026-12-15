'use strict';

/**
 * Artha Personal Finance Tracker — Budget tests (FR-006, 007)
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
  const { cookie: c, csrfToken } = await signUpAndLogin('budget@example.com', 'Budget@1234');
  cookie = c;
});

after(async () => {
  await stopServer();
});

test('list budgets with spending status', async () => {
  const res = await request('GET', '/api/budgets', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.budgets));
});

test('create or update a budget', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/budgets',
    {
      category_id: 4,
      period: 'monthly',
      period_start: '2026-10-01',
      limit_amount: 2000,
      alert_threshold_pct: 80,
    },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.data.budget.period, 'monthly');
});

test('reject invalid period', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/budgets',
    { category_id: 4, period: 'daily', period_start: '2026-10-01', limit_amount: 100 },
    c,
    t
  );
  assert.strictEqual(res.status, 400);
});

test('get a single budget', async () => {
  const list = await request('GET', '/api/budgets', null, cookie);
  if (list.body.data.budgets.length > 0) {
    const id = list.body.data.budgets[0].id;
    const res = await request('GET', `/api/budgets/${id}`, null, cookie);
    assert.strictEqual(res.status, 200);
  }
});

test('update a budget threshold', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const list = await request('GET', '/api/budgets', null, c);
  const id = list.body.data.budgets[0]?.id;
  if (!id) return;
  const res = await request(
    'PUT',
    `/api/budgets/${id}`,
    { alert_threshold_pct: 90 },
    c,
    t
  );
  assert.strictEqual(res.status, 200);
});
