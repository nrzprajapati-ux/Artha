'use strict';

/**
 * Artha Personal Finance Tracker — Loan & EMI Service
 * Business rules for loans (FR-021).
 *
 * EMI formula (Section 12.4):
 *   r = annual_rate / 12 / 100
 *   n = tenure in months
 *   P = principal
 *   EMI = P * r * (1 + r)^n / ((1 + r)^n - 1)   (if r = 0 then EMI = P / n)
 *   Each month: interest = outstanding * r; principal = EMI - interest; outstanding -= principal
 */

const { run, get, all, transaction } = require('../db/connection');
const {
  requireString,
  requireAmount,
  requireId,
  optionalString,
  requireDate,
  ValidationError,
} = require('../utils/validation');

/**
 * Calculate EMI for a loan.
 * @param {number} principalCents - principal in cents
 * @param {number} annualRate - annual interest rate (%)
 * @param {number} tenureMonths - tenure in months
 * @returns {{emi: number, totalInterest: number, totalPayable: number}}
 */
function calculateEMI(principalCents, annualRate, tenureMonths) {
  const P = principalCents;
  const r = annualRate / 12 / 100; // monthly rate
  const n = tenureMonths;

  let emi;
  if (r === 0) {
    emi = P / n;
  } else {
    const pow = Math.pow(1 + r, n);
    emi = (P * r * pow) / (pow - 1);
  }

  const emiRounded = Math.round(emi);
  const totalPayable = emiRounded * n;
  const totalInterest = totalPayable - P;

  return { emi: emiRounded, totalInterest, totalPayable };
}

/**
 * Generate an amortization schedule for a loan.
 * @param {object} loan { principal, interest_rate, tenure_months, emi_amount, start_date }
 * @returns {Array} monthly payment schedule
 */
function generateAmortizationSchedule(loan) {
  const P = loan.principal;
  const r = loan.interest_rate / 12 / 100;
  const n = loan.tenure_months;
  const emi = loan.emi_amount;

  const schedule = [];
  let outstanding = P;
  for (let month = 0; month < n; month++) {
    if (outstanding <= 0) break;
    const interestPart = Math.round(outstanding * r);
    const principalPart = Math.round(emi - interestPart);
    const actualPrincipal = Math.min(principalPart, outstanding);
    const actualPayment = actualPrincipal + interestPart;
    outstanding = Math.max(0, outstanding - actualPrincipal);

    const dueDate = calculateNextDueDate(loan.start_date, month + 1);
    schedule.push({
      month: month + 1,
      due_date: dueDate,
      payment: actualPayment,
      principal_part: actualPrincipal,
      interest_part: interestPart,
      outstanding_after: outstanding,
    });
  }

  return schedule;
}

/**
 * List loans for a user with amortization summary.
 * @param {object} user { id, role }
 * @returns {Array}
 */
function listLoans(user) {
  let sql = `
    SELECT id, user_id, lender, principal, interest_rate, tenure_months, emi_amount,
           start_date, next_due_date, outstanding, status, created_at, updated_at
    FROM loans
    WHERE 1=1
  `;
  const params = [];
  if (user.role !== 'admin') {
    sql += ' AND user_id = ?';
    params.push(user.id);
  }
  sql += ' ORDER BY start_date DESC';

  const rows = all(sql, params);
  return rows.map((l) => formatLoan(l));
}

/**
 * Get a single loan with amortization schedule and payment history.
 * @param {number} id
 * @param {object} user
 * @returns {object}
 */
function getLoan(id, user) {
  let sql = `
    SELECT id, user_id, lender, principal, interest_rate, tenure_months, emi_amount,
           start_date, next_due_date, outstanding, status, created_at, updated_at
    FROM loans
    WHERE id = ?
  `;
  const params = [id];
  if (user.role !== 'admin') {
    sql += ' AND user_id = ?';
    params.push(user.id);
  }
  const row = get(sql, params);
  if (!row) {
    throw new ValidationError('Loan not found', 'id');
  }

  const loan = formatLoan(row);
  loan.schedule = generateAmortizationSchedule({
    principal: loan.principal,
    interest_rate: loan.interest_rate,
    tenure_months: loan.tenure_months,
    emi_amount: loan.emi_amount,
    start_date: loan.start_date,
  });
  loan.payments = listLoanPayments(id, user);
  return loan;
}

/**
 * Create a loan (calculates EMI automatically).
 * @param {object} user
 * @param {object} input { lender, principal, interest_rate, tenure_months, start_date }
 * @returns {Promise<object>}
 */
