'use strict';

/**
 * Artha Personal Finance Tracker — Savings goal tests (FR-008)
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
  const { cookie: c, csrfToken } = await signUpAndLogin('goal@example.com', 'Goal@1234');
  cookie = c;
});

after(async () => {
  await stopServer();
});

test('list goals with progress', async () => {
  const res = await request('GET', '/api/goals', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.goals));
  for (const g of res.body.data.goals) {
    assert.ok(typeof g.progress === 'number');
    assert.ok(g.progress >= 0 && g.progress <= 100);
  }
});

test('create a savings goal', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/goals',
    {
      name: 'Vacation Fund',
      target_amount: 50000,
      saved_amount: 5000,
      target_date: '2027-06-30',
    },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.data.goal.name, 'Vacation Fund');
  assert.strictEqual(res.body.data.goal.status, 'active');
});

test('contribute to a goal', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const list = await request('GET', '/api/goals', null, c);
  const id = list.body.data.goals[0].id;
  const res = await request(
    'POST',
    `/api/goals/${id}/contribute`,
    { amount: 1000 },
    c,
    t
  );
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.goal.saved_amount > 0);
});
