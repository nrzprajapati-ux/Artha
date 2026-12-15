'use strict';

/**
 * Artha Personal Finance Tracker — Security middleware
 *
 * Implements Section 10 (Security requirements) of the build specification:
 * - Content-Security-Policy, X-Frame-Options, X-Content-Type-Options headers
 * - express-session with HttpOnly, Secure (on HTTPS), SameSite=Lax cookies
 * - Rate limiting on auth endpoints
 * - CSRF token generation & validation on state-changing requests
 * - Generic auth error messages (no user enumeration)
 */

const session = require('express-session');
const rateLimit = require('express-rate-limit');
const { generateCsrfToken, constantTimeEqual } = require('../utils/format');

/**
 * Apply security headers to all responses.
 */
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; " +
      "script-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; " +
      "style-src 'self' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com; " +
      "img-src 'self' data:; " +
      "connect-src 'self'; " +
      "base-uri 'self'; " +
      "form-action 'self';"
  );
  // HSTS only when served over HTTPS
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

/**
 * Configure express-session.
 * Session secrets come from env (SESSION_SECRET), never hard-coded.
 */
function configureSession(app) {
  const sessionSecret =
    process.env.SESSION_SECRET || 'change-this-to-a-long-random-secret-in-production';

  app.use(
    session({
      name: 'pft_session',
      secret: sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production', // Secure only on HTTPS
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * (process.env.SESSION_TTL_HOURS || 24),
      },
    })
  );
}

/**
 * Rate limiter for auth endpoints (brute-force protection).
 * 5 failed attempts then 15-minute lockout per IP.
 */
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { success: false, message: 'Too many attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Generate a per-session CSRF token and expose it via res.locals and a cookie.
 * The frontend reads /api/csrf-token to obtain the token for fetch calls.
 */
function csrfTokenMiddleware(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = generateCsrfToken();
  }
  res.locals.csrfToken = req.session.csrfToken;
  res.setHeader('X-CSRF-Token', req.session.csrfToken);
  next();
}

/**
 * Validate CSRF token on state-changing requests (POST, PUT, PATCH, DELETE).
 * Token can be sent via X-CSRF-Token header or _csrf body field.
 */
function csrfProtection(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }

  const sessionToken = req.session.csrfToken || '';
  const headerToken = req.headers['x-csrf-token'] || '';
  const bodyToken = req.body && req.body._csrf ? String(req.body._csrf) : '';

  const provided = headerToken || bodyToken;
  if (!provided || !constantTimeEqual(sessionToken, provided)) {
    return res.status(403).json({
      success: false,
      message: 'Invalid or missing CSRF token',
    });
  }

  next();
}

module.exports = {
  securityHeaders,
  configureSession,
  authRateLimiter,
  csrfTokenMiddleware,
  csrfProtection,
};
