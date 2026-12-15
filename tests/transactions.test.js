'use strict';

/**
 * Artha Personal Finance Tracker — Transaction tests (FR-003, 004, 010, 020, 026)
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
let upiAccountId;
let bankAccountId;

async function authHeaders() {
  return getAuthHeaders(cookie);
}

before(async () => {
  seedDatabase();
  await startServer();
  const { cookie: c } = await signUpAndLogin('txn@example.com', 'Txn@1234');
  cookie = c;
  const accounts = await request('GET', '/api/accounts', null, cookie);
  upiAccountId = accounts.body.data.accounts.find((account) => account.name === 'UPI').id;
  bankAccountId = accounts.body.data.accounts.find((account) => account.name === 'Bank').id;
});

after(async () => {
  await stopServer();
});

test('create an expense transaction', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/transactions',
    {
      type: 'expense',
      amount: 500,
      category_id: 4,
      account_id: upiAccountId,
      description: 'Test lunch',
      txn_date: '2026-11-01',
    },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.success, true);
  assert.strictEqual(res.body.data.transaction.type, 'expense');
  assert.strictEqual(res.body.data.transaction.amount, 50000);
});

test('create an income transaction', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/transactions',
    {
      type: 'income',
      amount: 1000,
      category_id: 1,
      account_id: bankAccountId,
      description: 'Freelance',
      txn_date: '2026-11-02',
    },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.data.transaction.type, 'income');
});

test('create a transfer between accounts', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  // First ensure a second account exists
  await request(
    'POST',
    '/api/accounts',
    { name: 'Savings', type: 'bank', opening_balance: 1000 },
    c,
    t
  );
  const accounts = await request('GET', '/api/accounts', null, c);
  const savingsAccountId = accounts.body.data.accounts.find((account) => account.name === 'Savings').id;
  const res = await request(
    'POST',
    '/api/transactions',
    {
      type: 'transfer',
      amount: 300,
      account_id: upiAccountId,
      to_account_id: savingsAccountId,
      description: 'Move to savings',
      txn_date: '2026-11-03',
    },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.data.transaction.type, 'transfer');
});

test('reject missing category for expense', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/transactions',
    { type: 'expense', amount: 100, account_id: upiAccountId, txn_date: '2026-11-04' },
    c,
    t
  );
  assert.strictEqual(res.status, 400);
});

test('list transactions with pagination and filters', async () => {
  const res = await request('GET', '/api/transactions?page=1&per_page=5&type=expense', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.transactions));
  assert.strictEqual(res.body.data.per_page, 5);
  assert.strictEqual(res.body.data.total, res.body.data.transactions.length);
  for (const txn of res.body.data.transactions) {
    assert.strictEqual(txn.type, 'expense');
  }
});

test('get a single transaction', async () => {
  const list = await request('GET', '/api/transactions?per_page=1', null, cookie);
  const id = list.body.data.transactions[0].id;
  const res = await request('GET', `/api/transactions/${id}`, null, cookie);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.transaction.id, id);
});

test('update a transaction', async () => {
  const list = await request('GET', '/api/transactions?per_page=1', null, cookie);
  const id = list.body.data.transactions[0].id;
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'PUT',
    `/api/transactions/${id}`,
    { description: 'Updated lunch' },
    c,
    t
  );
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.transaction.description, 'Updated lunch');
});

test('transaction updates preserve type, category, and transfer invariants', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const categories = await request('GET', '/api/categories', null, c);
  const expenseCategory = categories.body.data.categories.find((category) => category.type === 'expense');
  const incomeCategory = categories.body.data.categories.find((category) => category.type === 'income');
  const created = await request('POST', '/api/transactions', {
    type: 'expense',
    amount: 25,
    category_id: expenseCategory.id,
    account_id: upiAccountId,
    txn_date: '2026-11-06',
  }, c, t);
  const id = created.body.data.transaction.id;

  const wrongTypeCategory = await request('PUT', `/api/transactions/${id}`, {
    category_id: incomeCategory.id,
  }, c, t);
  assert.strictEqual(wrongTypeCategory.status, 400);

  const missingTransferDestination = await request('PUT', `/api/transactions/${id}`, {
    type: 'transfer',
  }, c, t);
  assert.strictEqual(missingTransferDestination.status, 400);

  const sameAccountTransfer = await request('PUT', `/api/transactions/${id}`, {
    type: 'transfer',
    to_account_id: upiAccountId,
  }, c, t);
  assert.strictEqual(sameAccountTransfer.status, 400);
});

test('soft delete a transaction', async () => {
  const list = await request('GET', '/api/transactions?per_page=1', null, cookie);
  const id = list.body.data.transactions[0].id;
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request('DELETE', `/api/transactions/${id}`, null, c, t);
  assert.strictEqual(res.status, 200);
  // Verify it's gone from the list
  const after = await request('GET', '/api/transactions', null, cookie);
  const found = after.body.data.transactions.find((tx) => tx.id === id);
  assert.strictEqual(found, undefined);
});

test('users cannot see each other\'s transactions', async () => {
  // Create another user
  await request('POST', '/api/auth/register', {
    name: 'Other',
    email: 'other@example.com',
    password: 'Other@1234',
  });
  const otherLogin = await request('POST', '/api/auth/login', {
    email: 'other@example.com',
    password: 'Other@1234',
  });
  const otherCookie = otherLogin.headers['set-cookie']
    .map((c) => c.split(';')[0])
    .join('; ');

  const list = await request('GET', '/api/transactions?per_page=1', null, cookie);
  const id = list.body.data.transactions[0].id;
  const res = await request('GET', `/api/transactions/${id}`, null, otherCookie);
  assert.strictEqual(res.status, 404);
});
