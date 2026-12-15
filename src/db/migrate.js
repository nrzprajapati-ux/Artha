'use strict';

const { db } = require('./connection');

function ensureMigrations() {
  const table = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notifications'"
  ).get();
  if (!table) return;

  const columns = db.prepare('PRAGMA table_info(notifications)').all();
  if (!columns.some((column) => column.name === 'dedupe_key')) {
    db.exec('ALTER TABLE notifications ADD COLUMN dedupe_key TEXT NULL');
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe
    ON notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL`);
}

module.exports = { ensureMigrations };
