'use strict';

const { run, get, all } = require('../db/connection');
const {
  requireAmount,
  requireDate,
  requireId,
  ValidationError,
} = require('../utils/validation');

function listRecurring(user) {
  return all(
    `SELECT r.id, r.user_id, r.type, r.amount, r.category_id, r.account_id,
            r.frequency, r.next_run_date, r.end_date, r.is_active,
            c.name AS category_name, a.name AS account_name
     FROM recurring_rules r
     LEFT JOIN categories c ON c.id = r.category_id
     LEFT JOIN accounts a ON a.id = r.account_id
     WHERE r.user_id = ? AND r.is_active = 1
     ORDER BY r.next_run_date, r.id`,
    [user.id]
  ).map((rule) => ({
    ...rule,
    is_active: Boolean(rule.is_active),
  }));
}

async function createRecurring(user, input) {
  if (!['income', 'expense'].includes(input.type)) {
    throw new ValidationError("Type must be 'income' or 'expense'", 'type');
  }
  if (!['weekly', 'monthly', 'quarterly', 'yearly'].includes(input.frequency)) {
    throw new ValidationError('Frequency is invalid', 'frequency');
  }
  const amount = requireAmount(input.amount, 'amount');
  const categoryId = input.category_id ? requireId(input.category_id, 'category_id') : null;
  const accountId = requireId(input.account_id, 'account_id');
  const nextRunDate = requireDate(input.next_run_date, 'next_run_date');
  const endDate = input.end_date ? requireDate(input.end_date, 'end_date') : null;
  if (endDate && endDate < nextRunDate) {
    throw new ValidationError('End date must be on or after the next run date', 'end_date');
  }

  const account = get('SELECT id FROM accounts WHERE id = ? AND user_id = ? AND is_active = 1', [accountId, user.id]);
  if (!account) throw new ValidationError('Account not found', 'account_id');

  if (categoryId) {
    const category = get('SELECT id, type, user_id, is_active FROM categories WHERE id = ?', [categoryId]);
    if (!category || !category.is_active
      || (category.user_id !== null && category.user_id !== user.id)
      || category.type !== input.type) {
      throw new ValidationError('A matching active category is required', 'category_id');
    }
  } else {
    throw new ValidationError('Category is required', 'category_id');
  }

  const result = run(
    `INSERT INTO recurring_rules
      (user_id, type, amount, category_id, account_id, frequency, next_run_date, end_date, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [user.id, input.type, amount, categoryId, accountId, input.frequency, nextRunDate, endDate]
  );
  return all(
    `SELECT r.id, r.user_id, r.type, r.amount, r.category_id, r.account_id,
            r.frequency, r.next_run_date, r.end_date, r.is_active,
            c.name AS category_name, a.name AS account_name
     FROM recurring_rules r
     LEFT JOIN categories c ON c.id = r.category_id
     LEFT JOIN accounts a ON a.id = r.account_id
     WHERE r.id = ? AND r.user_id = ?`,
    [result.lastInsertRowid, user.id]
  )[0];
}

async function deleteRecurring(id, user) {
  const ruleId = requireId(id, 'id');
  const rule = get('SELECT id FROM recurring_rules WHERE id = ? AND user_id = ? AND is_active = 1', [ruleId, user.id]);
  if (!rule) throw new ValidationError('Recurring rule not found', 'id');
  run('UPDATE recurring_rules SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [ruleId]);
}

module.exports = { listRecurring, createRecurring, deleteRecurring };
