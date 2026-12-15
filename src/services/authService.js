'use strict';

/**
 * Artha Personal Finance Tracker — Auth Service
 * Business rules for authentication (FR-001, 002, 016, 017, 018).
 *
 * - password_hash() with bcrypt (via bcryptjs) — never plain text
 * - session_regenerate_id equivalent after login
 * - Generic error messages (no user enumeration)
 * - Password reset token: hashed in DB, expires in 30 min, single use
 * - Brute force handled by rate-limit middleware; lockout logic here
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { run, get, all, transaction } = require('../db/connection');
const {
  requireEmail,
  requirePassword,
  requireString,
  optionalString,
  ValidationError,
} = require('../utils/validation');
const { formatInr } = require('../utils/format');

const SALT_ROUNDS = 10;
const RESET_TTL_MINUTES = 30;
const FAILED_LOGIN_THRESHOLD = 5;
const LOCKOUT_MINUTES = 15;

/**
 * Hash a plain-text password.
 * @param {string} password
 * @returns {Promise<string>} bcrypt hash
 */
async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Verify a plain-text password against a hash.
 * @param {string} password
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/**
 * Track failed login attempts for an email (in-memory, per-process).
 * Used for brute-force lockout.
 */
const failedAttempts = new Map(); // email => { count, lockoutUntil }

function getFailedState(email) {
  return failedAttempts.get(email) || { count: 0, lockoutUntil: 0 };
}

function resetFailedState(email) {
  failedAttempts.delete(email);
}

function recordFailedAttempt(email) {
  const state = getFailedState(email);
  state.count += 1;
  if (state.count >= FAILED_LOGIN_THRESHOLD) {
    state.lockoutUntil = Date.now() + LOCKOUT_MINUTES * 60 * 1000;
  }
  failedAttempts.set(email, state);
  return state;
}

/**
 * Register a new user (FR-001).
 * @param {object} input { name, email, password }
 * @returns {Promise<{user: object, token: string}>}
 */
async function register(input) {
  const name = requireString(input.name, 'name', 100);
  const email = requireEmail(input.email);
  const password = requirePassword(input.password);

  const existing = get('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    throw new ValidationError('An account with this email already exists', 'email');
  }

  const passwordHash = await hashPassword(password);

  let userId;
  const result = transaction(() => {
    const info = run(
      'INSERT INTO users (name, email, password_hash, role, status, currency) VALUES (?, ?, ?, ?, ?, ?)',
      [name, email, passwordHash, 'user', 'active', 'INR']
    );
    userId = info.lastInsertRowid;

    // Create default accounts for the user (FR-020)
    run(
      'INSERT INTO accounts (user_id, name, type, opening_balance, is_active) VALUES (?, ?, ?, ?, ?)',
      [userId, 'UPI', 'upi', 0, 1]
    );
    run(
      'INSERT INTO accounts (user_id, name, type, opening_balance, is_active) VALUES (?, ?, ?, ?, ?)',
      [userId, 'Bank', 'bank', 0, 1]
    );
    run(
      'INSERT INTO accounts (user_id, name, type, opening_balance, is_active) VALUES (?, ?, ?, ?, ?)',
      [userId, 'Cash', 'cash', 0, 1]
    );
  });

  const user = get('SELECT id, name, email, role, currency FROM users WHERE id = ?', [userId]);
  return { user };
}

/**
 * Authenticate a user and establish a secure session (FR-002).
 * @param {object} input { email, password, rememberMe }
 * @param {object} req Express request (for session)
 * @returns {Promise<{user: object}>}
 */
async function login(input, req) {
  const email = requireEmail(input.email);
  const password = requireString(input.password, 'password');

  const state = getFailedState(email);
  if (state.lockoutUntil && Date.now() < state.lockoutUntil) {
    throw new ValidationError(
      'Too many failed attempts. Please try again after 15 minutes.',
      'email'
    );
  }

  const user = get(
    'SELECT id, name, email, password_hash, role, status FROM users WHERE email = ?',
    [email]
  );

  // Always run bcrypt to avoid timing enumeration, even if user missing
  const valid =
    user && user.status === 'active'
      ? await verifyPassword(password, user.password_hash)
      : await verifyPassword(
          password,
          '$2b$10$5DS36sWqgBwQnYLpjUTfN.s/1X/ZZpS2FShWMa52mRKmRJFaiz57S'
        );

  if (!valid) {
    recordFailedAttempt(email);
    throw new ValidationError('Invalid email or password', 'email');
  }

  resetFailedState(email);

  // Regenerate session ID after login (session fixation protection).
  // Set userId inside the regenerate callback so it lands on the new session.
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = user.id;
      req.session.userEmail = user.email;
      req.session.userRole = user.role;
      req.session.regeneratedAt = Date.now();

      // Update last_login
      run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);

      resolve({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      });
    });
  });
}

/**
 * Log out — destroy the session (FR-016).
 * @param {object} req
 * @returns {Promise<void>}
 */
