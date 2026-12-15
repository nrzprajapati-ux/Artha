'use strict';

/**
 * Artha Personal Finance Tracker — Savings Goal Service
 * Business rules for savings goals (FR-008).
 * - Progress = saved / target
 * - Contributions keep goal history
 */

const { run, get, all, transaction } = require('../db/connection');
const {
  requireString,
  requireAmount,
  requireId,
  optionalString,
  requireDate,
  ValidationError,
} = require('../utils/validation');

/**
 * List savings goals for a user with progress.
 * @param {object} user { id, role }
 * @returns {Array}
 */
function listGoals(user) {
  let sql = `
    SELECT id, user_id, name, target_amount, saved_amount, target_date, status,
           created_at, updated_at
    FROM savings_goals
    WHERE 1=1
  `;
  const params = [];
  if (user.role !== 'admin') {
    sql += ' AND user_id = ?';
    params.push(user.id);
  }
  sql += ' ORDER BY created_at DESC';

  const rows = all(sql, params);
  return rows.map(formatGoal);
}

/**
 * Get a single goal with contributions.
 * @param {number} id
 * @param {object} user
 * @returns {object}
 */
function getGoal(id, user) {
  let sql = `
    SELECT id, user_id, name, target_amount, saved_amount, target_date, status,
           created_at, updated_at
    FROM savings_goals
    WHERE id = ?
  `;
  const params = [id];
  if (user.role !== 'admin') {
    sql += ' AND user_id = ?';
    params.push(user.id);
  }
  const row = get(sql, params);
  if (!row) {
    throw new ValidationError('Goal not found', 'id');
  }
  const goal = formatGoal(row);
  goal.contributions = listContributions(id, user);
  return goal;
}

/**
 * Create a savings goal.
 * @param {object} user
 * @param {object} input { name, target_amount, target_date?, saved_amount? }
 * @returns {Promise<object>}
 */
async function createGoal(user, input) {
  const name = requireString(input.name, 'name', 150);
  const targetAmount = requireAmount(input.target_amount, 'target_amount');
  const targetDate = input.target_date ? requireDate(input.target_date, 'target_date') : null;
  const savedAmount = input.saved_amount !== undefined
    ? requireAmount(input.saved_amount, 'saved_amount')
    : 0;

  const status = savedAmount >= targetAmount ? 'completed' : 'active';

  const result = run(
    `INSERT INTO savings_goals (user_id, name, target_amount, saved_amount, target_date, status)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [user.id, name, targetAmount, savedAmount, targetDate, status]
  );

  return getGoal(result.lastInsertRowid, user);
}

/**
 * Update a goal (with ownership check).
 * @param {number} id
 * @param {object} user
 * @param {object} input
 * @returns {Promise<object>}
 */
async function updateGoal(id, user, input) {
  getGoal(id, user); // throws if not found / not owned

  const fields = [];
  const params = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(requireString(input.name, 'name', 150));
  }
  if (input.target_amount !== undefined) {
    fields.push('target_amount = ?');
    params.push(requireAmount(input.target_amount, 'target_amount'));
  }
  if (input.target_date !== undefined) {
    fields.push('target_date = ?');
    params.push(input.target_date ? requireDate(input.target_date, 'target_date') : null);
  }
  if (input.status !== undefined) {
    if (!['active', 'completed', 'archived'].includes(input.status)) {
      throw new ValidationError("Status must be 'active', 'completed', or 'archived'", 'status');
    }
    fields.push('status = ?');
    params.push(input.status);
  }

  if (fields.length === 0) {
    return getGoal(id, user);
  }

  params.push(id);
  run(`UPDATE savings_goals SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  return getGoal(id, user);
}

/**
 * Delete (archive) a goal.
 * @param {number} id
 * @param {object} user
 * @returns {Promise<void>}
 */
async function deleteGoal(id, user) {
  getGoal(id, user); // throws if not found / not owned
  run('UPDATE savings_goals SET status = \'archived\', updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
}

/**
 * Add a contribution to a goal (FR-008).
 * @param {number} goalId
 * @param {object} user
 * @param {object} input { amount, contributed_on? }
 * @returns {Promise<object>} updated goal
 */
async function contribute(goalId, user, input) {
  const goal = getGoal(goalId, user); // throws if not found / not owned
  if (goal.status === 'archived') {
    throw new ValidationError('Cannot contribute to an archived goal', 'id');
  }

  const amount = requireAmount(input.amount, 'amount');
  const contributedOn = input.contributed_on
    ? requireDate(input.contributed_on, 'contributed_on')
    : new Date().toISOString().slice(0, 10);

  let newSaved;
  transaction(() => {
    run(
      `INSERT INTO goal_contributions (goal_id, amount, contributed_on)
       VALUES (?, ?, ?)`,
      [goalId, amount, contributedOn]
    );
    newSaved = goal.saved_amount + amount;
    const status = newSaved >= goal.target_amount ? 'completed' : 'active';
    run(
      `UPDATE savings_goals SET saved_amount = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newSaved, status, goalId]
    );
  });

  return getGoal(goalId, user);
}

/**
 * List contributions for a goal.
 * @param {number} goalId
 * @param {object} user
 * @returns {Array}
 */
function listContributions(goalId, user) {
  // Verify ownership first
  const goal = get(
    'SELECT id, user_id FROM savings_goals WHERE id = ?',
    [goalId]
  );
  if (!goal) {
    throw new ValidationError('Goal not found', 'id');
  }
  if (user.role !== 'admin' && goal.user_id !== user.id) {
    throw new ValidationError('Goal not found', 'id');
  }

  const rows = all(
    `SELECT id, goal_id, amount, contributed_on
     FROM goal_contributions
     WHERE goal_id = ?
     ORDER BY contributed_on DESC`,
    [goalId]
  );
  return rows.map((c) => ({
    id: c.id,
    goal_id: c.goal_id,
    amount: c.amount,
    amount_inr: (c.amount / 100).toFixed(2),
    contributed_on: c.contributed_on,
  }));
}

/**
 * Format a goal row with progress percentage.
 * @param {object} row
 * @returns {object}
 */
function formatGoal(row) {
  const target = row.target_amount;
  const saved = row.saved_amount || 0;
  const progress = target > 0 ? (saved / target) * 100 : 0;
  const remaining = target - saved;

  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    target_amount: target,
    target_amount_inr: (target / 100).toFixed(2),
    saved_amount: saved,
    saved_amount_inr: (saved / 100).toFixed(2),
    remaining_amount: remaining,
    remaining_amount_inr: (remaining / 100).toFixed(2),
    progress: Math.round(progress * 100) / 100,
    target_date: row.target_date,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

module.exports = {
  listGoals,
  getGoal,
  createGoal,
  updateGoal,
  deleteGoal,
  contribute,
  listContributions,
  formatGoal,
};
