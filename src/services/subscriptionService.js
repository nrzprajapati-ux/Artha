'use strict';

/**
 * Artha Personal Finance Tracker — Subscription Service
 * Business rules for subscriptions (FR-014).
 * - Track recurring subscriptions with next due date
 * - Linked to category and account
 */

const { run, get, all } = require('../db/connection');
const {
  requireString,
  requireAmount,
  requireId,
  optionalString,
  requireDate,
  ValidationError,
} = require('../utils/validation');

/**
 * List subscriptions for a user.
 * @param {object} user { id, role }
 * @param {string} status optional 'active' | 'paused' | 'cancelled'
 * @returns {Array}
 */
function listSubscriptions(user, status) {
  let sql = `
    SELECT s.id, s.user_id, s.name, s.amount, s.billing_cycle, s.next_due_date,
           s.category_id, s.account_id, s.status, s.created_at, s.updated_at,
           c.name AS category_name, a.name AS account_name
    FROM subscriptions s
    LEFT JOIN categories c ON s.category_id = c.id
    LEFT JOIN accounts a ON s.account_id = a.id
    WHERE 1=1
  `;
  const params = [];

  if (user.role !== 'admin') {
    sql += ' AND s.user_id = ?';
    params.push(user.id);
  }
  const selectedStatus = status === 'all' ? null : (status || 'active');
  if (selectedStatus && !['active', 'paused', 'cancelled'].includes(selectedStatus)) {
    throw new ValidationError("Status must be 'active', 'paused', 'cancelled', or 'all'", 'status');
  }
  if (selectedStatus) {
    sql += ' AND s.status = ?';
    params.push(selectedStatus);
  }
  sql += ' ORDER BY s.next_due_date ASC, s.name';

  const rows = all(sql, params);
  return rows.map(formatSubscription);
}

/**
 * Get a single subscription.
 * @param {number} id
 * @param {object} user
 * @returns {object}
 */
function getSubscription(id, user) {
  let sql = `
    SELECT s.id, s.user_id, s.name, s.amount, s.billing_cycle, s.next_due_date,
           s.category_id, s.account_id, s.status, s.created_at, s.updated_at,
           c.name AS category_name, a.name AS account_name
    FROM subscriptions s
    LEFT JOIN categories c ON s.category_id = c.id
    LEFT JOIN accounts a ON s.account_id = a.id
    WHERE s.id = ?
  `;
  const params = [id];
  if (user.role !== 'admin') {
    sql += ' AND s.user_id = ?';
    params.push(user.id);
  }
  const row = get(sql, params);
  if (!row) {
    throw new ValidationError('Subscription not found', 'id');
  }
  return formatSubscription(row);
}

/**
 * Create a subscription.
 * @param {object} user
 * @param {object} input { name, amount, billing_cycle, next_due_date?, category_id?, account_id? }
 * @returns {Promise<object>}
 */
