'use strict';

/**
 * Artha Personal Finance Tracker — Account Controller
 * HTTP layer for accounts/wallets (FR-020).
 */

const accountService = require('../services/accountService');

function list(req, res, next) {
  try {
    const accounts = accountService.listAccounts(req.user);
    return res.json({ success: true, data: { accounts } });
  } catch (err) {
    next(err);
  }
}

function getOne(req, res, next) {
  try {
    const account = accountService.getAccount(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, data: { account } });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const account = await accountService.createAccount(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: { account },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const account = await accountService.updateAccount(
      parseInt(req.params.id, 10),
      req.user,
      req.body
    );
    return res.json({
      success: true,
      message: 'Account updated successfully',
      data: { account },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await accountService.deleteAccount(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, message: 'Account deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, create, update, remove };
