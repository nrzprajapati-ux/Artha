'use strict';

/**
 * Artha Personal Finance Tracker — Auth Controller
 * HTTP layer for authentication (FR-001, 002, 016, 017, 018).
 * Reads input, calls authService, returns JSON or session state.
 */

const authService = require('../services/authService');

/**
 * Register a new user.
 * POST /api/auth/register
 */
async function register(req, res, next) {
  try {
    const result = await authService.register(req.body);
    return res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: { user: result.user },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Log in and establish a secure session.
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const result = await authService.login(req.body, req);
    return res.json({
      success: true,
      message: 'Signed in successfully',
      data: { user: result.user },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Log out and destroy the session.
 * POST /api/auth/logout
 */
async function logout(req, res, next) {
  try {
    await authService.logout(req);
    res.clearCookie('pft_session');
    return res.json({ success: true, message: 'Signed out successfully' });
  } catch (err) {
    next(err);
  }
}

/**
 * Get the current authenticated user's profile.
 * GET /api/auth/me
 */
async function me(req, res, next) {
  try {
    const profile = await authService.getProfile(req.user.id);
    return res.json({ success: true, data: { user: profile } });
  } catch (err) {
    next(err);
  }
}

/**
 * Update profile and/or change password.
 * PUT /api/auth/me
 * PUT /api/auth/password
 */
async function updateProfile(req, res, next) {
  try {
    const profile = await authService.updateProfile(req.user.id, req.body);
    return res.json({
      success: true,
      message: 'Profile updated successfully',
      data: { user: profile },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Request a password reset token.
 * POST /api/auth/forgot
 */
async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required',
      });
    }
    const result = await authService.requestPasswordReset(email);
    // Always respond generically to prevent email enumeration
    return res.json({
      success: true,
      message: 'If an account exists for this email, a password reset link has been sent.',
      data: { token: result.token }, // token only present in development
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Reset password using a reset token.
 * POST /api/auth/reset
 */
async function resetPassword(req, res, next) {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({
        success: false,
        message: 'Token and new password are required',
      });
    }
    await authService.resetPassword(token, password);
    return res.json({
      success: true,
      message: 'Password reset successfully',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  logout,
  me,
  updateProfile,
  forgotPassword,
  resetPassword,
};
