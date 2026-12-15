'use strict';

/**
 * Artha Personal Finance Tracker — Backend
 * Database connection (SQLite via better-sqlite3)
 *
 * Money is stored as INTEGER cents (INR * 100) to avoid float rounding.
 * All user-owned queries must include the logged-in user's ID (ownership check).
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'artha.db');

// Ensure the data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Open the database (WAL mode for better concurrent read performance)
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Enable verbose logging in development
if (process.env.NODE_ENV === 'development') {
  db.function('log_sql', (sql) => {
    // eslint-disable-next-line no-console
    console.log('[SQL]', sql);
    return sql;
  });
}

/**
 * Run a prepared statement with bound parameters (SQL injection safe).
 * Every user-owned query must include WHERE user_id = ?.
 * @param {string} sql - SQL statement with ? placeholders
 * @param {Array} params - Bound parameters
 * @returns {object} Statement result
 */
function run(sql, params = []) {
  const stmt = db.prepare(sql);
  return stmt.run(params);
}

/**
 * Run a prepared statement and return a single row.
 * @param {string} sql - SQL statement with ? placeholders
 * @param {Array} params - Bound parameters
 * @returns {object|undefined} Single row or undefined
 */
function get(sql, params = []) {
  const stmt = db.prepare(sql);
  return stmt.get(params);
}

/**
 * Run a prepared statement and return all rows.
 * @param {string} sql - SQL statement with ? placeholders
 * @param {Array} params - Bound parameters
 * @returns {Array} Array of rows
 */
function all(sql, params = []) {
  const stmt = db.prepare(sql);
  return stmt.all(params);
}

/**
 * Execute multiple statements inside a transaction.
 * @param {Function} tx - Function receiving the db instance for transactional statements
 */
function transaction(tx) {
  return db.transaction(tx)();
}

/**
 * Close the database connection.
 */
function close() {
  db.close();
}

module.exports = { db, run, get, all, transaction, close };
