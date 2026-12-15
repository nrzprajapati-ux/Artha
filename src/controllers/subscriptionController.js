'use strict';

/**
 * Artha Personal Finance Tracker — Subscription Controller
 * HTTP layer for subscriptions (FR-014).
 */

const subscriptionService = require('../services/subscriptionService');

function list(req, res, next) {
  try {
    const subs = subscriptionService.listSubscriptions(req.user, req.query.status);
    return res.json({ success: true, data: { subscriptions: subs } });
  } catch (err) {
    next(err);
  }
}

function getOne(req, res, next) {
  try {
    const sub = subscriptionService.getSubscription(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, data: { subscription: sub } });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const sub = await subscriptionService.createSubscription(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: 'Subscription created successfully',
      data: { subscription: sub },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const sub = await subscriptionService.updateSubscription(
      parseInt(req.params.id, 10),
      req.user,
      req.body
    );
    return res.json({
      success: true,
      message: 'Subscription updated successfully',
      data: { subscription: sub },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await subscriptionService.deleteSubscription(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, message: 'Subscription deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, create, update, remove };
