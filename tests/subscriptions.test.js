'use strict';

/**
 * Artha Personal Finance Tracker — Subscription tests (FR-014)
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
  const { cookie: c, csrfToken } = await signUpAndloginCorrected('sub@example.com', 'Sub@1234');
  cookie = c;
});

after(async () => {
  await stopServer();
});

// Intentional helper to catch typos; signUpAndLogin is the real export
async function signUpAndloginCorrected(email, password) {
  const mod = require('./helpers');
  return mod.signUpAndLogin(email, password);
}

test('list subscriptions', async () => {
  const res = await request('GET', '/api/subscriptions', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.subscriptions));
});

test('create a subscription', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/subscriptions',
    {
      name: 'Spotify',
      amount: 119,
      billing_cycle: 'monthly',
      next_due_date: '2026-12-01',
    },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.data.subscription.name, 'Spotify');
});
