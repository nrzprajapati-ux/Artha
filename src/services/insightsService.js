'use strict';

/**
 * Artha Personal Finance Tracker — Insights Service
 * Smart features (FR-011, 012, 013) per Section 12 of the spec.
 *
 * 12.1 Financial health score (0-100):
 *   - Savings rate 30%  |  Budget adherence 25%  |  Debt-to-income 20%
 *   - Emergency fund 15%  |  Tracking consistency 10%
 *   Bands: 0-39 Needs attention, 40-69 Fair, 70-100 Good
 * 12.2 Unusual spending: mean + 2*stddev (>=5 txns) or IQR rule (<5 txns)
 * 12.3 Spending forecast: >=3 months history; WMA (0.2/0.3/0.5) or linear regression
 *
 * All insights are informational only — not financial advice (NFR-SF-01).
 */

const { get, all } = require('../db/connection');

/**
 * Financial health score for a user over the last full month.
 * @param {object} user { id, role }
 * @param {object} range { from, to } optional period override
 * @returns {object} score, band, indicators, disclaimer
 */
function getHealthScore(user, range = {}) {
  const userId = user.id;

  // Determine period: last full month if not provided
  let from = range.from;
  let to = range.to;
  if (!from || !to) {
    const now = new Date();
    const firstOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonth = new Date(firstOfThisMonth.getFullYear(), firstOfThisMonth.getMonth() - 1, 1);
    const lastDay = new Date(firstOfThisMonth.getFullYear(), firstOfThisMonth.getMonth(), 0);
    from = lastMonth.toISOString().slice(0, 10);
    to = lastDay.toISOString().slice(0, 10);
  }

  // ---- Indicator 1: Savings rate (30%) ----
  const summaryRow = get(
    `SELECT
       COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
       COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
     FROM transactions
     WHERE user_id = ? AND deleted_at IS NULL AND txn_date >= ? AND txn_date <= ?`,
    [userId, from, to]
  );
  const income = summaryRow.income || 0;
  const expense = summaryRow.expense || 0;
  const savingsRate = income > 0 ? (income - expense) / income : 0;
  let savingsRateScore;
  if (savingsRate >= 0.2) savingsRateScore = 100;
  else if (savingsRate <= 0) savingsRateScore = 0;
  else savingsRateScore = savingsRate * 500; // linear 0 to 100 between 0% and 20%

  // ---- Indicator 2: Budget adherence (25%) ----
  const budgets = all(
    `SELECT b.id, b.limit_amount
     FROM budgets b
     WHERE b.user_id = ? AND b.period_start >= ? AND b.period_start <= ?`,
    [userId, from, to]
  );
  let budgetAdherenceScore = 100; // no budgets = full marks, weight redistributed
  let budgetCount = 0;
  let withinCount = 0;
  for (const b of budgets) {
    budgetCount++;
    const spentRow = get(
      `SELECT COALESCE(SUM(amount), 0) AS spent
       FROM transactions
       WHERE user_id = ? AND category_id IN (
         SELECT category_id FROM budgets WHERE id = ?
       ) AND type = 'expense' AND deleted_at IS NULL
         AND txn_date >= ? AND txn_date <= ?`,
      [userId, b.id, from, to]
    );
    const spent = spentRow.spent || 0;
    if (spent <= b.limit_amount) withinCount++;
  }
  if (budgetCount > 0) {
    budgetAdherenceScore = (withinCount / budgetCount) * 100;
  }

  // ---- Indicator 3: Debt-to-income (20%) ----
  const loanRow = get(
    `SELECT COALESCE(SUM(emi_amount), 0) AS total_emi
     FROM loans
     WHERE user_id = ? AND status = 'active'`,
    [userId]
  );
  const totalEmi = loanRow.total_emi || 0;
  let dtiScore;
  const dti = income > 0 ? totalEmi / income : 0;
  if (dti <= 0.15) dtiScore = 100;
  else if (dti >= 0.4) dtiScore = 0;
  else dtiScore = 100 - ((dti - 0.15) / 0.25) * 100; // linear 100 to 0 between 15% and 40%

  // ---- Indicator 4: Emergency fund (15%) ----
  const goalRow = get(
    `SELECT COALESCE(SUM(saved_amount), 0) AS saved
     FROM savings_goals
     WHERE user_id = ? AND status = 'active'`,
    [userId]
  );
  const emergencySaved = goalRow.saved || 0;
  const avgMonthlyExpense = income > 0 ? expense : 0; // use current month expense as proxy
  const emergencyMonths = avgMonthlyExpense > 0 ? emergencySaved / (avgMonthlyExpense) : 0;
  let emergencyScore;
  if (emergencyMonths >= 6) emergencyScore = 100;
  else emergencyScore = emergencyMonths * (100 / 6); // linear to 6 months

  // ---- Indicator 5: Tracking consistency (10%) ----
  const daysWithTxn = get(
    `SELECT COUNT(DISTINCT txn_date) AS days
     FROM transactions
     WHERE user_id = ? AND deleted_at IS NULL AND txn_date >= ? AND txn_date <= ?`,
    [userId, from, to]
  ).days || 0;
  const daysInMonth = new Date(to).getDate();
  const trackingScore = (daysWithTxn / daysInMonth) * 100;

  // ---- Combine with weight redistribution for missing data ----
  const indicators = [
    { name: 'Savings rate', weight: 30, score: savingsRateScore, data: income > 0 },
    { name: 'Budget adherence', weight: 25, score: budgetAdherenceScore, data: budgetCount > 0 },
    { name: 'Debt-to-income', weight: 20, score: dtiScore, data: income > 0 },
    { name: 'Emergency fund', weight: 15, score: emergencyScore, data: true },
    { name: 'Tracking consistency', weight: 10, score: trackingScore, data: daysInMonth > 0 },
  ];

  let totalWeight = 0;
  let weightedSum = 0;
  const missing = [];
  for (const ind of indicators) {
    if (ind.data) {
      totalWeight += ind.weight;
      weightedSum += (ind.score / 100) * ind.weight;
    } else {
      missing.push(ind.name);
    }
  }
  const score = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 100) : 0;

  const band = score < 40 ? 'Needs attention' : score < 70 ? 'Fair' : 'Good';
  const dragging = indicators
    .filter((i) => i.data)
    .sort((a, b) => a.score - b.score)[0];

  return {
    score,
    band,
    period: { from, to },
    indicators: indicators.map((i) => ({
      name: i.name,
      weight: i.weight,
      score: Math.round(i.score),
      hasData: i.data,
    })),
    missingData: missing,
    draggingIndicator: dragging ? dragging.name : null,
    disclaimer:
      'This score is informational only and is not financial advice.',
  };
}

