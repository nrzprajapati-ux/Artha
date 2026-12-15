const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'artha.db');

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Remove existing DB for a clean seed (only for development).
// If the file is locked by another process (parallel test workers),
// we clear all table rows instead of deleting the file.
let db;
try {
  if (fs.existsSync(DB_PATH)) {
    fs.unlinkSync(DB_PATH);
  }
  db = new Database(DB_PATH);
} catch (e) {
  // File is locked; open it and clear all data instead
  db = new Database(DB_PATH);
}
db.pragma('foreign_keys = ON');

// Clear all data from tables (dependency order) for a clean seed state.
// Used when the DB file couldn't be deleted (locked by another process).
function clearAllTables() {
  const tables = [
    'attachments', 'audit_log', 'notifications', 'loan_payments', 'loans',
    'recurring_rules', 'subscriptions', 'goal_contributions', 'savings_goals',
    'budgets', 'transactions', 'accounts', 'categories', 'password_resets',
    'users',
  ];
  db.pragma('foreign_keys = OFF');
  for (const t of tables) {
    try { db.prepare(`DELETE FROM ${t}`).run(); } catch (e) {}
  }
  db.pragma('foreign_keys = ON');
}

clearAllTables();

/**
 * Execute one SQL statement.
 */
function exec(sql, params = []) {
  db.prepare(sql).run(params);
}

// ── Schema (SQLite-compatible) ──
// No ON UPDATE CURRENT_TIMESTAMP (MySQL-only). All money as INTEGER cents.

exec(`CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  last_login DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);

exec(`CREATE TABLE IF NOT EXISTS password_resets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  token_hash VARCHAR(255) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`);

exec(`CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NULL,
  name VARCHAR(100) NOT NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('income','expense')),
  parent_id INTEGER NULL,
  colour VARCHAR(20) NULL,
  icon VARCHAR(50) NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
)`);

exec(`CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name VARCHAR(100) NOT NULL,
  type VARCHAR(30) NOT NULL CHECK (type IN ('cash','bank','upi','card','wallet')),
  opening_balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`);

exec(`CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  to_account_id INTEGER NULL,
  category_id INTEGER NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('income','expense','transfer')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  description VARCHAR(255) NULL,
  payment_method VARCHAR(30) NULL,
  notes TEXT NULL,
  txn_date DATE NOT NULL,
  recurring_rule_id INTEGER NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES accounts(id),
  FOREIGN KEY (to_account_id) REFERENCES accounts(id),
  FOREIGN KEY (category_id) REFERENCES categories(id)
)`);

exec(`CREATE TABLE IF NOT EXISTS budgets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  period VARCHAR(20) NOT NULL CHECK (period IN ('weekly','monthly','yearly')),
  period_start DATE NOT NULL,
  limit_amount INTEGER NOT NULL CHECK (limit_amount > 0),
  alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id),
  UNIQUE (user_id, category_id, period, period_start)
)`);

exec(`CREATE TABLE IF NOT EXISTS savings_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name VARCHAR(150) NOT NULL,
  target_amount INTEGER NOT NULL CHECK (target_amount > 0),
  saved_amount INTEGER NOT NULL DEFAULT 0,
  target_date DATE NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','archived')),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`);

exec(`CREATE TABLE IF NOT EXISTS goal_contributions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  goal_id INTEGER NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  contributed_on DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (goal_id) REFERENCES savings_goals(id) ON DELETE CASCADE
)`);

exec(`CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name VARCHAR(150) NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  billing_cycle VARCHAR(30) NOT NULL DEFAULT 'monthly',
  next_due_date DATE NULL,
  category_id INTEGER NULL,
  account_id INTEGER NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','cancelled')),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id),
  FOREIGN KEY (account_id) REFERENCES accounts(id)
)`);

exec(`CREATE TABLE IF NOT EXISTS recurring_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('income','expense','transfer')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  category_id INTEGER NULL,
  account_id INTEGER NULL,
  frequency VARCHAR(30) NOT NULL DEFAULT 'monthly',
  next_run_date DATE NULL,
  end_date DATE NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id),
  FOREIGN KEY (account_id) REFERENCES accounts(id)
)`);

exec(`CREATE TABLE IF NOT EXISTS loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  lender VARCHAR(150) NOT NULL,
  principal INTEGER NOT NULL CHECK (principal > 0),
  interest_rate DECIMAL(5,2) NOT NULL CHECK (interest_rate >= 0),
  tenure_months INTEGER NOT NULL CHECK (tenure_months > 0),
  emi_amount INTEGER NOT NULL CHECK (emi_amount > 0),
  start_date DATE NOT NULL,
  next_due_date DATE NULL,
  outstanding INTEGER NOT NULL CHECK (outstanding >= 0),
  status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed','defaulted')),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`);

