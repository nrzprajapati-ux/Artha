'use strict';

const { get, all, run } = require('../db/connection');
const budgetService = require('./budgetService');
const { requireId, ValidationError } = require('../utils/validation');

function dateString(date) {
  return date.toISOString().slice(0, 10);
}

function notifyOnce(userId, type, message, dedupeKey) {
  run(
    `INSERT OR IGNORE INTO notifications (user_id, type, message, dedupe_key)
     VALUES (?, ?, ?, ?)`,
    [userId, type, message, dedupeKey]
  );
}

function refreshUserNotifications(userId, now = new Date()) {
  const user = { id: userId, role: 'user' };
  const today = dateString(now);
  const reminderEnd = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 7
  ));
  const throughDate = dateString(reminderEnd);

  for (const budget of budgetService.listBudgets(user)) {
    if (budget.period_start > today || budget.period_end < today) continue;
    if (budget.alert_level === 'approaching' || budget.alert_level === 'exceeded') {
      notifyOnce(
        userId,
        `budget_${budget.alert_level}`,
        budget.alert_level === 'exceeded'
          ? `${budget.category_name} spending has exceeded its budget.`
          : `${budget.category_name} spending has reached ${budget.alert_threshold_pct}% of its budget.`,
        `budget:${budget.id}:${budget.period_start}:${budget.alert_level}`
      );
    }
  }

  const subscriptions = all(
    `SELECT id, name, next_due_date FROM subscriptions
     WHERE user_id = ? AND status = 'active'
       AND next_due_date >= ? AND next_due_date <= ?`,
    [userId, today, throughDate]
  );
  for (const subscription of subscriptions) {
    notifyOnce(
      userId,
      'subscription_due',
      `${subscription.name} is due on ${subscription.next_due_date}.`,
      `subscription:${subscription.id}:${subscription.next_due_date}`
    );
  }

  const loans = all(
    `SELECT id, lender, next_due_date FROM loans
     WHERE user_id = ? AND status = 'active'
       AND next_due_date >= ? AND next_due_date <= ?`,
    [userId, today, throughDate]
  );
  for (const loan of loans) {
    notifyOnce(
      userId,
      'loan_due',
      `Your payment to ${loan.lender} is due on ${loan.next_due_date}.`,
      `loan:${loan.id}:${loan.next_due_date}`
    );
  }
}

function listNotifications(user) {
  refreshUserNotifications(user.id);
  return all(
    `SELECT id, type, message, is_read, created_at
     FROM notifications
     WHERE user_id = ?
     ORDER BY is_read ASC, created_at DESC
     LIMIT 100`,
    [user.id]
  ).map((notification) => ({
    ...notification,
    is_read: Boolean(notification.is_read),
  }));
}

function markNotificationRead(id, user) {
  const notificationId = requireId(id, 'id');
  const notification = get(
    'SELECT id FROM notifications WHERE id = ? AND user_id = ?',
    [notificationId, user.id]
  );
  if (!notification) throw new ValidationError('Notification not found', 'id');
  run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [notificationId, user.id]);
}

module.exports = {
  listNotifications,
  markNotificationRead,
  refreshUserNotifications,
};
