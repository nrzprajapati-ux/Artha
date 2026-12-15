'use strict';

const recurringService = require('../services/recurringService');

function list(req, res, next) {
  try {
    return res.json({ success: true, data: { rules: recurringService.listRecurring(req.user) } });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const rule = await recurringService.createRecurring(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: 'Recurring rule created successfully',
      data: { rule },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await recurringService.deleteRecurring(req.params.id, req.user);
    return res.json({ success: true, message: 'Recurring rule removed successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, create, remove };
