'use strict';

/**
 * Artha Personal Finance Tracker — Transaction Controller
 * HTTP layer for transactions (FR-003, 004, 010, 020, 026).
 */

const transactionService = require('../services/transactionService');

function list(req, res, next) {
  try {
    const result = transactionService.listTransactions(req.user, req.query);
    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

function getOne(req, res, next) {
  try {
    const txn = transactionService.getTransaction(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, data: { transaction: txn } });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const txn = await transactionService.createTransaction(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: 'Transaction created successfully',
      data: { transaction: txn },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const txn = await transactionService.updateTransaction(
      parseInt(req.params.id, 10),
      req.user,
      req.body
    );
    return res.json({
      success: true,
      message: 'Transaction updated successfully',
      data: { transaction: txn },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await transactionService.deleteTransaction(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, message: 'Transaction deleted successfully' });
  } catch (err) {
    next(err);
  }
}

function summary(req, res, next) {
  try {
    const range = {};
    if (req.query.from) range.from = req.query.from;
    if (req.query.to) range.to = req.query.to;
    const result = transactionService.getSummary(req.user, range);
    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

function accountBalance(req, res, next) {
  try {
    const balance = transactionService.getAccountBalance(
      parseInt(req.params.accountId, 10),
      req.user
    );
    return res.json({
      success: true,
      data: {
        account_id: parseInt(req.params.accountId, 10),
        balance_cents: balance,
        balance_inr: (balance / 100).toFixed(2),
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  getOne,
  create,
  update,
  remove,
  summary,
  accountBalance,
};
