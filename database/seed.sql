-- Artha Personal Finance Tracker
-- Seed Data
-- Creates a demo user, default categories, accounts, and 6 months of realistic
-- sample transactions so charts, prediction, and the health score look good.
--
-- Demo user credentials:  demo@artha.local  /  Demo@1234
-- All money amounts are stored as cents (INR * 100).

-- ============================================================
-- 1. Users
-- ============================================================
-- password_hash = bcrypt of "Demo@1234"
INSERT OR IGNORE INTO users (id, name, email, password_hash, role, status, currency)
VALUES (1, 'Niranjan', 'demo@artha.local',
  '$2b$10$eor8lNO.wA57Ht6YEPsFOuqq6g4fS3X01HwQmiQp2LGG02cFkpkGa',
  'user', 'active', 'INR');

INSERT OR IGNORE INTO users (id, name, email, password_hash, role, status, currency)
VALUES (2, 'Admin', 'admin@artha.local',
  '$2b$10$kcYwlZ6emPnB4TXhaMMzfOwbXfFVF4iWlkSrnVtJ87glZvvCBsxqG',
  'admin', 'active', 'INR');

-- ============================================================
-- 2. Default categories (user_id = NULL means system default)
-- ============================================================
INSERT OR IGNORE INTO categories (id, user_id, name, type, colour, icon, is_active)
VALUES
  (1, NULL, 'Salary', 'income', '#2dd4bf', '💼', 1),
  (2, NULL, 'Freelance', 'income', '#60a5fa', '💻', 1),
  (3, NULL, 'Interest', 'income', '#3b82f6', '🏦', 1),
  (4, NULL, 'Food', 'expense', '#fbbf24', '🍔', 1),
  (5, NULL, 'Rent', 'expense', '#f87171', '🏠', 1),
  (6, NULL, 'Transport', 'expense', '#60a5fa', '🚇', 1),
  (7, NULL, 'Shopping', 'expense', '#ef4444', '🛍️', 1),
  (8, NULL, 'Bills', 'expense', '#a78bfa', '📄', 1),
  (9, NULL, 'Health', 'expense', '#34d399', '🏥', 1),
  (10, NULL, 'Subscriptions', 'expense', '#ec4899', '📱', 1),
  (11, NULL, 'Entertainment', 'expense', '#c084fc', '🎬', 1),
  (12, NULL, 'Savings', 'expense', '#2563eb', '💰', 1),
  (13, NULL, 'Cash', 'expense', '#9ca3af', '💵', 1);

-- ============================================================
-- 3. Accounts (FR-020)
-- ============================================================
INSERT OR IGNORE INTO accounts (id, user_id, name, type, opening_balance, is_active)
VALUES
  (1, 1, 'UPI', 'upi', 5000.00, 1),
  (2, 1, 'Bank Savings', 'bank', 50000.00, 1),
  (3, 1, 'Cash', 'cash', 2000.00, 1),
  (4, 1, 'Credit Card', 'card', -5000.00, 1);

-- ============================================================
-- 4. Sample transactions — 6 months (May 2026 to Oct 2026)
--    Amounts stored as cents (multiply INR by 100)
-- ============================================================
-- Monthly salary (income)
INSERT INTO transactions (user_id, account_id, category_id, type, amount, description, payment_method, txn_date)
VALUES
  (1, 2, 1, 'income', 8500000, 'Salary, May 2026', 'Bank', '2026-05-01'),
  (1, 2, 1, 'income', 8500000, 'Salary, June 2026', 'Bank', '2026-06-01'),
  (1, 2, 1, 'income', 8500000, 'Salary, July 2026', 'Bank', '2026-07-01'),
  (1, 2, 1, 'income', 8500000, 'Salary, August 2026', 'Bank', '2026-08-01'),
  (1, 2, 1, 'income', 8500000, 'Salary, September 2026', 'Bank', '2026-09-01'),
  (1, 2, 1, 'income', 8500000, 'Salary, October 2026', 'Bank', '2026-10-01');

-- Freelance income
INSERT INTO transactions (user_id, account_id, category_id, type, amount, description, payment_method, txn_date)
VALUES
  (1, 2, 2, 'income', 1200000, 'Freelance project', 'Bank', '2026-05-15'),
  (1, 2, 2, 'income', 800000, 'Freelance project', 'Bank', '2026-07-20'),
  (1, 2, 2, 'income', 1500000, 'Freelance project', 'Bank', '2026-09-10');

