#!/usr/bin/env node
'use strict';

/**
 * Artha Personal Finance Tracker — Seed CLI
 * Resets the database and loads schema + seed data.
 * Usage: node src/db/seedCli.js   (or npm run seed)
 */

require('./setup');

try {
  // eslint-disable-next-line no-console
  console.log('\nDatabase seeded successfully. You can now start the server with: npm start');
} catch (err) {
  // eslint-disable-next-line no-console
  console.error('Failed to seed database:', err.message);
  process.exit(1);
}
