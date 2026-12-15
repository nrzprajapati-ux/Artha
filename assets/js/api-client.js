/* ============================================================================
   Artha Personal Finance Tracker — Frontend API Client
   Shared module that connects the HTML pages to the REST API.

   Features:
   - Automatic CSRF token handling (reads X-CSRF-Token header)
   - Session cookie persistence (withCredentials)
   - JSON request/response
   - Consistent error handling
   ============================================================================ */

(function () {
  const API_BASE = ''; // same origin
  let csrfToken = null;
  let csrfReady;

  /**
   * Fetch the CSRF token from the server.
   */
  async function refreshCsrfToken() {
    try {
      const res = await fetch(`${API_BASE}/api/csrf-token`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        csrfToken = data.data.csrf_token;
        return true;
      } else {
        console.error('Failed to refresh CSRF token', res.status);
      }
    } catch (err) {
      console.error('CSRF token request failed', err);
    }
    return false;
  }

  /**
   * Build headers for a request, including CSRF token for state-changing calls.
   * @param {string} method
   * @param {boolean} isJson
   */
  function buildHeaders(method, isJson) {
    const headers = {};
    if (isJson) headers['Content-Type'] = 'application/json';
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
    return headers;
  }

  /**
   * Make an API request.
   * @param {string} method
   * @param {string} path
   * @param {object|null} body
   * @returns {Promise<{ok: boolean, status: number, data: any, error: string|null}>}
   */
  async function apiRequest(method, path, body = null) {
    const normalizedMethod = method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(normalizedMethod)) {
      csrfReady = refreshCsrfToken();
      await csrfReady;
      if (!csrfToken) {
        return {
          ok: false,
          status: 0,
          data: null,
          error: 'Could not initialize request security. Reload the page and try again.',
        };
      }
    }

    const isJson = body !== null;
    const opts = {
      method,
      credentials: 'include',
      headers: buildHeaders(method, isJson),
    };
    if (isJson) opts.body = JSON.stringify(body);

    let res;
    try {
      res = await fetch(`${API_BASE}${path}`, opts);
    } catch (err) {
      return { ok: false, status: 0, data: null, error: 'Network error. Is the backend running?' };
    }

    let data;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        data = await res.json();
      } catch (err) {
        return {
          ok: false,
          status: res.status,
          data: null,
          error: 'The server returned an invalid response.',
        };
      }
    } else {
      data = await res.text();
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: (data && data.message) || `Request failed (${res.status})`,
      };
    }
    return { ok: true, status: res.status, data: data || null, error: null };
  }

  // Initialize CSRF token on load
  csrfReady = refreshCsrfToken();
  // Refresh periodically and on focus
  setInterval(() => {
    csrfReady = refreshCsrfToken();
  }, 60 * 1000);
  window.addEventListener('focus', () => {
    csrfReady = refreshCsrfToken();
  });

  // Expose the API client
  window.ArthaAPI = {
    // Auth
    register: (user) => apiRequest('POST', '/api/auth/register', user),
    login: (creds) => apiRequest('POST', '/api/auth/login', creds),
    logout: () => apiRequest('POST', '/api/auth/logout'),
    me: () => apiRequest('GET', '/api/auth/me'),
    updateProfile: (updates) => apiRequest('PUT', '/api/auth/me', updates),
    forgotPassword: (email) => apiRequest('POST', '/api/auth/forgot', { email }),
    resetPassword: (token, password) =>
      apiRequest('POST', '/api/auth/reset', { token, password }),

    // Transactions
    listTransactions: (params) => {
      const qs = new URLSearchParams(params).toString();
      return apiRequest('GET', `/api/transactions${qs ? '?' + qs : ''}`);
    },
    getTransaction: (id) => apiRequest('GET', `/api/transactions/${id}`),
    createTransaction: (txn) => apiRequest('POST', '/api/transactions', txn),
    updateTransaction: (id, txn) => apiRequest('PUT', `/api/transactions/${id}`, txn),
    deleteTransaction: (id) => apiRequest('DELETE', `/api/transactions/${id}`),
    summary: (params) => {
      const qs = new URLSearchParams(params).toString();
      return apiRequest('GET', `/api/transactions/summary${qs ? '?' + qs : ''}`);
    },
    accountBalance: (accountId) =>
      apiRequest('GET', `/api/transactions/account/${accountId}/balance`),

    // Accounts
    listAccounts: () => apiRequest('GET', '/api/accounts'),
    getAccount: (id) => apiRequest('GET', `/api/accounts/${id}`),
    createAccount: (acct) => apiRequest('POST', '/api/accounts', acct),
    updateAccount: (id, acct) => apiRequest('PUT', `/api/accounts/${id}`, acct),
    deleteAccount: (id) => apiRequest('DELETE', `/api/accounts/${id}`),

    // Categories
    listCategories: (type) =>
      apiRequest('GET', `/api/categories${type ? '?type=' + type : ''}`),
    getCategory: (id) => apiRequest('GET', `/api/categories/${id}`),
    createCategory: (cat) => apiRequest('POST', '/api/categories', cat),
    updateCategory: (id, cat) => apiRequest('PUT', `/api/categories/${id}`, cat),
    deleteCategory: (id) => apiRequest('DELETE', `/api/categories/${id}`),

    // Budgets
    listBudgets: (params) => {
      const qs = new URLSearchParams(params).toString();
      return apiRequest('GET', `/api/budgets${qs ? '?' + qs : ''}`);
    },
    upsertBudget: (budget) => apiRequest('POST', '/api/budgets', budget),
    updateBudget: (id, budget) => apiRequest('PUT', `/api/budgets/${id}`, budget),
    deleteBudget: (id) => apiRequest('DELETE', `/api/budgets/${id}`),
    planner: (month) => apiRequest('GET', `/api/budgets/planner?month=${encodeURIComponent(month)}`),

    // Goals
    listGoals: () => apiRequest('GET', '/api/goals'),
    getGoal: (id) => apiRequest('GET', `/api/goals/${id}`),
    createGoal: (goal) => apiRequest('POST', '/api/goals', goal),
    updateGoal: (id, goal) => apiRequest('PUT', `/api/goals/${id}`, goal),
    deleteGoal: (id) => apiRequest('DELETE', `/api/goals/${id}`),
    contributeToGoal: (id, amount, date) =>
      apiRequest('POST', `/api/goals/${id}/contribute`, { amount, contributed_on: date }),

    // Loans
    listLoans: () => apiRequest('GET', '/api/loans'),
    getLoan: (id) => apiRequest('GET', `/api/loans/${id}`),
    createLoan: (loan) => apiRequest('POST', '/api/loans', loan),
    updateLoan: (id, loan) => apiRequest('PUT', `/api/loans/${id}`, loan),
    payLoan: (id, payment) => apiRequest('POST', `/api/loans/${id}/pay`, payment),
    deleteLoan: (id) => apiRequest('DELETE', `/api/loans/${id}`),

    // Subscriptions
    listSubscriptions: (status) =>
      apiRequest('GET', `/api/subscriptions${status ? '?status=' + status : ''}`),
    createSubscription: (sub) => apiRequest('POST', '/api/subscriptions', sub),
    updateSubscription: (id, sub) => apiRequest('PUT', `/api/subscriptions/${id}`, sub),
    deleteSubscription: (id) => apiRequest('DELETE', `/api/subscriptions/${id}`),

    // Insights
    healthScore: (params) => {
      const qs = new URLSearchParams(params).toString();
      return apiRequest('GET', `/api/insights/score${qs ? '?' + qs : ''}`);
    },
    unusualSpending: (lookback) =>
      apiRequest('GET', `/api/insights/anomalies?lookback_months=${lookback || 6}`),
    forecast: () => apiRequest('GET', '/api/insights/forecast'),

    // Reports
    exportCsv: (from, to) =>
      apiRequest('GET', `/api/reports/export/csv?from=${from}&to=${to}`),
    exportPdf: (from, to, type = 'transactions') =>
      apiRequest('GET', `/api/reports/export/pdf?from=${from}&to=${to}&type=${type}`),
    reportSummary: (from, to) =>
      apiRequest('GET', `/api/reports/summary?from=${from}&to=${to}`),

    // Admin
    adminUsers: () => apiRequest('GET', '/api/admin/users'),
    adminSetUserStatus: (id, status) =>
      apiRequest('PUT', `/api/admin/users/${id}/status`, { status }),
    adminStats: () => apiRequest('GET', '/api/admin/stats'),
    adminActivity: () => apiRequest('GET', '/api/admin/activity'),

    // Recurring transactions
    listRecurring: () => apiRequest('GET', '/api/recurring'),
    createRecurring: (rule) => apiRequest('POST', '/api/recurring', rule),
    deleteRecurring: (id) => apiRequest('DELETE', `/api/recurring/${id}`),

    // Notifications
    listNotifications: () => apiRequest('GET', '/api/notifications'),
    markNotificationRead: (id) => apiRequest('PUT', `/api/notifications/${id}/read`),
  };
})();