exec(`CREATE TABLE IF NOT EXISTS loan_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id INTEGER NOT NULL,
  transaction_id INTEGER NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  principal_part INTEGER NOT NULL DEFAULT 0,
  interest_part INTEGER NOT NULL DEFAULT 0,
  paid_on DATE NOT NULL,
  FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE CASCADE,
  FOREIGN KEY (transaction_id) REFERENCES transactions(id)
)`);

exec(`CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type VARCHAR(50) NOT NULL,
  message TEXT NOT NULL,
  dedupe_key TEXT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`);

exec(`CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NULL,
  action VARCHAR(50) NOT NULL,
  entity VARCHAR(50) NOT NULL,
  entity_id INTEGER NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
)`);

exec(`CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
)`);

// ── Indexes ──
exec(`CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`);
exec(`CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash)`);
exec(`CREATE INDEX IF NOT EXISTS idx_categories_user ON categories(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_categories_type ON categories(type)`);
exec(`CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, txn_date)`);
exec(`CREATE INDEX IF NOT EXISTS idx_transactions_user_cat ON transactions(user_id, category_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date ON transactions(user_id, type, txn_date)`);
exec(`CREATE INDEX IF NOT EXISTS idx_transactions_user_account ON transactions(user_id, account_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_budgets_user ON budgets(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_savings_goals_user ON savings_goals(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_goal_contributions_goal ON goal_contributions(goal_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_recurring_rules_user ON recurring_rules(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_recurring_rules_next_run ON recurring_rules(next_run_date)`);
exec(`CREATE INDEX IF NOT EXISTS idx_loans_user ON loans(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_loan_payments_loan ON loan_payments(loan_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read)`);
exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe
  ON notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL`);
exec(`CREATE INDEX IF NOT EXISTS idx_audit_log_user ON audit_log(user_id)`);
exec(`CREATE INDEX IF NOT EXISTS idx_attachments_txn ON attachments(transaction_id)`);

// ── Seed data ──
const bcrypt = require('bcryptjs');

const demoHash = bcrypt.hashSync('Demo@1234', 10);
const adminHash = bcrypt.hashSync('Admin@1234', 10);

exec(`INSERT INTO users (id, name, email, password_hash, role, status, currency)
  VALUES (1, 'Niranjan', 'demo@artha.local', ?, 'user', 'active', 'INR')`, [demoHash]);
exec(`INSERT INTO users (id, name, email, password_hash, role, status, currency)
  VALUES (2, 'Admin', 'admin@artha.local', ?, 'admin', 'active', 'INR')`, [adminHash]);

// Default categories
const defaultCats = [
  [1, null, 'Salary', 'income', '#2dd4bf', '💼', 1],
  [2, null, 'Freelance', 'income', '#60a5fa', '💻', 1],
  [3, null, 'Interest', 'income', '#3b82f6', '🏦', 1],
  [4, null, 'Food', 'expense', '#fbbf24', '🍔', 1],
  [5, null, 'Rent', 'expense', '#f87171', '🏠', 1],
  [6, null, 'Transport', 'expense', '#60a5fa', '🚇', 1],
  [7, null, 'Shopping', 'expense', '#ef4444', '🛍️', 1],
  [8, null, 'Bills', 'expense', '#a78bfa', '📄', 1],
  [9, null, 'Health', 'expense', '#34d399', '🏥', 1],
  [10, null, 'Subscriptions', 'expense', '#ec4899', '📱', 1],
  [11, null, 'Entertainment', 'expense', '#c084fc', '🎬', 1],
  [12, null, 'Savings', 'expense', '#2563eb', '💰', 1],
  [13, null, 'Cash', 'expense', '#9ca3af', '💵', 1],
];
const insCat = db.prepare(`INSERT INTO categories (id, user_id, name, type, colour, icon, is_active)
  VALUES (?, ?, ?, ?, ?, ?, ?)`);
for (const c of defaultCats) insCat.run(...c);

// Accounts
const insAcct = db.prepare(`INSERT INTO accounts (id, user_id, name, type, opening_balance, is_active)
  VALUES (?, ?, ?, ?, ?, ?)`);
insAcct.run(1, 1, 'UPI', 'upi', 5000.00, 1);
insAcct.run(2, 1, 'Bank Savings', 'bank', 50000.00, 1);
insAcct.run(3, 1, 'Cash', 'cash', 2000.00, 1);
insAcct.run(4, 1, 'Credit Card', 'card', -5000.00, 1);

// Transactions (6 months, May-Oct 2026)
const insTxn = db.prepare(`INSERT INTO transactions
  (user_id, account_id, category_id, type, amount, description, payment_method, txn_date)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);

