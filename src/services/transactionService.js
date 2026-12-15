'use strict';

/**
 * Artha Personal Finance Tracker — Transaction Service
 * Business rules for transactions (FR-003, 004, 010, 020, 026).
 *
 * - All money stored as INTEGER cents
 * - Every query includes WHERE user_id = ? (ownership check)
 * - Soft delete via deleted_at
 * - Transfers between accounts (debit source, credit destination)
 * - Account balances recalculated from transactions
 */

const { run, get, all, transaction } = require('../db/connection');
const {
  requireAmount,
  requireDate,
  requireTransactionType,
  requireString,
  optionalString,
  requireId,
  ValidationError,
  NotFoundError,
} = require('../utils/validation');

/**
 * List transactions for a user with filters and pagination.
 * @param {object} user { id, role }
 * @param {object} filters { type, category, account, search, from, to, page, perPage }
 * @returns {object} { transactions, total, page, perPage }
 */
function listTransactions(user, filters = {}) {
  let sql = `
    SELECT t.id, t.account_id, t.to_account_id, t.category_id, t.type, t.amount,
           t.description, t.payment_method, t.notes, t.txn_date, t.deleted_at,
           t.created_at, t.updated_at,
           a.name AS account_name, a.type AS account_type,
           c.name AS category_name, c.type AS category_type
    FROM transactions t
    LEFT JOIN accounts a ON t.account_id = a.id
    LEFT JOIN categories c ON t.category_id = c.id
    WHERE t.deleted_at IS NULL
  `;
  const params = [];

  // Ownership: non-admin users only see their own transactions
  if (user.role !== 'admin') {
    sql += ' AND t.user_id = ?';
    params.push(user.id);
  }

  if (filters.type) {
    sql += ' AND t.type = ?';
    params.push(filters.type);
  }
  if (filters.category) {
    sql += ' AND t.category_id = ?';
    params.push(filters.category);
  }
  if (filters.account) {
    sql += ' AND t.account_id = ?';
    params.push(filters.account);
  }
  if (filters.from) {
    sql += ' AND t.txn_date >= ?';
    params.push(filters.from);
  }
  if (filters.to) {
    sql += ' AND t.txn_date <= ?';
    params.push(filters.to);
  }
  if (filters.search) {
    sql += ' AND (LOWER(t.description) LIKE ? OR LOWER(c.name) LIKE ?)';
    const like = `%${filters.search.toLowerCase()}%`;
    params.push(like, like);
  }

  // Count total
  const fromIndex = sql.indexOf('FROM transactions t');
  const countSql = `SELECT COUNT(*) AS total ${sql.slice(fromIndex)}`;
  const totalRow = get(countSql, params);
  const total = totalRow ? totalRow.total : 0;

  const { page, perPage, offset } = requirePaginationSafe(filters.page, filters.per_page || filters.perPage);
  sql += ' ORDER BY t.txn_date DESC, t.id DESC LIMIT ? OFFSET ?';
  params.push(perPage, offset);

  const rows = all(sql, params);
  return {
    transactions: rows.map(formatTransaction),
    total,
    page,
    per_page: perPage,
  };
}

function requirePaginationSafe(page, perPage) {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const pp = Math.min(100, Math.max(1, parseInt(perPage, 10) || 20));
  return { page: p, perPage: pp, offset: (p - 1) * pp };
}

function getOwnedAccount(id, user, fieldName, requireActive) {
  const account = get('SELECT id, user_id, is_active FROM accounts WHERE id = ?', [id]);
  if (!account || account.user_id !== user.id || (requireActive && !account.is_active)) {
    throw new ValidationError('Account not found or inactive', fieldName);
  }
  return account;
}

function getOwnedCategory(id, user, fieldName, requireActive) {
  const category = get('SELECT id, user_id, type, is_active FROM categories WHERE id = ?', [id]);
  if (!category || (requireActive && !category.is_active)
    || (category.user_id !== null && category.user_id !== user.id)) {
    throw new ValidationError('Category not found or inactive', fieldName);
  }
  return category;
}

/**
 * Get a single transaction by ID (with ownership check).
 * @param {number} id
 * @param {object} user
 * @returns {object}
 */
function getTransaction(id, user) {
  let sql = `
    SELECT t.id, t.user_id, t.account_id, t.to_account_id, t.category_id, t.type, t.amount,
           t.description, t.payment_method, t.notes, t.txn_date, t.deleted_at,
           t.created_at, t.updated_at,
           a.name AS account_name,
           c.name AS category_name
    FROM transactions t
    LEFT JOIN accounts a ON t.account_id = a.id
    LEFT JOIN categories c ON t.category_id = c.id
    WHERE t.id = ? AND t.deleted_at IS NULL
  `;
  const params = [id];
  if (user.role !== 'admin') {
    sql += ' AND t.user_id = ?';
    params.push(user.id);
  }
  const row = get(sql, params);
  if (!row) {
    throw new NotFoundError('Transaction not found');
  }
  return formatTransaction(row);
}

