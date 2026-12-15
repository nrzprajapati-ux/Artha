'use strict';

/**
 * Artha Personal Finance Tracker — Account Service
 * Business rules for accounts/wallets (FR-020).
 * - Each account: opening balance, type (cash/bank/upi/card/wallet)
 * - Balance = opening + income - expense +/- transfers (calculated from transactions)
 */

const { run, get, all } = require('../db/connection');
const {
  requireString,
  requireAmount,
  optionalString,
  requireId,
  ValidationError,
} = require('../utils/validation');
const { getAccountBalance } = require('./transactionService');

/**
 * List accounts for a user with their calculated balances.
 * @param {object} user { id, role }
 * @returns {Array}
 */
function listAccounts(user) {
  let sql = `
    SELECT id, user_id, name, type, opening_balance, is_active, created_at, updated_at
    FROM accounts
    WHERE 1=1
  `;
  const params = [];

  if (user.role !== 'admin') {
    sql += ' AND user_id = ?';
    params.push(user.id);
  }
  sql += ' ORDER BY name';

  const rows = all(sql, params);
  return rows.map((a) => ({
    id: a.id,
    user_id: a.user_id,
    name: a.name,
    type: a.type,
    opening_balance: a.opening_balance,
    balance: getAccountBalance(a.id, user),
    balance_inr: (getAccountBalance(a.id, user) / 100).toFixed(2),
    is_active: Boolean(a.is_active),
    created_at: a.created_at,
    updated_at: a.updated_at,
  }));
}

/**
 * Get a single account with balance.
 * @param {number} id
 * @param {object} user
 * @returns {object}
 */
function getAccount(id, user) {
  const row = get('SELECT * FROM accounts WHERE id = ?', [id]);
  if (!row) {
    throw new ValidationError('Account not found', 'id');
  }
  if (user.role !== 'admin' && row.user_id !== user.id) {
    throw new ValidationError('Account not found', 'id');
  }
  const balance = getAccountBalance(id, user);
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    type: row.type,
    opening_balance: row.opening_balance,
    balance,
    balance_inr: (balance / 100).toFixed(2),
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Create an account.
 * @param {object} user
 * @param {object} input { name, type, opening_balance }
 * @returns {Promise<object>}
 */
async function createAccount(user, input) {
  const name = requireString(input.name, 'name', 100);
  const type = input.type;
  if (!['cash', 'bank', 'upi', 'card', 'wallet'].includes(type)) {
    throw new ValidationError("Type must be 'cash', 'bank', 'upi', 'card', or 'wallet'", 'type');
  }
  const openingBalance = input.opening_balance !== undefined
    ? requireAmount(input.opening_balance, 'opening_balance')
    : 0;

  const result = run(
    `INSERT INTO accounts (user_id, name, type, opening_balance, is_active)
     VALUES (?, ?, ?, ?, 1)`,
    [user.id, name, type, openingBalance / 100]
  );

  return getAccount(result.lastInsertRowid, user);
}

/**
 * Update an account (with ownership check).
 * @param {number} id
 * @param {object} user
 * @param {object} input
 * @returns {Promise<object>}
 */
async function updateAccount(id, user, input) {
  getAccount(id, user); // throws if not found / not owned

  const fields = [];
  const params = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(requireString(input.name, 'name', 100));
  }
  if (input.type !== undefined) {
    if (!['cash', 'bank', 'upi', 'card', 'wallet'].includes(input.type)) {
      throw new ValidationError("Type must be 'cash', 'bank', 'upi', 'card', or 'wallet'", 'type');
    }
    fields.push('type = ?');
    params.push(input.type);
  }
  if (input.opening_balance !== undefined) {
    fields.push('opening_balance = ?');
    params.push(requireAmount(input.opening_balance, 'opening_balance') / 100);
  }
  if (input.is_active !== undefined) {
    fields.push('is_active = ?');
    params.push(input.is_active ? 1 : 0);
  }

  if (fields.length === 0) {
    return getAccount(id, user);
  }

  params.push(id);
  run(`UPDATE accounts SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  return getAccount(id, user);
}

/**
 * Delete (deactivate) an account.
 * @param {number} id
 * @param {object} user
 * @returns {Promise<void>}
 */
async function deleteAccount(id, user) {
  getAccount(id, user); // throws if not found / not owned
  // Prevent deleting accounts that have transactions
  const txnCount = get(
    'SELECT COUNT(*) AS c FROM transactions WHERE account_id = ? AND deleted_at IS NULL',
    [id]
  ).c;
  if (txnCount > 0) {
    throw new ValidationError('Cannot delete an account that has transactions', 'id');
  }
  run('UPDATE accounts SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
}

module.exports = {
  listAccounts,
  getAccount,
  createAccount,
  updateAccount,
  deleteAccount,
  getAccountBalance,
};
