(function () {
  'use strict';

  const api = window.ArthaAPI;
  const $ = (selector) => document.querySelector(selector);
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
  let goals = [];
  let chart = null;

  function monthlyNeeded(goal) {
    if (!goal.target_date) return 0;
    const due = new Date(`${goal.target_date}T00:00:00`);
    const current = new Date();
    const months = Math.max(1, (due.getFullYear() - current.getFullYear()) * 12 + due.getMonth() - current.getMonth());
    return Math.ceil(Math.max(0, goal.target_amount - goal.saved_amount) / months);
  }

  function renderSummary() {
    const visibleGoals = goals.filter((goal) => goal.status !== 'archived');
    const saved = visibleGoals.reduce((sum, goal) => sum + goal.saved_amount, 0);
    const target = visibleGoals.reduce((sum, goal) => sum + goal.target_amount, 0);
    const percent = target ? Math.min(100, Math.round(saved / target * 1000) / 10) : 0;
    const active = visibleGoals.filter((goal) => goal.status === 'active');
    const atRisk = active.filter((goal) => goal.target_date && goal.target_date < today() && goal.saved_amount < goal.target_amount);
    $('#totalSaved').textContent = formatMoney(saved);
    $('.target-label').textContent = `of ${formatMoney(target)} across ${visibleGoals.length} goal${visibleGoals.length === 1 ? '' : 's'}`;
    $('.summary-pct').textContent = `${percent}% of your combined target`;
    $('#summaryFill').style.width = `${percent}%`;
    $('#summaryFill').setAttribute('aria-valuenow', String(percent));
    $('#stat0').textContent = String(active.length);
    $('#stat1').textContent = `${formatMoney(active.reduce((sum, goal) => sum + monthlyNeeded(goal), 0))}/mo`;
    $('#stat2').textContent = String(active.length - atRisk.length);
    $('#stat3').textContent = String(atRisk.length);
  }

  function renderCards() {
    const grid = $('#goals-grid');
    const visibleGoals = goals.filter((goal) => goal.status !== 'archived');
    grid.innerHTML = visibleGoals.map((goal) => {
      const progress = goal.target_amount ? Math.min(100, Math.round(goal.saved_amount / goal.target_amount * 100)) : 0;
      const remaining = Math.max(0, goal.target_amount - goal.saved_amount);
      const atRisk = goal.status === 'active' && goal.target_date && goal.target_date < today() && remaining > 0;
      const status = goal.status === 'completed' ? 'Completed' : atRisk ? 'At risk' : 'On track';
      const statusClass = goal.status === 'completed' ? 'status-completed' : atRisk ? 'status-at-risk' : 'status-on-track';
      return `<article class="glass-card goal-card">
        <div class="goal-card-top"><span class="goal-emoji" aria-hidden="true">✦</span><div><h2 class="goal-name">${escapeHtml(goal.name)}</h2><span class="goal-card-category">${escapeHtml(goal.status)}</span></div></div>
        <div class="goal-ring-row"><div class="goal-amounts">
          <div class="goal-saved-row"><span class="goal-saved-num">${formatMoney(goal.saved_amount)}</span><span class="goal-target-num">of ${formatMoney(goal.target_amount)}</span></div>
          <div class="goal-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><div class="goal-progress-fill" style="width:${progress}%"></div></div>
        </div></div>
        <div class="goal-meta">
          <div class="goal-meta-item"><div class="goal-meta-label">Target date</div><div class="goal-meta-value">${escapeHtml(goal.target_date || 'Not set')}</div></div>
          <div class="goal-meta-item"><div class="goal-meta-label">Remaining</div><div class="goal-meta-value">${formatMoney(remaining)}</div></div>
          <div class="goal-meta-item"><div class="goal-meta-label">Monthly needed</div><div class="goal-meta-value">${formatMoney(monthlyNeeded(goal))}/mo</div></div>
          <div class="goal-meta-item"><div class="goal-meta-label">Progress</div><div class="goal-meta-value">${progress}%</div></div>
        </div>
        <div class="goal-footer"><span class="status-badge ${statusClass}">${status}</span>
          <div class="live-actions"><button class="btn btn-primary btn-sm" type="button" data-action="contribute" data-id="${goal.id}" ${goal.status === 'archived' ? 'disabled' : ''}>Add money</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="archive" data-id="${goal.id}">Archive</button></div>
        </div>
      </article>`;
    }).join('') || '<p class="live-empty">No active goals yet. Create a goal to start tracking progress.</p>';
    const selector = $('#contribution-goal');
    const selected = selector.value;
    selector.innerHTML = `<option value="">All goals</option>${visibleGoals.map((goal) => `<option value="${goal.id}">${escapeHtml(goal.name)}</option>`).join('')}`;
    if (visibleGoals.some((goal) => String(goal.id) === selected)) selector.value = selected;
  }

  async function renderChart() {
    const canvas = $('#contribChart');
    const subtitle = $('.contrib-section .card-subtitle');
    if (!canvas || typeof Chart === 'undefined') {
      if (subtitle) subtitle.textContent = 'Contribution chart library is unavailable.';
      return;
    }
    const selector = $('#contribution-goal');
    const selectedId = Number(selector.value);
    const selected = goals.find((goal) => goal.id === selectedId);
    if (!selected) {
      if (chart) chart.destroy();
      chart = null;
      if (subtitle) subtitle.textContent = 'Select a goal to view its contributions.';
      return;
    }
    const result = await api.getGoal(selected.id);
    if (!result.ok) {
      if (subtitle) subtitle.textContent = result.error || 'Could not load contribution history.';
      return;
    }
    const contributions = result.data.data.goal.contributions || [];
    const byMonth = new Map();
    for (const contribution of contributions) {
      const month = contribution.contributed_on.slice(0, 7);
      byMonth.set(month, (byMonth.get(month) || 0) + contribution.amount);
    }
    const monthKeys = [];
    const monthDate = new Date();
    monthDate.setDate(1);
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date(monthDate.getFullYear(), monthDate.getMonth() - offset, 1);
      monthKeys.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
    }
    const labels = monthKeys.map((key) => new Date(`${key}-01T00:00:00`).toLocaleString('en-IN', { month: 'short' }));
    const data = monthKeys.map((key) => (byMonth.get(key) || 0) / 100);
    if (subtitle) subtitle.textContent = `Monthly contributions for ${selected.name}`;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const accentRgb = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim();
    if (chart) chart.destroy();
    chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Contribution (₹)',
          data,
          backgroundColor: `rgba(${accentRgb},0.25)`,
          borderColor: accent,
          borderWidth: 2,
          borderRadius: 8,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { color: 'rgba(25,59,50,0.12)' } },
          y: { beginAtZero: true, ticks: { callback: (value) => `₹${Number(value).toLocaleString('en-IN')}` } },
        },
      },
    });
  }

  async function loadGoals() {
    const result = await api.listGoals();
    if (!result.ok) {
      $('#goals-grid').textContent = result.error || 'Could not load your goals.';
      return;
    }
    goals = result.data.data.goals;
    renderSummary();
    renderCards();
    await renderChart();
  }

  const modal = $('#newGoalModal');
  $('#open-goal-modal').addEventListener('click', () => {
    $('#goal-form').reset();
    $('#goal-saved').value = '0';
    $('#goal-form-error').textContent = '';
    modal.classList.add('open');
    $('#goal-name').focus();
  });
  document.querySelectorAll('[data-modal-close]').forEach((button) => {
    button.addEventListener('click', () => modal.classList.remove('open'));
  });
  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.classList.remove('open');
  });
  $('#goal-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const result = await api.createGoal({
      name: values.name,
      target_amount: Number(values.target_amount),
      saved_amount: Number(values.saved_amount || 0),
      target_date: values.target_date || null,
    });
    if (!result.ok) {
      $('#goal-form-error').textContent = result.error || 'Could not create this goal.';
      return;
    }
    modal.classList.remove('open');
    await loadGoals();
  });
  $('#goals-grid').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const goal = goals.find((item) => item.id === Number(button.dataset.id));
    if (!goal) return;
    if (button.dataset.action === 'contribute') {
      const amount = window.prompt(`Contribution amount for ${goal.name} (INR)`);
      if (!amount) return;
      const result = await api.contributeToGoal(goal.id, Number(amount), today());
      if (!result.ok) window.alert(result.error);
      else await loadGoals();
    } else if (button.dataset.action === 'archive' && window.confirm(`Archive "${goal.name}"?`)) {
      const result = await api.deleteGoal(goal.id);
      if (!result.ok) window.alert(result.error);
      else await loadGoals();
    }
  });
  $('#contribution-goal').addEventListener('change', () => renderChart());
  $('#logout-goals').addEventListener('click', async () => {
    const result = await api.logout();
    if (!result.ok) {
      window.alert(result.error || 'Could not sign out.');
      return;
    }
    window.location.replace('signin.html');
  });

  const root = document.documentElement;
  const themeButton = $('#theme-toggle');
  function applyTheme(theme) {
    root.dataset.theme = theme;
    themeButton.textContent = theme === 'light' ? '☀️' : '🌙';
    try { localStorage.setItem('pft-theme', theme); } catch (error) { console.error('Theme preference could not be saved.', error); }
    renderChart();
  }
  themeButton.addEventListener('click', () => applyTheme(root.dataset.theme === 'light' ? 'dark' : 'light'));
  try {
    const savedTheme = localStorage.getItem('pft-theme');
    if (savedTheme) applyTheme(savedTheme);
  } catch (error) {
    console.error('Theme preference could not be loaded.', error);
  }

  async function start() {
    const me = await api.me();
    if (!me.ok) {
      window.location.replace('signin.html');
      return;
    }
    const userName = $('.user-name');
    if (userName) userName.textContent = me.data.data.user.name;
    const grid = $('#goals-grid');
    grid.innerHTML = '';
    await loadGoals();
  }

  start().catch((error) => {
    console.error('Goals page initialization failed.', error);
    $('#goals-grid').textContent = 'Could not load your goals. Reload and try again.';
  });
})();