function logout(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

/**
 * Get the current authenticated user's profile (FR-018 read).
 * @param {number} userId
 * @returns {object}
 */
function getProfile(userId) {
  const user = get(
    'SELECT id, name, email, role, currency, last_login, created_at FROM users WHERE id = ?',
    [userId]
  );
  if (!user) {
    throw new ValidationError('User not found', 'id');
  }
  return user;
}

/**
 * Update profile and/or change password (FR-018 write).
 * Changing password requires the current password.
 * @param {number} userId
 * @param {object} input { name?, email?, currentPassword?, newPassword? }
 * @returns {Promise<object>}
 */
async function updateProfile(userId, input) {
  const user = get('SELECT id, name, email, password_hash FROM users WHERE id = ?', [userId]);
  if (!user) {
    throw new ValidationError('User not found', 'id');
  }

  const updates = [];
  const params = [];

  if (input.name !== undefined) {
    const name = requireString(input.name, 'name', 100);
    updates.push('name = ?');
    params.push(name);
  }

  if (input.email !== undefined) {
    const email = requireEmail(input.email);
    const existing = get('SELECT id FROM users WHERE email = ? AND id != ?', [email, userId]);
    if (existing) {
      throw new ValidationError('This email is already in use', 'email');
    }
    updates.push('email = ?');
    params.push(email);
  }

  if (input.newPassword !== undefined) {
    // Changing password requires current password
    if (!input.currentPassword) {
      throw new ValidationError('Current password is required to change your password', 'currentPassword');
    }
    const valid = await verifyPassword(input.currentPassword, user.password_hash);
    if (!valid) {
      throw new ValidationError('Current password is incorrect', 'currentPassword');
    }
    const newPassword = requirePassword(input.newPassword);
    const passwordHash = await hashPassword(newPassword);
    updates.push('password_hash = ?');
    params.push(passwordHash);
  }

  if (updates.length === 0) {
    return getProfile(userId);
  }

  params.push(userId);
  run(`UPDATE users SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  return getProfile(userId);
}

/**
 * Request a password reset: create a hashed token, store it with expiry (FR-017).
 * In development, the token is logged to a file instead of emailed (TBD-04).
 * @param {string} email
 * @returns {Promise<{token: string|null}>} token returned only in development
 */
async function requestPasswordReset(email) {
  const emailValue = requireEmail(email);

  const user = get('SELECT id FROM users WHERE email = ? AND status = ?', [emailValue, 'active']);
  // Always succeed generically to prevent email enumeration
  if (!user) {
    return { token: null };
  }

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000).toISOString();

  // Invalidate any existing unused tokens for this user
  run('UPDATE password_resets SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL', [
    user.id,
  ]);

  run(
    'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
    [user.id, tokenHash, expiresAt]
  );

  // Log the token in development (TBD-04: log emails to a file in dev)
  if (process.env.NODE_ENV !== 'production') {
    const fs = require('fs');
    const logDir = require('path').join(__dirname, '..', '..', 'data', 'logs');
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    fs.appendFileSync(
      require('path').join(logDir, 'password_resets.log'),
      `[${new Date().toISOString()}] Reset token for ${emailValue}: ${token}\n`
    );
  }

  return { token: process.env.NODE_ENV !== 'production' ? token : null };
}

/**
 * Reset password using a reset token (FR-017).
 * Token must be unexpired, unused, and match the hash. Single use.
 * @param {string} token
 * @param {string} newPassword
 * @returns {Promise<void>}
 */
async function resetPassword(token, newPassword) {
  const password = requirePassword(newPassword);

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const reset = get(
    'SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?',
    [tokenHash]
  );

  if (!reset) {
    throw new ValidationError('Invalid or expired reset token', 'token');
  }
  if (reset.used_at) {
    throw new ValidationError('Reset token has already been used', 'token');
  }
  if (new Date(reset.expires_at) < new Date()) {
    throw new ValidationError('Reset token has expired', 'token');
  }

  const passwordHash = await hashPassword(password);

  transaction(() => {
    run('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
      passwordHash,
      reset.user_id,
    ]);
    run('UPDATE password_resets SET used_at = CURRENT_TIMESTAMP WHERE id = ?', [reset.id]);
  });
}

/**
 * Verify the current password (for sensitive operations).
 * @param {number} userId
 * @param {string} password
 * @returns {Promise<boolean>}
 */
async function verifyCurrentPassword(userId, password) {
  const user = get('SELECT password_hash FROM users WHERE id = ?', [userId]);
  if (!user) return false;
  return verifyPassword(password, user.password_hash);
}

module.exports = {
  hashPassword,
  verifyPassword,
  register,
  login,
  logout,
  getProfile,
  updateProfile,
  requestPasswordReset,
  resetPassword,
  verifyCurrentPassword,
  getFailedState,
  resetFailedState,
  recordFailedAttempt,
};