-- Interest income
INSERT INTO transactions (user_id, account_id, category_id, type, amount, description, payment_method, txn_date)
VALUES
  (1, 2, 3, 'income', 120000, 'Interest income', 'Bank', '2026-05-31'),
  (1, 2, 3, 'income', 130000, 'Interest income', 'Bank', '2026-06-30'),
  (1, 2, 3, 'income', 125000, 'Interest income', 'Bank', '2026-07-31'),
  (1, 2, 3, 'income', 135000, 'Interest income', 'Bank', '2026-08-31'),
  (1, 2, 3, 'income', 128000, 'Interest income', 'Bank', '2026-09-30'),
  (1, 2, 3, 'income', 132000, 'Interest income', 'Bank', '2026-10-31');

-- Expenses (Food, Rent, Transport, Shopping, Bills, Health, Subscriptions, Entertainment, Cash)
INSERT INTO transactions (user_id, account_id, category_id, type, amount, description, payment_method, txn_date)
VALUES
  -- May 2026
  (1, 1, 4, 'expense', 64000, 'Swiggy dinner', 'UPI', '2026-05-14'),
  (1, 2, 5, 'expense', 1200000, 'Room rent', 'Bank', '2026-05-05'),
  (1, 1, 6, 'expense', 50000, 'Metro card top-up', 'UPI', '2026-05-12'),
  (1, 4, 7, 'expense', 349900, 'Sony Headphones', 'Card', '2026-05-08'),
  (1, 2, 8, 'expense', 186000, 'Electricity bill', 'Bank', '2026-05-10'),
  (1, 1, 9, 'expense', 99900, 'Gym membership', 'UPI', '2026-05-03'),
  (1, 4, 10, 'expense', 64900, 'Netflix', 'Card', '2026-05-02'),
  (1, 1, 4, 'expense', 34000, 'Zomato lunch', 'UPI', '2026-05-01'),
  (1, 1, 13, 'expense', 500000, 'ATM withdrawal', 'Bank', '2026-05-31'),
  (1, 4, 6, 'expense', 120000, 'Petrol', 'Card', '2026-05-30'),
  (1, 4, 7, 'expense', 234000, 'Amazon order', 'Card', '2026-05-29'),
  (1, 1, 11, 'expense', 60000, 'Movie tickets', 'UPI', '2026-05-27'),
  -- June 2026
  (1, 1, 4, 'expense', 72000, 'Food court lunch', 'UPI', '2026-06-05'),
  (1, 2, 5, 'expense', 1200000, 'Room rent', 'Bank', '2026-06-05'),
  (1, 1, 6, 'expense', 45000, 'Bus pass', 'UPI', '2026-06-10'),
  (1, 2, 8, 'expense', 195000, 'Electricity bill', 'Bank', '2026-06-12'),
  (1, 1, 9, 'expense', 99900, 'Gym membership', 'UPI', '2026-06-03'),
  (1, 4, 10, 'expense', 64900, 'Netflix', 'Card', '2026-06-02'),
  (1, 4, 7, 'expense', 189900, 'Smartwatch', 'Card', '2026-06-18'),
  (1, 1, 11, 'expense', 55000, 'Movie tickets', 'UPI', '2026-06-25'),
  (1, 1, 13, 'expense', 300000, 'ATM withdrawal', 'Bank', '2026-06-30'),
  -- July 2026
  (1, 1, 4, 'expense', 68000, 'Dinner out', 'UPI', '2026-07-04'),
  (1, 2, 5, 'expense', 1200000, 'Room rent', 'Bank', '2026-07-05'),
  (1, 1, 6, 'expense', 52000, 'Metro top-up', 'UPI', '2026-07-09'),
  (1, 2, 8, 'expense', 172000, 'Electricity bill', 'Bank', '2026-07-10'),
  (1, 4, 10, 'expense', 64900, 'Netflix', 'Card', '2026-07-02'),
  (1, 4, 7, 'expense', 299900, 'Shoes', 'Card', '2026-07-22'),
  (1, 1, 9, 'expense', 120000, 'Dentist visit', 'UPI', '2026-07-15'),
  (1, 1, 11, 'expense', 45000, 'Streaming rental', 'UPI', '2026-07-28'),
  -- August 2026
  (1, 1, 4, 'expense', 85000, 'Weekend brunch', 'UPI', '2026-08-08'),
  (1, 2, 5, 'expense', 1200000, 'Room rent', 'Bank', '2026-08-05'),
  (1, 4, 6, 'expense', 150000, 'Petrol', 'Card', '2026-08-14'),
  (1, 2, 8, 'expense', 158000, 'Electricity bill', 'Bank', '2026-08-10'),
  (1, 4, 10, 'expense', 64900, 'Netflix', 'Card', '2026-08-02'),
  (1, 4, 7, 'expense', 450000, 'Gaming console', 'Card', '2026-08-25'),
  (1, 1, 9, 'expense', 30000, 'Medical checkup', 'UPI', '2026-08-18'),
  -- September 2026
  (1, 1, 4, 'expense', 92000, 'Office lunch', 'UPI', '2026-09-04'),
  (1, 2, 5, 'expense', 1200000, 'Room rent', 'Bank', '2026-09-05'),
  (1, 1, 6, 'expense', 48000, 'Bus pass', 'UPI', '2026-09-12'),
  (1, 2, 8, 'expense', 164000, 'Electricity bill', 'Bank', '2026-09-10'),
  (1, 4, 10, 'expense', 64900, 'Netflix', 'Card', '2026-09-02'),
  (1, 4, 7, 'expense', 120000, 'Clothes', 'Card', '2026-09-30'),
  (1, 1, 11, 'expense', 80000, 'Concert tickets', 'UPI', '2026-09-20'),
  -- October 2026
  (1, 1, 4, 'expense', 78000, 'Dinner with friends', 'UPI', '2026-10-06'),
  (1, 2, 5, 'expense', 1200000, 'Room rent', 'Bank', '2026-10-05'),
  (1, 1, 6, 'expense', 55000, 'Metro top-up', 'UPI', '2026-10-11'),
  (1, 2, 8, 'expense', 170000, 'Electricity bill', 'Bank', '2026-10-10'),
  (1, 4, 10, 'expense', 64900, 'Netflix', 'Card', '2026-10-02'),
  (1, 4, 7, 'expense', 310000, 'Headphones', 'Card', '2026-10-22'),
  (1, 1, 9, 'expense', 200000, 'Eye checkup', 'UPI', '2026-10-14'),
  (1, 1, 11, 'expense', 50000, 'Movie night', 'UPI', '2026-10-28'),
  (1, 1, 13, 'expense', 400000, 'ATM withdrawal', 'Bank', '2026-10-31');

