'use strict';

/**
 * Artha Personal Finance Tracker — Admin Controller
 * HTTP layer for admin panel (FR-025).
 * Admin must NOT read any user's financial records.
 */

const adminService = require('../services/adminService');

function listUsers(req, res, next) {
  try {
    const users = adminService.listUsers();
    return res.json({ success: true, data: { users } });
  } catch (err) {
    next(err);
  }
}

function setUserStatus(req, res, next) {
  try {
    const { status } = req.body;
    const user = adminService.setUserStatus(parseInt(req.params.id, 10), status);
    return res.json({
      success: true,
      message: `User ${status} successfully`,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

function stats(req, res, next) {
  try {
    const result = adminService.getSystemStats();
    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

function activity(req, res, next) {
  try {
    const limit = parseInt(req.query.limit, 10) || 20;
    const result = adminService.getRecentActivity(limit);
    return res.json({ success: true, data: { activity: result } });
  } catch (err) {
    next(err);
  }
}

module.exports = { listUsers, setUserStatus, stats, activity };