async function createLoan(user, input) {
  const lender = requireString(input.lender, 'lender', 150);
  const principal = requireAmount(input.principal, 'principal');
  const interestRate = parseFloat(input.interest_rate);
  if (!Number.isFinite(interestRate) || interestRate < 0) {
    throw new ValidationError('Interest rate must be a non-negative number', 'interest_rate');
  }
  const tenureMonths = parseInt(input.tenure_months, 10);
  if (!Number.isInteger(tenureMonths) || tenureMonths <= 0 || tenureMonths > 600) {
    throw new ValidationError('Tenure must be between 1 and 600 months', 'tenure_months');
  }
  const startDate = requireDate(input.start_date, 'start_date');

  const { emi, totalInterest, totalPayable } = calculateEMI(principal, interestRate, tenureMonths);

  const result = run(
    `INSERT INTO loans (user_id, lender, principal, interest_rate, tenure_months, emi_amount,
                        start_date, next_due_date, outstanding, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [user.id, lender, principal, interestRate, tenureMonths, emi, startDate,
     calculateNextDueDate(startDate, 1), principal]
  );

  return getLoan(result.lastInsertRowid, user);
}

/**
 * Update a loan (with ownership check).
 * @param {number} id
 * @param {object} user
 * @param {object} input
 * @returns {Promise<object>}
 */
async function updateLoan(id, user, input) {
  getLoan(id, user); // throws if not found / not owned

  const fields = [];
  const params = [];

  if (input.lender !== undefined) {
    fields.push('lender = ?');
    params.push(requireString(input.lender, 'lender', 150));
  }
  if (input.interest_rate !== undefined) {
    const rate = parseFloat(input.interest_rate);
    if (!Number.isFinite(rate) || rate < 0) {
      throw new ValidationError('Interest rate must be a non-negative number', 'interest_rate');
    }
    fields.push('interest_rate = ?');
    params.push(rate);
  }
  if (input.tenure_months !== undefined) {
    const tenure = parseInt(input.tenure_months, 10);
    if (!Number.isInteger(tenure) || tenure <= 0 || tenure > 600) {
      throw new ValidationError('Tenure must be between 1 and 600 months', 'tenure_months');
    }
    fields.push('tenure_months = ?');
    params.push(tenure);
  }
  if (input.status !== undefined) {
    if (!['active', 'closed', 'defaulted'].includes(input.status)) {
      throw new ValidationError("Status must be 'active', 'closed', or 'defaulted'", 'status');
    }
    fields.push('status = ?');
    params.push(input.status);
  }

  // Recalculate EMI if principal, rate, or tenure changed
  if (input.principal !== undefined || input.interest_rate !== undefined || input.tenure_months !== undefined) {
    const current = get('SELECT principal, interest_rate, tenure_months FROM loans WHERE id = ?', [id]);
    const P = input.principal !== undefined ? requireAmount(input.principal, 'principal') : current.principal;
    const rate = input.interest_rate !== undefined ? parseFloat(input.interest_rate) : current.interest_rate;
    const n = input.tenure_months !== undefined ? parseInt(input.tenure_months, 10) : current.tenure_months;
    const { emi } = calculateEMI(P, rate, n);
    fields.push('emi_amount = ?');
    params.push(emi);
    if (input.principal !== undefined) {
      fields.push('principal = ?');
      params.push(P);
    }
  }

  if (fields.length === 0) {
    return getLoan(id, user);
  }

  params.push(id);
  run(`UPDATE loans SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params);

  return getLoan(id, user);
}

/**
 * Record a loan payment (EMI) and create a linked transaction.
 * @param {number} loanId
 * @param {object} user
 * @param {object} input { amount, paid_on?, account_id? }
 * @returns {Promise<object>} updated loan
 */
