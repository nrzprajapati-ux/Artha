(function () {
  'use strict';

  const api = window.ArthaAPI;
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => document.querySelectorAll(selector);
  const state = {
    page: 1,
    perPage: 20,
    rows: [],
    total: 0,
    categories: [],
    accounts: [],
    activeType: 'expense',
    editingId: null,
  };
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
  const localToday = () => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  const currentMonthStart = () => `${localToday().slice(0, 7)}-01`;

  function showMessage(message, isError) {
    const error = $('#form-error');
    if (error) {
      error.textContent = message || '';
      error.style.color = isError ? 'var(--exp)' : 'var(--inc)';
    }
  }

  function options(items, selectedId, prompt) {
    return `<option value="">${escapeHtml(prompt)}</option>${items.filter((item) => item.is_active !== false).map((item) => `<option value="${item.id}" ${String(item.id) === String(selectedId) ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}`;
  }

  function updateFormOptions() {
    const categorySelect = $('#m-category');
    const accountSelect = $('#m-account');
    const destinationSelect = $('#m-destination');
    const destinationWrap = $('#m-destination-wrap');
    const categoryGroup = categorySelect && categorySelect.closest('.form-group');
    if (categorySelect) {
      const selected = categorySelect.value;
      categorySelect.innerHTML = options(state.categories.filter((item) => item.type === state.activeType), selected, 'Choose category');
      categorySelect.required = state.activeType !== 'transfer';
      if (categoryGroup) categoryGroup.hidden = state.activeType === 'transfer';
    }
    if (accountSelect) {
      const selected = accountSelect.value;
      accountSelect.innerHTML = options(state.accounts, selected, 'Choose account');
    }
    if (destinationSelect) {
      const selected = destinationSelect.value;
      destinationSelect.innerHTML = options(state.accounts, selected, 'Choose destination account');
      destinationSelect.required = state.activeType === 'transfer';
    }
    if (destinationWrap) destinationWrap.hidden = state.activeType !== 'transfer';
  }

  function collectFilters() {
    const filters = {};
    for (const [selector, key] of [
      ['#search-input', 'search'],
      ['#filter-type', 'type'],
      ['#filter-cat', 'category'],
      ['#filter-acct', 'account'],
      ['#date-from', 'from'],
      ['#date-to', 'to'],
    ]) {
      const element = $(selector);
      if (element && element.value.trim()) filters[key] = element.value.trim();
    }
    return filters;
  }

  function rowHtml(transaction) {
    const typeLabel = transaction.type[0].toUpperCase() + transaction.type.slice(1);
    const amountClass = transaction.type === 'income'
      ? 'amount-pos'
      : transaction.type === 'expense' ? 'amount-neg' : 'amount-transfer';
    const sign = transaction.type === 'income' ? '+' : transaction.type === 'expense' ? '−' : '';
    const categoryClass = String(transaction.category_name || 'default')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '') || 'default';
    const dateParts = transaction.txn_date.split('-').map(Number);
    const dateText = new Date(dateParts[0], dateParts[1] - 1, dateParts[2])
      .toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const accessibleName = escapeHtml(transaction.description || 'Untitled');
    return `<tr class="txn-row" data-id="${transaction.id}">
      <td class="cb-cell"><input type="checkbox" class="cb row-check" aria-label="Select ${accessibleName}"></td>
      <td class="txn-date">${dateText}</td>
      <td class="txn-desc">${accessibleName}</td>
      <td><span class="badge badge-${categoryClass}">${escapeHtml(transaction.category_name || '—')}</span></td>
      <td><span class="acct-pill">${escapeHtml(transaction.account_name || '—')}</span></td>
      <td><span class="type-${escapeHtml(transaction.type)}">${typeLabel}</span></td>
      <td class="r ${amountClass}">${sign}${formatMoney(transaction.amount)}</td>
      <td><button class="btn-ctl" type="button" data-action="edit" data-id="${transaction.id}">Edit</button> <button class="btn-ctl" type="button" data-action="delete" data-id="${transaction.id}">Delete</button></td>
    </tr>`;
  }

  async function loadTransactions(append) {
    const params = {
      page: append ? state.page + 1 : 1,
      per_page: state.perPage,
      ...collectFilters(),
    };
    const result = await api.listTransactions(params);
    if (!result.ok) {
      $('#txn-body').innerHTML = `<tr><td colspan="8">${escapeHtml(result.error || 'Failed to load transactions.')}</td></tr>`;
      return;
    }
    const data = result.data.data;
    state.page = data.page;
    state.total = data.total;
    state.rows = append ? state.rows.concat(data.transactions) : data.transactions;
    $('#txn-body').innerHTML = state.rows.map(rowHtml).join('')
      || '<tr><td colspan="8">No transactions found.</td></tr>';
    const countText = `Showing ${state.rows.length} of ${state.total} transactions`;
    $('#txn-count').textContent = countText;
    $('.pagination-info').textContent = countText;
    const loadMore = $('#load-more');
    loadMore.disabled = state.rows.length >= state.total;
    loadMore.textContent = loadMore.disabled ? 'All transactions loaded' : 'Load more transactions';
    $('#select-all').checked = false;
  }

  async function loadSummary() {
    const from = currentMonthStart();
    const to = localToday();
    const result = await api.summary({ from, to });
    if (!result.ok) return;
    const totals = result.data.data;
    const monthName = new Date().toLocaleString('en-IN', { month: 'long' });
    $('#income-label').textContent = `Income — ${monthName}`;
    $('#expense-label').textContent = `Expenses — ${monthName}`;
    $('#net-total').textContent = formatMoney(totals.income - totals.expense);
    $('#income-total').textContent = formatMoney(totals.income);
    $('#expense-total').textContent = formatMoney(totals.expense);
    $('#income-count').textContent = 'Income total for current month';
    $('#expense-count').textContent = 'Expense total for current month';
    const savings = totals.income > 0 ? Math.round((totals.income - totals.expense) / totals.income * 100) : 0;
    $('#savings-rate').textContent = `${savings}% net savings rate`;
  }

  async function loadLookups() {
    const [categories, accounts] = await Promise.all([api.listCategories(), api.listAccounts()]);
    if (!categories.ok || !accounts.ok) {
      showMessage(!categories.ok ? categories.error : accounts.error, true);
      return false;
    }
    state.categories = categories.data.data.categories;
    state.accounts = accounts.data.data.accounts;
    const categoryFilter = $('#filter-cat');
    const accountFilter = $('#filter-acct');
    categoryFilter.innerHTML = `<option value="">All</option>${state.categories.map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join('')}`;
    accountFilter.innerHTML = `<option value="">All</option>${state.accounts.map((account) => `<option value="${account.id}">${escapeHtml(account.name)}</option>`).join('')}`;
    updateFormOptions();
    return true;
  }

  function setType(type) {
    state.activeType = type;
    $$('.type-tab').forEach((button) => {
      const active = button.dataset.type === type;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    updateFormOptions();
  }

  function openModal(transaction) {
    state.editingId = transaction ? transaction.id : null;
    $('#modal-title').textContent = transaction ? 'Edit Transaction' : 'Add Transaction';
    $('#txn-form').reset();
    showMessage('', false);
    setType(transaction ? transaction.type : 'expense');
    if (transaction) {
      $('#m-amount').value = (transaction.amount / 100).toFixed(2);
      $('#m-date').value = transaction.txn_date;
      $('#m-category').value = transaction.category_id || '';
      $('#m-account').value = transaction.account_id;
      $('#m-destination').value = transaction.to_account_id || '';
      $('#m-desc').value = transaction.description || '';
      $('#m-notes').value = transaction.notes || '';
    } else {
      $('#m-date').value = localToday();
    }
    modal.classList.add('open');
    setTimeout(() => $('#m-amount').focus(), 50);
  }

  const modal = $('#txn-modal');
  $('#add-txn-btn').addEventListener('click', () => openModal());
  $('#modal-cancel').addEventListener('click', () => modal.classList.remove('open'));
  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.classList.remove('open');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') modal.classList.remove('open');
  });
  $$('.type-tab').forEach((button) => button.addEventListener('click', () => setType(button.dataset.type)));

  $('#txn-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = {
      type: state.activeType,
      amount: Number($('#m-amount').value),
      account_id: Number($('#m-account').value),
      txn_date: $('#m-date').value,
      description: $('#m-desc').value.trim(),
      notes: $('#m-notes').value.trim(),
    };
    if (state.activeType === 'transfer') {
      payload.to_account_id = Number($('#m-destination').value);
    } else {
      payload.category_id = Number($('#m-category').value);
    }
    const result = state.editingId
      ? await api.updateTransaction(state.editingId, payload)
      : await api.createTransaction(payload);
    if (!result.ok) {
      showMessage(result.error || 'Could not save this transaction.', true);
      return;
    }
    modal.classList.remove('open');
    await Promise.all([loadTransactions(false), loadSummary()]);
  });

  $('#txn-body').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const transaction = state.rows.find((row) => row.id === Number(button.dataset.id));
    if (!transaction) return;
    if (button.dataset.action === 'edit') {
      openModal(transaction);
      return;
    }
    if (button.dataset.action === 'delete' && window.confirm('Delete this transaction?')) {
      const result = await api.deleteTransaction(transaction.id);
      if (!result.ok) {
        window.alert(result.error);
        return;
      }
      await Promise.all([loadTransactions(false), loadSummary()]);
    }
  });

  let filterTimer;
  ['#search-input', '#filter-type', '#filter-cat', '#filter-acct', '#date-from', '#date-to'].forEach((selector) => {
    const element = $(selector);
    if (!element) return;
    element.addEventListener(selector === '#search-input' ? 'input' : 'change', () => {
      clearTimeout(filterTimer);
      filterTimer = setTimeout(() => loadTransactions(false), selector === '#search-input' ? 250 : 0);
    });
  });
  $('#select-all').addEventListener('change', (event) => {
    $$('.row-check').forEach((checkbox) => { checkbox.checked = event.target.checked; });
  });
  $('#load-more').addEventListener('click', () => loadTransactions(true));
  $('#export-csv').addEventListener('click', async () => {
    const from = $('#date-from').value || `${localToday().slice(0, 4)}-01-01`;
    const to = $('#date-to').value || localToday();
    const result = await api.exportCsv(from, to);
    if (!result.ok) {
      window.alert(`Export failed: ${result.error}`);
      return;
    }
    const url = URL.createObjectURL(new Blob([result.data], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `artha-transactions-${from}-to-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  });

  const root = document.documentElement;
  const themeButton = $('#theme-toggle');
  function applyTheme(theme) {
    root.dataset.theme = theme;
    themeButton.textContent = theme === 'light' ? '☀️' : '🌙';
    try { localStorage.setItem('pft-theme', theme); } catch (error) { console.error('Theme preference could not be saved.', error); }
  }
  themeButton.addEventListener('click', () => applyTheme(root.dataset.theme === 'light' ? 'dark' : 'light'));
  try {
    const savedTheme = localStorage.getItem('pft-theme');
    if (savedTheme) applyTheme(savedTheme);
  } catch (error) {
    console.error('Theme preference could not be loaded.', error);
  }

  $('#menu-toggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#logout-link').addEventListener('click', async () => {
    const result = await api.logout();
    if (!result.ok) {
      window.alert(result.error || 'Could not sign out.');
      return;
    }
    window.location.replace('signin.html');
  });
  document.addEventListener('click', (event) => {
    if (!$('#sidebar').contains(event.target) && !$('#menu-toggle').contains(event.target)) {
      $('#sidebar').classList.remove('open');
    }
  });

  async function start() {
    const me = await api.me();
    if (!me.ok) {
      window.location.replace('signin.html');
      return;
    }
    const ready = await loadLookups();
    if (!ready) return;
    await Promise.all([loadTransactions(false), loadSummary()]);
  }

  start().catch((error) => {
    console.error('Transactions page initialization failed.', error);
    $('#txn-body').innerHTML = '<tr><td colspan="8">Could not load your transactions. Reload and try again.</td></tr>';
  });
})();