/**
 * Create a transaction (income, expense, or transfer).
 * @param {object} user
 * @param {object} input { type, amount, category_id, account_id, to_account_id, description, payment_method, notes, txn_date }
 * @returns {Promise<object>} created transaction
 */
async function createTransaction(user, input) {
  const type = requireTransactionType(input.type);
  const amount = requireAmount(input.amount, 'amount');
  const txnDate = requireDate(input.txn_date, 'txn_date');
  const description = optionalString(input.description, 'description', 255);
  const paymentMethod = optionalString(input.payment_method, 'payment_method', 30);
  const notes = optionalString(input.notes, 'notes', 1000);
  const categoryId = input.category_id ? requireId(input.category_id, 'category_id') : null;
  const accountId = requireId(input.account_id, 'account_id');
  let toAccountId = input.to_account_id ? requireId(input.to_account_id, 'to_account_id') : null;

  // Verify the account belongs to the user
  getOwnedAccount(accountId, user, 'account_id', true);

  // For transfers, verify the destination account and prevent same-account transfer
  if (type === 'transfer') {
    if (!toAccountId) {
      throw new ValidationError('Destination account is required for transfers', 'to_account_id');
    }
    if (categoryId && input.category_id !== undefined) {
      throw new ValidationError('Transfers cannot use a category', 'category_id');
    }
    if (toAccountId === accountId) {
      throw new ValidationError('Cannot transfer to the same account', 'to_account_id');
    }
    getOwnedAccount(toAccountId, user, 'to_account_id', true);
  }

  // For income/expense, category is required
  if (type !== 'transfer' && !categoryId) {
    throw new ValidationError('Category is required', 'category_id');
  }

  // If category provided, verify it belongs to user (or is a default)
  if (categoryId) {
    const cat = getOwnedCategory(categoryId, user, 'category_id', true);
    // Type consistency: income transactions use income categories, etc.
    if (type === 'income' && cat.type !== 'income') {
      throw new ValidationError('Income transactions require an income category', 'category_id');
    }
    if (type === 'expense' && cat.type !== 'expense') {
      throw new ValidationError('Expense transactions require an expense category', 'category_id');
    }
  }

  let result;
  transaction(() => {
    result = run(
      `INSERT INTO transactions
        (user_id, account_id, to_account_id, category_id, type, amount, description,
         payment_method, notes, txn_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [user.id, accountId, toAccountId, categoryId, type, amount, description,
       paymentMethod, notes, txnDate]
    );
    const txnId = result.lastInsertRowid;

  });

  return getTransaction(result.lastInsertRowid, user);
}

/**
 * Update a transaction (with ownership check).
 * @param {number} id
 * @param {object} user
 * @param {object} input
 * @returns {Promise<object>} updated transaction
 */
async function updateTransaction(id, user, input) {
  const existing = getTransaction(id, user); // throws if not found / not owned

  const type = input.type === undefined ? existing.type : requireTransactionType(input.type);
  const accountId = input.account_id === undefined
    ? existing.account_id
    : requireId(input.account_id, 'account_id');
  const categoryId = input.category_id === undefined
    ? existing.category_id
    : (input.category_id ? requireId(input.category_id, 'category_id') : null);
  const toAccountId = input.to_account_id === undefined
    ? existing.to_account_id
    : (input.to_account_id ? requireId(input.to_account_id, 'to_account_id') : null);

  getOwnedAccount(accountId, user, 'account_id', input.account_id !== undefined);
  if (type === 'transfer') {
    if (!toAccountId) {
      throw new ValidationError('Destination account is required for transfers', 'to_account_id');
    }
    if (toAccountId === accountId) {
      throw new ValidationError('Cannot transfer to the same account', 'to_account_id');
    }
    getOwnedAccount(toAccountId, user, 'to_account_id', input.to_account_id !== undefined);
  } else if (!categoryId) {
    throw new ValidationError('Category is required', 'category_id');
  }

  if (type !== 'transfer') {
    const category = getOwnedCategory(categoryId, user, 'category_id',
      input.category_id !== undefined || input.type !== undefined);
    if (category.type !== type) {
      throw new ValidationError(`${type} transactions require a ${type} category`, 'category_id');
    }
  } else if (categoryId && input.category_id !== undefined) {
    throw new ValidationError('Transfers cannot use a category', 'category_id');
  }

  const fields = [];
  const params = [];

  if (input.amount !== undefined) {
    fields.push('amount = ?');
    params.push(requireAmount(input.amount, 'amount'));
  }
  if (input.type !== undefined) {
    fields.push('type = ?');
    params.push(type);
  }
  if (input.category_id !== undefined) {
    fields.push('category_id = ?');
    params.push(categoryId);
  }
  if (type === 'transfer' && existing.category_id !== null && input.category_id === undefined) {
    fields.push('category_id = ?');
    params.push(null);
  }
  if (input.account_id !== undefined) {
    fields.push('account_id = ?');
    params.push(accountId);
  }
  if (input.to_account_id !== undefined || (type !== 'transfer' && existing.to_account_id !== null)) {
    fields.push('to_account_id = ?');
    params.push(type === 'transfer' ? toAccountId : null);
  }
  if (input.description !== undefined) {
    fields.push('description = ?');
    params.push(optionalString(input.description, 'description', 255));
  }
  if (input.payment_method !== undefined) {
    fields.push('payment_method = ?');
    params.push(optionalString(input.payment_method, 'payment_method', 30));
  }
  if (input.notes !== undefined) {
    fields.push('notes = ?');
    params.push(optionalString(input.notes, 'notes', 1000));
  }
  if (input.txn_date !== undefined) {
    fields.push('txn_date = ?');
    params.push(requireDate(input.txn_date, 'txn_date'));
  }

  if (fields.length === 0) {
    return existing;
  }

  params.push(id);
  run(`UPDATE transactions SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  return getTransaction(id, user);
}

/**
 * Soft-delete a transaction (FR-026).
 * @param {number} id
 * @param {object} user
 * @returns {Promise<void>}
 */
async function deleteTransaction(id, user) {
  getTransaction(id, user); // throws if not found / not owned
  run('UPDATE transactions SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
    id,
  ]);
}

/**
 * Calculate account balance: opening + income - expense +/- transfers.
 * @param {number} accountId
 * @param {object} user
 * @returns {number} balance in cents
 */
function getAccountBalance(accountId, user) {
  const account = get('SELECT id, user_id, opening_balance FROM accounts WHERE id = ?', [accountId]);
  if (!account || (user.role !== 'admin' && account.user_id !== user.id)) {
    throw new ValidationError('Account not found', 'account_id');
  }

  const rows = all(
    `    SELECT type, amount, account_id
     FROM transactions
     WHERE (account_id = ? OR to_account_id = ?) AND deleted_at IS NULL`,
    [accountId, accountId]
  );

  let delta = 0;
  for (const row of rows) {
    // income: +amount, expense: -amount, transfer: signed_amount handles direction
    if (row.type === 'income') {
      delta += row.amount;
    } else if (row.type === 'expense') {
      delta -= row.amount;
    } else if (row.type === 'transfer') {
      delta += row.account_id === accountId ? -row.amount : row.amount;
    }
  }

  return account.opening_balance * 100 + delta;
}

/**
 * Get summary totals for a user over a period.
 * @param {object} user
 * @param {object} range { from, to }
 * @returns {{income: number, expense: number, balance: number, transactionCount: number}}
 */
function getSummary(user, range = {}) {
  let sql = `
    SELECT type, SUM(amount) AS total, COUNT(*) AS count
    FROM transactions
    WHERE deleted_at IS NULL
  `;
  const params = [];

  if (user.role !== 'admin') {
    sql += ' AND user_id = ?';
    params.push(user.id);
  }
  if (range.from) {
    sql += ' AND txn_date >= ?';
    params.push(range.from);
  }
  if (range.to) {
    sql += ' AND txn_date <= ?';
    params.push(range.to);
  }
  sql += ' GROUP BY type';

  const rows = all(sql, params);
  let income = 0;
  let expense = 0;
  for (const row of rows) {
    if (row.type === 'income') income = row.total || 0;
    if (row.type === 'expense') expense = row.total || 0;
  }

  return {
    income,
    expense,
    balance: income - expense,
    transactionCount: rows.reduce((sum, r) => sum + r.count, 0),
  };
}

/**
 * Format a transaction row for API output (cents -> rupees for display, but keep cents too).
 * @param {object} row
 * @returns {object}
 */
function formatTransaction(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    account_id: row.account_id,
    account_name: row.account_name,
    account_type: row.account_type,
    to_account_id: row.to_account_id,
    category_id: row.category_id,
    category_name: row.category_name,
    category_type: row.category_type,
    type: row.type,
    amount: row.amount,
    amount_inr: (row.amount / 100).toFixed(2),
    description: row.description,
    payment_method: row.payment_method,
    notes: row.notes,
    txn_date: row.txn_date,
    deleted_at: row.deleted_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

module.exports = {
  listTransactions,
  getTransaction,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  getAccountBalance,
  getSummary,
  formatTransaction,
};