async function payLoan(loanId, user, input) {
  const loan = getLoan(loanId, user); // throws if not found / not owned
  if (loan.status === 'closed') {
    throw new ValidationError('This loan is already closed', 'id');
  }

  const amount = requireAmount(input.amount, 'amount');
  const paidOn = input.paid_on ? requireDate(input.paid_on, 'paid_on') : new Date().toISOString().slice(0, 10);
  const accountId = requireId(input.account_id, 'account_id');

  // Calculate interest and principal parts for this payment
  const r = loan.interest_rate / 12 / 100;
  const interestDue = Math.round(loan.outstanding * r);
  const maximumDue = loan.outstanding + interestDue;
  if (amount > maximumDue) {
    throw new ValidationError('Payment cannot exceed the remaining balance and accrued interest', 'amount');
  }
  const interestPart = Math.min(amount, interestDue);
  const principalPart = amount - interestPart;
  const actualPrincipal = Math.min(principalPart, loan.outstanding);
  const actualPayment = actualPrincipal + interestPart;
  const newOutstanding = Math.max(0, loan.outstanding - actualPrincipal);

  const account = get(
    'SELECT id, user_id, is_active FROM accounts WHERE id = ?',
    [accountId]
  );
  if (!account || account.user_id !== user.id || !account.is_active) {
    throw new ValidationError('Account not found or inactive', 'account_id');
  }

  let result;
  transaction(() => {
    result = run(
      `INSERT INTO loan_payments (loan_id, amount, principal_part, interest_part, paid_on)
       VALUES (?, ?, ?, ?, ?)`,
      [loanId, actualPayment, actualPrincipal, interestPart, paidOn]
    );

    const paymentId = result.lastInsertRowid;

    // Create a linked expense transaction for the EMI
    const txnResult = run(
      `INSERT INTO transactions (user_id, account_id, category_id, type, amount, description, payment_method, txn_date)
       VALUES (?, ?, NULL, 'expense', ?, ?, 'Bank', ?)`,
      [user.id, accountId, actualPayment, `EMI payment - ${loan.lender}`, paidOn]
    );
    run('UPDATE loan_payments SET transaction_id = ? WHERE id = ?', [txnResult.lastInsertRowid, paymentId]);

    // Update loan outstanding and status
    const status = newOutstanding <= 0 ? 'closed' : 'active';
    const nextDue = newOutstanding <= 0 ? null : calculateNextDueDate(paidOn, 1);
    run(
      `UPDATE loans SET outstanding = ?, next_due_date = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newOutstanding, nextDue, status, loanId]
    );
  });

  return getLoan(loanId, user);
}

/**
 * Delete (deactivate) a loan.
 * @param {number} id
 * @param {object} user
 * @returns {Promise<void>}
 */
async function deleteLoan(id, user) {
  getLoan(id, user); // throws if not found / not owned
  run('UPDATE loans SET status = \'defaulted\', updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
}

/**
 * List payments for a loan.
 * @param {number} loanId
 * @param {object} user
 * @returns {Array}
 */
function listLoanPayments(loanId, user) {
  const loan = get('SELECT id, user_id FROM loans WHERE id = ?', [loanId]);
  if (!loan) {
    throw new ValidationError('Loan not found', 'id');
  }
  if (user.role !== 'admin' && loan.user_id !== user.id) {
    throw new ValidationError('Loan not found', 'id');
  }

  const rows = all(
    `SELECT id, loan_id, transaction_id, amount, principal_part, interest_part, paid_on
     FROM loan_payments
     WHERE loan_id = ?
     ORDER BY paid_on DESC`,
    [loanId]
  );
  return rows.map((p) => ({
    id: p.id,
    loan_id: p.loan_id,
    transaction_id: p.transaction_id,
    amount: p.amount,
    amount_inr: (p.amount / 100).toFixed(2),
    principal_part: p.principal_part,
    interest_part: p.interest_part,
    paid_on: p.paid_on,
  }));
}

/**
 * Calculate the next due date (1 month after a given date).
 * @param {string} dateStr YYYY-MM-DD
 * @param {number} monthsToAdd
 * @returns {string} YYYY-MM-DD
 */
function calculateNextDueDate(dateStr, monthsToAdd) {
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const targetMonth = start.getUTCMonth() + monthsToAdd;
  const targetYear = start.getUTCFullYear() + Math.floor(targetMonth / 12);
  const month = targetMonth % 12;
  const lastDay = new Date(Date.UTC(targetYear, month + 1, 0)).getUTCDate();
  const day = Math.min(start.getUTCDate(), lastDay);
  return new Date(Date.UTC(targetYear, month, day)).toISOString().slice(0, 10);
}

/**
 * Format a loan row with derived fields.
 * @param {object} row
 * @returns {object}
 */
function formatLoan(row) {
  const totalPayable = row.emi_amount * row.tenure_months;
  const totalInterest = totalPayable - row.principal;
  const paid = row.principal - row.outstanding;
  const progress = row.principal > 0 ? (paid / row.principal) * 100 : 0;

  return {
    id: row.id,
    user_id: row.user_id,
    lender: row.lender,
    principal: row.principal,
    principal_inr: (row.principal / 100).toFixed(2),
    interest_rate: row.interest_rate,
    tenure_months: row.tenure_months,
    emi_amount: row.emi_amount,
    emi_amount_inr: (row.emi_amount / 100).toFixed(2),
    start_date: row.start_date,
    next_due_date: row.next_due_date,
    outstanding: row.outstanding,
    outstanding_inr: (row.outstanding / 100).toFixed(2),
    total_payable: totalPayable,
    total_interest: totalInterest,
    paid_amount: paid,
    paid_amount_inr: (paid / 100).toFixed(2),
    progress: Math.round(progress * 100) / 100,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

module.exports = {
  calculateEMI,
  generateAmortizationSchedule,
  listLoans,
  getLoan,
  createLoan,
  updateLoan,
  payLoan,
  deleteLoan,
  listLoanPayments,
  formatLoan,
};
