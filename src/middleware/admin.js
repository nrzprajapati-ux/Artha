'use strict';

/**
 * Artha Personal Finance Tracker — Admin middleware
 *
 * Admin role can manage users and view system statistics only.
 * Admin must NOT read any user's financial records (Section 10).
 */

function isAdmin(user) {
  return user && user.role === 'admin';
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (!isAdmin(req.user)) {
    return res.status(403).json({ success: false, message: 'Admin access required' });
  }
  next();
}

module.exports = { isAdmin, requireAdmin };