const txns = [
  // Salary
  [1,2,1,'income',8500000,'Salary, May 2026','Bank','2026-05-01'],
  [1,2,1,'income',8500000,'Salary, June 2026','Bank','2026-06-01'],
  [1,2,1,'income',8500000,'Salary, July 2026','Bank','2026-07-01'],
  [1,2,1,'income',8500000,'Salary, August 2026','Bank','2026-08-01'],
  [1,2,1,'income',8500000,'Salary, September 2026','Bank','2026-09-01'],
  [1,2,1,'income',8500000,'Salary, October 2026','Bank','2026-10-01'],
  // Freelance
  [1,2,2,'income',1200000,'Freelance project','Bank','2026-05-15'],
  [1,2,2,'income',800000,'Freelance project','Bank','2026-07-20'],
  [1,2,2,'income',1500000,'Freelance project','Bank','2026-09-10'],
  // Interest
  [1,2,3,'income',120000,'Interest income','Bank','2026-05-31'],
  [1,2,3,'income',130000,'Interest income','Bank','2026-06-30'],
  [1,2,3,'income',125000,'Interest income','Bank','2026-07-31'],
  [1,2,3,'income',135000,'Interest income','Bank','2026-08-31'],
  [1,2,3,'income',128000,'Interest income','Bank','2026-09-30'],
  [1,2,3,'income',132000,'Interest income','Bank','2026-10-31'],
  // Expenses May
  [1,1,4,'expense',64000,'Swiggy dinner','UPI','2026-05-14'],
  [1,2,5,'expense',1200000,'Room rent','Bank','2026-05-05'],
  [1,1,6,'expense',50000,'Metro card top-up','UPI','2026-05-12'],
  [1,4,7,'expense',349900,'Sony Headphones','Card','2026-05-08'],
  [1,2,8,'expense',186000,'Electricity bill','Bank','2026-05-10'],
  [1,1,9,'expense',99900,'Gym membership','UPI','2026-05-03'],
  [1,4,10,'expense',64900,'Netflix','Card','2026-05-02'],
  [1,1,4,'expense',34000,'Zomato lunch','UPI','2026-05-01'],
  [1,1,13,'expense',500000,'ATM withdrawal','Bank','2026-05-31'],
  [1,4,6,'expense',120000,'Petrol','Card','2026-05-30'],
  [1,4,7,'expense',234000,'Amazon order','Card','2026-05-29'],
  [1,1,11,'expense',60000,'Movie tickets','UPI','2026-05-27'],
  // Expenses June
  [1,1,4,'expense',72000,'Food court lunch','UPI','2026-06-05'],
  [1,2,5,'expense',1200000,'Room rent','Bank','2026-06-05'],
  [1,1,6,'expense',45000,'Bus pass','UPI','2026-06-10'],
  [1,2,8,'expense',195000,'Electricity bill','Bank','2026-06-12'],
  [1,1,9,'expense',99900,'Gym membership','UPI','2026-06-03'],
  [1,4,10,'expense',64900,'Netflix','Card','2026-06-02'],
  [1,4,7,'expense',189900,'Smartwatch','Card','2026-06-18'],
  [1,1,11,'expense',55000,'Movie tickets','UPI','2026-06-25'],
  [1,1,13,'expense',300000,'ATM withdrawal','Bank','2026-06-30'],
  // Expenses July
  [1,1,4,'expense',68000,'Dinner out','UPI','2026-07-04'],
  [1,2,5,'expense',1200000,'Room rent','Bank','2026-07-05'],
  [1,1,6,'expense',52000,'Metro top-up','UPI','2026-07-09'],
  [1,2,8,'expense',172000,'Electricity bill','Bank','2026-07-10'],
  [1,4,10,'expense',64900,'Netflix','Card','2026-07-02'],
  [1,4,7,'expense',299900,'Shoes','Card','2026-07-22'],
  [1,1,9,'expense',120000,'Dentist visit','UPI','2026-07-15'],
  [1,1,11,'expense',45000,'Streaming rental','UPI','2026-07-28'],
  // Expenses August
  [1,1,4,'expense',85000,'Weekend brunch','UPI','2026-08-08'],
  [1,2,5,'expense',1200000,'Room rent','Bank','2026-08-05'],
  [1,4,6,'expense',150000,'Petrol','Card','2026-08-14'],
  [1,2,8,'expense',158000,'Electricity bill','Bank','2026-08-10'],
  [1,4,10,'expense',64900,'Netflix','Card','2026-08-02'],
  [1,4,7,'expense',450000,'Gaming console','Card','2026-08-25'],
  [1,1,9,'expense',30000,'Medical checkup','UPI','2026-08-18'],
  // Expenses September
  [1,1,4,'expense',92000,'Office lunch','UPI','2026-09-04'],
  [1,2,5,'expense',1200000,'Room rent','Bank','2026-09-05'],
  [1,1,6,'expense',48000,'Bus pass','UPI','2026-09-12'],
  [1,2,8,'expense',164000,'Electricity bill','Bank','2026-09-10'],
  [1,4,10,'expense',64900,'Netflix','Card','2026-09-02'],
  [1,4,7,'expense',120000,'Clothes','Card','2026-09-30'],
  [1,1,11,'expense',80000,'Concert tickets','UPI','2026-09-20'],
  // Expenses October
  [1,1,4,'expense',78000,'Dinner with friends','UPI','2026-10-06'],
  [1,2,5,'expense',1200000,'Room rent','Bank','2026-10-05'],
  [1,1,6,'expense',55000,'Metro top-up','UPI','2026-10-11'],
  [1,2,8,'expense',170000,'Electricity bill','Bank','2026-10-10'],
  [1,4,10,'expense',64900,'Netflix','Card','2026-10-02'],
  [1,4,7,'expense',310000,'Headphones','Card','2026-10-22'],
  [1,1,9,'expense',200000,'Eye checkup','UPI','2026-10-14'],
  [1,1,11,'expense',50000,'Movie night','UPI','2026-10-28'],
  [1,1,13,'expense',400000,'ATM withdrawal','Bank','2026-10-31'],
];
for (const t of txns) insTxn.run(...t);