/**
 * Detect unusual spending per category (FR-012).
 * For categories with >= 5 past transactions: flag if amount > mean + 2*stddev.
 * For fewer: IQR rule (amount > Q3 + 1.5*IQR).
 * @param {object} user
 * @param {number} lookbackMonths
 * @returns {Array} unusual expenses
 */
function detectUnusualSpending(user, lookbackMonths = 6) {
  const userId = user.id;
  const from = new Date();
  from.setMonth(from.getMonth() - lookbackMonths);
  const fromStr = from.toISOString().slice(0, 10);
  const toStr = new Date().toISOString().slice(0, 10);

  // All past expenses per category (excluding the most recent month which we're checking)
  const expenses = all(
    `SELECT t.id, t.category_id, c.name AS category_name, t.amount, t.txn_date, t.description
     FROM transactions t
     LEFT JOIN categories c ON t.category_id = c.id
     WHERE t.user_id = ? AND t.type = 'expense' AND t.deleted_at IS NULL
       AND t.txn_date >= ? AND t.txn_date <= ?
     ORDER BY t.txn_date`,
    [userId, fromStr, toStr]
  );

  // Group by category
  const byCategory = {};
  for (const e of expenses) {
    if (!byCategory[e.category_id]) {
      byCategory[e.category_id] = {
        category_id: e.category_id,
        category_name: e.category_name,
        amounts: [],
        transactions: [],
      };
    }
    byCategory[e.category_id].amounts.push(e.amount);
    byCategory[e.category_id].transactions.push(e);
  }

  const unusual = [];
  const now = new Date();
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);

  for (const catId of Object.keys(byCategory)) {
    const cat = byCategory[catId];
    const amounts = cat.amounts.slice().sort((a, b) => a - b);
    const n = amounts.length;
    if (n < 2) continue; // not enough data

    const lastTxn = cat.transactions[cat.transactions.length - 1];
    // Only flag transactions in the current month
    if (!lastTxn.txn_date.startsWith(currentMonthStart.slice(0, 7))) continue;

    let threshold;
    let method;
    if (n >= 5) {
      // mean + 2 * stddev
      const mean = amounts.reduce((sum, a) => sum + a, 0) / n;
      const variance = amounts.reduce((sum, a) => sum + Math.pow(a - mean, 2), 0) / n;
      const stddev = Math.sqrt(variance);
      threshold = mean + 2 * stddev;
      method = 'mean_stddev';
    } else {
      // IQR rule: Q3 + 1.5 * IQR
      const q1 = amounts[Math.floor((n - 1) * 0.25)];
      const q3 = amounts[Math.floor((n - 1) * 0.75)];
      const iqr = q3 - q1;
      threshold = q3 + 1.5 * iqr;
      method = 'iqr';
    }

    if (lastTxn.amount > threshold) {
      unusual.push({
        transaction_id: lastTxn.id,
        category_id: cat.category_id,
        category_name: cat.category_name,
        amount: lastTxn.amount,
        amount_inr: (lastTxn.amount / 100).toFixed(2),
        txn_date: lastTxn.txn_date,
        description: lastTxn.description,
        threshold,
        threshold_inr: (threshold / 100).toFixed(2),
        method,
        past_count: n,
        reason: `Unusual spending in ${cat.category_name}: ₹${(lastTxn.amount / 100).toFixed(2)} exceeds typical ${method === 'mean_stddev' ? 'mean + 2×stddev' : 'Q3 + 1.5×IQR'} threshold of ₹${(threshold / 100).toFixed(2)}`,
      });
    }
  }

  return unusual;
}

