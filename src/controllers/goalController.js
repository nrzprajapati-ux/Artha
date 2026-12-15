'use strict';

/**
 * Artha Personal Finance Tracker — Savings Goal Controller
 * HTTP layer for savings goals (FR-008).
 */

const goalService = require('../services/goalService');

function list(req, res, next) {
  try {
    const goals = goalService.listGoals(req.user);
    return res.json({ success: true, data: { goals } });
  } catch (err) {
    next(err);
  }
}

function getOne(req, res, next) {
  try {
    const goal = goalService.getGoal(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, data: { goal } });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const goal = await goalService.createGoal(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: 'Savings goal created successfully',
      data: { goal },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const goal = await goalService.updateGoal(parseInt(req.params.id, 10), req.user, req.body);
    return res.json({
      success: true,
      message: 'Savings goal updated successfully',
      data: { goal },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await goalService.deleteGoal(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, message: 'Savings goal deleted successfully' });
  } catch (err) {
    next(err);
  }
}

async function contribute(req, res, next) {
  try {
    const goal = await goalService.contribute(parseInt(req.params.id, 10), req.user, req.body);
    return res.json({
      success: true,
      message: 'Contribution added successfully',
      data: { goal },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, create, update, remove, contribute };
