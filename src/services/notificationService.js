'use strict';

const { get, all, run } = require('../db/connection');
const { requireId, ValidationError } = require('../utils/validation');

function listNotifications(user) {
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

module.exports = { listNotifications, markNotificationRead };