/**
 * Spending forecast (FR-013).
 * Needs at least 3 full months of data.
 * 3-5 months: weighted moving average (weights 0.2, 0.3, 0.5)
 * 6+ months: linear regression on monthly totals, shown next to WMA
 * @param {object} user
 * @returns {object} forecast, monthsOfData, message
 */
function getSpendingForecast(user) {
  const userId = user.id;

  // Monthly expense totals
  const rows = all(
    `SELECT strftime('%Y-%m', txn_date) AS month, COALESCE(SUM(amount), 0) AS total
     FROM transactions
     WHERE user_id = ? AND type = 'expense' AND deleted_at IS NULL
     GROUP BY month
     ORDER BY month`,
    [userId]
  );

  const monthsOfData = rows.length;
  const disclaimer =
    'This forecast is an estimate based on history and is informational only — not financial advice.';

  if (monthsOfData < 3) {
    return {
      monthsOfData,
      forecast: null,
      message: 'Not enough history yet (need at least 3 months of data).',
      disclaimer,
    };
  }

  // Weighted moving average of last 3 months: weights 0.2, 0.3, 0.5
  const last3 = rows.slice(-3).map((r) => r.total);
  const wma = last3[0] * 0.2 + last3[1] * 0.3 + last3[2] * 0.5;

  let regressionForecast = null;
  if (monthsOfData >= 6) {
    // Simple linear regression on monthly totals
    // x = month index (0..n-1), y = total
    const n = rows.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += rows[i].total;
      sumXY += i * rows[i].total;
      sumX2 += i * i;
    }
    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;
    regressionForecast = intercept + slope * n; // next month
  }

  return {
    monthsOfData,
    forecast: {
      next_month_estimate: Math.round(wma),
      next_month_estimate_inr: (Math.round(wma) / 100).toFixed(2),
      weighted_moving_average: Math.round(wma),
      regression_estimate: regressionForecast ? Math.round(regressionForecast) : null,
      regression_estimate_inr: regressionForecast
        ? (Math.round(regressionForecast) / 100).toFixed(2)
        : null,
      based_on_months: last3.map((v, i) => ({
        month: rows.slice(-3)[i].month,
        total: v,
        total_inr: (v / 100).toFixed(2),
      })),
    },
    message: monthsOfData >= 6
      ? 'Forecast based on weighted moving average and linear regression trend.'
      : 'Forecast based on weighted moving average of the last 3 months.',
    disclaimer,
  };
}

module.exports = {
  getHealthScore,
  detectUnusualSpending,
  getSpendingForecast,
};
