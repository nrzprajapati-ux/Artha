'use strict';

/**
 * Artha Personal Finance Tracker — Budget Controller
 * HTTP layer for budgets (FR-006, 007).
 */

const budgetService = require('../services/budgetService');

function list(req, res, next) {
  try {
    const budgets = budgetService.listBudgets(req.user, req.query);
    return res.json({ success: true, data: { budgets } });
  } catch (err) {
    next(err);
  }
}

function planner(req, res, next) {
  try {
    const month = req.query.month || new Date().toISOString().slice(0, 7);
    const result = budgetService.getMonthlyPlanner(req.user, month);
    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

function getOne(req, res, next) {
  try {
    const budget = budgetService.getBudget(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, data: { budget } });
  } catch (err) {
    next(err);
  }
}

async function upsert(req, res, next) {
  try {
    const budget = await budgetService.upsertBudget(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: 'Budget saved successfully',
      data: { budget },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const budget = await budgetService.updateBudget(parseInt(req.params.id, 10), req.user, req.body);
    return res.json({
      success: true,
      message: 'Budget updated successfully',
      data: { budget },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await budgetService.deleteBudget(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, message: 'Budget deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, planner, getOne, upsert, update, remove };