-- ============================================================
-- 5. Budgets (FR-006, 007)
-- ============================================================
INSERT OR IGNORE INTO budgets (user_id, category_id, period, period_start, limit_amount, alert_threshold_pct)
VALUES
  (1, 4, 'monthly', '2026-10-01', 1500000, 80),   -- Food: ₹15,000
  (1, 5, 'monthly', '2026-10-01', 1200000, 80),   -- Rent: ₹12,000
  (1, 6, 'monthly', '2026-10-01', 600000, 80),    -- Transport: ₹6,000
  (1, 7, 'monthly', '2026-10-01', 500000, 80),    -- Shopping: ₹5,000
  (1, 8, 'monthly', '2026-10-01', 450000, 80),    -- Bills: ₹4,500;

-- ============================================================
-- 6. Savings goals (FR-008)
-- ============================================================
INSERT OR IGNORE INTO savings_goals (id, user_id, name, target_amount, saved_amount, target_date, status)
VALUES
  (1, 1, 'Emergency Fund', 6000000, 3720000, '2027-03-31', 'active'),
  (2, 1, 'Goa Trip', 3000000, 2400000, '2026-12-31', 'active'),
  (3, 1, 'New Laptop', 6000000, 2700000, '2027-01-31', 'active'),
  (4, 1, 'Course Fees', 2500000, 700000, '2027-02-28', 'active'),
  (5, 1, 'House Down Payment', 50000000, 765000, '2029-12-31', 'active'),
  (6, 1, 'Europe Trip', 20000000, 0, '2028-06-30', 'active');

-- ============================================================
-- 7. Subscriptions (FR-014)
-- ============================================================
INSERT OR IGNORE INTO subscriptions (id, user_id, name, amount, billing_cycle, next_due_date, category_id, account_id, status)
VALUES
  (1, 1, 'Netflix', 64900, 'monthly', '2026-11-02', 10, 4, 'active'),
  (2, 1, 'Gym Membership', 99900, 'monthly', '2026-11-03', 10, 1, 'active');

-- ============================================================
-- 8. Loans (FR-021) — EMI calculated per Section 12.4
--    Principal ₹5,00,000, 8.5% annual, 24 months → EMI ≈ ₹22,657
-- ============================================================
INSERT OR IGNORE INTO loans (id, user_id, lender, principal, interest_rate, tenure_months, emi_amount, start_date, next_due_date, outstanding, status)
VALUES
  (1, 1, 'HDFC Bank', 50000000, 8.50, 24, 2265700, '2026-01-15', '2026-11-15', 42000000, 'active');

-- ============================================================
-- 9. Loan payments (sample)
-- ============================================================
INSERT OR IGNORE INTO loan_payments (id, loan_id, amount, principal_part, interest_part, paid_on)
VALUES
  (1, 1, 2265700, 1825000, 440700, '2026-02-15'),
  (2, 1, 2265700, 1831875, 433825, '2026-03-15'),
  (3, 1, 2265700, 1838781, 426919, '2026-04-15');
