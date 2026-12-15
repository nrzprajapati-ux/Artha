'use strict';

/**
 * Artha Personal Finance Tracker — API Routes
 *
 * All endpoints require a logged-in session (except auth, CSRF token).
 * State-changing calls validate CSRF. Every user-owned query includes user_id.
 * JSON response shape: { success, data, message }
 */

const express = require('express');
const router = express.Router();

const {
  securityHeaders,
  authRateLimiter,
  csrfTokenMiddleware,
  csrfProtection,
} = require('../middleware/security');
const { requireAuth, requireAdmin, requireFinancialUser } = require('../middleware/auth');

const csrfController = require('../controllers/csrfController');
const authController = require('../controllers/authController');
const transactionController = require('../controllers/transactionController');
const accountController = require('../controllers/accountController');
const categoryController = require('../controllers/categoryController');
const budgetController = require('../controllers/budgetController');
const goalController = require('../controllers/goalController');
const loanController = require('../controllers/loanController');
const subscriptionController = require('../controllers/subscriptionController');
const recurringController = require('../controllers/recurringController');
const notificationController = require('../controllers/notificationController');
const insightsController = require('../controllers/insightsController');
const reportController = require('../controllers/reportController');
const adminController = require('../controllers/adminController');

// Apply security headers to all API responses
router.use(securityHeaders);

// CSRF token endpoint (no auth required)
router.get('/csrf-token', csrfTokenMiddleware, csrfController.getCsrfToken);

// ── Auth (no session required) ─────────────────────────────────────────
router.post('/auth/register', csrfProtection, authController.register);
router.post('/auth/login', authRateLimiter, csrfProtection, authController.login);
router.post('/auth/logout', authController.logout);
router.get('/auth/me', requireAuth, authController.me);
router.put('/auth/me', requireAuth, csrfProtection, authController.updateProfile);
router.post('/auth/forgot', csrfProtection, authController.forgotPassword);
router.post('/auth/reset', csrfProtection, authController.resetPassword);

const requireFinanceUser = [requireAuth, requireFinancialUser];

// ── Transactions (FR-003, 004, 010, 020, 026) ─────────────────────────
router.get('/transactions', requireFinanceUser, transactionController.list);
router.get('/transactions/summary', requireFinanceUser, transactionController.summary);
router.get('/transactions/:id', requireFinanceUser, transactionController.getOne);
router.post('/transactions', requireFinanceUser, csrfProtection, transactionController.create);
router.put('/transactions/:id', requireFinanceUser, csrfProtection, transactionController.update);
router.delete('/transactions/:id', requireFinanceUser, csrfProtection, transactionController.remove);
router.get(
  '/transactions/account/:accountId/balance',
  requireFinanceUser,
  transactionController.accountBalance
);

// ── Accounts / wallets (FR-020) ────────────────────────────────────────
router.get('/accounts', requireFinanceUser, accountController.list);
router.get('/accounts/:id', requireFinanceUser, accountController.getOne);
router.post('/accounts', requireFinanceUser, csrfProtection, accountController.create);
router.put('/accounts/:id', requireFinanceUser, csrfProtection, accountController.update);
router.delete('/accounts/:id', requireFinanceUser, csrfProtection, accountController.remove);

// ── Categories (FR-019) ────────────────────────────────────────────────
router.get('/categories', requireFinanceUser, categoryController.list);
router.get('/categories/:id', requireFinanceUser, categoryController.getOne);
router.post('/categories', requireFinanceUser, csrfProtection, categoryController.create);
router.put('/categories/:id', requireFinanceUser, csrfProtection, categoryController.update);
router.delete('/categories/:id', requireFinanceUser, csrfProtection, categoryController.remove);

// ── Budgets (FR-006, 007) ──────────────────────────────────────────────
router.get('/budgets', requireFinanceUser, budgetController.list);
router.get('/budgets/planner', requireFinanceUser, budgetController.planner);
router.get('/budgets/:id', requireFinanceUser, budgetController.getOne);
router.post('/budgets', requireFinanceUser, csrfProtection, budgetController.upsert);
router.put('/budgets/:id', requireFinanceUser, csrfProtection, budgetController.update);
router.delete('/budgets/:id', requireFinanceUser, csrfProtection, budgetController.remove);

// ── Savings goals (FR-008) ─────────────────────────────────────────────
router.get('/goals', requireFinanceUser, goalController.list);
router.get('/goals/:id', requireFinanceUser, goalController.getOne);
router.post('/goals', requireFinanceUser, csrfProtection, goalController.create);
router.put('/goals/:id', requireFinanceUser, csrfProtection, goalController.update);
router.delete('/goals/:id', requireFinanceUser, csrfProtection, goalController.remove);
router.post('/goals/:id/contribute', requireFinanceUser, csrfProtection, goalController.contribute);

// ── Loans & EMI (FR-021) ───────────────────────────────────────────────
router.get('/loans', requireFinanceUser, loanController.list);
router.get('/loans/:id', requireFinanceUser, loanController.getOne);
router.post('/loans', requireFinanceUser, csrfProtection, loanController.create);
router.put('/loans/:id', requireFinanceUser, csrfProtection, loanController.update);
router.post('/loans/:id/pay', requireFinanceUser, csrfProtection, loanController.pay);
router.delete('/loans/:id', requireFinanceUser, csrfProtection, loanController.remove);

// ── Subscriptions (FR-014) ─────────────────────────────────────────────
router.get('/subscriptions', requireFinanceUser, subscriptionController.list);
router.get('/subscriptions/:id', requireFinanceUser, subscriptionController.getOne);
router.post('/subscriptions', requireFinanceUser, csrfProtection, subscriptionController.create);
router.put('/subscriptions/:id', requireFinanceUser, csrfProtection, subscriptionController.update);
router.delete('/subscriptions/:id', requireFinanceUser, csrfProtection, subscriptionController.remove);

// ── Recurring transactions (FR-022) ────────────────────────────────────
router.get('/recurring', requireFinanceUser, recurringController.list);
router.post('/recurring', requireFinanceUser, csrfProtection, recurringController.create);
router.delete('/recurring/:id', requireFinanceUser, csrfProtection, recurringController.remove);

// ── Notifications (FR-024) ────────────────────────────────────────────
router.get('/notifications', requireFinanceUser, notificationController.list);
router.put('/notifications/:id/read', requireFinanceUser, csrfProtection, notificationController.markRead);

// ── Insights (FR-011, 012, 013) ────────────────────────────────────────
router.get('/insights/score', requireFinanceUser, insightsController.healthScore);
router.get('/insights/anomalies', requireFinanceUser, insightsController.unusualSpending);
router.get('/insights/forecast', requireFinanceUser, insightsController.forecast);

// ── Reports (FR-015) ───────────────────────────────────────────────────
router.get('/reports/export/csv', requireFinanceUser, reportController.exportCsv);
router.get('/reports/export/pdf', requireFinanceUser, reportController.exportPdf);
router.get('/reports/summary', requireFinanceUser, reportController.summary);

// ── Admin (FR-025) — admin role only, no financial data ────────────────
router.get('/admin/users', requireAuth, requireAdmin, adminController.listUsers);
router.put('/admin/users/:id/status', requireAuth, requireAdmin, csrfProtection, adminController.setUserStatus);
router.get('/admin/stats', requireAuth, requireAdmin, adminController.stats);
router.get('/admin/activity', requireAuth, requireAdmin, adminController.activity);

module.exports = router;
