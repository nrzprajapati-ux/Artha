'use strict';

/**
 * Artha Personal Finance Tracker — Input validation utilities
 * Server-side validation for every field (client validation is convenience only).
 * All money amounts are validated as positive numbers (cents).
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8;

/**
 * Validation error class
 */
class ValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
    this.statusCode = 404;
  }
}

/**
 * Validate a required non-empty string
 * @param {any} value - value to validate
 * @param {string} fieldName - field name for error messages
 * @param {number} maxLength - optional max length
 * @returns {string} trimmed value
 */
function requireString(value, fieldName, maxLength = 255) {
  if (value === undefined || value === null) {
    throw new ValidationError(`${fieldName} is required`, fieldName);
  }
  const trimmed = String(value).trim();
  if (trimmed.length === 0) {
    throw new ValidationError(`${fieldName} is required`, fieldName);
  }
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${fieldName} must be at most ${maxLength} characters`, fieldName);
  }
  return trimmed;
}

/**
 * Validate an email address
 * @param {any} value
 * @returns {string} lowercased, trimmed email
 */
function requireEmail(value) {
  const email = requireString(value, 'email', 255).toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new ValidationError('Invalid email address', 'email');
  }
  return email;
}

/**
 * Validate a password (minimum 8 chars, at least one uppercase and one digit)
 * @param {any} value
 * @returns {string} the password
 */
function requirePassword(value) {
  const password = requireString(value, 'password', 128);
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new ValidationError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`, 'password');
  }
  if (!/[A-Z]/.test(password)) {
    throw new ValidationError('Password must contain at least one uppercase letter', 'password');
  }
  if (!/[0-9]/.test(password)) {
    throw new ValidationError('Password must contain at least one number', 'password');
  }
  return password;
}

/**
 * Validate a monetary amount (positive number, returns cents as integer)
 * @param {any} value
 * @returns {integer} amount in cents
 */
function requireAmount(value, fieldName = 'amount') {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new ValidationError(`${fieldName} must be a positive number`, fieldName);
  }
  // Round to 2 decimals and convert to cents
  const cents = Math.round(num * 100);
  if (cents <= 0) {
    throw new ValidationError(`${fieldName} must be greater than 0`, fieldName);
  }
  if (cents > 999999999999) {
    throw new ValidationError(`${fieldName} is too large`, fieldName);
  }
  return cents;
}

function requireOpeningBalance(value, fieldName = 'opening_balance') {
  const amount = Number(value);
  if (!Number.isFinite(amount) || Math.abs(amount) > 9999999999.99) {
    throw new ValidationError(`${fieldName} must be a valid amount`, fieldName);
  }
  return Math.round(amount * 100) / 100;
}

/**
 * Validate a date string (YYYY-MM-DD)
 * @param {any} value
 * @param {string} fieldName
 * @returns {string} the date string
 */
function requireDate(value, fieldName = 'date') {
  const dateStr = requireString(value, fieldName, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new ValidationError(`${fieldName} must be in YYYY-MM-DD format`, fieldName);
  }
  const parts = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (
    d.getUTCFullYear() !== parts[0] ||
    d.getUTCMonth() + 1 !== parts[1] ||
    d.getUTCDate() !== parts[2]
  ) {
    throw new ValidationError(`${fieldName} is not a valid date`, fieldName);
  }
  return dateStr;
}

/**
 * Validate a transaction type
 * @param {any} value
 * @returns {string} the type
 */
function requireTransactionType(value) {
  const type = requireString(value, 'type', 20);
  if (!['income', 'expense', 'transfer'].includes(type)) {
    throw new ValidationError("Type must be 'income', 'expense', or 'transfer'", 'type');
  }
  return type;
}

/**
 * Validate an account type
 * @param {any} value
 * @returns {string} the account type
 */
function requireAccountType(value) {
  const type = requireString(value, 'type', 30);
  if (!['cash', 'bank', 'upi', 'card', 'wallet'].includes(type)) {
    throw new ValidationError("Type must be 'cash', 'bank', 'upi', 'card', or 'wallet'", 'type');
  }
  return type;
}

/**
 * Validate a budget period
 * @param {any} value
 * @returns {string} the period
 */
function requireBudgetPeriod(value) {
  const period = requireString(value, 'period', 20);
  if (!['weekly', 'monthly', 'yearly'].includes(period)) {
    throw new ValidationError("Period must be 'weekly', 'monthly', or 'yearly'", 'period');
  }
  return period;
}

/**
 * Validate pagination parameters
 * @param {any} page
 * @param {any} perPage
 * @returns {{page: number, perPage: number, offset: number}}
 */
function requirePagination(page, perPage) {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const pp = Math.min(100, Math.max(1, parseInt(perPage, 10) || 20));
  return { page: p, perPage: pp, offset: (p - 1) * pp };
}

/**
 * Validate an optional string (can be null/undefined)
 * @param {any} value
 * @param {string} fieldName
 * @param {number} maxLength
 * @returns {string|null}
 */
function optionalString(value, fieldName, maxLength = 1000) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  return requireString(value, fieldName, maxLength);
}

/**
 * Validate a positive integer ID
 * @param {any} value
 * @param {string} fieldName
 * @returns {number}
 */
function requireId(value, fieldName = 'id') {
  const id = parseInt(value, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ValidationError(`Invalid ${fieldName}`, fieldName);
  }
  return id;
}

/**
 * Catch validation errors from a validation function and return the first error
 * @param {Function} fn - validation function
 * @returns {{error: ValidationError|null, value: any}}
 */
function safeValidate(fn) {
  try {
    const value = fn();
    return { error: null, value };
  } catch (err) {
    if (err instanceof ValidationError) {
      return { error: err, value: null };
    }
    throw err;
  }
}

module.exports = {
  ValidationError,
  NotFoundError,
  requireString,
  requireEmail,
  requirePassword,
  requireAmount,
  requireOpeningBalance,
  requireDate,
  requireTransactionType,
  requireAccountType,
  requireBudgetPeriod,
  requirePagination,
  optionalString,
  requireId,
  safeValidate,
};
