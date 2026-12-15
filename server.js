'use strict';

/**
 * Artha Personal Finance Tracker — Express Server
 * Entry point for the backend API.
 *
 * Stack: Node.js + Express + SQLite (better-sqlite3)
 * Security: bcrypt passwords, express-session, CSRF tokens, rate limiting,
 *           security headers, ownership checks on every user query.
 */

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const {
  securityHeaders,
  configureSession,
  authRateLimiter,
  csrfTokenMiddleware,
  csrfProtection,
} = require('./src/middleware/security');
const { requireAuth } = require('./src/middleware/auth');

const apiRouter = require('./src/routes/api');
require('./src/db/migrate').ensureMigrations();

// ── Trust proxy (for correct IP/secure detection behind a reverse proxy) ──
app.set('trust proxy', 1);

// ── Body parsing ──
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── Security headers on every response ──
app.use(securityHeaders);

// ── Sessions ──
configureSession(app);

// ── CSRF token for the frontend (set on session, exposed via header) ──
app.use(csrfTokenMiddleware);

// ── CSRF protection on state-changing API calls ──
app.use('/api', csrfProtection);

// ── Serve static frontend assets ──
app.use('/assets', express.static(path.join(__dirname, 'assets')));

// ── API routes ──
app.use('/api', apiRouter);

// ── Frontend routes: serve the HTML pages ──
const PAGES = [
  'index.html',
  'signin.html',
  'signup.html',
  'dashboard.html',
  'transactions.html',
  'goals.html',
];

PAGES.forEach((page) => {
  app.get(`/${page}`, (req, res, next) => {
    const nonce = crypto.randomBytes(18).toString('base64');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; " +
        `script-src 'self' 'nonce-${nonce}' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; ` +
        `style-src 'self' 'nonce-${nonce}' https://fonts.googleapis.com; ` +
        "style-src-attr 'unsafe-inline'; " +
        "font-src 'self' https://fonts.gstatic.com; " +
        "img-src 'self' data:; " +
        "connect-src 'self'; " +
        "base-uri 'self'; " +
        "form-action 'self';"
    );
    fs.readFile(path.join(__dirname, page), 'utf8', (error, html) => {
      if (error) return next(error);
      const nonceAttributes = ` nonce="${nonce}"`;
      const securedHtml = html
        .replace(/<script\b/gi, (tag) => `${tag}${nonceAttributes}`)
        .replace(/<style\b/gi, (tag) => `${tag}${nonceAttributes}`);
      res.type('html').send(securedHtml);
    });
  });
});

app.use(express.static(__dirname));

// Root redirects to dashboard
app.get('/', (req, res) => {
  res.redirect('/dashboard.html');
});

// ── 404 for API ──
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found' });
});

// ── 404 for anything else ──
app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'index.html'));
});

// ── Centralized error handler ──
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.statusCode) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
  }

  // Validation errors -> 400
  if (err && err.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: err.message,
      field: err.field,
    });
  }

  // Log unexpected errors
  // eslint-disable-next-line no-console
  console.error('[ERROR]', err && err.stack ? err.stack : err);

  res.status(500).json({
    success: false,
    message: process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : (err && err.message) || 'Internal server error',
  });
});

// ── Start server ──
let server;
if (require.main === module) {
  server = app.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`Artha backend running on http://localhost:${PORT}`);
    // eslint-disable-next-line no-console
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  });
}

module.exports = { app, server };
