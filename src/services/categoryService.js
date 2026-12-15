'use strict';

/**
 * Artha Personal Finance Tracker — Category Service
 * Business rules for categories (FR-019).
 * - Default categories (user_id = NULL) are system-wide
 * - Custom categories belong to a user
 * - Archive instead of delete (is_active flag)
 * - Sub-categories via parent_id
 */

const { run, get, all } = require('../db/connection');
const {
  requireString,
  optionalString,
  requireId,
  ValidationError,
} = require('../utils/validation');

/**
 * List categories for a user (includes system defaults).
 * @param {object} user { id, role }
 * @param {string} type optional 'income' | 'expense'
 * @returns {Array}
 */
function listCategories(user, type) {
  let sql = `
    SELECT id, user_id, name, type, parent_id, colour, icon, is_active, created_at, updated_at
    FROM categories
    WHERE (user_id IS NULL OR user_id = ?)
  `;
  const params = [user.id];

  if (type) {
    sql += ' AND type = ?';
    params.push(type);
  }
  sql += ' ORDER BY type, name';

  return all(sql, params).map((c) => ({
    id: c.id,
    user_id: c.user_id,
    name: c.name,
    type: c.type,
    parent_id: c.parent_id,
    colour: c.colour,
    icon: c.icon,
    is_active: Boolean(c.is_active),
    is_default: c.user_id === null,
    created_at: c.created_at,
    updated_at: c.updated_at,
  }));
}

/**
 * Get a single category.
 * @param {number} id
 * @param {object} user
 * @returns {object}
 */
function getCategory(id, user) {
  const row = get(
    'SELECT * FROM categories WHERE id = ?',
    [id]
  );
  if (!row) {
    throw new ValidationError('Category not found', 'id');
  }
  // Non-admin users can only see their own or default categories
  if (user.role !== 'admin' && row.user_id !== null && row.user_id !== user.id) {
    throw new ValidationError('Category not found', 'id');
  }
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    type: row.type,
    parent_id: row.parent_id,
    colour: row.colour,
    icon: row.icon,
    is_active: Boolean(row.is_active),
    is_default: row.user_id === null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Create a category.
 * @param {object} user
 * @param {object} input { name, type, parent_id?, colour?, icon? }
 * @returns {Promise<object>}
 */
async function createCategory(user, input) {
  const name = requireString(input.name, 'name', 100);
  const type = input.type;
  if (!['income', 'expense'].includes(type)) {
    throw new ValidationError("Type must be 'income' or 'expense'", 'type');
  }
  const parent_id = input.parent_id ? requireId(input.parent_id, 'parent_id') : null;
  const colour = optionalString(input.colour, 'colour', 20);
  const icon = optionalString(input.icon, 'icon', 50);

  // If parent specified, verify it exists and matches type
  if (parent_id) {
    const parent = get('SELECT id, type, user_id FROM categories WHERE id = ?', [parent_id]);
    if (!parent) {
      throw new ValidationError('Parent category not found', 'parent_id');
    }
    if (parent.type !== type) {
      throw new ValidationError('Parent category type must match', 'type');
    }
    if (user.role !== 'admin' && parent.user_id !== null && parent.user_id !== user.id) {
      throw new ValidationError('Parent category not found', 'parent_id');
    }
  }

  const result = run(
    `INSERT INTO categories (user_id, name, type, parent_id, colour, icon, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
    [user.id, name, type, parent_id, colour, icon]
  );

  return getCategory(result.lastInsertRowid, user);
}

/**
 * Update a category (with ownership check).
 * Default categories (user_id = NULL) cannot be edited by non-admin users.
 * @param {number} id
 * @param {object} user
 * @param {object} input
 * @returns {Promise<object>}
 */
async function updateCategory(id, user, input) {
  const existing = getCategory(id, user); // throws if not found / not accessible
  if (existing.is_default && user.role !== 'admin') {
    throw new ValidationError('Default categories cannot be modified', 'id');
  }

  const fields = [];
  const params = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(requireString(input.name, 'name', 100));
  }
  if (input.type !== undefined) {
    if (!['income', 'expense'].includes(input.type)) {
      throw new ValidationError("Type must be 'income' or 'expense'", 'type');
    }
    fields.push('type = ?');
    params.push(input.type);
  }
  if (input.parent_id !== undefined) {
    fields.push('parent_id = ?');
    params.push(input.parent_id ? requireId(input.parent_id, 'parent_id') : null);
  }
  if (input.colour !== undefined) {
    fields.push('colour = ?');
    params.push(optionalString(input.colour, 'colour', 20));
  }
  if (input.icon !== undefined) {
    fields.push('icon = ?');
    params.push(optionalString(input.icon, 'icon', 50));
  }
  if (input.is_active !== undefined) {
    fields.push('is_active = ?');
    params.push(input.is_active ? 1 : 0);
  }

  if (fields.length === 0) {
    return existing;
  }

  params.push(id);
  run(`UPDATE categories SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  return getCategory(id, user);
}

/**
 * Archive a category (soft delete via is_active = 0).
 * @param {number} id
 * @param {object} user
 * @returns {Promise<void>}
 */
async function deleteCategory(id, user) {
  getCategory(id, user); // throws if not found / not accessible
  const row = get('SELECT user_id FROM categories WHERE id = ?', [id]);
  if (row.user_id === null && user.role !== 'admin') {
    throw new ValidationError('Default categories cannot be deleted', 'id');
  }
  run('UPDATE categories SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
}

module.exports = {
  listCategories,
  getCategory,
  createCategory,
  updateCategory,
  deleteCategory,
};
