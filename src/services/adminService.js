'use strict';

/**
 * Artha Personal Finance Tracker — Admin Service
 * Business rules for admin panel (FR-025).
 *
 * IMPORTANT (Section 10):
 * - Admin can manage users and view system statistics only.
 * - Admin must NOT read any user's financial records.
 */

const { get, all, run } = require('../db/connection');

/**
 * List all users (admin only). No financial data exposed.
 * @returns {Array} users without password hashes
 */
function listUsers() {
  const rows = all(
    `SELECT id, name, email, role, status, currency, last_login, created_at
     FROM users
     ORDER BY created_at DESC`
  );
  return rows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    currency: u.currency,
    last_login: u.last_login,
    created_at: u.created_at,
  }));
}

/**
 * Enable or disable a user account (admin only).
 * @param {number} id
 * @param {string} status 'active' | 'disabled'
 * @returns {object} updated user
 */
function setUserStatus(id, status) {
  if (!['active', 'disabled'].includes(status)) {
    throw new Error("Status must be 'active' or 'disabled'");
  }
  const user = get('SELECT id, name, email, role, status FROM users WHERE id = ?', [id]);
  if (!user) {
    throw new Error('User not found');
  }
  run('UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, id]);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status,
  };
}

/**
 * Get system statistics (admin only). Aggregated only, no per-user financial data.
 * @returns {object}
 */
function getSystemStats() {
  const userCount = get('SELECT COUNT(*) AS c FROM users').c;
  const activeUsers = get("SELECT COUNT(*) AS c FROM users WHERE status = 'active'").c;
  const adminUsers = get("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").c;
  const totalTransactions = get('SELECT COUNT(*) AS c FROM transactions WHERE deleted_at IS NULL').c;
  const totalAccounts = get('SELECT COUNT(*) AS c FROM accounts WHERE is_active = 1').c;
  const totalGoals = get("SELECT COUNT(*) AS c FROM savings_goals WHERE status = 'active'").c;
  const totalLoans = get("SELECT COUNT(*) AS c FROM loans WHERE status = 'active'").c;
  const totalSubscriptions = get("SELECT COUNT(*) AS c FROM subscriptions WHERE status = 'active'").c;

  // Aggregate financial totals (no per-user breakdown)
  const incomeTotal = get("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE type = 'income' AND deleted_at IS NULL").s || 0;
  const expenseTotal = get("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE type = 'expense' AND deleted_at IS NULL").s || 0;

  return {
    users: {
      total: userCount,
      active: activeUsers,
      admins: adminUsers,
    },
    transactions: {
      total: totalTransactions,
      total_income: incomeTotal,
      total_expense: expenseTotal,
      net: incomeTotal - expenseTotal,
    },
    accounts: totalAccounts,
    goals: totalGoals,
    loans: totalLoans,
    subscriptions: totalSubscriptions,
  };
}

/**
 * Get recent activity for audit purposes (admin only).
 * @param {number} limit
 * @returns {Array}
 */
function getRecentActivity(limit = 20) {
  const rows = all(
    `SELECT id, user_id, action, entity, entity_id, ip, created_at
     FROM audit_log
     ORDER BY created_at DESC
     LIMIT ?`,
    [limit]
  );
  return rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    action: r.action,
    entity: r.entity,
    entity_id: r.entity_id,
    ip: r.ip,
    created_at: r.created_at,
  }));
}

module.exports = {
  listUsers,
  setUserStatus,
  getSystemStats,
  getRecentActivity,
};
