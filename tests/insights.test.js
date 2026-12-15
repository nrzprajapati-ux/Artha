'use strict';

/**
 * Artha Personal Finance Tracker — Insights tests (FR-011, 012, 013)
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
  const { cookie: c } = await signUpAndLogin('insight@example.com', 'Insight@1234');
  cookie = c;
});

after(async () => {
  await stopServer();
});

test('health score returns score and band', async () => {
  const res = await request('GET', '/api/insights/score', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(typeof res.body.data.score === 'number');
  assert.ok(res.body.data.score >= 0 && res.body.data.score <= 100);
  assert.ok(['Needs attention', 'Fair', 'Good'].includes(res.body.data.band));
  assert.ok(Array.isArray(res.body.data.indicators));
});

test('unusual spending detection', async () => {
  const res = await request('GET', '/api/insights/anomalies', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.unusual_spending));
});

test('spending forecast', async () => {
  const res = await request('GET', '/api/insights/forecast', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(typeof res.body.data.monthsOfData === 'number');
  assert.ok(typeof res.body.data.disclaimer === 'string');
});
