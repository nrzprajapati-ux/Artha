'use strict';

/**
 * Artha Personal Finance Tracker — CSRF Controller
 * Provides the per-session CSRF token to the frontend.
 * GET /api/csrf-token
 */

function getCsrfToken(req, res) {
  const token = req.session.csrfToken || '';
  return res.json({ success: true, data: { csrf_token: token } });
}

module.exports = { getCsrfToken };
