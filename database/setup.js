const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'artha.db');
const SCHEMA_PATH = path.join(__dirname, 'database', 'schema.sql');
const SEED_PATH = path.join(__dirname, 'database', 'seed.sql');

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Remove existing DB for a clean seed (only for development)
if (fs.existsSync(DB_PATH)) {
  fs.unlinkSync(DB_PATH);
  console.log('Removed existing database');
}

const db = new Database(DB_PATH);
db.pragma('foreign_keys = ON');

// Apply schema
const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
db.exec(schema);
console.log('Schema applied successfully');

// Apply seed data
const seed = fs.readFileSync(SEED_PATH, 'utf-8');
db.exec(seed);
console.log('Seed data applied successfully');

// Verify
const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
const txnCount = db.prepare('SELECT COUNT(*) AS c FROM transactions').get().c;
const catCount = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
const acctCount = db.prepare('SELECT COUNT(*) AS c FROM accounts').get().c;

console.log(`\nSeed complete:`);
console.log(`  Users: ${userCount}`);
console.log(`  Categories: ${catCount}`);
console.log(`  Accounts: ${acctCount}`);
console.log(`  Transactions: ${txnCount}`);

db.close();
