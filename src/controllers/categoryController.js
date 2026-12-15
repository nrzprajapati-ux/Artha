'use strict';

/**
 * Artha Personal Finance Tracker — Category Controller
 * HTTP layer for categories (FR-019).
 */

const categoryService = require('../services/categoryService');

function list(req, res, next) {
  try {
    const categories = categoryService.listCategories(req.user, req.query.type);
    return res.json({ success: true, data: { categories } });
  } catch (err) {
    next(err);
  }
}

function getOne(req, res, next) {
  try {
    const category = categoryService.getCategory(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, data: { category } });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const category = await categoryService.createCategory(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: 'Category created successfully',
      data: { category },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const category = await categoryService.updateCategory(
      parseInt(req.params.id, 10),
      req.user,
      req.body
    );
    return res.json({
      success: true,
      message: 'Category updated successfully',
      data: { category },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    await categoryService.deleteCategory(parseInt(req.params.id, 10), req.user);
    return res.json({ success: true, message: 'Category deleted successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, getOne, create, update, remove };
