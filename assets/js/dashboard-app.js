(function () {
  'use strict';

  const api = window.ArthaAPI;
  const state = {
    user: null,
    accounts: [],
    categories: [],
    currentPage: 1,
    currentTransactions: [],
  };
  const $ = (selector, root = document) => root.querySelector(selector);
  const escapeHtml = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
  const formatMoney = (cents) => new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format((Number(cents) || 0) / 100);
  const today = () => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  const monthStart = () => `${today().slice(0, 7)}-01`;

  function panel(key, html) {
    const target = $(`[data-page-content="${key}"]`);
    if (target) target.innerHTML = html;
  }

  function renderTable(headers, rows, emptyMessage) {
    if (!rows.length) return `<p class="live-empty">${escapeHtml(emptyMessage)}</p>`;
    return `<div class="live-table-wrap"><table class="live-table"><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  function statusText(message, type) {
    return `<p class="live-status ${type || ''}" role="status" aria-live="polite">${escapeHtml(message)}</p>`;
  }

  function categoryOptions(type) {
    return state.categories
      .filter((category) => category.type === type && category.is_active)
      .map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`)
      .join('');
  }

  function accountOptions() {
    return state.accounts
      .filter((account) => account.is_active)
      .map((account) => `<option value="${account.id}">${escapeHtml(account.name)} (${formatMoney(account.balance)})</option>`)
      .join('');
  }

  async function sendForm(form, operation) {
    const status = $('[data-form-status]', form);
    const button = $('button[type="submit"]', form);
    if (button) button.disabled = true;
    if (status) status.textContent = '';
    try {
      const values = Object.fromEntries(new FormData(form).entries());
      const result = await operation(values);
      if (!result.ok) {
        if (status) status.textContent = result.error || 'The request could not be completed.';
        return false;
      }
      form.reset();
      if (status) status.textContent = result.data && result.data.message
        ? result.data.message
        : 'Saved successfully.';
      return true;
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function loadDashboard() {
    const now = new Date();
    const monthStartDate = `${today().slice(0, 7)}-01`;
    const rangeEnd = today();
    const months = [];
    for (let offset = 5; offset >= 0; offset -= 1) {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const year = monthDate.getFullYear();
      const monthNumber = String(monthDate.getMonth() + 1).padStart(2, '0');
      const month = `${year}-${monthNumber}`;
      const lastDay = new Date(year, monthDate.getMonth() + 1, 0).getDate();
      months.push({
        month,
        label: monthDate.toLocaleString('en-IN', { month: 'short' }).toUpperCase(),
        from: `${month}-01`,
        to: `${month}-${String(lastDay).padStart(2, '0')}`,
      });
    }
    const [summary, monthlySummary, accounts, goals, transactions, insights, report, budgets, monthlyHistory] = await Promise.all([
      api.summary(),
      api.summary({ from: monthStartDate, to: rangeEnd }),
      api.listAccounts(),
      api.listGoals(),
      api.listTransactions({ per_page: 6 }),
      api.healthScore(),
      api.reportSummary(monthStartDate, rangeEnd),
      api.listBudgets({ period: 'monthly', from: monthStartDate, to: monthStartDate }),
      Promise.all(months.map((month) => api.summary({ from: month.from, to: month.to }))),
    ]);

    if (summary.ok) {
      const totals = summary.data.data;
      const accountTotal = accounts.ok
        ? accounts.data.data.accounts.reduce((sum, account) => sum + account.balance, 0)
        : totals.balance;
      const balance = $('#balance-title');
      if (balance) balance.textContent = formatMoney(accountTotal);
      const accountCaption = $('#account-balance-caption');
      if (accountCaption && accounts.ok) {
        const count = accounts.data.data.accounts.filter((account) => account.is_active).length;
        accountCaption.innerHTML = `Across ${count} active account${count === 1 ? '' : 's'} <span aria-hidden="true">·</span> Updated just now`;
      }
    }

    if (monthlySummary.ok) {
      const totals = monthlySummary.data.data;
      const values = {
        '#k1': formatMoney(totals.income),
        '#k2': formatMoney(totals.expense),
        '#k3': formatMoney(totals.income - totals.expense),
      };
      Object.entries(values).forEach(([selector, value]) => {
        const element = $(selector);
        if (element) element.textContent = value;
      });
      const savingsRate = $('#savings-rate-label');
      if (savingsRate) {
        const rate = totals.income > 0 ? Math.round((totals.income - totals.expense) / totals.income * 100) : 0;
        savingsRate.textContent = `${rate}% savings rate`;
      }
      const monthLabel = $('.cashflow-chart-head span:last-child');
      if (monthLabel) monthLabel.textContent = 'LAST 6 MONTHS';
    }

    if (insights.ok) {
      const result = insights.data.data;
      const score = $('#health-score');
      const band = $('#health-zone .health-status');
      if (score) score.textContent = String(result.score);
      if (band) band.textContent = result.band;
    }

    if (goals.ok) {
      const rows = goals.data.data.goals;
      const container = $('#dashboard-goals');
      if (container) {
        container.innerHTML = rows.slice(0, 4).map((goal) => {
          const progress = Math.min(100, Math.round((goal.saved_amount / goal.target_amount) * 100));
          return `<button type="button" class="dashboard-goal-row" data-navigate="goals" aria-label="Open ${escapeHtml(goal.name)} savings goal">
            <span class="dashboard-goal-icon" aria-hidden="true">✦</span>
            <span class="dashboard-goal-copy">
              <span class="dashboard-goal-heading"><strong>${escapeHtml(goal.name)}</strong><span>${progress}%</span></span>
              <span class="dashboard-goal-amount"><span>${formatMoney(goal.saved_amount)} saved</span><span>${formatMoney(goal.target_amount)}</span></span>
              <span class="dashboard-goal-track" aria-hidden="true"><span style="--goal-progress:${progress}%;--goal-color:#20d39a"></span></span>
            </span>
          </button>`;
        }).join('') || '<p class="live-empty">Create a savings goal to see your progress here.</p>';
      }
    }

    if (transactions.ok) {
      const body = $('#txn-all-body');
      if (body) {
        body.innerHTML = transactions.data.data.transactions.map((transaction) => {
          const sign = transaction.type === 'income' ? '+' : transaction.type === 'expense' ? '−' : '';
          return `<tr>
            <td>${escapeHtml(transaction.txn_date)}</td>
            <td>${escapeHtml(transaction.description || 'Untitled')}</td>
            <td><span class="cat-badge">${escapeHtml(transaction.category_name || '—')}</span></td>
            <td>${escapeHtml(transaction.account_name || '—')}</td>
            <td class="amt ${transaction.type === 'income' ? 'txn-pos' : transaction.type === 'expense' ? 'txn-neg' : ''}">${sign}${formatMoney(transaction.amount)}</td>
          </tr>`;
        }).join('') || '<tr><td colspan="5">No transactions yet.</td></tr>';
      }
    }

    const incomeMax = Math.max(1, ...monthlyHistory.filter((item) => item.ok).map((item) => item.data.data.income));
    const expenseMax = Math.max(1, ...monthlyHistory.filter((item) => item.ok).map((item) => item.data.data.expense));
    const bars = $('.cashflow-bars');
    if (bars) {
      const accessibleChartLabel = months.map((month, index) => {
        const item = monthlyHistory[index];
        return item.ok ? `${month.label}: income ${formatMoney(item.data.data.income)}, expenses ${formatMoney(item.data.data.expense)}` : `${month.label}: data unavailable`;
      }).join('. ');
      bars.setAttribute('aria-label', accessibleChartLabel);
      const chart = $('.cashflow-chart');
      if (chart) chart.setAttribute('aria-label', accessibleChartLabel);
      bars.innerHTML = months.map((month, index) => {
        const item = monthlyHistory[index];
        const income = item.ok ? item.data.data.income : 0;
        const expense = item.ok ? item.data.data.expense : 0;
        const incomeHeight = Math.max(2, Math.round(income / incomeMax * 100));
        const expenseHeight = Math.max(2, Math.round(expense / expenseMax * 100));
        return `<div class="cashflow-month ${index === months.length - 1 ? 'current' : ''}"><i style="--income-height:${incomeHeight}%;--expense-height:${expenseHeight}%"></i><span>${month.label}</span></div>`;
      }).join('');
    }

    if (report.ok) {
      const summaryData = report.data.data;
      const categories = summaryData.by_category.filter((item) => item.expense > 0).sort((a, b) => b.expense - a.expense);
      const totalExpense = summaryData.total_expense;
      const categoryList = $('#category-list');
      const categorySummary = $('#panel-spending .panel-summary strong');
      if (categorySummary) categorySummary.innerHTML = `${formatMoney(totalExpense)} <small>total expenses</small>`;
      if (categoryList) {
        const maximum = Math.max(1, ...categories.map((item) => item.expense));
        categoryList.innerHTML = categories.slice(0, 5).map((item, index) => {
          const percent = Math.max(3, Math.round(item.expense / maximum * 100));
          const color = ['#20d39a', '#d7b76b', '#68a9ff', '#f87171', '#ad8cff'][index % 5];
          return `<div class="category-row"><span class="category-label"><i class="category-dot" style="--category-color:${color}"></i>${escapeHtml(item.name)}</span><span class="category-track"><span style="--bar-width:${percent}%;--category-color:${color}"></span></span><span class="category-amount">${formatMoney(item.expense)}</span></div>`;
        }).join('') || '<p class="live-empty">No expenses recorded this month.</p>';
      }
    }

    if (budgets.ok) {
      const rows = budgets.data.data.budgets;
      const budgetList = $('#budget-list');
      const budgetSummary = $('#panel-budgets .panel-summary strong');
      if (budgetSummary) budgetSummary.innerHTML = `${rows.length} <small>categories tracked</small>`;
      if (budgetList) {
        budgetList.innerHTML = rows.slice(0, 5).map((budget) => {
          const progress = Math.min(100, Math.round(budget.percentage));
          const color = budget.alert_level === 'exceeded' ? '#f87171' : budget.alert_level === 'approaching' ? '#d7b76b' : '#20d39a';
          return `<div class="budget-row-v2 ${budget.alert_level === 'exceeded' ? 'over-budget' : ''}"><span class="budget-label">${escapeHtml(budget.category_name)}</span><span class="budget-track"><span style="--bar-width:${progress}%;--category-color:${color}"></span></span><span class="budget-amount">${formatMoney(budget.spent_amount)} / ${formatMoney(budget.limit_amount)}</span></div>`;
        }).join('') || '<p class="live-empty">No monthly budgets yet.</p>';
      }
    }
  }

  async function loadTransactions(append) {
    const section = $('#page-transactions');
    const search = $('input[type="text"]', section);
    const categorySelect = $('#transaction-filter-category');
    const params = {
      page: append ? state.currentPage + 1 : 1,
      per_page: 20,
    };
    if (search && search.value.trim()) params.search = search.value.trim();
    if (categorySelect && categorySelect.value) params.category = categorySelect.value;
    const result = await api.listTransactions(params);
    if (!result.ok) {
      const body = $('#txn-all-body');
      if (body) body.innerHTML = `<tr><td colspan="5">${escapeHtml(result.error || 'Could not load transactions.')}</td></tr>`;
      return;
    }
    const data = result.data.data;
    state.currentPage = data.page;
    state.currentTransactions = append
      ? state.currentTransactions.concat(data.transactions)
      : data.transactions;
    const body = $('#txn-all-body');
    if (body) {
      body.innerHTML = state.currentTransactions.map((transaction) => {
        const sign = transaction.type === 'income' ? '+' : transaction.type === 'expense' ? '−' : '⇄ ';
        return `<tr>
          <td>${escapeHtml(transaction.txn_date)}</td>
          <td>${escapeHtml(transaction.description || 'Untitled')}</td>
          <td><span class="cat-badge">${escapeHtml(transaction.category_name || '—')}</span></td>
          <td>${escapeHtml(transaction.account_name || '—')}</td>
          <td class="amt ${transaction.type === 'income' ? 'txn-pos' : transaction.type === 'expense' ? 'txn-neg' : ''}">${sign}${formatMoney(transaction.amount)}</td>
        </tr>`;
      }).join('') || '<tr><td colspan="5">No transactions found.</td></tr>';
    }
    const count = $('#transaction-count');
    if (count) count.textContent = `${state.currentTransactions.length} of ${data.total} transactions`;
    const more = $('#transactions-more');
    if (more) more.hidden = state.currentTransactions.length >= data.total;
  }

  async function loadAccounts() {
    const result = await api.listAccounts();
    if (!result.ok) return panel('accounts', statusText(result.error, 'error'));
    state.accounts = result.data.data.accounts;
    panel('accounts', `<div class="integration-heading"><h2>Accounts and wallets</h2><p>Opening balances and transactions determine each account balance.</p></div>
      <form class="live-form" data-form="account">
        <label>Account name<input name="name" maxlength="100" required></label>
        <label>Type<select name="type" required><option value="cash">Cash</option><option value="bank">Bank</option><option value="upi">UPI</option><option value="card">Card</option><option value="wallet">Wallet</option></select></label>
        <label>Opening balance (INR)<input name="opening_balance" type="number" step="0.01" value="0" required></label>
        <button class="btn btn-primary" type="submit">Add account</button><span data-form-status role="status"></span>
      </form>
      ${renderTable(['Account', 'Type', 'Balance', ''], state.accounts.map((account) => `<tr><td>${escapeHtml(account.name)}</td><td>${escapeHtml(account.type)}</td><td>${formatMoney(account.balance)}</td>      <td><button class="btn btn-ghost" data-action="delete-account" data-id="${account.id}">Deactivate</button></td></tr>`), 'No accounts yet.')}`);
    updateTransactionOptions();
  }

  async function loadCategories() {
    const result = await api.listCategories();
    if (!result.ok) return panel('categories', statusText(result.error, 'error'));
    state.categories = result.data.data.categories;
    panel('categories', `<div class="integration-heading"><h2>Categories</h2><p>Default categories are preserved; you can add or archive your own.</p></div>
      <form class="live-form" data-form="category">
        <label>Name<input name="name" maxlength="100" required></label>
        <label>Type<select name="type"><option value="expense">Expense</option><option value="income">Income</option></select></label>
        <label>Colour<input name="colour" type="color" value="#20d39a"></label>
        <label>Icon<input name="icon" maxlength="50" placeholder="Optional"></label>
        <button class="btn btn-primary" type="submit">Add category</button><span data-form-status role="status"></span>
      </form>
      ${renderTable(['Category', 'Type', 'Source', ''], state.categories.map((category) => `<tr><td>${escapeHtml(category.name)}</td><td>${escapeHtml(category.type)}</td><td>${category.is_default ? 'Default' : 'Custom'}</td><td>${category.is_default ? '' : `<button class="btn btn-ghost" data-action="delete-category" data-id="${category.id}">Archive</button>`}</td></tr>`), 'No categories found.')}`);
    updateTransactionOptions();
  }

  function updateTransactionOptions() {
    const accountSelect = $('#m-acc');
    const destinationSelect = $('#m-to-acc');
    if (accountSelect) accountSelect.innerHTML = `<option value="">Choose account</option>${accountOptions()}`;
    if (destinationSelect) destinationSelect.innerHTML = `<option value="">Choose destination account</option>${accountOptions()}`;
    updateCategoryOptions();
    const categoryFilter = $('#transaction-filter-category');
    if (categoryFilter) {
      categoryFilter.innerHTML = `<option value="">All categories</option>${state.categories.map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join('')}`;
    }
  }

  function updateCategoryOptions() {
    const selected = $('.modal-tab.active');
    const type = selected ? selected.dataset.t : 'expense';
    const select = $('#m-cat');
    const label = $('label[for="m-cat"]');
    const isTransfer = type === 'transfer';
    if (label) label.hidden = isTransfer;
    if (select) {
      select.hidden = isTransfer;
      select.required = !isTransfer;
      select.innerHTML = `<option value="">Choose category</option>${categoryOptions(type)}`;
    }
    const destination = $('#transfer-destination-wrap');
    if (destination) destination.hidden = !isTransfer;
    const destinationSelect = $('#m-to-acc');
    if (destinationSelect) destinationSelect.required = isTransfer;
  }

  async function loadBudgets() {
    const result = await api.listBudgets();
    if (!result.ok) return panel('budgets', statusText(result.error, 'error'));
    const budgets = result.data.data.budgets;
    panel('budgets', `<div class="integration-heading"><h2>Budgets</h2><p>Track spending by category and period.</p></div>
      <form class="live-form" data-form="budget">
        <label>Expense category<select name="category_id" required>${categoryOptions('expense')}</select></label>
        <label>Period<select name="period"><option value="monthly">Monthly</option><option value="weekly">Weekly</option><option value="yearly">Yearly</option></select></label>
        <label>Starts on<input name="period_start" type="date" value="${monthStart()}" required></label>
        <label>Limit (INR)<input name="limit_amount" type="number" step="0.01" min="0.01" required></label>
        <label>Alert at (%)<input name="alert_threshold_pct" type="number" min="1" max="100" value="80" required></label>
        <button class="btn btn-primary" type="submit">Save budget</button><span data-form-status role="status"></span>
      </form>
      ${renderTable(['Category', 'Period', 'Spent / limit', 'Progress', ''], budgets.map((budget) => `<tr><td>${escapeHtml(budget.category_name)}</td><td>${escapeHtml(budget.period)} · ${escapeHtml(budget.period_start)}</td><td>${formatMoney(budget.spent_amount)} / ${formatMoney(budget.limit_amount)}</td><td>${Math.round(budget.percentage)}% (${escapeHtml(budget.alert_level)})</td><td><button class="btn btn-ghost" data-action="delete-budget" data-id="${budget.id}">Delete</button></td></tr>`), 'No budgets yet.')}`);
  }

  async function loadGoals() {
    const result = await api.listGoals();
    if (!result.ok) return;
    const goals = result.data.data.goals;
    let form = $('#goal-create-form');
    if (!form) {
      const heading = $('#page-goals .goals-section-heading');
      if (heading) {
        heading.insertAdjacentHTML('afterend', `<form class="live-form" id="goal-create-form" data-form="goal">
          <label>Goal name<input name="name" maxlength="150" required></label>
          <label>Target (INR)<input name="target_amount" type="number" step="0.01" min="0.01" required></label>
          <label>Already saved (INR)<input name="saved_amount" type="number" step="0.01" min="0" value="0"></label>
          <label>Target date<input name="target_date" type="date"></label>
          <button class="btn btn-primary" type="submit">Create goal</button><span data-form-status role="status"></span>
        </form>`);
      }
    }
    const cards = $('#goal-cards');
    if (cards) {
      cards.innerHTML = goals.map((goal) => {
        const progress = Math.min(100, Math.round((goal.saved_amount / goal.target_amount) * 100));
        return `<article class="glass-card goal-card">
          <h3>${escapeHtml(goal.name)}</h3><p>${formatMoney(goal.saved_amount)} saved of ${formatMoney(goal.target_amount)}</p>
          <div class="goal-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}" style="--goal-progress:${progress}%"><span></span></div>
          <p>${progress}% · Target ${escapeHtml(goal.target_date || 'not set')}</p>
          <div class="live-actions"><button class="btn btn-primary" data-action="contribute-goal" data-id="${goal.id}">Add contribution</button><button class="btn btn-ghost" data-action="delete-goal" data-id="${goal.id}">Archive</button></div>
        </article>`;
      }).join('') || '<p class="live-empty">No goals yet. Create your first savings goal above.</p>';
    }
    const activeGoals = goals.filter((goal) => goal.status === 'active');
    const saved = activeGoals.reduce((sum, goal) => sum + goal.saved_amount, 0);
    const target = activeGoals.reduce((sum, goal) => sum + goal.target_amount, 0);
    const activeCount = $('#goal-active-count');
    if (activeCount) activeCount.textContent = String(goals.length);
    const savedLabel = $('#goal-saved-total');
    if (savedLabel) savedLabel.textContent = formatMoney(saved);
    const targetLabel = $('#goal-target-total');
    if (targetLabel) targetLabel.textContent = formatMoney(target);
    const overall = target ? Math.min(100, Math.round(saved / target * 100)) : 0;
    const progressTrack = $('#goal-overall-progress');
    if (progressTrack) {
      progressTrack.setAttribute('aria-valuenow', String(overall));
      progressTrack.style.setProperty('--goal-progress', `${overall}%`);
    }
    const progressNumber = $('#goal-progress-number');
    if (progressNumber) progressNumber.textContent = `${overall}%`;
    const remaining = $('#goal-remaining');
    if (remaining) remaining.textContent = `${formatMoney(Math.max(0, target - saved))} to go`;
    const progressLabel = $('#goal-progress-label');
    if (progressLabel) progressLabel.textContent = `${overall}% of your combined active target`;
    const monthlyRequired = activeGoals.reduce((sum, goal) => {
      if (!goal.target_date) return sum;
      const months = Math.max(1, (new Date(`${goal.target_date}T00:00:00`).getFullYear() - new Date().getFullYear()) * 12
        + new Date(`${goal.target_date}T00:00:00`).getMonth() - new Date().getMonth());
      return sum + Math.ceil(Math.max(0, goal.target_amount - goal.saved_amount) / months);
    }, 0);
    const monthlyLabel = $('#goal-monthly-total');
    if (monthlyLabel) monthlyLabel.textContent = formatMoney(monthlyRequired);
    const onTrack = $('#goal-on-track-count');
    if (onTrack) onTrack.textContent = String(activeGoals.filter((goal) => !goal.target_date || goal.target_date >= today()).length);
    const status = $('#page-goals .goal-status');
    if (status) status.textContent = `${activeGoals.length} active goal${activeGoals.length === 1 ? '' : 's'}`;
  }

  async function loadLoans() {
    const result = await api.listLoans();
    if (!result.ok) return panel('loans', statusText(result.error, 'error'));
    const loans = result.data.data.loans;
    panel('loans', `<div class="integration-heading"><h2>Loans and EMI</h2><p>EMI values are calculated from principal, annual interest, and tenure.</p></div>
      <form class="live-form" data-form="loan">
        <label>Lender<input name="lender" maxlength="150" required></label>
        <label>Principal (INR)<input name="principal" type="number" min="0.01" step="0.01" required></label>
        <label>Annual rate (%)<input name="interest_rate" type="number" min="0" step="0.01" required></label>
        <label>Tenure (months)<input name="tenure_months" type="number" min="1" max="600" required></label>
        <label>Start date<input name="start_date" type="date" value="${today()}" required></label>
        <button class="btn btn-primary" type="submit">Add loan</button><span data-form-status role="status"></span>
      </form>
      ${renderTable(['Lender', 'EMI', 'Outstanding', 'Next due', 'Payment account', 'Actions'], loans.map((loan) => `<tr><td>${escapeHtml(loan.lender)}</td><td>${formatMoney(loan.emi_amount)}</td><td>${formatMoney(loan.outstanding)}</td><td>${escapeHtml(loan.next_due_date || '—')}</td><td><select class="period-select" data-loan-account="${loan.id}" aria-label="Payment account for ${escapeHtml(loan.lender)}"><option value="">Choose account</option>${state.accounts.filter((account) => account.is_active).map((account) => `<option value="${account.id}">${escapeHtml(account.name)}</option>`).join('')}</select></td><td><button class="btn btn-primary" data-action="pay-loan" data-id="${loan.id}" data-emi="${loan.emi_amount}">Record EMI</button> <button class="btn btn-ghost" data-action="close-loan" data-id="${loan.id}">Close</button></td></tr>`), 'No loans recorded.')}`);
  }

  async function loadSubscriptions() {
    const result = await api.listSubscriptions();
    if (!result.ok) return panel('subscriptions', statusText(result.error, 'error'));
    const subscriptions = result.data.data.subscriptions;
    panel('subscriptions', `<div class="integration-heading"><h2>Subscriptions</h2><p>Track billing cadence and upcoming renewal dates.</p></div>
      <form class="live-form" data-form="subscription">
        <label>Name<input name="name" maxlength="150" required></label>
        <label>Amount (INR)<input name="amount" type="number" min="0.01" step="0.01" required></label>
        <label>Billing cycle<select name="billing_cycle"><option value="monthly">Monthly</option><option value="weekly">Weekly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option></select></label>
        <label>Next due<input name="next_due_date" type="date"></label>
        <label>Account<select name="account_id"><option value="">Not linked</option>${accountOptions()}</select></label>
        <button class="btn btn-primary" type="submit">Add subscription</button><span data-form-status role="status"></span>
      </form>
      ${renderTable(['Name', 'Amount', 'Cycle', 'Next due', ''], subscriptions.map((sub) => `<tr><td>${escapeHtml(sub.name)}</td><td>${formatMoney(sub.amount)}</td><td>${escapeHtml(sub.billing_cycle)}</td><td>${escapeHtml(sub.next_due_date || '—')}</td><td><button class="btn btn-ghost" data-action="delete-subscription" data-id="${sub.id}">Cancel</button></td></tr>`), 'No subscriptions recorded.')}`);
  }

  async function loadInsights() {
    const [score, forecast, anomalies] = await Promise.all([
      api.healthScore(),
      api.forecast(),
      api.unusualSpending(6),
    ]);
    if (!score.ok || !forecast.ok || !anomalies.ok) {
      return panel('insights', statusText([score, forecast, anomalies].find((item) => !item.ok).error, 'error'));
    }
    const health = score.data.data;
    const trend = forecast.data.data;
    const alerts = anomalies.data.data.unusual_spending || [];
    panel('insights', `<div class="integration-heading"><h2>Financial insights</h2><p>These indicators are informational, not financial advice.</p></div>
      <div class="live-metrics"><article><span>Health score</span><strong>${health.score}/100</strong><small>${escapeHtml(health.band)}</small></article>
        <article><span>Forecast</span><strong>${trend.forecast ? formatMoney(trend.forecast.next_month_estimate) : '—'}</strong><small>${escapeHtml(trend.message)}</small></article>
        <article><span>Unusual spending</span><strong>${alerts.length}</strong><small>Flagged transactions</small></article></div>
      <h3>Score indicators</h3>${renderTable(['Indicator', 'Score', 'Weight'], health.indicators.map((item) => `<tr><td>${escapeHtml(item.name)}${item.name === health.draggingIndicator ? ' · Needs attention' : ''}</td><td>${item.hasData ? `${item.score}/100` : 'No data'}</td><td>${item.weight}%</td></tr>`), 'No indicators available.')}
      <h3>Spending alerts</h3>${renderTable(['Category', 'Amount', 'Reason'], alerts.map((item) => `<tr><td>${escapeHtml(item.category_name)}</td><td>${formatMoney(item.amount)}</td><td>${escapeHtml(item.reason)}</td></tr>`), 'No unusual spending detected.')}
      <p class="live-disclaimer">${escapeHtml(health.disclaimer)} ${escapeHtml(trend.disclaimer)}</p>`);
  }

  async function loadReports(selectedFrom, selectedTo) {
    const form = $('#report-form');
    const from = selectedFrom || (form ? form.elements.from.value : `${today().slice(0, 4)}-01-01`);
    const to = selectedTo || (form ? form.elements.to.value : today());
    const result = await api.reportSummary(from, to);
    const summary = result.ok ? result.data.data : null;
    panel('reports', `<div class="integration-heading"><h2>Reports</h2><p>Export your financial activity for a selected date range.</p></div>
      <form class="live-form" id="report-form">
        <label>From<input type="date" name="from" value="${from}" required></label>
        <label>To<input type="date" name="to" value="${to}" required></label>
        <button class="btn btn-primary" type="submit">Update summary</button>
        <button class="btn btn-ghost" type="button" data-action="export-csv">Download CSV</button>
        <button class="btn btn-ghost" type="button" data-action="export-pdf">Print PDF</button>
        <span data-form-status role="status"></span>
      </form>
      ${summary ? `<div class="live-metrics"><article><span>Income</span><strong>${formatMoney(summary.total_income)}</strong></article><article><span>Expenses</span><strong>${formatMoney(summary.total_expense)}</strong></article><article><span>Net</span><strong>${formatMoney(summary.net)}</strong></article></div>` : statusText(result.error || 'Select a date range to view a summary.', 'error')}`);
  }

  async function loadNotifications() {
    const result = await api.listNotifications();
    if (!result.ok) return panel('notifications', statusText(result.error, 'error'));
    const notifications = result.data.data.notifications;
    panel('notifications', `<div class="integration-heading"><h2>Notifications</h2><p>Budget and due-date reminders for your accounts.</p></div>
      ${renderTable(['Update', 'Date', 'Status', ''], notifications.map((item) => `<tr><td>${escapeHtml(item.message)}</td><td>${escapeHtml(item.created_at)}</td><td>${item.is_read ? 'Read' : 'Unread'}</td><td>${item.is_read ? '' : `<button class="btn btn-primary" data-action="read-notification" data-id="${item.id}">Mark read</button>`}</td></tr>`), 'You have no notifications.')}`);
  }

  async function loadPlanner() {
    const month = today().slice(0, 7);
    const result = await api.planner(month);
    if (!result.ok) return panel('planner', statusText(result.error, 'error'));
    const data = result.data.data;
    panel('planner', `<div class="integration-heading"><h2>Monthly planner</h2><p>Compare your planned limits with actual category spending.</p></div>
      <form class="live-form" id="planner-form"><label>Month<input name="month" type="month" value="${escapeHtml(data.month)}" required></label><button class="btn btn-primary" type="submit">Load month</button><span data-form-status role="status"></span></form>
      <div class="live-metrics"><article><span>Total planned</span><strong>${formatMoney(data.total_planned)}</strong></article><article><span>Total actual</span><strong>${formatMoney(data.total_actual)}</strong></article><article><span>Variance</span><strong>${formatMoney(data.total_planned - data.total_actual)}</strong></article></div>
      ${renderTable(['Category', 'Planned', 'Actual', 'Variance'], data.categories.map((item) => `<tr><td>${escapeHtml(item.category_name)}</td><td>${formatMoney(item.planned)}</td><td>${formatMoney(item.actual)}</td><td>${formatMoney(item.planned - item.actual)}</td></tr>`), 'Create budgets to use the planner.')}`);
  }

  async function loadRecurring() {
    const result = await api.listRecurring();
    if (!result.ok) return panel('recurring', statusText(result.error, 'error'));
    const rules = result.data.data.rules;
    panel('recurring', `        <div class="integration-heading"><h2>Recurring transactions</h2><p>Track scheduled income and expenses. Rules are saved for tracking and are not automatically posted as transactions.</p></div>
      <form class="live-form" data-form="recurring">
        <label>Type<select id="recurring-type" name="type"><option value="expense">Expense</option><option value="income">Income</option></select></label>
        <label>Amount (INR)<input name="amount" type="number" min="0.01" step="0.01" required></label>
        <label>Category<select id="recurring-category" name="category_id" required><option value="">Choose category</option>${categoryOptions('expense')}</select></label>
        <label>Account<select name="account_id" required>${accountOptions()}</select></label>
        <label>Frequency<select name="frequency"><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option></select></label>
        <label>Next run<input name="next_run_date" type="date" value="${today()}" required></label>
        <button class="btn btn-primary" type="submit">Add rule</button><span data-form-status role="status"></span>
      </form>
      ${renderTable(['Type', 'Amount', 'Frequency', 'Next run', ''], rules.map((rule) => `<tr><td>${escapeHtml(rule.type)}</td><td>${formatMoney(rule.amount)}</td><td>${escapeHtml(rule.frequency)}</td><td>${escapeHtml(rule.next_run_date || '—')}</td><td><button class="btn btn-ghost" data-action="delete-recurring" data-id="${rule.id}">Delete</button></td></tr>`), 'No recurring rules yet.')}`);
    $('#recurring-type').addEventListener('change', (event) => {
      $('#recurring-category').innerHTML = `<option value="">Choose category</option>${categoryOptions(event.target.value)}`;
    });
  }

  async function loadProfile() {
    const result = await api.me();
    if (!result.ok) return;
    const user = result.data.data.user;
    const host = $('#page-profile .account-view');
    if (!host) return;
    host.innerHTML = `<header class="account-heading"><div class="account-eyebrow">ACCOUNT / PROFILE</div><h2>Your profile</h2><p>Update your details or change your password.</p></header>
      <form class="live-form" data-form="profile">
        <label>Display name<input name="name" maxlength="100" value="${escapeHtml(user.name)}" required></label>
        <label>Email<input name="email" type="email" value="${escapeHtml(user.email)}" required></label>
        <label>Current password (required to change password)<input name="currentPassword" type="password" autocomplete="current-password"></label>
        <label>New password<input name="newPassword" type="password" minlength="8" autocomplete="new-password"></label>
        <button class="btn btn-primary" type="submit">Save profile</button><span data-form-status role="status"></span>
      </form>`;
  }

  async function loadAdmin() {
    const [users, stats] = await Promise.all([api.adminUsers(), api.adminStats()]);
    if (!users.ok || !stats.ok) return panel('admin', statusText(!users.ok ? users.error : stats.error, 'error'));
    panel('admin', `<div class="integration-heading"><h2>Administration</h2><p>System overview only. User financial records are not accessible to administrators.</p></div>
      <div class="live-metrics"><article><span>Users</span><strong>${stats.data.data.users.total}</strong></article><article><span>Transactions</span><strong>${stats.data.data.transactions.total}</strong></article></div>
      ${renderTable(['Name', 'Email', 'Status', ''], users.data.data.users.map((user) => `<tr><td>${escapeHtml(user.name)}</td><td>${escapeHtml(user.email)}</td><td>${escapeHtml(user.status)}</td><td><button class="btn btn-ghost" data-action="toggle-user" data-id="${user.id}" data-status="${user.status === 'active' ? 'disabled' : 'active'}">${user.status === 'active' ? 'Disable' : 'Enable'}</button></td></tr>`), 'No users found.')}`);
  }

  async function loadPage(key) {
    if (key === 'dashboard') return loadDashboard();
    if (key === 'transactions') return loadTransactions(false);
    if (key === 'accounts') return loadAccounts();
    if (key === 'categories') return loadCategories();
    if (key === 'budgets') return loadBudgets();
    if (key === 'goals') return loadGoals();
    if (key === 'loans') return loadLoans();
    if (key === 'subscriptions') return loadSubscriptions();
    if (key === 'insights') return loadInsights();
    if (key === 'reports') return loadReports();
    if (key === 'notifications') return loadNotifications();
    if (key === 'planner') return loadPlanner();
    if (key === 'recurring') return loadRecurring();
    if (key === 'profile') return loadProfile();
    if (key === 'admin') return loadAdmin();
  }

  async function onSubmit(event) {
    const form = event.target.closest('form[data-form]');
    if (form) {
      event.preventDefault();
      const kind = form.dataset.form;
      let success = false;
      if (kind === 'account') {
        success = await sendForm(form, (data) => api.createAccount({
          name: data.name,
          type: data.type,
          opening_balance: Number(data.opening_balance),
        }));
      } else if (kind === 'category') {
        success = await sendForm(form, (data) => api.createCategory(data));
      } else if (kind === 'budget') {
        success = await sendForm(form, (data) => api.upsertBudget({
          ...data,
          category_id: Number(data.category_id),
          limit_amount: Number(data.limit_amount),
          alert_threshold_pct: Number(data.alert_threshold_pct),
        }));
      } else if (kind === 'goal') {
        success = await sendForm(form, (values) => api.createGoal({
          name: values.name,
          target_amount: Number(values.target_amount),
          saved_amount: Number(values.saved_amount || 0),
          target_date: values.target_date || null,
        }));
      } else if (kind === 'loan') {
        success = await sendForm(form, (data) => api.createLoan({
          ...data,
          principal: Number(data.principal),
          interest_rate: Number(data.interest_rate),
          tenure_months: Number(data.tenure_months),
        }));
      } else if (kind === 'subscription') {
        success = await sendForm(form, (data) => api.createSubscription({
          ...data,
          amount: Number(data.amount),
          account_id: data.account_id ? Number(data.account_id) : null,
        }));
      } else if (kind === 'recurring') {
        success = await sendForm(form, (data) => api.createRecurring({
          ...data,
          amount: Number(data.amount),
          category_id: data.category_id ? Number(data.category_id) : null,
          account_id: Number(data.account_id),
        }));
      } else if (kind === 'profile') {
        const data = Object.fromEntries(new FormData(form).entries());
        const updates = { name: data.name, email: data.email };
        if (data.newPassword) {
          updates.currentPassword = data.currentPassword;
          updates.newPassword = data.newPassword;
        }
        success = await sendForm(form, () => api.updateProfile(updates));
      }
      if (success) {
        if (kind === 'profile') {
          const result = await api.me();
          if (result.ok) state.user = result.data.data.user;
        }
        const pageByForm = {
          account: 'accounts',
          category: 'categories',
          budget: 'budgets',
          goal: 'goals',
          loan: 'loans',
          subscription: 'subscriptions',
          recurring: 'recurring',
          profile: 'profile',
        };
        await loadPage(pageByForm[kind]);
        await loadDashboard();
      }
      return;
    }

    if (event.target.id === 'report-form') {
      event.preventDefault();
      const form = event.target;
      const from = form.elements.from.value;
      const to = form.elements.to.value;
      const result = await api.reportSummary(from, to);
      const status = $('[data-form-status]', form);
      if (!result.ok) {
        status.textContent = result.error;
        return;
      }
      await loadReports(from, to);
    }

    if (event.target.id === 'planner-form') {
      event.preventDefault();
      const result = await api.planner(event.target.elements.month.value);
      if (result.ok) {
        const data = result.data.data;
        panel('planner', `<div class="integration-heading"><h2>Monthly planner</h2><p>Compare your planned limits with actual category spending.</p></div>
          <form class="live-form" id="planner-form"><label>Month<input name="month" type="month" value="${escapeHtml(data.month)}" required></label><button class="btn btn-primary" type="submit">Load month</button><span data-form-status role="status"></span></form>
          <div class="live-metrics"><article><span>Total planned</span><strong>${formatMoney(data.total_planned)}</strong></article><article><span>Total actual</span><strong>${formatMoney(data.total_actual)}</strong></article><article><span>Variance</span><strong>${formatMoney(data.total_planned - data.total_actual)}</strong></article></div>
          ${renderTable(['Category', 'Planned', 'Actual', 'Variance'], data.categories.map((item) => `<tr><td>${escapeHtml(item.category_name)}</td><td>${formatMoney(item.planned)}</td><td>${formatMoney(item.actual)}</td><td>${formatMoney(item.planned - item.actual)}</td></tr>`), 'Create budgets to use the planner.')}`);
      }
    }
  }

  async function onAction(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === 'logout') {
      event.preventDefault();
      const result = await api.logout();
      if (result.ok) window.location.href = 'signin.html';
      return;
    }
    if (action === 'delete-account' || action === 'delete-category' || action === 'delete-budget'
      || action === 'delete-goal' || action === 'delete-loan' || action === 'delete-subscription'
      || action === 'delete-recurring') {
      if (!window.confirm('Are you sure you want to continue?')) return;
      const methods = {
        'delete-account': api.deleteAccount,
        'delete-category': api.deleteCategory,
        'delete-budget': api.deleteBudget,
        'delete-goal': api.deleteGoal,
        'delete-loan': api.deleteLoan,
        'delete-subscription': api.deleteSubscription,
        'delete-recurring': api.deleteRecurring,
      };
      const result = await methods[action](id);
      if (!result.ok) window.alert(result.error);
      else {
        const pages = {
          'delete-account': 'accounts', 'delete-category': 'categories', 'delete-budget': 'budgets',
          'delete-goal': 'goals', 'delete-loan': 'loans', 'delete-subscription': 'subscriptions',
          'delete-recurring': 'recurring',
        };
        await loadPage(pages[action]);
        await loadDashboard();
      }
    } else if (action === 'contribute-goal') {
      const amount = window.prompt('Contribution amount in INR');
      if (!amount) return;
      const result = await api.contributeToGoal(id, Number(amount), today());
      if (!result.ok) window.alert(result.error);
      else await loadGoals();
    } else if (action === 'pay-loan') {
      const amount = window.prompt('Payment amount in INR', (Number(button.dataset.emi) / 100).toFixed(2));
      if (!amount) return;
      const accountSelect = $(`[data-loan-account="${id}"]`);
      if (!accountSelect || !accountSelect.value) {
        window.alert('Choose the account used to pay this EMI.');
        return;
      }
      const result = await api.payLoan(id, {
        amount: Number(amount),
        paid_on: today(),
        account_id: Number(accountSelect.value),
      });
      if (!result.ok) window.alert(result.error);
      else await loadLoans();
    } else if (action === 'close-loan') {
      if (!window.confirm('Mark this loan as closed?')) return;
      const result = await api.updateLoan(id, { status: 'closed' });
      if (!result.ok) window.alert(result.error);
      else await loadLoans();
    } else if (action === 'read-notification') {
      const result = await api.markNotificationRead(id);
      if (!result.ok) window.alert(result.error);
      else await loadNotifications();
    } else if (action === 'toggle-user') {
      const result = await api.adminSetUserStatus(id, button.dataset.status);
      if (!result.ok) window.alert(result.error);
      else await loadAdmin();
    } else if (action === 'export-csv' || action === 'export-pdf') {
      const form = $('#report-form');
      const from = form.elements.from.value;
      const to = form.elements.to.value;
      const result = action === 'export-csv'
        ? await api.exportCsv(from, to)
        : await api.exportPdf(from, to);
      if (!result.ok) {
        window.alert(result.error);
      } else if (action === 'export-csv') {
        const url = URL.createObjectURL(new Blob([result.data], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `artha-report-${from}-to-${to}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      } else {
        const url = URL.createObjectURL(new Blob([result.data], { type: 'text/html' }));
        window.open(url, '_blank', 'noopener');
      }
    }
  }

  function bindTransactionModal() {
    const modal = $('#modal');
    const form = $('#txn-form');
    if (!modal || !form) return;
    $('#modal-tabs').addEventListener('click', updateCategoryOptions);
    const open = () => {
      form.reset();
      $('#m-date').value = today();
      $('#modal-err').textContent = '';
      updateCategoryOptions();
      modal.classList.add('open');
    };
    $('#add-txn-btn').addEventListener('click', open);
    $('#hero-add-transaction').addEventListener('click', open);
    $('#modal-cancel').addEventListener('click', () => modal.classList.remove('open'));
    form.onsubmit = async (event) => {
      event.preventDefault();
      const type = $('.modal-tab.active').dataset.t;
      const payload = {
        type,
        amount: Number($('#m-amt').value),
        account_id: Number($('#m-acc').value),
        description: $('#m-desc').value.trim(),
        txn_date: $('#m-date').value,
      };
      if (type === 'transfer') {
        payload.to_account_id = Number($('#m-to-acc').value);
      } else {
        payload.category_id = Number($('#m-cat').value);
      }
      const result = await api.createTransaction(payload);
      if (!result.ok) {
        $('#modal-err').textContent = result.error;
        return;
      }
      modal.classList.remove('open');
      form.reset();
      await Promise.all([loadDashboard(), loadAccounts()]);
      await loadTransactions(false);
    };
  }

  async function start() {
    const result = await api.me();
    if (!result.ok) {
      window.location.replace('signin.html');
      return;
    }
    state.user = result.data.data.user;
    const signin = $('#sign-in-link');
    const signup = $('#sign-up-link');
    if (signin) signin.hidden = true;
    if (signup) signup.hidden = true;
    const greeting = $('.topbar-greeting p');
    if (greeting) greeting.textContent = `Welcome back, ${state.user.name}.`;
    if (state.user.role === 'admin') {
      document.querySelectorAll('.nav-item[data-page]').forEach((nav) => {
        nav.hidden = !['admin', 'profile'].includes(nav.dataset.page);
      });
      document.querySelectorAll('.page-section').forEach((section) => {
        section.hidden = !['page-admin', 'page-profile'].includes(section.id);
      });
      const adminNav = $('.nav-item[data-page="admin"]');
      if (adminNav) adminNav.hidden = false;
      const adminPage = $('#page-admin');
      if (adminPage) adminPage.hidden = false;
      document.querySelectorAll('.page-section').forEach((section) => section.classList.remove('active'));
      if (adminPage) adminPage.classList.add('active');
      if (adminNav) {
        adminNav.classList.add('active');
        adminNav.setAttribute('aria-current', 'page');
      }
      const addTransaction = $('#add-txn-btn');
      if (addTransaction) addTransaction.hidden = true;
      document.addEventListener('submit', onSubmit);
      document.addEventListener('click', onAction);
      await Promise.all([loadAdmin(), loadProfile()]);
      return;
    }
    const txnSection = $('#page-transactions');
    const picker = $('#transaction-category-picker');
    if (picker) picker.outerHTML = '<select class="period-select" id="transaction-filter-category" aria-label="Filter by category"><option value="">All categories</option></select>';
    const search = $('input[type="text"]', txnSection);
    if (search) {
      search.id = 'transaction-search';
      search.setAttribute('aria-label', 'Search transactions');
    }
    const table = $('.txn-table', txnSection);
    if (table) table.insertAdjacentHTML('afterend', '<p id="transaction-count" class="live-status" role="status"></p><button id="transactions-more" class="btn btn-ghost" type="button" hidden>Load more</button>');
    await Promise.all([loadAccounts(), loadCategories()]);
    updateTransactionOptions();
    document.addEventListener('submit', onSubmit);
    document.addEventListener('click', onAction);
    const filterSearch = $('#transaction-search');
    const filterCategory = $('#transaction-filter-category');
    let filterTimer;
    if (filterSearch) filterSearch.addEventListener('input', () => {
      clearTimeout(filterTimer);
      filterTimer = setTimeout(() => loadTransactions(false), 250);
    });
    if (filterCategory) filterCategory.addEventListener('change', () => loadTransactions(false));
    const more = $('#transactions-more');
    if (more) more.addEventListener('click', () => loadTransactions(true));
    document.querySelectorAll('.nav-item[data-page]').forEach((nav) => {
      nav.addEventListener('click', () => {
        if (nav.dataset.page === 'admin' && state.user.role !== 'admin') return;
        window.setTimeout(() => loadPage(nav.dataset.page), 0);
      });
    });
    document.querySelectorAll('[data-navigate]').forEach((button) => {
      button.addEventListener('click', () => window.setTimeout(() => loadPage(button.dataset.navigate), 0));
    });
    bindTransactionModal();
    const requestedPage = new URLSearchParams(window.location.search).get('page');
    const availablePages = ['dashboard', 'transactions', 'accounts', 'categories', 'budgets', 'goals', 'loans', 'subscriptions', 'recurring', 'planner', 'insights', 'reports', 'notifications', 'profile', 'settings'];
    if (availablePages.includes(requestedPage)) {
      if (typeof window.navigate === 'function') window.navigate(requestedPage);
      await loadPage(requestedPage);
    } else {
      await Promise.all([loadDashboard(), loadTransactions(false)]);
    }
  }

  start().catch((error) => {
    console.error('Frontend initialization failed', error);
    const status = document.createElement('p');
    status.className = 'live-status error';
    status.setAttribute('role', 'alert');
    status.textContent = 'Could not load your account data. Please reload and try again.';
    $('.main-content')?.prepend(status);
  });
})();
