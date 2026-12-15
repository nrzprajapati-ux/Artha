'use strict';

/**
 * Artha Personal Finance Tracker — Budget Service
 * Business rules for budgets (FR-006, 007).
 * - Budget saved per user, category, period
 * - Alert at configured threshold (default 80%) and at 100%
 * - Each alert raised only once per budget period
 */

const { run, get, all } = require('../db/connection');
const {
  requireId,
  requireBudgetPeriod,
  requireDate,
  requireAmount,
  optionalString,
  ValidationError,
} = require('../utils/validation');

/**
 * List budgets for a user with current spending status.
 * @param {object} user { id, role }
 * @param {object} filters { period, category, from, to }
 * @returns {Array}
 */
function listBudgets(user, filters = {}) {
  let sql = `
    SELECT b.id, b.user_id, b.category_id, b.period, b.period_start, b.limit_amount,
           b.alert_threshold_pct, b.created_at, b.updated_at,
           c.name AS category_name, c.type AS category_type
    FROM budgets b
    LEFT JOIN categories c ON b.category_id = c.id
    WHERE 1=1
  `;
  const params = [];

  if (user.role !== 'admin') {
    sql += ' AND b.user_id = ?';
    params.push(user.id);
  }
  if (filters.period) {
    sql += ' AND b.period = ?';
    params.push(filters.period);
  }
  if (filters.category) {
    sql += ' AND b.category_id = ?';
    params.push(filters.category);
  }
  if (filters.from) {
    sql += ' AND b.period_start >= ?';
    params.push(filters.from);
  }
  if (filters.to) {
    sql += ' AND b.period_start <= ?';
    params.push(filters.to);
  }
  sql += ' ORDER BY b.period_start DESC, c.name';

  const rows = all(sql, params);
  return rows.map((b) => formatBudget(b));
}

function getMonthlyPlanner(user, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) {
    throw new ValidationError('Month must use YYYY-MM format', 'month');
  }
  const [year, monthNumber] = month.split('-').map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  const budgets = listBudgets(user, { period: 'monthly', from: start, to: start });
  let actualSql = `
    SELECT t.category_id, c.name AS category_name, COALESCE(SUM(t.amount), 0) AS actual
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id
    WHERE t.type = 'expense' AND t.deleted_at IS NULL
      AND t.txn_date >= ? AND t.txn_date <= ?
  `;
  const params = [start, end];
  if (user.role !== 'admin') {
    actualSql += ' AND t.user_id = ?';
    params.push(user.id);
  }
  actualSql += ' GROUP BY t.category_id, c.name ORDER BY c.name';
  const actualRows = all(actualSql, params);
  const categoryRows = new Map(actualRows.map((row) => [row.category_id, row]));
  const budgetByCategory = new Map(budgets.map((budget) => [budget.category_id, budget]));

  for (const budget of budgets) {
    if (!categoryRows.has(budget.category_id)) {
      categoryRows.set(budget.category_id, {
        category_id: budget.category_id,
        category_name: budget.category_name,
        actual: 0,
      });
    }
  }

  const categories = [...categoryRows.values()].map((row) => {
    const budget = budgetByCategory.get(row.category_id);
    return {
      category_id: row.category_id,
      category_name: row.category_name || 'Uncategorized',
      planned: budget ? budget.limit_amount : 0,
      actual: row.actual,
    };
  });
  return {
    month,
    categories,
    total_planned: categories.reduce((total, item) => total + item.planned, 0),
    total_actual: categories.reduce((total, item) => total + item.actual, 0),
  };
}

/**
 * Get a single budget with spending status.
 * @param {number} id
 * @param {object} user
 * @returns {object}
 */
function getBudget(id, user) {
  let sql = `
    SELECT b.id, b.user_id, b.category_id, b.period, b.period_start, b.limit_amount,
           b.alert_threshold_pct, b.created_at, b.updated_at,
           c.name AS category_name, c.type AS category_type
    FROM budgets b
    LEFT JOIN categories c ON b.category_id = c.id
    WHERE b.id = ?
  `;
  const params = [id];
  if (user.role !== 'admin') {
    sql += ' AND b.user_id = ?';
    params.push(user.id);
  }
  const row = get(sql, params);
  if (!row) {
    throw new ValidationError('Budget not found', 'id');
  }
  return formatBudget(row);
}

/**
 * Create or update a budget (upsert by user+category+period+period_start).
 * @param {object} user
 * @param {object} input { category_id, period, period_start, limit_amount, alert_threshold_pct? }
 * @returns {Promise<object>}
 */
async function upsertBudget(user, input) {
  const categoryId = requireId(input.category_id, 'category_id');
  const period = requireBudgetPeriod(input.period);
  const periodStart = requireDate(input.period_start, 'period_start');
  const limitAmount = requireAmount(input.limit_amount, 'limit_amount');
  const alertThreshold =
    input.alert_threshold_pct !== undefined
      ? parseInt(input.alert_threshold_pct, 10)
      : 80;
  if (alertThreshold < 1 || alertThreshold > 100) {
    throw new ValidationError('Alert threshold must be between 1 and 100', 'alert_threshold_pct');
  }

  // Verify category belongs to user (or is default)
  const cat = get('SELECT id, user_id, type, is_active FROM categories WHERE id = ?', [categoryId]);
  if (!cat || !cat.is_active || cat.type !== 'expense'
    || (cat.user_id !== null && cat.user_id !== user.id)) {
    throw new ValidationError('An active expense category is required', 'category_id');
  }

  let budgetId;
  const existing = get(
    `SELECT id FROM budgets
     WHERE user_id = ? AND category_id = ? AND period = ? AND period_start = ?`,
    [user.id, categoryId, period, periodStart]
  );

  if (existing) {
    budgetId = existing.id;
    run(
      `UPDATE budgets
       SET limit_amount = ?, alert_threshold_pct = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [limitAmount, alertThreshold, budgetId]
    );
  } else {
    const result = run(
      `INSERT INTO budgets (user_id, category_id, period, period_start, limit_amount, alert_threshold_pct)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user.id, categoryId, period, periodStart, limitAmount, alertThreshold]
    );
    budgetId = result.lastInsertRowid;
  }

  return getBudget(budgetId, user);
}