// Budgets
const insBud = db.prepare(`INSERT INTO budgets (user_id, category_id, period, period_start, limit_amount, alert_threshold_pct)
  VALUES (?, ?, ?, ?, ?, ?)`);
insBud.run(1, 4, 'monthly', '2026-10-01', 1500000, 80);
insBud.run(1, 5, 'monthly', '2026-10-01', 1200000, 80);
insBud.run(1, 6, 'monthly', '2026-10-01', 600000, 80);
insBud.run(1, 7, 'monthly', '2026-10-01', 500000, 80);
insBud.run(1, 8, 'monthly', '2026-10-01', 450000, 80);

// Savings goals
const insGoal = db.prepare(`INSERT INTO savings_goals (id, user_id, name, target_amount, saved_amount, target_date, status)
  VALUES (?, ?, ?, ?, ?, ?, ?)`);
insGoal.run(1, 1, 'Emergency Fund', 6000000, 3720000, '2027-03-31', 'active');
insGoal.run(2, 1, 'Goa Trip', 3000000, 2400000, '2026-12-31', 'active');
insGoal.run(3, 1, 'New Laptop', 6000000, 2700000, '2027-01-31', 'active');
insGoal.run(4, 1, 'Course Fees', 2500000, 700000, '2027-02-28', 'active');
insGoal.run(5, 1, 'House Down Payment', 50000000, 765000, '2029-12-31', 'active');
insGoal.run(6, 1, 'Europe Trip', 20000000, 0, '2028-06-30', 'active');

// Subscriptions
const insSub = db.prepare(`INSERT INTO subscriptions (id, user_id, name, amount, billing_cycle, next_due_date, category_id, account_id, status)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
insSub.run(1, 1, 'Netflix', 64900, 'monthly', '2026-11-02', 10, 4, 'active');
insSub.run(2, 1, 'Gym Membership', 99900, 'monthly', '2026-11-03', 10, 1, 'active');

// Loans
const insLoan = db.prepare(`INSERT INTO loans (id, user_id, lender, principal, interest_rate, tenure_months, emi_amount, start_date, next_due_date, outstanding, status)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
insLoan.run(1, 1, 'HDFC Bank', 50000000, 8.50, 24, 2265700, '2026-01-15', '2026-11-15', 42000000, 'active');

// Loan payments
const insPay = db.prepare(`INSERT INTO loan_payments (id, loan_id, amount, principal_part, interest_part, paid_on)
  VALUES (?, ?, ?, ?, ?, ?)`);
insPay.run(1, 1, 2265700, 1825000, 440700, '2026-02-15');
insPay.run(2, 1, 2265700, 1831875, 433825, '2026-03-15');
insPay.run(3, 1, 2265700, 1838781, 426919, '2026-04-15');

// Verify
const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
const txnCount = db.prepare('SELECT COUNT(*) AS c FROM transactions').get().c;
const catCount = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
const acctCount = db.prepare('SELECT COUNT(*) AS c FROM accounts').get().c;

console.log('Database seeded successfully:');
console.log(`  Users: ${userCount}`);
console.log(`  Categories: ${catCount}`);
console.log(`  Accounts: ${acctCount}`);
console.log(`  Transactions: ${txnCount}`);

db.close();
