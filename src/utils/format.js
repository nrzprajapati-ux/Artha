'use strict';

/**
 * Artha Personal Finance Tracker — Formatting utilities
 * INR formatting with Indian digit grouping, money conversions, date formatting.
 */

/**
 * Convert an amount in cents (INR * 100) to rupees (float for display only).
 * @param {number} cents - amount in cents
 * @returns {number} amount in rupees
 */
function centsToRupees(cents) {
  return (cents || 0) / 100;
}

/**
 * Convert rupees to cents (integer).
 * @param {number} rupees - amount in rupees
 * @returns {number} amount in cents
 */
function rupeesToCents(rupees) {
  return Math.round(Number(rupees) * 100);
}

/**
 * Format an amount in cents as INR with Indian digit grouping (e.g. ₹1,23,456.00).
 * @param {number} cents - amount in cents
 * @param {boolean} showSign - whether to show + for positive
 * @returns {string} formatted INR string
 */
function formatInr(cents, showSign = false) {
  const rupees = centsToRupees(cents);
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? '-' : showSign && rupees > 0 ? '+' : '';
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `₹${sign}${formatted}`;
}

/**
 * Format a date as DD MMM YYYY (e.g. 16 Nov 2026).
 * @param {string|Date} date - date value
 * @returns {string} formatted date
 */
function formatDate(date) {
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Format a date as YYYY-MM-DD for API input.
 * @param {string|Date} date
 * @returns {string} YYYY-MM-DD
 */
function formatDateISO(date) {
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Escape HTML to prevent XSS.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generate a CSRF token (random string).
 * @returns {string}
 */
function generateCsrfToken() {
  const buf = Buffer.alloc(32);
  require('crypto').randomFillSync(buf);
  return buf.toString('hex');
}

/**
 * Constant-time comparison to prevent timing attacks.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

module.exports = {
  centsToRupees,
  rupeesToCents,
  formatInr,
  formatDate,
  formatDateISO,
  escapeHtml,
  generateCsrfToken,
  constantTimeEqual,
};
