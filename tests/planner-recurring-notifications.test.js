'use strict';

const { test, after, before } = require('node:test');
const assert = require('node:assert/strict');
const {
  startServer,
  stopServer,
  request,
  getAuthHeaders,
  signUpAndLogin,
  seedDatabase,
  run,
} = require('./helpers');

let cookie;
let userId;

before(async () => {
  seedDatabase();
  await startServer();
  const session = await signUpAndLogin('planner@example.com', 'Planner@1234');
  cookie = session.cookie;
  userId = session.user.id;
});

after(async () => {
  await stopServer();
});

test('planner reports monthly planned and actual spending in cents', async () => {
  const categories = await request('GET', '/api/categories?type=expense', null, cookie);
  const accounts = await request('GET', '/api/accounts', null, cookie);
  const categoryId = categories.body.data.categories[0].id;
  const accountId = accounts.body.data.accounts[0].id;
  const { csrfToken } = await getAuthHeaders(cookie);

  const budget = await request('POST', '/api/budgets', {
    category_id: categoryId,
    period: 'monthly',
    period_start: '2026-10-01',
    limit_amount: 1000,
  }, cookie, csrfToken);
  assert.strictEqual(budget.status, 201);

  const transaction = await request('POST', '/api/transactions', {
    type: 'expense',
    amount: 45,
    category_id: categoryId,
    account_id: accountId,
    txn_date: '2026-10-15',
    description: 'Planner test expense',
  }, cookie, csrfToken);
  assert.strictEqual(transaction.status, 201);

  const planner = await request('GET', '/api/budgets/planner?month=2026-10', null, cookie);
  assert.strictEqual(planner.status, 200);
  assert.strictEqual(planner.body.data.total_planned, 100000);
  assert.strictEqual(planner.body.data.total_actual, 4500);
});

test('planner rejects invalid month values', async () => {
  const response = await request('GET', '/api/budgets/planner?month=2026-13', null, cookie);
  assert.strictEqual(response.status, 400);
});

test('recurring rules can be created, listed, and deactivated', async () => {
  const categories = await request('GET', '/api/categories?type=expense', null, cookie);
  const accounts = await request('GET', '/api/accounts', null, cookie);
  const { csrfToken } = await getAuthHeaders(cookie);
  const created = await request('POST', '/api/recurring', {
    type: 'expense',
    amount: 25,
    category_id: categories.body.data.categories[0].id,
    account_id: accounts.body.data.accounts[0].id,
    frequency: 'monthly',
    next_run_date: '2026-11-01',
  }, cookie, csrfToken);
  assert.strictEqual(created.status, 201);
  assert.strictEqual(created.body.data.rule.amount, 2500);

  const listed = await request('GET', '/api/recurring', null, cookie);
  assert.strictEqual(listed.status, 200);
  assert.ok(listed.body.data.rules.some((rule) => rule.id === created.body.data.rule.id));

  const removed = await request('DELETE', `/api/recurring/${created.body.data.rule.id}`, null, cookie, csrfToken);
  assert.strictEqual(removed.status, 200);
  const afterDelete = await request('GET', '/api/recurring', null, cookie);
  assert.ok(!afterDelete.body.data.rules.some((rule) => rule.id === created.body.data.rule.id));
});

test('notifications are scoped to their owner and can be marked read', async () => {
  const { lastInsertRowid: notificationId } = run(
    'INSERT INTO notifications (user_id, type, message) VALUES (?, ?, ?)',
    [userId, 'test', 'Test notification']
  );
  const { csrfToken } = await getAuthHeaders(cookie);
  const listed = await request('GET', '/api/notifications', null, cookie);
  assert.strictEqual(listed.status, 200);
  assert.strictEqual(listed.body.data.notifications[0].is_read, false);

  const marked = await request('PUT', `/api/notifications/${notificationId}/read`, null, cookie, csrfToken);
  assert.strictEqual(marked.status, 200);
  const afterRead = await request('GET', '/api/notifications', null, cookie);
  assert.strictEqual(afterRead.body.data.notifications[0].is_read, true);

  const otherSession = await signUpAndLogin('other-notifications@example.com', 'Other@1234');
  const otherCsrf = await getAuthHeaders(otherSession.cookie);
  const forbidden = await request('PUT', `/api/notifications/${notificationId}/read`, null, otherSession.cookie, otherCsrf.csrfToken);
  assert.strictEqual(forbidden.status, 400);
});

test('notification feed creates deduplicated budget and upcoming-payment alerts', async () => {
  const categories = await request('GET', '/api/categories?type=expense', null, cookie);
  const accounts = await request('GET', '/api/accounts', null, cookie);
  const { csrfToken } = await getAuthHeaders(cookie);
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const dueDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3))
    .toISOString().slice(0, 10);
  const categoryId = categories.body.data.categories[0].id;
  const accountId = accounts.body.data.accounts[0].id;

  const budget = await request('POST', '/api/budgets', {
    category_id: categoryId,
    period: 'monthly',
    period_start: `${month}-01`,
    limit_amount: 100,
    alert_threshold_pct: 80,
  }, cookie, csrfToken);
  assert.strictEqual(budget.status, 201);

  const expense = await request('POST', '/api/transactions', {
    type: 'expense',
    amount: 85,
    category_id: categoryId,
    account_id: accountId,
    txn_date: `${month}-01`,
    description: 'Budget alert test',
  }, cookie, csrfToken);
  assert.strictEqual(expense.status, 201);

  run(
    `INSERT INTO subscriptions (user_id, name, amount, billing_cycle, next_due_date)
     VALUES (?, ?, ?, 'monthly', ?)`,
    [userId, 'Test streaming plan', 1000, dueDate]
  );
  run(
    `INSERT INTO loans
      (user_id, lender, principal, interest_rate, tenure_months, emi_amount, start_date, next_due_date, outstanding)
     VALUES (?, 'Test lender', 100000, 10, 12, 9000, ?, ?, 100000)`,
    [userId, `${month}-01`, dueDate]
  );

  const first = await request('GET', '/api/notifications', null, cookie);
  const firstTypes = first.body.data.notifications.map((notification) => notification.type);
  assert.ok(firstTypes.includes('budget_approaching'));
  assert.ok(firstTypes.includes('subscription_due'));
  assert.ok(firstTypes.includes('loan_due'));

  const second = await request('GET', '/api/notifications', null, cookie);
  assert.strictEqual(
    second.body.data.notifications.filter((notification) => notification.type === 'budget_approaching').length,
    1
  );
  assert.strictEqual(
    second.body.data.notifications.filter((notification) => notification.type === 'subscription_due').length,
    1
  );
  assert.strictEqual(
    second.body.data.notifications.filter((notification) => notification.type === 'loan_due').length,
    1
  );
});
