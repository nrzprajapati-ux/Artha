'use strict';

/**
 * Artha Personal Finance Tracker — Test helpers
 * Starts the Express server on an ephemeral port, seeds the database,
 * and provides a fetch-based request helper for tests.
 *
 * Each test file runs in its own worker under `node --test`. To avoid EBUSY
 * collisions on the shared SQLite file, each worker uses a unique DB path
 * (set before requiring the server so connection.js picks it up).
 */

const path = require('path');
const os = require('os');
const fs = require('fs');

// Unique DB path per test file/worker; set BEFORE requiring the server.
const testDbName = `artha-test-${process.pid}-${Math.random().toString(36).slice(2)}.db`;
process.env.DB_PATH = path.join(os.tmpdir(), testDbName);

const http = require('http');
const { app } = require('../server');
const { run, get, all } = require('../src/db/connection');

// Use an ephemeral port so tests don't collide with a manually started server.
let server;
let baseUrl;

async function startServer() {
  return new Promise((resolve) => {
    server = app.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
}

async function stopServer() {
  return new Promise((resolve) => {
    if (!server) return resolve();
    server.close(() => resolve());
  });
}

/**
 * Make an authenticated or unauthenticated API request.
 * @param {string} method - GET, POST, PUT, DELETE
 * @param {string} path - API path (e.g. /api/auth/me)
 * @param {object} body - JSON body
 * @param {string} sessionCookie - optional session cookie value
 * @param {string} csrfToken - optional CSRF token
 * @returns {Promise<{status: number, headers: object, body: any}>}
 */
async function request(method, path, body = null, sessionCookie = null, csrfToken = null) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase()) && csrfToken !== false && !csrfToken) {
    const csrfSession = await getCsrfSession(sessionCookie);
    sessionCookie = csrfSession.cookie;
    csrfToken = csrfSession.csrfToken;
  }

  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: {},
    };

    if (sessionCookie) {
      opts.headers.Cookie = sessionCookie;
    }
    if (csrfToken && csrfToken !== false) {
      opts.headers['X-CSRF-Token'] = csrfToken;
    }
    if (body) {
      const payload = JSON.stringify(body);
      opts.headers['Content-Type'] = 'application/json';
      opts.headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch (e) {
          parsed = data;
        }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed });
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

/**
 * Get the CSRF token from /api/csrf-token, optionally reusing an existing
 * session cookie so the cookie+token pair stays consistent.
 * @param {string} [existingCookie] - optional session cookie to reuse
 * @returns {Promise<{cookie: string, csrfToken: string}>}
 */
async function getCsrfSession(existingCookie) {
  const res = await request('GET', '/api/csrf-token', null, existingCookie);
  const cookie = res.headers['set-cookie']
    ? res.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ')
    : existingCookie || '';
  return { cookie, csrfToken: res.body.data.csrf_token };
}

/**
 * Register and log in a test user, returning their session cookie + user.
 * CSRF tokens are included on both register and login (state-changing).
 * @returns {Promise<{cookie: string, user: object}>}
 */
async function signUpAndLogin(email = 'test@example.com', password = 'Test@1234') {
  const regCsrf = await getCsrfSession();
  await request('POST', '/api/auth/register', {
    name: 'Test User',
    email,
    password,
  }, regCsrf.cookie, regCsrf.csrfToken);

  const loginCsrf = await getCsrfSession(regCsrf.cookie);
  const loginRes = await request('POST', '/api/auth/login', {
    email,
    password,
  }, loginCsrf.cookie, loginCsrf.csrfToken);
  if (loginRes.status !== 200) {
    throw new Error(`Login failed: ${JSON.stringify(loginRes.body)}`);
  }

  const cookie = loginRes.headers['set-cookie']
    ? loginRes.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ')
    : loginCsrf.cookie;
  const tokenCsrf = await getCsrfSession(cookie);
  return { cookie, csrfToken: tokenCsrf.csrfToken, user: loginRes.body.data.user };
}

/**
 * Seed the database fresh before tests.
 */
function seedDatabase() {
  // setup.js runs its seeding logic at require time (idempotent: clears + re-seeds)
  require('../src/db/setup');
}

/**
 * Get auth headers (cookie + matching CSRF token) for an existing session.
 * Fetches the CSRF token for the given cookie so the pair always matches.
 * @param {string} cookie - session cookie
 * @returns {Promise<{cookie: string, csrfToken: string}>}
 */
async function getAuthHeaders(cookie) {
  const tokenCsrf = await getCsrfSession(cookie);
  return { cookie, csrfToken: tokenCsrf.csrfToken };
}

module.exports = {
  startServer,
  stopServer,
  baseUrl: () => baseUrl,
  request,
  getCsrfSession,
  getAuthHeaders,
  signUpAndLogin,
  seedDatabase,
  run,
  get,
  all,
};
