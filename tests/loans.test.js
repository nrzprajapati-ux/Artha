'use strict';

/**
 * Artha Personal Finance Tracker — Loan tests (FR-021)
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
  const { cookie: c, csrfToken } = await signUpAndLogin('loan@example.com', 'Loan@1234');
  cookie = c;
});

after(async () => {
  await stopServer();
});

test('list loans with amortization data', async () => {
  const res = await request('GET', '/api/loans', null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data.loans));
});

test('create a loan and verify EMI calculation', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/loans',
    {
      lender: 'Test Bank',
      principal: 100000,
      interest_rate: 10.0,
      tenure_months: 12,
      start_date: '2026-01-01',
    },
    c,
    t
  );
  assert.strictEqual(res.status, 201);
  const loan = res.body.data.loan;
  assert.ok(loan.emi_amount > 0);
  assert.ok(loan.schedule && Array.isArray(loan.schedule));
  assert.strictEqual(loan.status, 'active');
});

test('get a single loan with schedule and payments', async () => {
  const list = await request('GET', '/api/loans', null, cookie);
  if (list.body.data.loans.length === 0) return;
  const id = list.body.data.loans[0].id;
  const res = await request('GET', `/api/loans/${id}`, null, cookie);
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.loan.outstanding >= 0);
});

test('record a loan payment', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const list = await request('GET', '/api/loans', null, c);
  if (list.body.data.loans.length === 0) return;
  const id = list.body.data.loans[0].id;
  const res = await request(
    'POST',
    `/api/loans/${id}/pay`,
    { amount: 5000, paid_on: '2026-11-01' },
    c,
    t
  );
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.loan.outstanding < list.body.data.loans[0].outstanding);
});

test('reject invalid tenure', async () => {
  const { cookie: c, csrfToken: t } = await authHeaders();
  const res = await request(
    'POST',
    '/api/loans',
    { lender: 'X', principal: 1000, interest_rate: 5, tenure_months: 0, start_date: '2026-01-01' },
    c,
    t
  );
  assert.strictEqual(res.status, 400);
});