/**
 * Update a budget (with ownership check).
 * @param {number} id
 * @param {object} user
 * @param {object} input
 * @returns {Promise<object>}
 */
async function updateBudget(id, user, input) {
  getBudget(id, user); // throws if not found / not owned

  const fields = [];
  const params = [];

  if (input.limit_amount !== undefined) {
    fields.push('limit_amount = ?');
    params.push(requireAmount(input.limit_amount, 'limit_amount'));
  }
  if (input.alert_threshold_pct !== undefined) {
    const threshold = parseInt(input.alert_threshold_pct, 10);
    if (threshold < 1 || threshold > 100) {
      throw new ValidationError('Alert threshold must be between 1 and 100', 'alert_threshold_pct');
    }
    fields.push('alert_threshold_pct = ?');
    params.push(threshold);
  }
  if (input.period_start !== undefined) {
    fields.push('period_start = ?');
    params.push(requireDate(input.period_start, 'period_start'));
  }
  if (input.category_id !== undefined) {
    const categoryId = requireId(input.category_id, 'category_id');
    const category = get('SELECT id, user_id, type, is_active FROM categories WHERE id = ?', [categoryId]);
    if (!category || !category.is_active || category.type !== 'expense'
      || (category.user_id !== null && category.user_id !== user.id)) {
      throw new ValidationError('An active expense category is required', 'category_id');
    }
    fields.push('category_id = ?');
    params.push(categoryId);
  }
  if (input.period !== undefined) {
    fields.push('period = ?');
    params.push(requireBudgetPeriod(input.period));
  }

  if (fields.length === 0) {
    return getBudget(id, user);
  }

  const current = get('SELECT user_id, category_id, period, period_start FROM budgets WHERE id = ?', [id]);
  const candidate = {
    category_id: input.category_id === undefined ? current.category_id : Number(input.category_id),
    period: input.period === undefined ? current.period : input.period,
    period_start: input.period_start === undefined ? current.period_start : input.period_start,
  };
  const duplicate = get(
    `SELECT id FROM budgets
     WHERE user_id = ? AND category_id = ? AND period = ? AND period_start = ? AND id != ?`,
    [current.user_id, candidate.category_id, candidate.period, candidate.period_start, id]
  );
  if (duplicate) throw new ValidationError('A budget already exists for this category and period', 'category_id');

  params.push(id);
  run(`UPDATE budgets SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  return getBudget(id, user);
}

/**
 * Delete a budget (with ownership check).
 * @param {number} id
 * @param {object} user
 * @returns {Promise<void>}
 */
async function deleteBudget(id, user) {
  getBudget(id, user); // throws if not found / not owned
  run('DELETE FROM budgets WHERE id = ?', [id]);
}

/**
 * Format a budget row with spending status and alert state.
 * @param {object} row
 * @returns {object}
 */
function formatBudget(row) {
  const limitCents = row.limit_amount;
  const periodStart = row.period_start;
  // Determine period end based on period type
  let periodEnd;
  const start = new Date(`${periodStart}T00:00:00.000Z`);
  if (row.period === 'weekly') {
    start.setUTCDate(start.getUTCDate() + 6);
    periodEnd = start.toISOString().slice(0, 10);
  } else if (row.period === 'monthly') {
    const nextMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    periodEnd = nextMonth.toISOString().slice(0, 10);
  } else {
    const nextYear = new Date(Date.UTC(start.getUTCFullYear() + 1, 0, 0));
    periodEnd = nextYear.toISOString().slice(0, 10);
  }

  // Calculate spending for this category in this period
  const spentRow = get(
    `SELECT COALESCE(SUM(amount), 0) AS spent
     FROM transactions
     WHERE user_id = ? AND category_id = ? AND type = 'expense'
       AND deleted_at IS NULL AND txn_date >= ? AND txn_date <= ?`,
    [row.user_id, row.category_id, periodStart, periodEnd]
  );
  const spentCents = spentRow.spent || 0;

  const percentage = limitCents > 0 ? (spentCents / limitCents) * 100 : 0;
  const remaining = limitCents - spentCents;
  const thresholdPct = row.alert_threshold_pct || 80;
  const alertLevel = percentage >= 100 ? 'exceeded' : percentage >= thresholdPct ? 'approaching' : 'ok';

  return {
    id: row.id,
    user_id: row.user_id,
    category_id: row.category_id,
    category_name: row.category_name,
    category_type: row.category_type,
    period: row.period,
    period_start: row.period_start,
    period_end: periodEnd,
    limit_amount: limitCents,
    limit_amount_inr: (limitCents / 100).toFixed(2),
    spent_amount: spentCents,
    spent_amount_inr: (spentCents / 100).toFixed(2),
    remaining_amount: remaining,
    remaining_amount_inr: (remaining / 100).toFixed(2),
    percentage: Math.round(percentage * 100) / 100,
    alert_threshold_pct: row.alert_threshold_pct,
    alert_level: alertLevel,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

module.exports = {
  listBudgets,
  getMonthlyPlanner,
  getBudget,
  upsertBudget,
  updateBudget,
  deleteBudget,
  formatBudget,
};
