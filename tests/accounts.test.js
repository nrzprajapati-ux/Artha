'use strict';

/**
 * Artha Personal Finance Tracker — Account tests (FR-020)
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
  const { cookie: c, csrfToken } = await signUpAndLogin('acct@example.com', 'Acct@1234');
  cookie = c;
});

after(async () => {
  await stopServer();
});

test('list accounts with balances', async () => {
  const res = await request('GET', '/api/accounts', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.accounts));
  assert.ok(res.body.data.accounts.length > 0);
  for (const acct of res.body.data.accounts) {
    assert.ok(typeof acct.balance === 'number');
    assert.ok(acct.balance_inr);
  }
});

test('create an account', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/accounts',
    { name: 'Wallet', type: 'cash', opening_balance: 500 },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.data.account.name, 'Wallet');
  assert.strictEqual(res.body.data.account.type, 'cash');
});

test('reject invalid account type', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/accounts',
    { name: 'Bad', type: 'crypto', opening_balance: 100 },
    c,
    t
  );
  assert.strictEqual(res.status, 400);
});

test('get account balance', async () => {
  const list = await request('GET', '/api/accounts', null, cookie);
  const id = list.body.data.accounts[0].id;
  const res = await request(`GET`, `/api/transactions/account/${id}/balance`, null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(typeof res.body.data.balance_cents === 'number');
});

test('update an account', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/accounts',
    { name: 'To Update', type: 'bank', opening_balance: 100 },
    c,
    t
  );
  const id = res.body.data.account.id;
  const res2 = await request(
    'PUT',
    `/api/accounts/${id}`,
    { name: 'Renamed' },
    c,
    t
  );
  assert.strictEqual(res2.status, 200);
  assert.strictEqual(res2.body.data.account.name, 'Renamed');
});
