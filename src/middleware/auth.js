'use strict';

/**
 * Artha Personal Finance Tracker — Authentication middleware
 *
 * Ensures only authenticated users can access protected routes.
 * Every user-owned query must include WHERE user_id = ? (ownership check).
 */

const { get } = require('../db/connection');

/**
 * Middleware: require an authenticated session.
 * Sets req.user = { id, name, email, role }.
 */
function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required',
    });
  }

  // Fetch the user record to ensure it still exists and is active
  const user = get(
    'SELECT id, name, email, role, status FROM users WHERE id = ?',
    [req.session.userId]
  );

  if (!user || user.status !== 'active') {
    // Destroy stale session
    req.session.destroy(() => {});
    return res.status(401).json({
      success: false,
      message: 'Session invalid or account inactive',
    });
  }

  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
  next();
}

/**
 * Middleware: require admin role.
 * Admin must NOT read any user's financial data (per Section 10).
 */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required',
    });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Admin access required',
    });
  }
  next();
}

/**
 * Prevent administrator sessions from accessing personal financial records.
 */
function requireFinancialUser(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required',
    });
  }
  if (req.user.role === 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Administrators cannot access personal financial data',
    });
  }
  next();
}

/**
 * Helper: verify that a resource belongs to the authenticated user.
 * Returns true if the user owns the row, or if the user is an admin
 * (for non-financial admin operations only).
 * @param {object} row - the database row with user_id
 * @param {object} user - the authenticated user
 * @returns {boolean}
 */
function ownsResource(row, user) {
  if (!row) return false;
  if (user.role === 'admin') return true; // admin can manage users, not financial data
  return row.user_id === user.id;
}

/**
 * Helper: build an ownership WHERE clause for user-owned queries.
 * @param {object} user - the authenticated user
 * @returns {{sql: string, params: Array}}
 */
function ownershipClause(user) {
  if (user.role === 'admin') {
    // Admin can list all (for admin panel), but financial data access is restricted elsewhere
    return { sql: '', params: [] };
  }
  return { sql: 'WHERE user_id = ?', params: [user.id] };
}

module.exports = {
  requireAuth,
  requireAdmin,
  requireFinancialUser,
  ownsResource,
  ownershipClause,
};
