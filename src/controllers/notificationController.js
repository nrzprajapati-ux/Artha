'use strict';

const notificationService = require('../services/notificationService');

function list(req, res, next) {
  try {
    const notifications = notificationService.listNotifications(req.user);
    return res.json({ success: true, data: { notifications } });
  } catch (err) {
    next(err);
  }
}

function markRead(req, res, next) {
  try {
    notificationService.markNotificationRead(req.params.id, req.user);
    return res.json({ success: true, message: 'Notification marked as read' });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, markRead };
