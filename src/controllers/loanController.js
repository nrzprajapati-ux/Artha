'use strict';

/**
 * Artha Personal Finance Tracker — Loan & EMI Controller
 * HTTP layer for loans (FR-021).
 */

const loanService = require('../services/loanService');

function list(req, res, next) {
  try {
    const loans = loanService.listLoans(req.user);
    return res.json({ success: true, data: { loans } });
  } catch (err) {
    next(err);
  }
}

function getOne(req, res, next) {
  try {
    const loan = loanService.getLoan(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, data: { loan } });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const loan = await loanService.createLoan(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: 'Loan created successfully',
      data: { loan },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const loan = await loanService.updateLoan(parseInt(req.params.id, 10), req.user, req.body);
    return res.json({
      success: true,
      message: 'Loan updated successfully',
      data: { loan },
    });
  } catch (err) {
    next(err);
  }
}

async function pay(req, res, next) {
  try {
    const loan = await loanService.payLoan(parseInt(req.params.id, 10), req.user, req.body);
    return res.json({
      success: true,
      message: 'Loan payment recorded successfully',
      data: { loan },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await loanService.deleteLoan(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, message: 'Loan deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, create, update, pay, remove };