async function createSubscription(user, input) {
  const name = requireString(input.name, 'name', 150);
  const amount = requireAmount(input.amount, 'amount');
  const billingCycle = input.billing_cycle || 'monthly';
  if (!['weekly', 'monthly', 'quarterly', 'yearly'].includes(billingCycle)) {
    throw new ValidationError("Billing cycle must be 'weekly', 'monthly', 'quarterly', or 'yearly'", 'billing_cycle');
  }
  const nextDueDate = input.next_due_date ? requireDate(input.next_due_date, 'next_due_date') : null;
  const categoryId = input.category_id ? requireId(input.category_id, 'category_id') : null;
  const accountId = input.account_id ? requireId(input.account_id, 'account_id') : null;

  // Verify category/account belong to user if provided
  if (categoryId) {
    const cat = get('SELECT id, user_id, type, is_active FROM categories WHERE id = ?', [categoryId]);
    if (!cat || !cat.is_active || cat.type !== 'expense'
      || (cat.user_id !== null && cat.user_id !== user.id)) {
      throw new ValidationError('An active expense category is required', 'category_id');
    }
  }
  if (accountId) {
    const acct = get('SELECT id, user_id, is_active FROM accounts WHERE id = ?', [accountId]);
    if (!acct || !acct.is_active || acct.user_id !== user.id) {
      throw new ValidationError('Account not found or inactive', 'account_id');
    }
  }

  const result = run(
    `INSERT INTO subscriptions (user_id, name, amount, billing_cycle, next_due_date, category_id, account_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
    [user.id, name, amount, billingCycle, nextDueDate, categoryId, accountId]
  );

  return getSubscription(result.lastInsertRowid, user);
}

/**
 * Update a subscription (with ownership check).
 * @param {number} id
 * @param {object} user
 * @param {object} input
 * @returns {Promise<object>}
 */
async function updateSubscription(id, user, input) {
  getSubscription(id, user); // throws if not found / not owned

  const fields = [];
  const params = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(requireString(input.name, 'name', 150));
  }
  if (input.amount !== undefined) {
    fields.push('amount = ?');
    params.push(requireAmount(input.amount, 'amount'));
  }
  if (input.billing_cycle !== undefined) {
    if (!['weekly', 'monthly', 'quarterly', 'yearly'].includes(input.billing_cycle)) {
      throw new ValidationError("Billing cycle must be 'weekly', 'monthly', 'quarterly', or 'yearly'", 'billing_cycle');
    }
    fields.push('billing_cycle = ?');
    params.push(input.billing_cycle);
  }
  if (input.next_due_date !== undefined) {
    fields.push('next_due_date = ?');
    params.push(input.next_due_date ? requireDate(input.next_due_date, 'next_due_date') : null);
  }
  if (input.category_id !== undefined) {
    const categoryId = input.category_id ? requireId(input.category_id, 'category_id') : null;
    if (categoryId) {
      const category = get('SELECT id, user_id, type, is_active FROM categories WHERE id = ?', [categoryId]);
      if (!category || !category.is_active || category.type !== 'expense'
        || (category.user_id !== null && category.user_id !== user.id)) {
        throw new ValidationError('An active expense category is required', 'category_id');
      }
    }
    fields.push('category_id = ?');
    params.push(categoryId);
  }
  if (input.account_id !== undefined) {
    const accountId = input.account_id ? requireId(input.account_id, 'account_id') : null;
    if (accountId) {
      const account = get('SELECT id, user_id, is_active FROM accounts WHERE id = ?', [accountId]);
      if (!account || !account.is_active || account.user_id !== user.id) {
        throw new ValidationError('Account not found or inactive', 'account_id');
      }
    }
    fields.push('account_id = ?');
    params.push(accountId);
  }
  if (input.status !== undefined) {
    if (!['active', 'paused', 'cancelled'].includes(input.status)) {
      throw new ValidationError("Status must be 'active', 'paused', or 'cancelled'", 'status');
    }
    fields.push('status = ?');
    params.push(input.status);
  }

  if (fields.length === 0) {
    return getSubscription(id, user);
  }

  params.push(id);
  run(`UPDATE subscriptions SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  return getSubscription(id, user);
}

/**
 * Delete (cancel) a subscription.
 * @param {number} id
 * @param {object} user
 * @returns {Promise<void>}
 */
async function deleteSubscription(id, user) {
  getSubscription(id, user); // throws if not found / not owned
  run('UPDATE subscriptions SET status = \'cancelled\', updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
}

/**
 * Format a subscription row.
 * @param {object} row
 * @returns {object}
 */
function formatSubscription(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    amount: row.amount,
    amount_inr: (row.amount / 100).toFixed(2),
    billing_cycle: row.billing_cycle,
    next_due_date: row.next_due_date,
    category_id: row.category_id,
    category_name: row.category_name,
    account_id: row.account_id,
    account_name: row.account_name,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

module.exports = {
  listSubscriptions,
  getSubscription,
  createSubscription,
  updateSubscription,
  deleteSubscription,
  formatSubscription,
};
