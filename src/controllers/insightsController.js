'use strict';

/**
 * Artha Personal Finance Tracker — Insights Controller
 * HTTP layer for smart features (FR-011, 012, 013).
 */

const insightsService = require('../services/insightsService');

function healthScore(req, res, next) {
  try {
    const range = {};
    if (req.query.from) range.from = req.query.from;
    if (req.query.to) range.to = req.query.to;
    const result = insightsService.getHealthScore(req.user, range);
    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

function unusualSpending(req, res, next) {
  try {
    const lookback = parseInt(req.query.lookback_months, 10) || 6;
    const result = insightsService.detectUnusualSpending(req.user, lookback);
    return res.json({ success: true, data: { unusual_spending: result } });
  } catch (err) {
    next(err);
  }
}

function forecast(req, res, next) {
  try {
    const result = insightsService.getSpendingForecast(req.user);
    return res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

module.exports = { healthScore, unusualSpending, forecast };
