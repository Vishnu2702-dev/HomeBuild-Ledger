/* ═══════════════════════════════════════════════════════════════
   HomeBuild Ledger — application logic
   Vanilla JS · Supabase auth, database & storage · no build step required
   ═══════════════════════════════════════════════════════════════ */

(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const THEME_KEY = 'homebuild-ledger-theme';

  const SCREEN_TITLES = {
    overview: 'Overview',
    expenses: 'Expenses',
    dues: 'Dues & reminders',
    funding: 'Funding & loans',
    reports: 'Reports',
  };

  // Stage budgets are derived from the project's estimated budget using the
  // shares below (the typical split for a home build). When a project has a
  // budget, its own editable split (stage_weights) replaces these defaults;
  // a zero budget shows zero for every stage.
  const STAGES = [
    { id: 'foundation', name: 'Foundation', defaultPct: 14, icon: 'layers', color: '#986a3e', soft: '#f4eadc' },
    { id: 'structure', name: 'Structure', defaultPct: 31, icon: 'building', color: '#2f6f58', soft: '#e6efe9' },
    { id: 'electrical', name: 'Electrical & plumbing', defaultPct: 10, icon: 'bolt', color: '#c16c3c', soft: '#f9eee2' },
    { id: 'flooring', name: 'Flooring', defaultPct: 12, icon: 'grid', color: '#55748f', soft: '#e9eff5' },
    { id: 'interiors', name: 'Interiors', defaultPct: 28, icon: 'sofa', color: '#7c5b9a', soft: '#f0eaf5' },
    { id: 'contingency', name: 'Contingency', defaultPct: 5, icon: 'shield', color: '#77766a', soft: '#eeece6' },
  ];

  const FINANCE_STAGE = { id: 'finance', name: 'Finance / loan', defaultPct: 0, icon: 'bank', color: '#506875', soft: '#e9eef1' };
  const ALL_STAGES = [...STAGES, FINANCE_STAGE];
  const STAGE_MAP = Object.fromEntries(ALL_STAGES.map((stage) => [stage.id, stage]));

  const DEFAULT_STAGE_WEIGHTS = Object.fromEntries(STAGES.map((stage) => [stage.id, stage.defaultPct]));

  // A project's stage_weights may be missing (older rows) or malformed; fall
  // back to the typical split in that case.
  function stageWeightsFrom(input) {
    if (!input || typeof input !== 'object') return { ...DEFAULT_STAGE_WEIGHTS };
    const out = {};
    let sum = 0;
    let valid = true;
    STAGES.forEach((stage) => {
      const value = Number(input[stage.id]);
      if (!Number.isFinite(value) || value < 0 || value > 100) valid = false;
      const rounded = Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0;
      out[stage.id] = rounded;
      sum += rounded;
    });
    return valid && sum > 0 ? out : { ...DEFAULT_STAGE_WEIGHTS };
  }

  function normalizedStageWeights(input) {
    const raw = stageWeightsFrom(input);
    const sum = STAGES.reduce((total, stage) => total + raw[stage.id], 0);
    if (!(sum > 0)) return { ...DEFAULT_STAGE_WEIGHTS };
    const out = {};
    STAGES.forEach((stage) => {
      out[stage.id] = Math.round((raw[stage.id] / sum) * 10000) / 100;
    });
    return out;
  }

  function stageWeightsTotal(weights) {
    return STAGES.reduce((total, stage) => total + (Number(weights && weights[stage.id]) || 0), 0);
  }

  const CATEGORY_ORDER = ['Materials', 'Labour', 'Contractor', 'Approvals', 'Loan EMI', 'Other'];

  const CATEGORY_META = {
    Materials: { icon: 'package', accent: '#a96e3e', soft: '#f5e9dc' },
    Labour: { icon: 'helmet', accent: '#2f7158', soft: '#e8f1eb' },
    Contractor: { icon: 'hammer', accent: '#c05b39', soft: '#f9e8e0' },
    Approvals: { icon: 'file-check', accent: '#54748f', soft: '#e9f0f6' },
    'Loan EMI': { icon: 'bank', accent: '#7b5f9e', soft: '#f0e9f7' },
    Other: { icon: 'receipt', accent: '#6e756d', soft: '#efece5' },
  };

  const LOAN_TYPES = new Set(['home-loan', 'top-up', 'gold', 'other']);
  const OWN_TYPES = new Set(['family', 'savings']);

  const FUND_TYPE_META = {
    'home-loan': { label: 'Home loan', description: 'Bank home loan', color: '#1f5b49' },
    'top-up': { label: 'Top-up loan', description: 'Top-up on home loan', color: '#b4533a' },
    gold: { label: 'Gold loan', description: 'Gold loan', color: '#b18335' },
    family: { label: 'Family support', description: 'Interest-free family support', color: '#d07c4a' },
    savings: { label: 'Personal savings', description: 'Own contribution', color: '#7f8d3a' },
    other: { label: 'Other funding', description: 'Other funding source', color: '#5b7285' },
  };

  const DUE_TYPE_LABEL = {
    emi: 'Loan EMI',
    contractor: 'Contractor',
    supplier: 'Supplier',
    credit: 'On credit',
    other: 'Other',
  };

  const DUE_GROUP_META = {
    overdue: { label: 'Overdue', icon: 'alert' },
    today: { label: 'Today', icon: 'clock' },
    week: { label: 'This week', icon: 'calendar' },
    later: { label: 'Later', icon: 'calendar' },
  };

  /* ───────────────────────── Small helpers ───────────────────────── */

  const icon = (name, extraClass = '') =>
    `<svg class="icon ${extraClass}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

  const escapeHtml = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[char]));

  const uid = (prefix) =>
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

  function newUuid() {
    try {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    } catch (error) {
      // fall through to a UUID-shaped random string
    }
    const hex = (count) => Array.from({ length: count }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    return `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${hex(3)}-${hex(12)}`;
  }

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

  const sum = (list, keyOrFn) =>
    list.reduce((total, item) => {
      let value;
      if (typeof keyOrFn === 'function') value = keyOrFn(item);
      else if (keyOrFn) value = item[keyOrFn];
      else value = item;
      return total + (Number(value) || 0);
    }, 0);

  const inrFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });

  function inr(amount) {
    return inrFormatter.format(Math.round(Number(amount) || 0)).replace(/\u00A0/g, ' ');
  }

  function compactINR(amount) {
    const value = Number(amount) || 0;
    const sign = value < 0 ? '−' : '';
    const absolute = Math.abs(value);

    if (absolute >= 10000000) {
      const cr = (absolute / 10000000).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
      return `${sign}₹${cr} Cr`;
    }
    if (absolute >= 100000) {
      const lakhs = (absolute / 100000).toFixed(1).replace(/\.0$/, '');
      return `${sign}₹${lakhs}L`;
    }
    if (absolute >= 1000) {
      const thousands = (absolute / 1000).toFixed(1).replace(/\.0$/, '');
      return `${sign}₹${thousands}k`;
    }
    return `${sign}${inr(Math.round(absolute))}`;
  }

  function pct(value, digits = 1) {
    const safe = Number.isFinite(value) ? value : 0;
    return `${safe.toFixed(digits).replace(/\.0+$/, '')}%`;
  }

  function formatMetric(value, format = 'compact') {
    const numeric = Number.isFinite(value) ? value : 0;
    if (format === 'inr') return inr(numeric);
    if (format === 'pct0') return pct(numeric, 0);
    if (format === 'pct1') return pct(numeric, 1);
    if (format === 'pct2') return pct(numeric, 2);
    if (format === 'int') return String(Math.round(numeric));
    return compactINR(numeric);
  }

  // Writes the final value immediately and tags the element so screen
  // transitions can replay it as a count-up from zero.
  function setMetric(target, value, format = 'compact') {
    const el = typeof target === 'string' ? $(target) : target;
    if (!el) return;
    const numeric = Number(value);
    const safe = Number.isFinite(numeric) ? numeric : 0;
    el.dataset.count = String(safe);
    el.dataset.format = format;
    el.textContent = formatMetric(safe, format);
  }

  /* ───────────────────────── Dates ───────────────────────── */

  function isoOf(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseISODate(iso) {
    const [y, m, d] = String(iso || '').split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  }

  function dayStart(date = new Date()) {
    const copy = new Date(date);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  function daysAgoISO(days) {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - days);
    return isoOf(date);
  }

  function daysAheadISO(days) {
    return daysAgoISO(-days);
  }

  function todayISO() {
    return daysAgoISO(0);
  }

  function addDaysISO(iso, days) {
    const date = parseISODate(iso);
    date.setDate(date.getDate() + days);
    return isoOf(date);
  }

  function addMonthsISO(iso, months) {
    const date = parseISODate(iso);
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + months);
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, lastDay));
    return isoOf(date);
  }

  function daysFromToday(iso) {
    const target = parseISODate(iso);
    target.setHours(0, 0, 0, 0);
    return Math.round((target - dayStart()) / 86400000);
  }

  function formatDate(iso, options = { day: 'numeric', month: 'short' }) {
    if (!iso) return '—';
    return parseISODate(iso).toLocaleDateString('en-IN', options);
  }

  function formatWeekdayDate(date = new Date()) {
    return date.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function greetingForNow() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function dueInfo(iso) {
    const diff = daysFromToday(iso);
    let label;
    let short;
    let group;

    if (diff < 0) {
      const days = Math.abs(diff);
      label = days === 1 ? 'Overdue by 1 day' : `Overdue by ${days} days`;
      short = `${days}d overdue`;
      group = 'overdue';
    } else if (diff === 0) {
      label = 'Due today';
      short = 'Due today';
      group = 'today';
    } else if (diff === 1) {
      label = 'Due tomorrow';
      short = 'Tomorrow';
      group = 'week';
    } else if (diff <= 7) {
      label = `Due in ${diff} days`;
      short = `In ${diff} days`;
      group = 'week';
    } else if (diff <= 30) {
      label = `Due in ${diff} days`;
      short = `In ${diff} days`;
      group = 'later';
    } else {
      label = `Due ${formatDate(iso)}`;
      short = formatDate(iso);
      group = 'later';
    }

    return {
      diff,
      label,
      short,
      group,
      urgent: diff <= 1,
      tone: diff < 0 ? 'overdue' : diff <= 3 ? 'soon' : 'later',
    };
  }

  function stageMeta(stageId) {
    return STAGE_MAP[stageId] || { id: stageId, name: 'General', icon: 'receipt', color: '#6e756d', soft: '#efece5', budget: 0 };
  }

  function stageLabel(stageId) {
    return stageMeta(stageId).name;
  }

  function initialsFor(name) {
    const cleaned = String(name || '').replace(/[^A-Za-z0-9]/g, '');
    return cleaned.slice(0, 4).toUpperCase() || 'FUND';
  }

  /* ───────────────────────── Supabase backend ─────────────────────────
     Auth, Postgres (via PostgREST) and Storage are called directly with
     fetch so the app stays dependency-free. Only the public anon /
     publishable key is used on the client; row-level security protects
     every row and every bill object. */

  const SUPABASE_CONFIG_KEY = 'homebuild-ledger-supabase';
  const SESSION_KEY = 'homebuild-ledger-session';
  const PROJECT_KEY = 'homebuild-ledger-project';
  const LOCAL_MODE_KEY = 'homebuild-ledger-local-mode';
  const LEGACY_STORAGE_KEY = 'homebuild-ledger-v1';

  function readCaptchaSiteKey() {
    const file = (typeof window.HOMEBUILD_SUPABASE === 'object' && window.HOMEBUILD_SUPABASE) || {};
    return String(file.captchaSiteKey || '').trim();
  }

  function readSupabaseConfig() {
    const file = (typeof window.HOMEBUILD_SUPABASE === 'object' && window.HOMEBUILD_SUPABASE) || {};
    let stored = {};
    try {
      stored = JSON.parse(localStorage.getItem(SUPABASE_CONFIG_KEY) || 'null') || {};
    } catch (error) {
      stored = {};
    }
    const url = String(stored.url || file.url || '').trim().replace(/\/+$/, '');
    const anonKey = String(stored.anonKey || file.anonKey || '').trim();
    return {
      url,
      anonKey,
      captchaSiteKey: readCaptchaSiteKey(),
      configured: /^https?:\/\//i.test(url) && anonKey.length >= 20,
    };
  }

  let config = readSupabaseConfig();
  let session = null;
  let currentUser = null;
  let state = {
    projects: [],
    project: null,
    expenses: [],
    dues: [],
    funds: [],
    duePayments: [],
    budgetRevisions: [],
  };

  /* Two ways to run the app from the same code:
     • Local mode — projects, bills and payments are saved in this browser's
       storage (IndexedDB). It needs no account and no network. When config.js
       is blank (the open-source default) the app opens straight into it.
     • Cloud mode — when config.js carries a Supabase URL and publishable key
       (the public website build), people sign in and their data lives in
       Supabase with row-level security.
     On a cloud build, someone can still choose local mode from the sign-in
     screen; that choice is remembered in localStorage. */

  function readLocalModePreference() {
    try {
      return localStorage.getItem(LOCAL_MODE_KEY) === '1';
    } catch (error) {
      return false;
    }
  }

  function writeLocalModePreference(enabled) {
    try {
      if (enabled) localStorage.setItem(LOCAL_MODE_KEY, '1');
      else localStorage.removeItem(LOCAL_MODE_KEY);
    } catch (error) {
      // Storage can be unavailable in private browsing; the choice still holds for this tab.
    }
  }

  function isLocalMode() {
    return Boolean(session && session.local);
  }

  function createLocalSession() {
    return {
      local: true,
      access_token: '',
      refresh_token: '',
      expires_at: 0,
      user: { id: 'local-device', email: '', user_metadata: { full_name: 'Homeowner' } },
    };
  }

  function loadStoredSession() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (parsed && parsed.access_token && parsed.refresh_token) return parsed;
    } catch (error) {
      // ignore malformed session
    }
    return null;
  }

  function storeSession(next) {
    session = next;
    try {
      if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      else localStorage.removeItem(SESSION_KEY);
    } catch (error) {
      // ignore
    }
  }

  function persistTokenResponse(data) {
    const payload = data && data.session && data.session.access_token ? data.session : data;
    if (!payload || !payload.access_token) return null;
    const expiresIn = Number(payload.expires_in) || 3600;
    const next = {
      access_token: payload.access_token,
      refresh_token: payload.refresh_token || (session && session.refresh_token) || '',
      expires_at: Date.now() + expiresIn * 1000,
      user: payload.user || (session && session.user) || null,
    };
    storeSession(next);
    if (live.active && live.userId && next.user && next.user.id === live.userId) scheduleRealtimeRefresh();
    return next;
  }

  function clearSession(force = false) {
    if (!force) {
      // Another open tab may have rotated the tokens (and stored a newer
      // session) while this tab still held the previous pair. Never wipe the
      // shared session in that case — adopt the newer one instead.
      const stored = loadStoredSession();
      if (session && stored && (stored.refresh_token !== session.refresh_token || stored.access_token !== session.access_token)) {
        session = stored;
        currentUser = stored.user || currentUser;
        return;
      }
    }
    storeSession(null);
    currentUser = null;
  }

  function errorMessage(error) {
    return (error && error.message) || 'Something went wrong. Please try again.';
  }

  async function parseApiError(response) {
    let message = `${response.status} ${response.statusText}`.trim();
    try {
      const body = await response.json();
      const detail = body.error_description || body.msg || body.message || body.error || body.hint;
      if (detail) message = typeof detail === 'string' ? detail : JSON.stringify(detail);
    } catch (error) {
      // response had no JSON body
    }
    const failure = new Error(message);
    failure.status = response.status;
    return failure;
  }

  async function authRequest(path, { method = 'POST', body, token } = {}) {
    if (!config.configured) throw new Error('Supabase is not configured for this build.');
    const headers = { apikey: config.anonKey };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await fetch(`${config.url}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      throw new Error('Could not reach Supabase. Check your connection and project URL.');
    }
    if (!response.ok) throw await parseApiError(response);
    if (response.status === 204) return null;
    const text = await response.text();
    try {
      return text ? JSON.parse(text) : null;
    } catch (error) {
      return null;
    }
  }

  function adoptNewerStoredSession(compared) {
    const stored = loadStoredSession();
    if (!stored || !compared) return null;
    if (stored.refresh_token === compared.refresh_token && stored.access_token === compared.access_token) return null;
    session = stored;
    currentUser = stored.user || currentUser;
    return stored;
  }

  async function refreshSession() {
    // Another tab may already have refreshed. If the stored session is newer
    // and still fresh, use it rather than trying to rotate the stale token.
    const stored = loadStoredSession();
    if (stored && session && (stored.refresh_token !== session.refresh_token || stored.access_token !== session.access_token)) {
      session = stored;
      currentUser = stored.user || currentUser;
      if (session.expires_at && session.expires_at - 60000 > Date.now()) return session;
    }
    const current = session;
    if (!current || !current.refresh_token) throw new Error('Your session has expired.');
    let data;
    try {
      data = await authRequest('/auth/v1/token?grant_type=refresh_token', {
        body: { refresh_token: current.refresh_token },
      });
    } catch (error) {
      // Two tabs can race to refresh the same session. Supabase rotates the
      // refresh token on first use, so the losing tab retries reading storage
      // briefly and adopts the winner's session instead of signing out.
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const newer = adoptNewerStoredSession(current);
        if (newer) return newer;
        await new Promise((resolve) => setTimeout(resolve, 110 + attempt * 90));
      }
      throw error;
    }
    const next = persistTokenResponse(data);
    if (!next) throw new Error('Your session has expired.');
    return next;
  }

  async function ensureFreshSession() {
    if (!session) return null;
    if (isLocalMode()) return session;
    if (session.expires_at && session.expires_at - 60000 > Date.now()) return session;
    try {
      return await refreshSession();
    } catch (error) {
      clearSession();
      return null;
    }
  }

  /* ───────────────────────── Local device storage (IndexedDB) ─────────────────────────
     Local mode mirrors the small slice of the Supabase REST API that the app
     uses (/rest/v1/<table> with eq filters, ordering and inserts/patches/deletes).
     Every data function above goes through apiRequest(), so routing it here
     keeps the same row shapes, mappers and UI code for both modes. Bills are
     stored as blobs in the same IndexedDB database under their local path. */

  const LOCAL_DB_NAME = 'homebuild-ledger-local';
  const LOCAL_DB_VERSION = 1;
  const LOCAL_BILL_STORE = 'bills';
  const LOCAL_TABLES = ['projects', 'funds', 'expenses', 'dues', 'due_payments', 'budget_revisions'];

  // If IndexedDB is blocked (some private-browsing setups), fall back to memory
  // for this tab so the app still opens; a toast warns that changes will not
  // survive a reload.
  const localMemory = { tables: {}, bills: {} };
  let localDbPromise = null;
  let localDbUnavailable = false;
  let localStorageWarningShown = false;
  let localStampMs = 0;

  function localTimestamp() {
    localStampMs = Math.max(Date.now(), localStampMs + 1);
    return new Date(localStampMs).toISOString();
  }

  function openLocalDb() {
    if (localDbUnavailable) return Promise.reject(new Error('Local browser storage is unavailable.'));
    if (localDbPromise) return localDbPromise;
    localDbPromise = new Promise((resolve, reject) => {
      let request;
      try {
        if (typeof indexedDB === 'undefined') throw new Error('This browser does not support IndexedDB.');
        request = indexedDB.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
      } catch (error) {
        localDbUnavailable = true;
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        LOCAL_TABLES.forEach((name) => {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        });
        if (!db.objectStoreNames.contains(LOCAL_BILL_STORE)) {
          db.createObjectStore(LOCAL_BILL_STORE, { keyPath: 'path' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch (error) {
            // ignore
          }
        };
        resolve(db);
      };
      request.onerror = () => {
        localDbUnavailable = true;
        reject(request.error || new Error('Could not open local browser storage.'));
      };
    });
    return localDbPromise;
  }

  async function localBackend() {
    if (localDbUnavailable) return null;
    try {
      return await openLocalDb();
    } catch (error) {
      return null;
    }
  }

  function warnLocalMemoryFallback() {
    if (localStorageWarningShown) return;
    localStorageWarningShown = true;
    window.setTimeout(() => {
      showToast('This browser blocked local storage — changes will be lost when this tab closes.');
    }, 700);
  }

  async function localReadTable(table) {
    const db = await localBackend();
    if (!db) {
      warnLocalMemoryFallback();
      return (localMemory.tables[table] || []).map((row) => ({ ...row }));
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(table, 'readonly');
      const request = tx.objectStore(table).getAll();
      request.onsuccess = () => resolve((request.result || []).map((row) => ({ ...row })));
      request.onerror = () => reject(request.error || new Error('Could not read local data.'));
    });
  }

  async function localStoreRows(table, putRows = [], deleteIds = []) {
    const db = await localBackend();
    if (!db) {
      warnLocalMemoryFallback();
      const removed = new Set(deleteIds);
      const byId = new Map(
        (localMemory.tables[table] || [])
          .filter((row) => !removed.has(row.id))
          .map((row) => [row.id, row])
      );
      putRows.forEach((row) => byId.set(row.id, { ...row }));
      localMemory.tables[table] = [...byId.values()];
      return;
    }
    await new Promise((resolve, reject) => {
      const tx = db.transaction(table, 'readwrite');
      const store = tx.objectStore(table);
      deleteIds.forEach((id) => store.delete(id));
      putRows.forEach((row) => store.put(row));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save to local storage.'));
      tx.onabort = () => reject(tx.error || new Error('Local storage write was cancelled.'));
    });
  }

  async function localSaveBill(record) {
    const db = await localBackend();
    if (!db) {
      warnLocalMemoryFallback();
      localMemory.bills[record.path] = record;
      return;
    }
    await new Promise((resolve, reject) => {
      const tx = db.transaction(LOCAL_BILL_STORE, 'readwrite');
      tx.objectStore(LOCAL_BILL_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save the bill on this device.'));
      tx.onabort = () => reject(tx.error || new Error('Could not save the bill on this device.'));
    });
  }

  async function localReadBill(path) {
    const db = await localBackend();
    if (!db) {
      warnLocalMemoryFallback();
      return localMemory.bills[path] || null;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(LOCAL_BILL_STORE, 'readonly');
      const request = tx.objectStore(LOCAL_BILL_STORE).get(path);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error('Could not read the bill from this device.'));
    });
  }

  async function localDeleteBills(paths) {
    if (!paths || paths.length === 0) return;
    const db = await localBackend();
    if (!db) {
      paths.forEach((path) => {
        delete localMemory.bills[path];
      });
      return;
    }
    await new Promise((resolve, reject) => {
      const tx = db.transaction(LOCAL_BILL_STORE, 'readwrite');
      const store = tx.objectStore(LOCAL_BILL_STORE);
      paths.forEach((path) => store.delete(path));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not remove the bill from this device.'));
      tx.onabort = () => reject(tx.error || new Error('Could not remove the bill from this device.'));
    });
  }

  function localWriteError(error) {
    if (error && (error.name === 'QuotaExceededError' || /quota/i.test(error.message || ''))) {
      return new Error('Local storage is full. Delete some bills or old projects, then try again.');
    }
    return error;
  }

  const LOCAL_ROW_DEFAULTS = {
    projects: () => ({ location: '', area_sqft: 0, budget: 0, stage_weights: null }),
    funds: () => ({
      name: '', type: 'other', interest_rate: 0, sanctioned: 0, received: 0,
      approval_date: null, received_date: null, due_date: null, due_amount: 0, tenure_months: 0, note: '',
    }),
    expenses: () => ({
      vendor: '', category: 'Other', stage: 'structure', payment_mode: null, due_date: null, paid_date: null,
      bill_name: '', bill_path: '', bill_type: '', bill_size: 0,
    }),
    dues: () => ({
      vendor: '', type: 'other', stage: 'structure', status: 'open', note: '',
      expense_id: null, fund_id: null, paid_date: null, payment_mode: null, recurrence: 'none', series_id: null,
    }),
    due_payments: () => ({ payment_mode: 'UPI', note: '' }),
    budget_revisions: () => ({}),
  };

  function localRowMatches(row, params) {
    for (const [key, raw] of params.entries()) {
      if (key === 'select' || key === 'order') continue;
      if (raw.startsWith('eq.')) {
        const expected = raw.slice(3);
        const actual = row[key] == null ? '' : String(row[key]);
        if (actual !== expected) return false;
      }
    }
    return true;
  }

  function localSortRows(rows, order) {
    if (!order) return rows;
    const specs = String(order)
      .split(',')
      .map((part) => {
        const [field, direction = 'asc'] = part.trim().split('.');
        return { field, sign: /^desc$/i.test(direction) ? -1 : 1 };
      })
      .filter((spec) => spec.field);
    if (specs.length === 0) return rows;
    return rows.slice().sort((a, b) => {
      for (const { field, sign } of specs) {
        const av = a[field] == null ? '' : a[field];
        const bv = b[field] == null ? '' : b[field];
        let diff;
        if (typeof av === 'number' && typeof bv === 'number') diff = av - bv;
        else diff = String(av).localeCompare(String(bv));
        if (diff !== 0) return diff * sign;
      }
      return 0;
    });
  }

  async function localValidateProject(row, currentId) {
    const name = String(row.name || '').trim();
    if (name.length < 1 || name.length > 60) {
      throw new Error('Project name must be between 1 and 60 characters.');
    }
    const rows = await localReadTable('projects');
    const clash = rows.some((other) => other.id !== currentId
      && other.user_id === row.user_id
      && String(other.name || '').trim().toLowerCase() === name.toLowerCase());
    if (clash) throw new Error('duplicate key value violates unique constraint "projects_user_name_unique"');
  }

  async function localValidateDueLinks(row) {
    if (row.expense_id) {
      const linked = (await localReadTable('expenses')).some((item) => item.id === row.expense_id
        && item.project_id === row.project_id && item.user_id === row.user_id);
      if (!linked) throw new Error('Linked expense must belong to the same project and user.');
    }
    if (row.fund_id) {
      const linked = (await localReadTable('funds')).some((item) => item.id === row.fund_id
        && item.project_id === row.project_id && item.user_id === row.user_id);
      if (!linked) throw new Error('Linked funding source must belong to the same project and user.');
    }
  }

  async function localDeleteRows(table, targets) {
    if (!targets.length) return;
    const ids = new Set(targets.map((row) => row.id));
    if (table === 'projects') {
      for (const child of ['funds', 'expenses', 'dues', 'due_payments', 'budget_revisions']) {
        const childRows = await localReadTable(child);
        const childIds = childRows.filter((row) => ids.has(row.project_id)).map((row) => row.id);
        if (childIds.length > 0) await localStoreRows(child, [], childIds);
      }
    } else if (table === 'expenses') {
      const unlinked = (await localReadTable('dues'))
        .filter((due) => due.expense_id && ids.has(due.expense_id))
        .map((due) => ({ ...due, expense_id: null }));
      if (unlinked.length > 0) await localStoreRows('dues', unlinked);
    } else if (table === 'funds') {
      const unlinked = (await localReadTable('dues'))
        .filter((due) => due.fund_id && ids.has(due.fund_id))
        .map((due) => ({ ...due, fund_id: null }));
      if (unlinked.length > 0) await localStoreRows('dues', unlinked);
    } else if (table === 'dues') {
      const paymentIds = (await localReadTable('due_payments'))
        .filter((payment) => ids.has(payment.due_id))
        .map((payment) => payment.id);
      if (paymentIds.length > 0) await localStoreRows('due_payments', [], paymentIds);
    }
    await localStoreRows(table, [], [...ids]);
  }

  async function localApiRequest(path, { method = 'GET', body } = {}) {
    const [rawPath, rawQuery = ''] = String(path).split('?');
    const match = /^\/rest\/v1\/([a-z_]+)$/.exec(rawPath);
    const table = match ? match[1] : '';
    if (!LOCAL_TABLES.includes(table)) {
      throw new Error('That action is not available in local mode.');
    }
    const params = new URLSearchParams(rawQuery);
    const verb = String(method || 'GET').toUpperCase();

    if (verb === 'GET') {
      const rows = await localReadTable(table);
      return localSortRows(rows.filter((row) => localRowMatches(row, params)), params.get('order')).map((row) => ({ ...row }));
    }

    if (verb === 'POST') {
      const row = { ...LOCAL_ROW_DEFAULTS[table](), ...(body || {}) };
      if (!row.id) row.id = newUuid();
      if (!row.created_at) row.created_at = localTimestamp();
      if (table === 'projects') await localValidateProject(row, null);
      else if (table === 'dues') await localValidateDueLinks(row);
      try {
        await localStoreRows(table, [row]);
      } catch (error) {
        throw localWriteError(error);
      }
      return [{ ...row }];
    }

    if (verb === 'PATCH') {
      const rows = await localReadTable(table);
      const targets = rows.filter((row) => localRowMatches(row, params));
      const updated = [];
      for (const existing of targets) {
        const next = { ...existing, ...(body || {}) };
        if (table === 'projects') await localValidateProject(next, existing.id);
        else if (table === 'dues') await localValidateDueLinks(next);
        updated.push(next);
      }
      if (updated.length > 0) {
        try {
          await localStoreRows(table, updated);
        } catch (error) {
          throw localWriteError(error);
        }
      }
      return updated.map((row) => ({ ...row }));
    }

    if (verb === 'DELETE') {
      const targets = (await localReadTable(table)).filter((row) => localRowMatches(row, params));
      if (targets.length > 0) {
        try {
          await localDeleteRows(table, targets);
        } catch (error) {
          throw localWriteError(error);
        }
      }
      return null;
    }

    throw new Error('That action is not available in local mode.');
  }

  async function apiRequestRaw(path, { method = 'GET', body, prefer, retry = true } = {}) {
    if (isLocalMode()) return localApiRequest(path, { method, body });
    const active = await ensureFreshSession();
    if (!active) throw new Error('Please sign in again.');
    const headers = { apikey: config.anonKey, Authorization: `Bearer ${active.access_token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
    let response;
    try {
      response = await fetch(`${config.url}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      throw new Error('Network unavailable. Check your connection and try again.');
    }
    if (response.status === 401 && retry) {
      try {
        await refreshSession();
      } catch (error) {
        clearSession();
        throw new Error('Your session has expired. Please sign in again.');
      }
      return apiRequestRaw(path, { method, body, prefer, retry: false });
    }
    if (!response.ok) throw await parseApiError(response);
    if (response.status === 204) return null;
    const text = await response.text();
    try {
      return text ? JSON.parse(text) : null;
    } catch (error) {
      return null;
    }
  }

  // Mutating REST calls are tracked so live-sync refreshes wait until the local
  // write lands in state, and other open sessions are told to refresh.
  async function apiRequest(path, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    if (method === 'GET') return apiRequestRaw(path, options);
    live.pendingMutations += 1;
    live.lastMutationAt = Date.now();
    let succeeded = false;
    try {
      const result = await apiRequestRaw(path, options);
      succeeded = true;
      return result;
    } finally {
      live.pendingMutations = Math.max(0, live.pendingMutations - 1);
      live.lastMutationAt = Date.now();
      if (succeeded) noteLocalMutation();
    }
  }

  const enc = (value) => encodeURIComponent(String(value));
  const num = (value) => Number(value) || 0;

  /* ───────────────────────── Row mappers ───────────────────────── */

  function mapProject(row) {
    const areaSqft = num(row.area_sqft);
    return {
      id: row.id,
      name: row.name || 'Untitled project',
      location: row.location || '',
      areaSqft,
      area: areaSqft > 0 ? `${areaSqft.toLocaleString('en-IN')} sq ft` : '',
      budget: num(row.budget),
      stageWeights: stageWeightsFrom(row.stage_weights),
      createdAt: row.created_at || '',
    };
  }

  function projectMetaText(project) {
    if (!project) return '';
    return [project.location, project.area].filter(Boolean).join(' · ');
  }

  function mapExpense(row) {
    return {
      id: row.id,
      date: row.date || '',
      title: row.description || '',
      vendor: row.vendor || '',
      category: row.category || 'Other',
      stage: row.stage || 'structure',
      mode: row.payment_mode || '',
      amount: num(row.amount),
      paid: row.status === 'paid',
      credit: row.status === 'credit',
      dueDate: row.due_date || null,
      paidDate: row.paid_date || null,
      billName: row.bill_name || '',
      billPath: row.bill_path || '',
      billType: row.bill_type || '',
      billSize: num(row.bill_size),
      createdAt: row.created_at || '',
    };
  }

  function mapDue(row) {
    return {
      id: row.id,
      title: row.title || '',
      amount: num(row.amount),
      dueDate: row.due_date || '',
      vendor: row.vendor || '',
      type: row.type || 'other',
      stage: row.stage || 'structure',
      status: row.status || 'open',
      note: row.note || '',
      expenseId: row.expense_id || null,
      fundId: row.fund_id || null,
      paidDate: row.paid_date || null,
      paidMode: row.payment_mode || '',
      recurrence: row.recurrence === 'monthly' ? 'monthly' : 'none',
      seriesId: row.series_id || null,
      createdAt: row.created_at || '',
    };
  }

  function mapDuePayment(row) {
    return {
      id: row.id,
      dueId: row.due_id || '',
      projectId: row.project_id || '',
      amount: num(row.amount),
      paidOn: row.paid_on || '',
      mode: row.payment_mode || 'UPI',
      note: row.note || '',
      createdAt: row.created_at || '',
    };
  }

  function mapBudgetRevision(row) {
    return {
      id: row.id,
      projectId: row.project_id || '',
      previousBudget: num(row.previous_budget),
      newBudget: num(row.new_budget),
      reason: row.reason || '',
      createdAt: row.created_at || '',
    };
  }

  // A due's paid amount is the sum of its recorded payments. Dues settled
  // before partial payments existed have status 'paid' with no payment rows.
  function duePaymentsFor(dueId) {
    return state.duePayments
      .filter((payment) => payment.dueId === dueId)
      .sort((a, b) => String(a.paidOn).localeCompare(String(b.paidOn)) || String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  function duePaidAmount(due) {
    if (!due) return 0;
    const payments = duePaymentsFor(due.id);
    if (payments.length > 0) return Math.min(due.amount, roundMoney(sum(payments, 'amount')));
    return due.status === 'paid' ? due.amount : 0;
  }

  function dueRemaining(due) {
    if (!due) return 0;
    if (due.status === 'paid') return 0;
    return Math.max(0, roundMoney(due.amount - duePaidAmount(due)));
  }

  function mapFund(row) {
    return {
      id: row.id,
      name: row.name || '',
      type: row.type || 'other',
      rate: num(row.interest_rate),
      sanctioned: num(row.sanctioned),
      received: num(row.received),
      approvalDate: row.approval_date || '',
      receivedDate: row.received_date || '',
      dueDate: row.due_date || '',
      dueAmount: num(row.due_amount),
      tenureMonths: num(row.tenure_months),
      note: row.note || '',
      createdAt: row.created_at || '',
    };
  }

  /* ───────────────────────── Auth ───────────────────────── */

  function withCaptchaToken(body, captchaToken) {
    if (captchaToken) body.gotrue_meta_security = { captcha_token: captchaToken };
    return body;
  }

  async function signInWithPassword(email, password, captchaToken) {
    const data = await authRequest('/auth/v1/token?grant_type=password', {
      body: withCaptchaToken({ email, password }, captchaToken),
    });
    const next = persistTokenResponse(data);
    if (!next) throw new Error('Sign in failed. Check your email and password.');
    return next;
  }

  function appBaseUrl() {
    if (!/^https?:$/i.test(location.protocol)) return '';
    return `${location.origin}${location.pathname}`;
  }

  async function signUpWithPassword(email, password, fullName, captchaToken) {
    const body = withCaptchaToken({ email, password, data: { full_name: fullName } }, captchaToken);
    const redirectTo = appBaseUrl();
    // Supabase sends the confirmation link back here. The app then shows a
    // dedicated confirmation page asking the person to close that tab and go
    // back to the app, where the stored session opens the workspace.
    if (redirectTo) {
      body.options = { emailRedirectTo: `${redirectTo}?confirmed=1` };
    }
    const data = await authRequest('/auth/v1/signup', { body });
    const payload = data && data.session && data.session.access_token ? data.session : data;
    if (payload && payload.access_token) {
      persistTokenResponse({ ...payload, user: payload.user || (data && data.user) });
      return { signedIn: true };
    }
    return { signedIn: false };
  }

  async function restoreSession() {
    session = loadStoredSession();
    if (!session) return null;
    if (!session.expires_at || session.expires_at - 60000 <= Date.now()) {
      try {
        await refreshSession();
      } catch (error) {
        clearSession();
        return null;
      }
    }
    try {
      const user = await authRequest('/auth/v1/user', { method: 'GET', token: session.access_token });
      if (!user || !user.id) {
        clearSession();
        return null;
      }
      session.user = user;
      storeSession(session);
      return session;
    } catch (error) {
      clearSession();
      return null;
    }
  }

  async function signOutSession() {
    const active = session;
    if (active && active.access_token) {
      try {
        await authRequest('/auth/v1/logout', { method: 'POST', token: active.access_token });
      } catch (error) {
        // Local sign-out still proceeds if the server session is already gone.
      }
    }
    clearSession(true);
  }

  /* ───────────────────────── Email confirmation callback ───────────────────────── */

  function readAuthCallback() {
    const search = new URLSearchParams(location.search);
    const hash = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    const pick = (key) => hash.get(key) || search.get(key) || '';
    const accessToken = pick('access_token');
    const refreshToken = pick('refresh_token');
    const type = pick('type');
    const error = pick('error');
    const errorDescription = pick('error_description') || pick('error_code');
    const confirmed = search.get('confirmed') === '1' || hash.get('confirmed') === '1' || Boolean(hash.get('code'));
    if (!accessToken && !refreshToken && !error && !type && !confirmed) return null;
    return {
      accessToken,
      refreshToken,
      type,
      error,
      errorDescription,
      expiresIn: Number(pick('expires_in')) || 3600,
      confirmed,
    };
  }

  function clearAuthCallbackUrl() {
    try {
      window.history.replaceState(null, '', location.pathname);
    } catch (error) {
      // ignore
    }
  }

  async function resolveAuthCallback(callback) {
    if (callback.error) {
      const raw = String(callback.errorDescription || callback.error).replace(/\+/g, ' ');
      let message = 'This confirmation link could not be verified. Sign in from the app to request a new email.';
      if (/expired|invalid/i.test(raw)) message = 'This confirmation link has expired or was already used. Sign in from the app to continue.';
      return { kind: 'error', title: 'Link expired', message };
    }
    if (callback.accessToken && callback.refreshToken) {
      const next = persistTokenResponse({
        access_token: callback.accessToken,
        refresh_token: callback.refreshToken,
        expires_in: callback.expiresIn,
      });
      if (!next) return { kind: 'error', title: 'Link expired', message: 'This confirmation link could not be verified. Sign in from the app to continue.' };
      try {
        const user = await authRequest('/auth/v1/user', { method: 'GET', token: next.access_token });
        if (!user || !user.id) throw new Error('Could not load your account.');
        next.user = user;
        storeSession(next);
        return { kind: 'success', title: 'Email confirmed', message: 'Your email is confirmed and your HomeBuild Ledger account is ready.' };
      } catch (error) {
        clearSession();
        return { kind: 'error', title: 'Link expired', message: 'Your confirmation link has expired or was already used. Sign in from the app to continue.' };
      }
    }
    return {
      kind: 'no-session',
      title: 'Email confirmed',
      message: 'Your email is confirmed and your HomeBuild Ledger account is ready.',
    };
  }

  function showConfirmScreen(outcome) {
    const screen = $('#confirmScreen');
    if (!screen) return;
    screen.hidden = false;
    document.body.classList.add('is-auth');
    const auth = $('#authScreen');
    if (auth) auth.hidden = true;
    const error = outcome.kind === 'error';
    $('#confirmStatusIcon').classList.toggle('is-error', error);
    $('#confirmStatusIcon').innerHTML = `<svg class="icon"><use href="#i-${error ? 'alert' : 'check'}"/></svg>`;
    $('#confirmEyebrowLabel').textContent = error ? 'Confirmation problem' : 'Account confirmed';
    $('#confirmHeading').textContent = outcome.title || (error ? 'Link expired' : 'Email confirmed');
    $('#confirmBody').textContent = outcome.message;
    const hint = $('#confirmCloseHint');
    if (hint) {
      hint.textContent = outcome.kind === 'success'
        ? 'Close this tab and go back to the app.'
        : error
          ? 'Close this tab and go back to the app to sign in.'
          : 'Close this tab and go back to the app and sign in.';
    }
    screen.dataset.kind = outcome.kind;
  }

  /* ───────────────────────── Workspace data ───────────────────────── */

  function currentUserId() {
    if (!session || !session.user || !session.user.id) throw new Error('Please sign in again.');
    return session.user.id;
  }

  async function fetchProjects() {
    const rows = await apiRequest('/rest/v1/projects?select=*&order=created_at.asc');
    return (rows || []).map(mapProject);
  }

  // Projects saved before stage_weights existed (schema not yet re-run) must
  // keep working: if PostgREST reports the missing column, retry without it
  // and fall back to the default split until the schema is re-run.
  function isMissingStageWeightsColumn(error) {
    return /stage_weights/i.test(error && error.message ? error.message : '');
  }

  function isMissingRelationOrColumn(error) {
    const message = error && error.message ? error.message : '';
    return /PGRST205|42P01|42703|404|does not exist|Could not find the table|schema cache/i.test(message);
  }

  async function createProjectRow(input) {
    const body = {
      user_id: currentUserId(),
      name: input.name,
      location: input.location || '',
      area_sqft: input.areaSqft || 0,
      budget: input.budget || 0,
      stage_weights: input.stageWeights || null,
    };
    let rows;
    try {
      rows = await apiRequest('/rest/v1/projects', {
        method: 'POST',
        prefer: 'return=representation',
        body,
      });
    } catch (error) {
      if (!isMissingStageWeightsColumn(error)) throw error;
      const { stage_weights, ...withoutWeights } = body;
      rows = await apiRequest('/rest/v1/projects', {
        method: 'POST',
        prefer: 'return=representation',
        body: withoutWeights,
      });
    }
    if (!rows || !rows[0]) throw new Error('The project could not be created.');
    return mapProject(rows[0]);
  }

  async function updateProjectRow(id, input) {
    const patch = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.location !== undefined) patch.location = input.location;
    if (input.areaSqft !== undefined) patch.area_sqft = input.areaSqft;
    if (input.budget !== undefined) patch.budget = input.budget;
    if (input.stageWeights !== undefined) patch.stage_weights = input.stageWeights;
    let rows;
    try {
      rows = await apiRequest(`/rest/v1/projects?id=eq.${enc(id)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: patch,
      });
    } catch (error) {
      if (!isMissingStageWeightsColumn(error)) throw error;
      const { stage_weights, ...withoutWeights } = patch;
      rows = await apiRequest(`/rest/v1/projects?id=eq.${enc(id)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: withoutWeights,
      });
    }
    if (!rows || !rows[0]) throw new Error('The project could not be updated.');
    return mapProject(rows[0]);
  }

  async function updateProjectBudget(projectId, budget) {
    const rows = await apiRequest(`/rest/v1/projects?id=eq.${enc(projectId)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: { budget },
    });
    return rows && rows[0] ? mapProject(rows[0]) : null;
  }

  async function fetchProjectData(projectId) {
    const scope = `project_id=eq.${enc(projectId)}`;
    const optional = (promise) => promise.catch((error) => {
      if (isMissingRelationOrColumn(error)) return [];
      throw error;
    });
    const [expenseRows, dueRows, fundRows, paymentRows, revisionRows] = await Promise.all([
      apiRequest(`/rest/v1/expenses?select=*&${scope}&order=date.desc,created_at.desc`),
      apiRequest(`/rest/v1/dues?select=*&${scope}&order=due_date.asc,created_at.asc`),
      apiRequest(`/rest/v1/funds?select=*&${scope}&order=created_at.asc`),
      optional(apiRequest(`/rest/v1/due_payments?select=*&${scope}&order=paid_on.asc,created_at.asc`)),
      optional(apiRequest(`/rest/v1/budget_revisions?select=*&${scope}&order=created_at.asc`)),
    ]);
    return {
      expenses: (expenseRows || []).map(mapExpense),
      dues: (dueRows || []).map(mapDue),
      funds: (fundRows || []).map(mapFund),
      duePayments: (paymentRows || []).map(mapDuePayment),
      budgetRevisions: (revisionRows || []).map(mapBudgetRevision),
    };
  }

  async function insertExpenseRow(expense) {
    const rows = await apiRequest('/rest/v1/expenses', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        project_id: state.project.id,
        user_id: currentUserId(),
        date: expense.date,
        description: expense.title,
        vendor: expense.vendor || '',
        category: expense.category,
        stage: expense.stage,
        payment_mode: expense.credit ? null : expense.mode || null,
        amount: expense.amount,
        status: expense.credit ? 'credit' : 'paid',
        due_date: expense.credit ? expense.dueDate || null : null,
        paid_date: expense.credit ? null : expense.date,
        bill_name: expense.billName || '',
        bill_path: expense.billPath || '',
        bill_type: expense.billType || '',
        bill_size: expense.billSize || 0,
      },
    });
    if (!rows || !rows[0]) throw new Error('The expense could not be saved.');
    return mapExpense(rows[0]);
  }

  async function patchExpenseRow(id, patch) {
    const rows = await apiRequest(`/rest/v1/expenses?id=eq.${enc(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    return rows && rows[0] ? mapExpense(rows[0]) : null;
  }

  async function insertDueRow(due) {
    const rows = await apiRequest('/rest/v1/dues', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        project_id: state.project.id,
        user_id: currentUserId(),
        title: due.title,
        amount: due.amount,
        due_date: due.dueDate,
        vendor: due.vendor || '',
        type: due.type,
        stage: due.stage,
        status: 'open',
        note: due.note || '',
        expense_id: due.expenseId || null,
        fund_id: due.fundId || null,
        recurrence: due.recurrence === 'monthly' ? 'monthly' : 'none',
        series_id: due.seriesId || null,
      },
    });
    if (!rows || !rows[0]) throw new Error('The payment reminder could not be saved.');
    const saved = mapDue(rows[0]);
    markReminderSeen(saved);
    return saved;
  }

  // Re-insert helpers used by Undo after a delete, preserving the original id
  // so linked dues, bills and payment history reconnect exactly.
  async function restoreExpenseRow(expense) {
    const rows = await apiRequest('/rest/v1/expenses', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        id: expense.id,
        project_id: state.project.id,
        user_id: currentUserId(),
        date: expense.date,
        description: expense.title,
        vendor: expense.vendor || '',
        category: expense.category,
        stage: expense.stage,
        payment_mode: expense.credit ? null : expense.mode || null,
        amount: expense.amount,
        status: expense.credit ? 'credit' : 'paid',
        due_date: expense.credit ? expense.dueDate || null : null,
        paid_date: expense.credit ? null : expense.paidDate || expense.date,
        bill_name: expense.billName || '',
        bill_path: expense.billPath || '',
        bill_type: expense.billType || '',
        bill_size: expense.billSize || 0,
      },
    });
    if (!rows || !rows[0]) throw new Error('The expense could not be restored.');
    return mapExpense(rows[0]);
  }

  async function restoreDueRow(due) {
    const rows = await apiRequest('/rest/v1/dues', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        id: due.id,
        project_id: state.project.id,
        user_id: currentUserId(),
        title: due.title,
        amount: due.amount,
        due_date: due.dueDate,
        vendor: due.vendor || '',
        type: due.type,
        stage: due.stage,
        status: due.status || 'open',
        note: due.note || '',
        expense_id: due.expenseId || null,
        fund_id: due.fundId || null,
        paid_date: due.paidDate || null,
        payment_mode: due.paidMode || null,
        recurrence: due.recurrence === 'monthly' ? 'monthly' : 'none',
        series_id: due.seriesId || null,
      },
    });
    if (!rows || !rows[0]) throw new Error('The payment reminder could not be restored.');
    return mapDue(rows[0]);
  }

  async function restoreDuePaymentRow(payment) {
    const rows = await apiRequest('/rest/v1/due_payments', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        id: payment.id,
        due_id: payment.dueId,
        project_id: state.project.id,
        user_id: currentUserId(),
        amount: payment.amount,
        paid_on: payment.paidOn,
        payment_mode: payment.mode || 'UPI',
        note: payment.note || '',
      },
    });
    if (!rows || !rows[0]) throw new Error('The payment record could not be restored.');
    return mapDuePayment(rows[0]);
  }

  // Remove-forever helpers support "Delete" + "Undo" flows; the bill object
  // itself stays in storage so an undo can bring the attached receipt back.
  async function deleteExpenseById(expenseId) {
    await deleteRowById('expenses', expenseId);
  }

  async function deleteDueById(dueId) {
    await deleteRowById('dues', dueId);
  }

  async function patchDueRow(id, patch) {
    const rows = await apiRequest(`/rest/v1/dues?id=eq.${enc(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    return rows && rows[0] ? mapDue(rows[0]) : null;
  }

  async function insertDuePaymentRow(payment) {
    const rows = await apiRequest('/rest/v1/due_payments', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        due_id: payment.dueId,
        project_id: state.project.id,
        user_id: currentUserId(),
        amount: roundMoney(payment.amount),
        paid_on: payment.paidOn,
        payment_mode: payment.mode || 'UPI',
        note: payment.note || '',
      },
    });
    if (!rows || !rows[0]) throw new Error('The payment could not be recorded.');
    return mapDuePayment(rows[0]);
  }

  async function insertBudgetRevisionRow(revision) {
    const rows = await apiRequest('/rest/v1/budget_revisions', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        project_id: revision.projectId || state.project.id,
        user_id: currentUserId(),
        previous_budget: roundMoney(revision.previousBudget),
        new_budget: roundMoney(revision.newBudget),
        reason: revision.reason,
      },
    });
    if (!rows || !rows[0]) throw new Error('The budget revision could not be recorded.');
    return mapBudgetRevision(rows[0]);
  }

  async function insertFundRow(fund) {
    const rows = await apiRequest('/rest/v1/funds', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        project_id: state.project.id,
        user_id: currentUserId(),
        name: fund.name,
        type: fund.type,
        interest_rate: fund.rate,
        sanctioned: fund.sanctioned,
        received: fund.received,
        approval_date: fund.approvalDate || null,
        received_date: fund.receivedDate || null,
        due_date: fund.dueDate || null,
        due_amount: fund.dueAmount || 0,
        tenure_months: fund.tenureMonths || 0,
        note: fund.note || '',
      },
    });
    if (!rows || !rows[0]) throw new Error('The funding source could not be saved.');
    return mapFund(rows[0]);
  }

  async function patchFundRow(id, patch) {
    const rows = await apiRequest(`/rest/v1/funds?id=eq.${enc(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    return rows && rows[0] ? mapFund(rows[0]) : null;
  }

  async function deleteRowById(table, id) {
    await apiRequest(`/rest/v1/${table}?id=eq.${enc(id)}`, { method: 'DELETE' });
  }

  async function deleteRows(table, projectId) {
    await apiRequest(`/rest/v1/${table}?project_id=eq.${enc(projectId)}`, { method: 'DELETE' });
  }

  /* ───────────────────────── Live sync, realtime & notifications ─────────────────────────
     Open sessions stay current through three layers:
     1. Supabase Realtime (postgres_changes) when the WebSocket channel is available.
     2. BroadcastChannel for instant refresh between tabs in this browser.
     3. Polling + focus / visibility / online refreshes as a fallback.
     Remote changes are diffed against the local snapshot so alerts can say what
     changed. Due reminders are checked locally while the app is open. */

  const SYNC_INTERVAL_MS = 15000;
  const REMINDER_INTERVAL_MS = 60000;
  const NOTIFIED_KEY = 'homebuild-ledger-notified';
  const REALTIME_TABLES = ['projects', 'expenses', 'dues', 'funds', 'due_payments', 'budget_revisions'];
  const REALTIME_CHANNEL = 'realtime:homebuild-ledger';
  const TAB_ID = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const live = {
    active: false,
    userId: '',
    pendingMutations: 0,
    lastMutationAt: 0,
    localVersion: 0,
    refreshSeq: 0,
    refreshing: null,
    refreshQueued: false,
    queuedDelay: 60,
    pollTimer: null,
    reminderTimer: null,
    broadcast: null,
    broadcastTimer: null,
    pendingBroadcast: false,
    socket: null,
    joined: false,
    joinRef: '',
    refSeq: 0,
    joinTimeout: null,
    heartbeatTimer: null,
    reconnectTimer: null,
    reconnectAttempt: 0,
    authTimer: null,
    lastMessageAt: 0,
    lastRefreshAt: 0,
    usingRealtime: false,
    status: 'ready',
  };

  const reminderMemory = new Map();
  let realtimeGeneration = 0;

  function setLiveStatus(status) {
    live.status = status;
    const el = $('#liveSyncStatus');
    if (!el) return;
    const labels = {
      live: 'Live sync connected',
      polling: 'Auto-sync on',
      offline: 'Offline — retrying sync',
      local: 'Saved on this device',
      ready: 'Live sync ready',
    };
    el.innerHTML = `<i class="live-dot"></i>${labels[status] || labels.ready}`;
    el.classList.toggle('is-live', status === 'live' || status === 'polling' || status === 'local');
    el.classList.toggle('is-offline', status === 'offline');
  }

  /* ── System + in-app notifications ── */

  function notificationPermission() {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission || 'default';
  }

  function refreshNotificationUi() {
    const button = $('#enableNotificationsBtn');
    const label = $('#notificationsBtnLabel');
    if (!button || !label) return;
    const permission = notificationPermission();
    button.classList.toggle('is-on', permission === 'granted');
    button.classList.toggle('is-blocked', permission === 'denied' || permission === 'unsupported');
    if (permission === 'granted') label.textContent = 'Notifications on';
    else if (permission === 'denied') label.textContent = 'Notifications blocked';
    else if (permission === 'unsupported') label.textContent = 'Notifications unavailable';
    else label.textContent = 'Enable notifications';
  }

  function showSystemNotification(title, body, options = {}) {
    if (notificationPermission() !== 'granted') return false;
    const hash = options.hash || '';
    const payload = {
      body: String(body || ''),
      tag: options.tag || 'homebuild-ledger-sync',
      icon: 'assets/icon.svg',
      badge: 'assets/icon.svg',
      data: { url: hash ? `./${hash}` : './', hash },
    };
    try {
      const note = new Notification(title, payload);
      note.onclick = () => {
        try {
          window.focus();
          if (hash) location.hash = hash;
          note.close();
        } catch (error) {
          // ignore click handling issues
        }
      };
      return true;
    } catch (error) {
      // Some mobile browsers only allow notifications through the service worker.
    }
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready
          .then((registration) => registration.showNotification(title, payload))
          .catch(() => {});
        return true;
      }
    } catch (error) {
      // ignore
    }
    return false;
  }

  async function handleEnableNotifications() {
    closeProfileMenu();
    let permission = notificationPermission();
    if (permission === 'unsupported') {
      showToast('This browser does not support notifications.');
      return;
    }
    if (permission === 'denied') {
      showToast('Notifications are blocked in your browser site settings.');
      return;
    }
    if (permission === 'granted') {
      refreshNotificationUi();
      showToast('Notifications are already on for reminders and sync updates.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      permission = result || notificationPermission();
    } catch (error) {
      permission = notificationPermission();
    }
    refreshNotificationUi();
    if (permission === 'granted') {
      showToast('Notifications enabled for payment reminders and sync updates.');
      showSystemNotification(
        'HomeBuild Ledger notifications on',
        'You’ll be alerted about due payments and synced changes while HomeBuild Ledger is open.',
        { tag: 'homebuild-ledger-welcome' }
      );
    } else if (permission === 'denied') {
      showToast('Notifications stayed off. You can enable them later in browser site settings.');
    } else {
      showToast('Notifications were not enabled.');
    }
  }

  /* ── Due-date reminders (today / tomorrow / overdue) ── */

  function reminderStorageKey() {
    const uidValue = live.userId || (session && session.user && session.user.id) || 'guest';
    return `${NOTIFIED_KEY}:${uidValue}`;
  }

  function dueReminderKey(due, projectId) {
    return `${projectId || ''}:${due.id}:${due.dueDate}`;
  }

  function readNotifiedDueKeys() {
    const today = todayISO();
    const storageKey = reminderStorageKey();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved && saved.day === today && Array.isArray(saved.keys)) {
        reminderMemory.set(storageKey, { day: today, keys: new Set(saved.keys) });
        return new Set(saved.keys);
      }
    } catch (error) {
      // fall through to in-memory tracking
    }
    const memory = reminderMemory.get(storageKey);
    if (memory && memory.day === today) return new Set(memory.keys);
    return new Set();
  }

  function writeNotifiedDueKeys(keys) {
    const today = todayISO();
    const storageKey = reminderStorageKey();
    reminderMemory.set(storageKey, { day: today, keys: new Set(keys) });
    try {
      localStorage.setItem(storageKey, JSON.stringify({ day: today, keys: [...keys] }));
    } catch (error) {
      // storage can be unavailable; in-memory keys still prevent repeats in this tab
    }
  }

  // Records created from this tab shouldn't immediately re-alert the person
  // who just entered them; remote / existing reminders still alert normally.
  function markReminderSeen(due) {
    if (!due || !due.dueDate || !state.project) return;
    if (daysFromToday(due.dueDate) > 1) return;
    const keys = readNotifiedDueKeys();
    keys.add(dueReminderKey(due, state.project.id));
    writeNotifiedDueKeys(keys);
  }

  function checkDueReminders() {
    if (!session || !state.project) return [];
    const projectId = state.project.id;
    const keys = readNotifiedDueKeys();
    const dueSoon = state.dues
      .filter((due) => due.status === 'open' && due.dueDate && daysFromToday(due.dueDate) <= 1)
      .sort((a, b) => daysFromToday(a.dueDate) - daysFromToday(b.dueDate) || a.amount - b.amount);
    const fresh = dueSoon.filter((due) => !keys.has(dueReminderKey(due, projectId)));
    if (fresh.length === 0) return [];
    fresh.forEach((due) => keys.add(dueReminderKey(due, projectId)));
    writeNotifiedDueKeys(keys);
    const lines = fresh.map((due) => {
      const info = dueInfo(due.dueDate);
      const balance = dueRemaining(due);
      if (info.diff < 0) return `Overdue: ${due.title} · ${compactINR(balance)} (${Math.abs(info.diff)}d)`;
      if (info.diff === 0) return `Due today: ${due.title} · ${compactINR(balance)}`;
      return `Due tomorrow: ${due.title} · ${compactINR(balance)}`;
    });
    if (lines.length === 1) showToast(`Payment reminder · ${lines[0]}`);
    else showToast(`Payment reminders · ${lines[0]} · +${lines.length - 1} more`);
    showSystemNotification(
      lines.length === 1 ? 'Payment reminder' : `${lines.length} payment reminders`,
      lines.slice(0, 4).join('\n'),
      { tag: 'homebuild-ledger-due-reminders', hash: '#dues' }
    );
    return lines;
  }

  /* ── Local mutation tracking + same-browser tab broadcast ── */

  function noteLocalMutation() {
    live.localVersion += 1;
    if (!live.active) return;
    live.pendingBroadcast = true;
    if (live.broadcastTimer) return;
    live.broadcastTimer = window.setTimeout(() => {
      live.broadcastTimer = null;
      if (!live.pendingBroadcast || !live.active) return;
      live.pendingBroadcast = false;
      try {
        if (live.broadcast) live.broadcast.postMessage({ type: 'changed', from: TAB_ID, at: Date.now() });
      } catch (error) {
        // BroadcastChannel is a best-effort acceleration; polling still covers it.
      }
    }, 90);
  }

  /* ── Snapshot comparison, change summaries & applying remote updates ── */

  function projectSignature(project) {
    if (!project) return '';
    return JSON.stringify([project.id, project.name, project.location, project.areaSqft, project.budget]);
  }

  function expenseSignature(expense) {
    return JSON.stringify([
      expense.date, expense.title, expense.vendor, expense.category, expense.stage, expense.amount,
      Boolean(expense.credit), Boolean(expense.paid), expense.mode, expense.dueDate || '', expense.paidDate || '',
      expense.billName || '', expense.billPath || '', expense.billType || '', expense.billSize || 0,
    ]);
  }

  function dueSignature(due) {
    return JSON.stringify([
      due.title, due.amount, due.dueDate, due.vendor || '', due.type, due.stage, due.status, due.note || '',
      due.expenseId || '', due.fundId || '', due.paidDate || '', due.paidMode || '',
      due.recurrence || 'none', due.seriesId || '',
    ]);
  }

  function duePaymentSignature(payment) {
    return JSON.stringify([payment.dueId, payment.amount, payment.paidOn, payment.mode || '', payment.note || '']);
  }

  function budgetRevisionSignature(revision) {
    return JSON.stringify([revision.previousBudget, revision.newBudget, revision.reason || '']);
  }

  function fundSignature(fund) {
    return JSON.stringify([
      fund.name, fund.type, fund.rate, fund.sanctioned, fund.received,
      fund.approvalDate || '', fund.receivedDate || '', fund.dueDate || '', fund.dueAmount,
      fund.tenureMonths || 0, fund.note || '',
    ]);
  }

  function snapshotSignature(snapshot) {
    return JSON.stringify({
      projects: (snapshot.projects || []).map((project) => projectSignature(project)),
      project: projectSignature(snapshot.project),
      expenses: (snapshot.expenses || []).map((expense) => [expense.id, expenseSignature(expense)]),
      dues: (snapshot.dues || []).map((due) => [due.id, dueSignature(due)]),
      funds: (snapshot.funds || []).map((fund) => [fund.id, fundSignature(fund)]),
      duePayments: (snapshot.duePayments || []).map((payment) => [payment.id, duePaymentSignature(payment)]),
      budgetRevisions: (snapshot.budgetRevisions || []).map((revision) => [revision.id, budgetRevisionSignature(revision)]),
    });
  }

  function dueSummaryText(due) {
    const info = dueInfo(due.dueDate);
    let when;
    if (info.diff < 0) when = `${Math.abs(info.diff)}d overdue`;
    else if (info.diff === 0) when = 'due today';
    else if (info.diff === 1) when = 'due tomorrow';
    else when = `due ${formatDate(due.dueDate)}`;
    return `${due.title} · ${compactINR(dueRemaining(due))} · ${when}`;
  }

  function describeSnapshotChanges(prev, next) {
    const lines = [];
    const prevProjects = new Map((prev.projects || []).map((project) => [project.id, project]));
    const nextProjects = new Map((next.projects || []).map((project) => [project.id, project]));
    for (const project of next.projects || []) {
      if (!prevProjects.has(project.id)) lines.push(`New project: ${project.name}`);
    }
    for (const project of prev.projects || []) {
      if (!nextProjects.has(project.id)) lines.push(`Project removed: ${project.name}`);
    }
    const prevProjectId = prev.project ? prev.project.id : '';
    const nextProjectId = next.project ? next.project.id : '';
    if (prevProjectId !== nextProjectId) {
      if (next.project) lines.push(`Switched to ${next.project.name}`);
      return lines;
    }
    if (next.project && prev.project && projectSignature(prev.project) !== projectSignature(next.project)) {
      lines.push(`Project updated: ${next.project.name}`);
    }

    const prevExpenses = new Map((prev.expenses || []).map((item) => [item.id, item]));
    const nextExpenseIds = new Set((next.expenses || []).map((item) => item.id));
    for (const item of next.expenses || []) {
      const before = prevExpenses.get(item.id);
      if (!before) {
        lines.push(`New expense: ${item.title} · ${compactINR(item.amount)}${item.credit ? ' on credit' : ''}`);
      } else if (expenseSignature(before) !== expenseSignature(item)) {
        lines.push(`Expense updated: ${item.title} · ${compactINR(item.amount)}`);
      }
    }
    for (const item of prev.expenses || []) {
      if (!nextExpenseIds.has(item.id)) lines.push(`Expense removed: ${item.title}`);
    }

    const prevDues = new Map((prev.dues || []).map((item) => [item.id, item]));
    const nextDueIds = new Set((next.dues || []).map((item) => item.id));
    for (const item of next.dues || []) {
      const before = prevDues.get(item.id);
      if (!before) {
        if (item.status === 'open') lines.push(`New reminder: ${dueSummaryText(item)}`);
      } else if (dueSignature(before) !== dueSignature(item)) {
        if (before.status === 'open' && item.status === 'paid') {
          lines.push(`Reminder paid: ${item.title} · ${compactINR(item.amount)}`);
        } else if (before.status === 'open' && item.status === 'open') {
          lines.push(`Reminder updated: ${dueSummaryText(item)}`);
        }
      }
    }
    for (const item of prev.dues || []) {
      if (!nextDueIds.has(item.id) && item.status === 'open') lines.push(`Reminder removed: ${item.title}`);
    }

    const prevFunds = new Map((prev.funds || []).map((item) => [item.id, item]));
    const nextFundIds = new Set((next.funds || []).map((item) => item.id));
    for (const item of next.funds || []) {
      const before = prevFunds.get(item.id);
      if (!before) lines.push(`New funding: ${item.name} · ${compactINR(item.received)} received`);
      else if (fundSignature(before) !== fundSignature(item)) lines.push(`Funding updated: ${item.name}`);
    }
    for (const item of prev.funds || []) {
      if (!nextFundIds.has(item.id)) lines.push(`Funding removed: ${item.name}`);
    }

    const prevPayments = new Map((prev.duePayments || []).map((item) => [item.id, item]));
    for (const item of next.duePayments || []) {
      const before = prevPayments.get(item.id);
      if (!before) {
        const due = (next.dues || []).find((entry) => entry.id === item.dueId);
        lines.push(`Payment recorded: ${due ? due.title : 'due'} · ${compactINR(item.amount)}`);
      }
    }
    const prevRevisions = new Map((prev.budgetRevisions || []).map((item) => [item.id, item]));
    for (const item of next.budgetRevisions || []) {
      if (!prevRevisions.has(item.id)) {
        lines.push(`Budget revised: ${compactINR(item.previousBudget)} → ${compactINR(item.newBudget)}`);
      }
    }
    return lines;
  }

  function announceSyncChanges(lines) {
    const unique = [...new Set(lines.filter(Boolean))];
    if (unique.length === 0) return;
    const shown = unique.slice(0, 2).join(' · ');
    const extra = unique.length > 2 ? ` · +${unique.length - 2} more` : '';
    showToast(`Synced · ${shown}${extra}`);
    showSystemNotification('HomeBuild Ledger updated', unique.slice(0, 4).join('\n'), { tag: 'homebuild-ledger-sync' });
  }

  function applyServerSnapshot({ projects, activeId, data, announce = true }) {
    const prev = {
      projects: state.projects,
      project: state.project,
      expenses: state.expenses,
      dues: state.dues,
      funds: state.funds,
      duePayments: state.duePayments,
      budgetRevisions: state.budgetRevisions,
    };
    const nextProject = activeId ? projects.find((project) => project.id === activeId) || null : null;
    const next = {
      projects,
      project: nextProject,
      expenses: data.expenses || [],
      dues: data.dues || [],
      funds: data.funds || [],
      duePayments: data.duePayments || [],
      budgetRevisions: data.budgetRevisions || [],
    };
    if (snapshotSignature(prev) === snapshotSignature(next)) return false;

    const prevProjectId = prev.project ? prev.project.id : '';
    const nextProjectId = next.project ? next.project.id : '';
    const projectChanged = prevProjectId !== nextProjectId;
    const lines = describeSnapshotChanges(prev, next);

    state.projects = projects;
    state.project = nextProject;
    state.expenses = next.expenses;
    state.dues = next.dues;
    state.funds = next.funds;
    state.duePayments = next.duePayments;
    state.budgetRevisions = next.budgetRevisions;
    if (nextProject) {
      const userId = (currentUser && currentUser.id) || (session && session.user && session.user.id);
      if (userId) writeSavedProjectId(userId, nextProject.id);
    }
    if (projectChanged) {
      closeAllDialogs();
      resetUiForProject();
      setScreen('overview', { scroll: false, animate: false });
    }
    renderAll();
    if (announce && lines.length > 0) announceSyncChanges(lines);
    if (nextProject) {
      window.setTimeout(() => {
        if (live.active) checkDueReminders();
      }, 140);
    }
    return true;
  }

  async function refreshFromServer({ reason = 'poll', announce = true } = {}) {
    if (!live.active || !session || !session.user) return null;
    if (live.refreshing) {
      live.refreshQueued = true;
      return live.refreshing;
    }
    const userId = session.user.id;
    const startedVersion = live.localVersion;
    const ticket = ++live.refreshSeq;
    live.queuedDelay = 60;
    const task = (async () => {
      try {
        const projects = await fetchProjects();
        const currentProjectId = state.project ? state.project.id : '';
        const missing = Boolean(currentProjectId) && !projects.some((project) => project.id === currentProjectId);
        let activeId = currentProjectId;
        if (missing) {
          const savedId = readSavedProjectId(userId);
          const fallback = projects.find((project) => project.id === savedId) || projects[0] || null;
          activeId = fallback ? fallback.id : '';
        }
        let data = { expenses: [], dues: [], funds: [], duePayments: [], budgetRevisions: [] };
        if (activeId) data = await fetchProjectData(activeId);
        if (!live.active || ticket !== live.refreshSeq) return null;
        if (!session || !session.user || session.user.id !== userId) return null;

        // Never let a background refresh race a save made in this tab; the
        // write updates state first and a follow-up refresh runs right after.
        const busy =
          live.pendingMutations > 0 ||
          Date.now() - live.lastMutationAt < 700 ||
          startedVersion !== live.localVersion;
        if (busy) {
          live.refreshQueued = true;
          live.queuedDelay = 750;
          return null;
        }
        const applied = applyServerSnapshot({ projects, activeId, data, announce });
        live.lastRefreshAt = Date.now();
        if (live.status === 'offline') setLiveStatus(live.usingRealtime ? 'live' : 'polling');
        return applied;
      } catch (error) {
        if (!live.active || ticket !== live.refreshSeq) return null;
        if (!session) {
          handleSessionLoss(error && error.message);
          return null;
        }
        if (!isLocalMode() && (!navigator.onLine || /network|fetch|failed/i.test((error && error.message) || ''))) {
          setLiveStatus('offline');
        }
        throw error;
      } finally {
        if (ticket === live.refreshSeq) {
          live.refreshing = null;
          if (live.refreshQueued && live.active) {
            live.refreshQueued = false;
            const delay = live.queuedDelay || 60;
            live.queuedDelay = 60;
            if (session) {
              window.setTimeout(() => {
                if (live.active) refreshFromServer({ reason: 'queued' }).catch(() => {});
              }, delay);
            }
          }
        }
      }
    })();
    live.refreshing = task;
    return task;
  }

  /* ── Supabase Realtime (Phoenix WebSocket channel) ── */

  function realtimeUrl() {
    const base = config.url.replace(/^http/i, 'ws').replace(/\/+$/, '');
    return `${base}/realtime/v1/websocket?apikey=${enc(config.anonKey)}&vsn=1.0.0`;
  }

  function stopRealtime() {
    realtimeGeneration += 1;
    if (live.reconnectTimer) {
      window.clearTimeout(live.reconnectTimer);
      live.reconnectTimer = null;
    }
    if (live.joinTimeout) {
      window.clearTimeout(live.joinTimeout);
      live.joinTimeout = null;
    }
    if (live.heartbeatTimer) {
      window.clearInterval(live.heartbeatTimer);
      live.heartbeatTimer = null;
    }
    const socket = live.socket;
    live.socket = null;
    live.joined = false;
    live.usingRealtime = false;
    live.joinRef = '';
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close();
      } catch (error) {
        // ignore
      }
    }
  }

  function scheduleRealtimeReconnect() {
    if (!live.active || live.reconnectTimer) return;
    if (navigator.onLine === false) {
      setLiveStatus('offline');
      return;
    }
    const attempt = live.reconnectAttempt;
    const delay = attempt >= 4 ? 60000 : Math.min(30000, 1500 * Math.pow(2, Math.min(attempt, 4)));
    live.reconnectAttempt = attempt + 1;
    live.reconnectTimer = window.setTimeout(() => {
      live.reconnectTimer = null;
      if (!live.active) return;
      if (navigator.onLine === false) {
        setLiveStatus('offline');
        return;
      }
      connectRealtime();
    }, delay);
  }

  function startRealtimeHeartbeat(generation, socket) {
    if (live.heartbeatTimer) window.clearInterval(live.heartbeatTimer);
    live.lastMessageAt = Date.now();
    live.heartbeatTimer = window.setInterval(() => {
      if (generation !== realtimeGeneration || !live.active || live.socket !== socket || !live.joined) return;
      if (Date.now() - live.lastMessageAt > 45000) {
        try {
          socket.close();
        } catch (error) {
          // onclose handles reconnecting
        }
        return;
      }
      try {
        socket.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++live.refSeq) }));
      } catch (error) {
        try {
          socket.close();
        } catch (closeError) {
          // ignore
        }
      }
    }, 25000);
  }

  function connectRealtime() {
    if (!live.active || !session || !session.user) return;
    if (isLocalMode()) {
      live.usingRealtime = false;
      setLiveStatus('local');
      return;
    }
    if (typeof WebSocket !== 'function' || !config.configured) {
      live.usingRealtime = false;
      setLiveStatus(navigator.onLine === false ? 'offline' : 'polling');
      return;
    }
    stopRealtime();
    const generation = realtimeGeneration;
    let socket;
    try {
      socket = new WebSocket(realtimeUrl());
    } catch (error) {
      live.usingRealtime = false;
      setLiveStatus(navigator.onLine === false ? 'offline' : 'polling');
      scheduleRealtimeReconnect();
      return;
    }
    live.socket = socket;
    const isCurrent = () => generation === realtimeGeneration && live.active && live.socket === socket;

    socket.onopen = () => {
      if (!isCurrent()) return;
      live.lastMessageAt = Date.now();
      const joinRef = String(++live.refSeq);
      live.joinRef = joinRef;
      live.joined = false;
      const token = (session && session.access_token) || '';
      const payload = {
        config: {
          broadcast: { self: false, ack: false },
          presence: { enabled: false },
          private: false,
          postgres_changes: REALTIME_TABLES.map((table) => ({ event: '*', schema: 'public', table })),
        },
        access_token: token,
      };
      try {
        socket.send(
          JSON.stringify({
            topic: REALTIME_CHANNEL,
            event: 'phx_join',
            payload,
            ref: joinRef,
            join_ref: joinRef,
          })
        );
      } catch (error) {
        try {
          socket.close();
        } catch (closeError) {
          // ignore
        }
        return;
      }
      if (live.joinTimeout) window.clearTimeout(live.joinTimeout);
      live.joinTimeout = window.setTimeout(() => {
        if (!isCurrent() || live.joined) return;
        try {
          socket.close();
        } catch (error) {
          // ignore
        }
      }, 8000);
    };

    socket.onmessage = (event) => {
      if (!isCurrent()) return;
      live.lastMessageAt = Date.now();
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        return;
      }
      if (!message || typeof message !== 'object') return;
      if (
        message.event === 'phx_reply' &&
        message.topic === REALTIME_CHANNEL &&
        live.joinRef &&
        message.ref === live.joinRef
      ) {
        if (live.joinTimeout) {
          window.clearTimeout(live.joinTimeout);
          live.joinTimeout = null;
        }
        const ok = message.payload && message.payload.status === 'ok';
        if (!ok) {
          try {
            socket.close();
          } catch (error) {
            // ignore
          }
          return;
        }
        live.joined = true;
        live.usingRealtime = true;
        live.reconnectAttempt = 0;
        if (live.reconnectTimer) {
          window.clearTimeout(live.reconnectTimer);
          live.reconnectTimer = null;
        }
        startRealtimeHeartbeat(generation, socket);
        setLiveStatus(navigator.onLine === false ? 'offline' : 'live');
        refreshFromServer({ reason: 'realtime-join' }).catch(() => {});
        return;
      }
      if (
        message.event === 'postgres_changes' &&
        typeof message.topic === 'string' &&
        message.topic.startsWith(REALTIME_CHANNEL)
      ) {
        refreshFromServer({ reason: 'realtime' }).catch(() => {});
        return;
      }
      if (message.event === 'phx_error' || message.event === 'phx_close') {
        try {
          socket.close();
        } catch (error) {
          // ignore
        }
      }
    };

    socket.onclose = () => {
      if (!isCurrent()) return;
      live.socket = null;
      live.joined = false;
      live.usingRealtime = false;
      live.joinRef = '';
      if (live.joinTimeout) {
        window.clearTimeout(live.joinTimeout);
        live.joinTimeout = null;
      }
      if (live.heartbeatTimer) {
        window.clearInterval(live.heartbeatTimer);
        live.heartbeatTimer = null;
      }
      if (!live.active) return;
      setLiveStatus(navigator.onLine === false ? 'offline' : 'polling');
      scheduleRealtimeReconnect();
    };
  }

  // After a token refresh, rejoin so Realtime keeps using a valid JWT.
  function scheduleRealtimeRefresh() {
    if (!live.active) return;
    if (live.authTimer) window.clearTimeout(live.authTimer);
    live.authTimer = window.setTimeout(() => {
      live.authTimer = null;
      if (live.active && live.socket) connectRealtime();
    }, 200);
  }

  /* ── Live sync lifecycle ── */

  function startLiveSync() {
    if (!session || !session.user) return;
    const local = isLocalMode();
    stopLiveSync({ keepStatus: true });
    live.active = true;
    live.userId = session.user.id;
    live.reconnectAttempt = 0;
    if (local) setLiveStatus('local');
    else setLiveStatus(navigator.onLine === false ? 'offline' : 'polling');

    try {
      if (typeof BroadcastChannel === 'function') {
        live.broadcast = new BroadcastChannel(`homebuild-ledger-sync:${live.userId}`);
        live.broadcast.onmessage = (event) => {
          const data = event.data || {};
          if (!data || data.type !== 'changed' || data.from === TAB_ID) return;
          if (!live.active) return;
          refreshFromServer({ reason: 'broadcast' }).catch(() => {});
        };
      }
    } catch (error) {
      live.broadcast = null;
    }

    live.pollTimer = window.setInterval(() => {
      if (document.hidden || !live.active) return;
      refreshFromServer({ reason: 'poll' }).catch(() => {});
    }, SYNC_INTERVAL_MS);

    live.reminderTimer = window.setInterval(() => {
      if (live.active) checkDueReminders();
    }, REMINDER_INTERVAL_MS);

    refreshNotificationUi();
    if (local) {
      // Local mode has no server to connect to: same-browser tab broadcasts and
      // the poll above keep tabs in step; reminders still run on a timer.
      live.usingRealtime = false;
    } else if (navigator.onLine === false) {
      setLiveStatus('offline');
    } else {
      connectRealtime();
    }
    window.setTimeout(() => {
      if (live.active) checkDueReminders();
    }, 700);
  }

  function stopLiveSync({ keepStatus = false } = {}) {
    live.active = false;
    live.userId = '';
    live.pendingBroadcast = false;
    live.refreshQueued = false;
    live.refreshSeq += 1;
    live.refreshing = null;
    live.reconnectAttempt = 0;
    if (live.pollTimer) {
      window.clearInterval(live.pollTimer);
      live.pollTimer = null;
    }
    if (live.reminderTimer) {
      window.clearInterval(live.reminderTimer);
      live.reminderTimer = null;
    }
    if (live.broadcastTimer) {
      window.clearTimeout(live.broadcastTimer);
      live.broadcastTimer = null;
    }
    if (live.authTimer) {
      window.clearTimeout(live.authTimer);
      live.authTimer = null;
    }
    if (live.broadcast) {
      try {
        live.broadcast.close();
      } catch (error) {
        // ignore
      }
      live.broadcast = null;
    }
    stopRealtime();
    if (!keepStatus) setLiveStatus('ready');
  }

  /* ───────────────────────── Bill compression & storage ───────────────────────── */

  const MAX_IMAGE_EDGE = 2200;

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
    if (value >= 1024) return `${Math.round(value / 1024)} KB`;
    return `${value} B`;
  }

  function safeFileBase(name) {
    return (
      String(name || 'bill')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-z0-9_-]+/gi, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'bill'
    );
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read this image.'));
      };
      image.src = url;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob), type, quality);
      } catch (error) {
        resolve(null);
      }
    });
  }

  // Compresses photos/screenshots of bills before upload. Keeps a high
  // resolution (up to 2200px on the long edge) and high JPEG quality so text
  // and totals stay crisp. Transparent PNGs get a white backing so nothing
  // disappears against a dark viewer. PDFs are uploaded unchanged.
  async function compressBill(file) {
    if (!file) return null;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (isPdf) {
      if (file.size > 15 * 1024 * 1024) throw new Error('PDF bills must be 15 MB or smaller.');
      return { blob: file, name: file.name, type: 'application/pdf', ext: 'pdf' };
    }
    if (!/^image\//i.test(file.type)) {
      throw new Error('Attach an image (JPG, PNG, WebP, HEIC) or a PDF bill.');
    }
    if (file.size > 25 * 1024 * 1024) throw new Error('Image bills must be 25 MB or smaller.');

    let image;
    try {
      image = await loadImageFile(file);
    } catch (error) {
      // Browsers cannot decode some formats (e.g. HEIC on desktop). Keep the
      // original file when it is a reasonable size so it still uploads.
      if (file.size <= 8 * 1024 * 1024) {
        const ext = (file.name.split('.').pop() || 'img').toLowerCase().replace(/[^a-z0-9]/g, '') || 'img';
        return { blob: file, name: file.name, type: file.type || 'application/octet-stream', ext };
      }
      throw new Error('This image could not be read. Try a JPG, PNG or PDF bill.');
    }

    const sourceW = image.naturalWidth || image.width;
    const sourceH = image.naturalHeight || image.height;
    if (!sourceW || !sourceH) throw new Error('This image has no readable dimensions.');

    const attempts = [
      { edge: MAX_IMAGE_EDGE, quality: 0.92 },
      { edge: MAX_IMAGE_EDGE, quality: 0.86 },
      { edge: 1900, quality: 0.85 },
      { edge: 1600, quality: 0.82 },
    ];

    let best = null;
    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.edge / Math.max(sourceW, sourceH));
      const width = Math.max(1, Math.round(sourceW * scale));
      const height = Math.max(1, Math.round(sourceH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) break;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, width, height);
      const blob = await canvasToBlob(canvas, 'image/jpeg', attempt.quality);
      if (!blob || blob.size === 0) continue;
      best = { blob, width, height };
      if (blob.size <= 1.6 * 1024 * 1024) break;
    }

    if (!best) {
      if (file.size <= 8 * 1024 * 1024) {
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        return { blob: file, name: file.name, type: file.type || 'image/jpeg', ext };
      }
      throw new Error('Could not compress this image. Try a smaller or clearer photo.');
    }

    return {
      blob: best.blob,
      name: `${safeFileBase(file.name)}.jpg`,
      type: 'image/jpeg',
      ext: 'jpg',
      width: best.width,
      height: best.height,
    };
  }

  async function uploadBillFile(file, expenseId) {
    const prepared = await compressBill(file);
    if (!prepared) return null;
    if (isLocalMode()) {
      if (!state.project) throw new Error('Choose a project first.');
      const path = `local/${state.project.id}/${expenseId}/${Date.now()}-${safeFileBase(prepared.name)}.${prepared.ext}`;
      const type = prepared.type || prepared.blob.type || 'application/octet-stream';
      try {
        await localSaveBill({
          path,
          blob: prepared.blob,
          name: prepared.name,
          type,
          size: prepared.blob.size,
          savedAt: Date.now(),
        });
      } catch (error) {
        throw localWriteError(error);
      }
      return { path, name: prepared.name, type, size: prepared.blob.size };
    }
    const active = await ensureFreshSession();
    if (!active) throw new Error('Please sign in again.');
    if (!state.project) throw new Error('Choose a project first.');
    const path = `${active.user.id}/${state.project.id}/${expenseId}/${Date.now()}-${safeFileBase(prepared.name)}.${prepared.ext}`;
    const encodedPath = path.split('/').map(enc).join('/');
    let response;
    try {
      response = await fetch(`${config.url}/storage/v1/object/bills/${encodedPath}`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${active.access_token}`,
          'Content-Type': prepared.type || 'application/octet-stream',
          'x-upsert': 'true',
          'cache-control': '3600',
        },
        body: prepared.blob,
      });
    } catch (error) {
      throw new Error('Network unavailable while uploading the bill.');
    }
    if (!response.ok) throw await parseApiError(response);
    return {
      path,
      name: prepared.name,
      type: prepared.type,
      size: prepared.blob.size,
    };
  }

  async function getBillSignedUrl(path) {
    if (isLocalMode()) {
      let stored;
      try {
        stored = await localReadBill(path);
      } catch (error) {
        throw new Error('Could not load the bill from this device.');
      }
      if (!stored || !stored.blob) throw new Error('This bill file is missing from this device.');
      return URL.createObjectURL(stored.blob);
    }
    const data = await apiRequest(`/storage/v1/object/sign/bills/${String(path).split('/').map(enc).join('/')}`, {
      method: 'POST',
      body: { expiresIn: 3600 },
    });
    const signed = data && (data.signedURL || data.signedUrl);
    if (!signed) throw new Error('Could not create a secure bill link.');
    if (/^https?:\/\//i.test(signed)) return signed;
    return `${config.url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
  }

  async function deleteBillObjects(paths) {
    if (!paths || paths.length === 0) return;
    if (isLocalMode()) {
      try {
        await localDeleteBills(paths);
      } catch (error) {
        // Orphaned local bill records are harmless; project data is already removed.
      }
      return;
    }
    try {
      const active = await ensureFreshSession();
      if (!active) return;
      await fetch(`${config.url}/storage/v1/object/bills`, {
        method: 'DELETE',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${active.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: paths }),
      });
    } catch (error) {
      // Orphaned bill objects are harmless; project data is already cleared.
    }
  }

  /* ───────────────────────── UI state & metrics ───────────────────────── */

  const ui = {
    screen: 'overview',
    expenseFilter: 'All',
    expenseQuery: '',
    expenseStageFilter: 'all',
    dueFilter: 'All',
    reportRange: 'all',
    payDueId: null,
    authMode: 'signin',
    projectRequired: false,
    editingProjectId: null,
    editingExpenseId: null,
    editingDueId: null,
    editingFundId: null,
    detailExpenseId: null,
    pendingUndo: null,
    undoTimer: null,
    vendorKey: null,
    amortFundId: null,
  };

  const REPORT_RANGE_LABELS = {
    all: 'Project to date',
    '30': 'Last 30 days',
    month: 'This month',
  };

  const REPORT_RANGE_SUBS = {
    all: 'Across the full project to date',
    '30': 'Expenses logged in the last 30 days',
    month: 'Expenses logged this calendar month',
  };

  function projectMonogram(name) {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return String(name || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'HB';
  }

  function userDisplayName(user) {
    if (!user) return 'Homeowner';
    const meta = user.user_metadata || {};
    const explicit = String(meta.full_name || meta.name || '').trim();
    if (explicit) return explicit;
    const email = String(user.email || '').trim();
    const local = email.split('@')[0] || '';
    if (!local) return 'Homeowner';
    return local
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (char) => char.toUpperCase());
  }

  function userInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    const compact = String(name || '').replace(/[^A-Za-z0-9]/g, '');
    return compact.slice(0, 2).toUpperCase() || 'H';
  }

  function firstNameOf(user) {
    return userDisplayName(user).split(/\s+/)[0] || 'there';
  }

  function computeMetrics() {
    const project = state.project || { budget: 0 };
    const expenses = state.expenses || [];
    const funds = state.funds || [];
    const dues = state.dues || [];
    const budget = Number(project.budget) || 0;

    const openDues = dues
      .filter((due) => due.status === 'open')
      .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));

    const spent = sum(expenses, 'amount');
    // Cash paid out from direct expenses, plus partial payments already made
    // against credit bills that are still open on vendor credit.
    const openCreditExpenseIds = new Set(expenses.filter((item) => item.credit).map((item) => item.id));
    const openCreditDueIds = new Set(
      dues.filter((due) => due.status === 'open' && due.expenseId && openCreditExpenseIds.has(due.expenseId)).map((due) => due.id)
    );
    const creditPaymentsPaid = sum(
      (state.duePayments || []).filter((payment) => openCreditDueIds.has(payment.dueId)),
      'amount'
    );
    const paidOut = sum(expenses.filter((item) => item.paid && !item.credit), 'amount') + creditPaymentsPaid;
    const dueTotal = sum(openDues, dueRemaining);
    const linkedDueTotal = sum(openDues.filter((due) => due.expenseId), dueRemaining);
    const unlinkedDueTotal = dueTotal - linkedDueTotal;

    const loanFunds = funds.filter((fund) => LOAN_TYPES.has(fund.type));
    const loanSanctioned = sum(loanFunds, 'sanctioned');
    const loanDisbursed = sum(loanFunds, 'received');
    const pendingLoan = Math.max(0, loanSanctioned - loanDisbursed);
    const fundingReceived = sum(funds, 'received');
    const ownFunds = sum(funds.filter((fund) => OWN_TYPES.has(fund.type)), 'received');

    const cash = fundingReceived - paidOut;
    const netCash = cash - dueTotal;
    const remaining = budget - spent;
    const projected = spent + unlinkedDueTotal;
    const projectedRemaining = budget - projected;
    const utilisation = budget > 0 ? (spent / budget) * 100 : 0;

    const overdue = openDues.filter((due) => daysFromToday(due.dueDate) < 0);
    const overdueTotal = sum(overdue, dueRemaining);
    const dueWeek = openDues.filter((due) => {
      const diff = daysFromToday(due.dueDate);
      return diff >= 0 && diff <= 7;
    });
    const dueWeekTotal = sum(dueWeek, dueRemaining);
    const next30 = openDues.filter((due) => daysFromToday(due.dueDate) <= 30);
    const next30Total = sum(next30, dueRemaining);
    const nextDue = openDues[0] || null;

    let health = { label: 'On track', warn: false };
    if (projected > budget) health = { label: 'Over budget risk', warn: true };
    else if (overdue.length > 0) health = { label: 'Needs attention', warn: true };
    else if (utilisation >= 90) health = { label: 'Watch spend', warn: true };

    const stageWeights = normalizedStageWeights(project.stageWeights);
    const stages = STAGES.map((stage) => {
      const pctShare = stageWeights[stage.id] || 0;
      const stageBudget = budget > 0 ? Math.round((budget * pctShare) / 100 * 100) / 100 : 0;
      const stageSpent = sum(
        expenses.filter((item) => item.stage === stage.id),
        'amount'
      );
      const stagePct = stageBudget > 0 ? (stageSpent / stageBudget) * 100 : 0;
      return {
        ...stage,
        budget: stageBudget,
        spent: stageSpent,
        pct: stagePct,
        over: stageSpent > stageBudget,
        overBy: Math.max(0, stageSpent - stageBudget),
        left: stageBudget - stageSpent,
      };
    });

    const categories = CATEGORY_ORDER.map((name) => ({
      name,
      amount: sum(
        expenses.filter((item) => item.category === name),
        'amount'
      ),
      meta: CATEGORY_META[name],
    }));

    const topCategory = [...categories].sort((a, b) => b.amount - a.amount)[0] || {
      name: '—',
      amount: 0,
    };

    return {
      budget,
      expenses,
      openDues,
      spent,
      paidOut,
      dueTotal,
      linkedDueTotal,
      unlinkedDueTotal,
      loanSanctioned,
      loanDisbursed,
      pendingLoan,
      fundingReceived,
      ownFunds,
      cash,
      netCash,
      remaining,
      projected,
      projectedRemaining,
      utilisation,
      overdue,
      overdueTotal,
      dueWeek,
      dueWeekCount: dueWeek.length,
      dueWeekTotal,
      next30,
      next30Count: next30.length,
      next30Total,
      nextDue,
      health,
      disbursementPct: loanSanctioned > 0 ? (loanDisbursed / loanSanctioned) * 100 : 0,
      stages,
      categories,
      topCategory,
      overStages: stages.filter((stage) => stage.over),
      loanCount: loanFunds.length,
    };
  }

  /* ───────────────────────── Shared renderers ───────────────────────── */

  function renderNavBadges(metrics) {
    const count = metrics.openDues.length;
    const value = String(count);

    const sidebarBadge = $('#sidebarDueBadge');
    sidebarBadge.textContent = value;
    sidebarBadge.hidden = count === 0;

    const bottomBadge = $('#bottomDueBadge');
    bottomBadge.textContent = value;
    bottomBadge.hidden = count === 0;

    const bellBadge = $('#bellBadge');
    bellBadge.textContent = value;
    bellBadge.hidden = count === 0;
    bellBadge.classList.toggle('is-cleared', count === 0);

    $('#bellBtn').setAttribute(
      'aria-label',
      count > 0 ? `View ${count} open payment reminder${count === 1 ? '' : 's'}` : 'No open payment reminders'
    );
  }

  function renderProjectChrome(metrics) {
    const project = state.project;
    const name = project ? project.name : 'No project yet';
    const meta = project ? projectMetaText(project) || 'Tap to switch or create' : 'Create a project to begin';

    $('#sidebarProjectName').textContent = name;
    $('#sidebarProjectMeta').textContent = meta;
    $('#sidebarProjectMonogram').textContent = project ? projectMonogram(project.name) : 'HB';
    $('#topbarProjectName').textContent = name;

    const user = session && session.user;
    const local = isLocalMode();
    const displayName = local ? 'Local workspace' : userDisplayName(user);
    const email = local ? 'Saved on this device' : (user && user.email) || 'Not signed in';
    const initials = userInitials(displayName);

    $('#sidebarAvatar').textContent = initials;
    $('#sidebarUserName').textContent = displayName;
    $('#sidebarUserEmail').textContent = email;
    $('#menuAvatar').textContent = initials;
    $('#menuUserName').textContent = displayName;
    $('#menuUserEmail').textContent = email;
    $('#profileBtn').textContent = initials;

    const connectBtn = $('#connectCloudBtn');
    if (connectBtn) connectBtn.hidden = !(local && config.configured);
    const signOutBtn = $('#signOutBtn');
    if (signOutBtn) signOutBtn.hidden = local;

    const titleEl = $('#sidebarFundingTitle');
    const copyEl = $('#sidebarFundingCopy');
    const barEl = $('#sidebarFundingBar');
    if (!titleEl || !copyEl || !barEl) return;

    if (state.funds.length === 0) {
      titleEl.textContent = 'No funding yet';
      copyEl.textContent = 'Add a loan, family support or savings to track what is available.';
      barEl.style.width = '0%';
    } else if (metrics.loanSanctioned > 0 && metrics.pendingLoan > 0) {
      titleEl.textContent = `${compactINR(metrics.pendingLoan)} to receive`;
      copyEl.textContent = `${compactINR(metrics.loanDisbursed)} of ${compactINR(metrics.loanSanctioned)} sanctioned loan received so far.`;
      barEl.style.width = `${clamp(metrics.disbursementPct, 0, 100)}%`;
    } else if (metrics.loanSanctioned > 0) {
      titleEl.textContent = 'Loans fully received';
      copyEl.textContent = `${compactINR(metrics.loanDisbursed)} received across ${metrics.loanCount} loan source${metrics.loanCount === 1 ? '' : 's'}.`;
      barEl.style.width = '100%';
    } else {
      titleEl.textContent = `${compactINR(metrics.fundingReceived)} received`;
      copyEl.textContent = `Across ${state.funds.length} funding source${state.funds.length === 1 ? '' : 's'} · ${compactINR(metrics.ownFunds)} own funds.`;
      barEl.style.width = metrics.fundingReceived > 0 ? '100%' : '0%';
    }
  }

  function expenseRowHTML(expense, { compact = false } = {}) {
    const meta = CATEGORY_META[expense.category] || CATEGORY_META.Other;
    const textParts = [];

    if (expense.vendor) textParts.push(escapeHtml(expense.vendor));
    if (!compact) textParts.push(escapeHtml(stageLabel(expense.stage)));
    if (!expense.credit && expense.mode) textParts.push(escapeHtml(expense.mode));

    const metaText = textParts.length > 0 ? textParts.join('<i class="dot"></i>') : escapeHtml(expense.category);
    const creditTag = expense.credit ? '<span class="tag tag-credit">On credit</span>' : '';
    const billTag = expense.billName
      ? `<span class="tag tag-receipt" title="${escapeHtml(expense.billName)}">${icon('file-check')} Bill</span>`
      : '';
    const dateLabel = formatDate(expense.date);
    const rightMeta = expense.credit ? `Credit · ${dateLabel}` : dateLabel;

    return `
      <div class="expense-row is-clickable" data-expense-id="${escapeHtml(expense.id)}" role="button" tabindex="0" aria-label="View expense details for ${escapeHtml(expense.title)}">
        <span class="expense-icon" style="--soft:${meta.soft};--accent:${meta.accent}">${icon(meta.icon)}</span>
        <div class="expense-main">
          <span class="expense-title">${escapeHtml(expense.title)}</span>
          <span class="expense-meta">${metaText}${creditTag}${billTag}</span>
        </div>
        <div class="expense-amount">
          <strong>${inr(expense.amount)}</strong>
          <span>${rightMeta}</span>
        </div>
      </div>`;
  }

  /* ───────────────────────── Overview ───────────────────────── */

  function renderOverview(metrics) {
    const project = state.project;
    const projectName = project ? project.name : 'your project';

    $('#overviewDate').textContent = formatWeekdayDate();
    $('#overviewHeading').textContent = `${greetingForNow()}, ${firstNameOf(session && session.user)}.`;
    $('#overviewProjectName').textContent = projectName;

    // Budget hero
    setMetric('#heroSpent', metrics.spent);
    $('#heroBudget').textContent = compactINR(metrics.budget);
    $('#budgetProgress').style.width = `${clamp(metrics.utilisation, 0, 100)}%`;
    setMetric('#budgetProgressLabel', metrics.utilisation, 'pct1');
    setMetric('#heroRemaining', metrics.remaining);
    setMetric('#heroDues', metrics.dueTotal);
    setMetric('#heroCash', metrics.cash);

    const progressTrack = $('#budgetProgressTrack');
    progressTrack.classList.toggle('is-over', metrics.utilisation > 100);
    progressTrack.setAttribute('aria-valuenow', String(clamp(Math.round(metrics.utilisation), 0, 100)));

    const healthPill = $('#projectHealth');
    healthPill.innerHTML = `<i></i>${escapeHtml(metrics.health.label)}`;
    healthPill.classList.toggle('is-warn', metrics.health.warn);

    // Cash card
    const cashSub = $('#cashAfterDuesSub');
    const openCount = metrics.openDues.length;
    if (metrics.netCash < 0) {
      cashSub.textContent = `Shortfall after ${openCount} open commitment${openCount === 1 ? '' : 's'}`;
    } else {
      cashSub.textContent = `Net buffer after ${openCount} open commitment${openCount === 1 ? '' : 's'}`;
    }
    setMetric('#netCash', metrics.netCash);
    setMetric('#cashLiquid', metrics.cash);
    setMetric('#cashDues', metrics.dueTotal);

    const paidShare = metrics.fundingReceived > 0 ? (metrics.paidOut / metrics.fundingReceived) * 100 : 0;
    $('#cashBarSpend').style.width = `${clamp(paidShare, 0, 100)}%`;

    // Stat cards
    setMetric('#statDisbursed', metrics.loanDisbursed);
    $('#statDisbursedNote').textContent = metrics.loanSanctioned > 0
      ? `${pct(metrics.disbursementPct, 1)} of ${compactINR(metrics.loanSanctioned)} sanctioned`
      : 'No loan funding added yet';

    setMetric('#statPending', metrics.pendingLoan);
    if (metrics.pendingLoan <= 0) {
      $('#statPendingNote').textContent = metrics.loanSanctioned > 0 ? 'All loan funds received' : 'No pending release';
    } else {
      $('#statPendingNote').textContent = 'Sanctioned, awaiting receipt';
    }

    setMetric('#statDues', metrics.dueTotal);
    if (metrics.overdue.length > 0) {
      $('#statDuesNote').textContent = `${metrics.overdue.length} overdue · ${openCount} open in total`;
    } else {
      $('#statDuesNote').textContent = `${openCount} open commitment${openCount === 1 ? '' : 's'}`;
    }

    setMetric('#statNext7', metrics.dueWeekTotal);
    if (metrics.overdue.length > 0) {
      $('#statNext7Note').textContent = `${metrics.overdue.length} overdue · ${metrics.dueWeekCount} due this week`;
    } else if (metrics.dueWeekCount > 0) {
      $('#statNext7Note').textContent = `${metrics.dueWeekCount} payment${metrics.dueWeekCount === 1 ? '' : 's'} due this week`;
    } else {
      $('#statNext7Note').textContent = 'Nothing due this week';
    }

    // Stage list
    $('#stageList').innerHTML = metrics.stages
      .map((stage) => {
        const width = clamp(stage.pct, 0, 100);
        return `
          <div class="stage-row">
            <span class="stage-icon" style="--soft:${stage.soft};--accent:${stage.color}">${icon(stage.icon)}</span>
            <div class="stage-main">
              <div class="stage-title-line">
                <span class="stage-name">${escapeHtml(stage.name)}</span>
                <span class="stage-amount">${compactINR(stage.spent)}<small>of ${compactINR(stage.budget)}</small></span>
              </div>
              <div class="stage-bar"><span class="stage-fill ${stage.over ? 'is-over' : ''}" style="width:${width}%"></span></div>
            </div>
            <span class="stage-pct ${stage.over ? 'is-over' : ''}">${pct(stage.pct, 0)}</span>
          </div>`;
      })
      .join('');

    const stageFootnote = $('#stageFootnote');
    if (metrics.budget <= 0 && metrics.spent <= 0) {
      stageFootnote.innerHTML = `<strong>No budget set yet.</strong> Open Projects to add an estimated budget, then stage targets fill in automatically.`;
    } else if (metrics.overStages.length > 0) {
      const overTotal = sum(metrics.overStages, 'overBy');
      const names = metrics.overStages.map((stage) => stage.name).join(', ');
      stageFootnote.innerHTML = `<strong>${metrics.overStages.length} stage${metrics.overStages.length === 1 ? '' : 's'} over budget</strong> by ${compactINR(overTotal)} (${escapeHtml(names)}). Review before the next release.`;
    } else {
      const contingency = metrics.stages.find((stage) => stage.id === 'contingency');
      const contingencyNote = contingency && contingency.left > 0
        ? ` Contingency of ${compactINR(contingency.left)} is still untouched.`
        : '';
      stageFootnote.innerHTML = `<strong>All ${metrics.stages.length} stages are within budget.</strong>${contingencyNote}`;
    }

    // Upcoming dues (overview)
    setMetric('#next30Total', metrics.next30Total);
    $('#next30Count').textContent = `${metrics.next30Count} item${metrics.next30Count === 1 ? '' : 's'}`;

    const upcoming = metrics.next30.slice(0, 3);
    $('#overviewDues').innerHTML = upcoming.length > 0
      ? upcoming
          .map((due) => {
            const info = dueInfo(due.dueDate);
            const date = parseISODate(due.dueDate);
            const toneClass = info.tone === 'overdue' ? 'is-overdue' : info.tone === 'soon' ? 'is-soon' : '';
            return `
              <div class="due-mini ${toneClass}">
                <span class="date-tile">
                  <strong>${date.getDate()}</strong>
                  <span>${date.toLocaleDateString('en-IN', { month: 'short' })}</span>
                </span>
                <div class="due-mini-info">
                  <strong>${escapeHtml(due.title)}</strong>
                  <span>${escapeHtml(DUE_TYPE_LABEL[due.type] || 'Payment')} · ${escapeHtml(stageLabel(due.stage))}</span>
                </div>
                <div class="due-mini-amount">
                  <strong>${inr(dueRemaining(due))}</strong>
                  <span class="${info.urgent ? 'is-urgent' : ''}">${escapeHtml(info.short)}</span>
                </div>
              </div>`;
          })
          .join('')
      : `<p class="micro-copy">${icon('check')} No payments due in the next 30 days.</p>`;

    // Recent expenses
    const recent = [...state.expenses]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 5);
    $('#recentExpenses').innerHTML = recent.length > 0
      ? recent.map((expense) => expenseRowHTML(expense, { compact: true })).join('')
      : `<p class="micro-copy">${icon('receipt')} No expenses logged yet. Use “Add expense” to start your ledger.</p>`;

    // Funding snapshot
    const loanFunds = state.funds.filter((fund) => LOAN_TYPES.has(fund.type)).slice(0, 2);
    $('#fundingSnapshot').innerHTML = loanFunds.length > 0
      ? loanFunds
          .map((fund) => {
            const typeMeta = FUND_TYPE_META[fund.type] || FUND_TYPE_META.other;
            const rateLabel = fund.rate > 0 ? ` · ${pct(fund.rate, 2)}` : '';
            const dueLabel = fund.dueDate ? ` · Due ${formatDate(fund.dueDate)}` : '';
            return `
              <div class="funding-snapshot-row">
                <span class="lender-mark" style="background:${typeMeta.color}">${escapeHtml(initialsFor(fund.name))}</span>
                <div class="funding-snapshot-info">
                  <strong>${escapeHtml(fund.name)}</strong>
                  <span>${escapeHtml(typeMeta.label)}${rateLabel}${dueLabel}</span>
                </div>
                <div class="funding-snapshot-val">
                  <strong>${compactINR(fund.received)}</strong>
                  <span>of ${compactINR(fund.sanctioned)}</span>
                </div>
              </div>`;
          })
          .join('')
      : `<p class="micro-copy">${icon('bank')} No bank loans added yet.</p>`;

    setMetric('#snapshotDisbursedPct', metrics.disbursementPct, 'pct1');
    $('#snapshotDisbursedBar').style.width = `${clamp(metrics.disbursementPct, 0, 100)}%`;
    $('#snapshotTrancheNote').textContent = metrics.pendingLoan > 0
      ? `${compactINR(metrics.pendingLoan)} is still available to receive across sanctioned loans.`
      : metrics.loanSanctioned > 0
        ? 'All sanctioned loan funds have been received.'
        : 'Add a funding source to see how much is still to be received.';
  }

  /* ───────────────────────── Expenses ───────────────────────── */

  function expenseDateGroupLabel(iso) {
    const diff = daysFromToday(iso);
    const dateLabel = formatDate(iso, { day: 'numeric', month: 'short' });
    if (diff === 0) return `Today · ${dateLabel}`;
    if (diff === -1) return `Yesterday · ${dateLabel}`;

    const date = parseISODate(iso);
    const options = { weekday: 'short', day: 'numeric', month: 'short' };
    if (date.getFullYear() !== new Date().getFullYear()) options.year = 'numeric';
    return date.toLocaleDateString('en-IN', options);
  }

  function renderExpenses(metrics) {
    const now = new Date();
    const monthExpenses = state.expenses.filter((expense) => {
      const date = parseISODate(expense.date);
      return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
    });
    const creditExpenses = state.expenses.filter((expense) => expense.credit);

    setMetric('#expenseMonthTotal', sum(monthExpenses, 'amount'));
    $('#expenseMonthCount').textContent = `${monthExpenses.length} entr${monthExpenses.length === 1 ? 'y' : 'ies'}`;

    setMetric('#expenseCreditTotal', sum(creditExpenses, 'amount'));
    if (creditExpenses.length === 0) $('#expenseCreditCount').textContent = 'Nothing on credit';
    else $('#expenseCreditCount').textContent = `${creditExpenses.length} bill${creditExpenses.length === 1 ? '' : 's'} pending`;

    if (state.expenses.length > 0) {
      $('#expenseTopCategory').textContent = metrics.topCategory.name;
      $('#expenseTopCategoryAmount').textContent = `${compactINR(metrics.topCategory.amount)} logged`;
    } else {
      $('#expenseTopCategory').textContent = '—';
      $('#expenseTopCategoryAmount').textContent = 'No expenses yet';
    }

    renderExpenseList();
  }

  function renderExpenseList() {
    const query = ui.expenseQuery.trim().toLowerCase();
    const category = ui.expenseFilter;
    const stage = ui.expenseStageFilter;

    $$('#expenseFilters [data-expense-filter]').forEach((chip) => {
      chip.classList.toggle('is-active', chip.dataset.expenseFilter === category);
    });

    const stageSelect = $('#expenseStageFilter');
    if (stageSelect && stageSelect.value !== stage) stageSelect.value = stage;

    const filtered = state.expenses
      .filter((expense) => {
        if (category !== 'All' && expense.category !== category) return false;
        if (stage !== 'all' && expense.stage !== stage) return false;
        if (!query) return true;

        const haystack = [
          expense.title,
          expense.vendor,
          expense.category,
          expense.mode,
          stageLabel(expense.stage),
          expense.billName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));

    const noneAtAll = state.expenses.length === 0;
    const isFiltered = category !== 'All' || stage !== 'all' || Boolean(query);
    const countEl = $('#expenseResultsCount');
    if (filtered.length === 0) {
      countEl.textContent = noneAtAll ? 'Showing 0 entries' : 'No entries match your filters';
    } else if (isFiltered) {
      countEl.textContent = `Showing ${filtered.length} of ${state.expenses.length} entries`;
    } else {
      countEl.textContent = `Showing ${filtered.length} entr${filtered.length === 1 ? 'y' : 'ies'}`;
    }

    const listEl = $('#expenseList');
    const emptyEl = $('#expenseEmpty');
    const emptyTitle = $('#expenseEmptyTitle');
    const emptyCopy = $('#expenseEmptyCopy');
    const clearBtn = $('#clearExpenseFilters');
    const hasResults = filtered.length > 0;
    listEl.hidden = !hasResults;
    emptyEl.hidden = hasResults;
    if (emptyTitle) emptyTitle.textContent = noneAtAll ? 'No expenses yet' : 'No matching expenses';
    if (emptyCopy) {
      emptyCopy.textContent = noneAtAll
        ? 'Add your first payment or bill with “Add expense” to begin your ledger.'
        : 'Try another search or clear the category filter.';
    }
    if (clearBtn) clearBtn.hidden = noneAtAll;

    if (!hasResults) {
      listEl.innerHTML = '';
      return;
    }

    const groups = new Map();
    filtered.forEach((expense) => {
      if (!groups.has(expense.date)) groups.set(expense.date, []);
      groups.get(expense.date).push(expense);
    });

    listEl.innerHTML = Array.from(groups.entries())
      .map(([date, items]) => {
        const groupTotal = sum(items, 'amount');
        const rows = items.map((expense) => expenseRowHTML(expense)).join('');
        return `
          <div class="expense-group">
            <div class="expense-group-head">
              <span>${escapeHtml(expenseDateGroupLabel(date))}</span>
              <span>${inr(groupTotal)}</span>
            </div>
            ${rows}
          </div>`;
      })
      .join('');
  }

  /* ───────────────────────── Dues ───────────────────────── */

  function renderDues(metrics) {
    setMetric('#dueOpenTotal', metrics.dueTotal);
    const openCount = metrics.openDues.length;
    $('#dueOpenCount').textContent = openCount > 0
      ? `${openCount} open payment${openCount === 1 ? '' : 's'} across EMIs, contractors and suppliers`
      : 'Nothing open — you’re all caught up';

    setMetric('#dueWeekTotal', metrics.dueWeekTotal);
    setMetric('#dueOverdueTotal', metrics.overdueTotal);
    setMetric('#dueMonthTotal', metrics.next30Total);

    const next = metrics.nextDue;
    const nextButton = $('#payNextDueBtn');
    if (next) {
      const info = dueInfo(next.dueDate);
      $('#dueNextTitle').textContent = next.title;
      $('#dueNextMeta').textContent = `${info.label} · ${DUE_TYPE_LABEL[next.type] || 'Payment'}${duePaidAmount(next) > 0 ? ` · ${inr(duePaidAmount(next))} already paid` : ''}`;
      setMetric('#dueNextAmount', dueRemaining(next), 'inr');
      nextButton.hidden = false;
      nextButton.disabled = false;
      nextButton.dataset.dueId = next.id;
    } else {
      $('#dueNextTitle').textContent = 'Nothing due right now';
      $('#dueNextMeta').textContent = 'Add a due or funding reminder to build your timeline';
      delete $('#dueNextAmount').dataset.count;
      $('#dueNextAmount').textContent = inr(0);
      nextButton.hidden = true;
      delete nextButton.dataset.dueId;
    }

    $$('#dueFilters [data-due-filter]').forEach((chip) => {
      chip.classList.toggle('is-active', chip.dataset.dueFilter === ui.dueFilter);
    });

    const filtered = metrics.openDues.filter((due) => {
      if (ui.dueFilter === 'All') return true;
      if (ui.dueFilter === 'credit') return Boolean(due.expenseId);
      return due.type === ui.dueFilter;
    });

    $('#dueResultsCount').textContent = `${filtered.length} open item${filtered.length === 1 ? '' : 's'}`;

    const listEl = $('#dueList');
    const emptyEl = $('#dueEmpty');
    renderVendorLedger();
    renderDueHistory();
    const hasResults = filtered.length > 0;
    listEl.hidden = !hasResults;
    emptyEl.hidden = hasResults;

    if (!hasResults) {
      listEl.innerHTML = '';
      return;
    }

    const groups = { overdue: [], today: [], week: [], later: [] };
    filtered.forEach((due) => {
      const info = dueInfo(due.dueDate);
      groups[info.group].push(due);
    });

    listEl.innerHTML = ['overdue', 'today', 'week', 'later']
      .filter((key) => groups[key].length > 0)
      .map((key) => {
        const items = groups[key];
        const meta = DUE_GROUP_META[key];
        const groupTotal = sum(items, dueRemaining);
        const rows = items
          .map((due) => {
            const info = dueInfo(due.dueDate);
            const date = parseISODate(due.dueDate);
            const tileClass = info.tone === 'overdue' ? 'is-overdue' : info.tone === 'soon' ? 'is-soon' : '';
            const notePart = due.note ? `<i class="dot"></i>${escapeHtml(due.note)}` : '';
            const creditTag = due.expenseId ? '<span class="tag tag-credit">On vendor credit</span>' : '';
            const fundTag = due.fundId ? '<span class="tag tag-fund">Funding reminder</span>' : '';
            const repeatTag = due.recurrence === 'monthly' ? '<span class="tag tag-repeat">Monthly</span>' : '';
            const paidAmount = duePaidAmount(due);
            const remaining = dueRemaining(due);
            const partialNote = paidAmount > 0
              ? `<span class="due-partial">${inr(paidAmount)} paid of ${inr(due.amount)}</span>`
              : '';
            return `
              <div class="due-item">
                <span class="date-tile ${tileClass}">
                  <strong>${date.getDate()}</strong>
                  <span>${date.toLocaleDateString('en-IN', { month: 'short' })}</span>
                </span>
                <div class="due-item-info">
                  <strong>${escapeHtml(due.title)}</strong>
                  <span>${escapeHtml(DUE_TYPE_LABEL[due.type] || 'Payment')} <i class="dot"></i> ${escapeHtml(stageLabel(due.stage))}${notePart}</span>
                  ${creditTag}${fundTag}${repeatTag}
                </div>
                <div class="due-item-amount">
                  <strong>${inr(remaining)}</strong>
                  <span class="${info.urgent ? 'is-urgent' : ''}">${escapeHtml(info.label)}</span>
                  ${partialNote}
                </div>
                <div class="due-actions">
                  <button class="icon-btn icon-btn-quiet due-edit-btn" data-edit-due="${escapeHtml(due.id)}" aria-label="Edit ${escapeHtml(due.title)}" title="${due.fundId || due.expenseId ? 'Edit source' : 'Edit due'}">
                    ${icon('edit')}
                  </button>
                  <button class="icon-btn icon-btn-quiet due-delete-btn" data-delete-due="${escapeHtml(due.id)}" aria-label="Delete ${escapeHtml(due.title)}" title="Delete due">
                    ${icon('trash')}
                  </button>
                  <button class="pay-btn" data-pay-due="${escapeHtml(due.id)}" aria-label="Mark ${escapeHtml(due.title)} as paid">
                    ${icon('check')} Mark paid
                  </button>
                </div>
              </div>`;
          })
          .join('');

        return `
          <div class="due-group is-${key}">
            <div class="due-group-head">
              <span>${icon(meta.icon)}${escapeHtml(meta.label)}</span>
              <span>${inr(groupTotal)}</span>
            </div>
            ${rows}
          </div>`;
      })
      .join('');
  }

  /* ───────────────────────── Vendor ledger & due payment history ───────────────────────── */

  function renderVendorLedger() {
    const countEl = $('#vendorLedgerCount');
    const noteEl = $('#vendorLedgerNote');
    const listEl = $('#vendorLedgerList');
    if (!listEl) return;
    const ledger = getVendorLedger();
    if (countEl) countEl.textContent = ledger.length > 0
      ? `${ledger.length} vendor${ledger.length === 1 ? '' : 's'}`
      : '0 vendors';
    if (noteEl) {
      noteEl.textContent = ledger.length > 0
        ? 'Billed, paid and outstanding balances by vendor — open a vendor for the full history.'
        : 'Add a vendor or payee to an expense or due to start your vendor ledger.';
    }
    if (ledger.length === 0) {
      listEl.innerHTML = `<p class="micro-copy">${icon('users')} No vendor activity yet. Name a vendor on an expense or due to see billed, paid and outstanding balances here.</p>`;
      return;
    }
    listEl.innerHTML = ledger
      .map((group) => `
        <button type="button" class="vendor-ledger-row" data-vendor-key="${escapeHtml(group.key)}" aria-label="Open ${escapeHtml(group.name)} ledger">
          <span class="lender-mark vendor-mark">${escapeHtml(initialsFor(group.name))}</span>
          <span class="vendor-ledger-main">
            <strong>${escapeHtml(group.name)}</strong>
            <small>${inr(group.billed)} billed · ${inr(group.paid)} paid</small>
          </span>
          <span class="vendor-ledger-balance ${group.outstanding > 0 ? 'is-due' : 'is-clear'}">
            <strong>${inr(group.outstanding)}</strong>
            <small>${group.outstanding > 0 ? 'Outstanding' : 'Settled'}</small>
          </span>
          <svg class="icon vendor-ledger-chevron"><use href="#i-chevron-right"/></svg>
        </button>`)
      .join('');
  }

  function renderDueHistory() {
    const card = $('#dueHistoryCard');
    const listEl = $('#dueHistoryList');
    const countEl = $('#dueHistoryCount');
    if (!card || !listEl) return;
    const paidDues = state.dues
      .filter((due) => due.status === 'paid')
      .sort((a, b) => String(b.paidDate || b.dueDate || '').localeCompare(String(a.paidDate || a.dueDate || '')));
    card.hidden = paidDues.length === 0;
    if (paidDues.length === 0) {
      listEl.innerHTML = '';
      return;
    }
    if (countEl) countEl.textContent = `${paidDues.length} paid`;
    listEl.innerHTML = paidDues
      .slice(0, 12)
      .map((due) => {
        const payments = duePaymentsFor(due.id);
        const paidOn = due.paidDate || (payments[payments.length - 1] && payments[payments.length - 1].paidOn) || due.dueDate;
        const mode = due.paidMode || (payments[payments.length - 1] && payments[payments.length - 1].mode) || 'Paid';
        const paymentRows = payments.length > 0
          ? `<div class="due-history-payments">${payments
              .map((payment) => `<span>${escapeHtml(formatDate(payment.paidOn, { day: 'numeric', month: 'short' }))} · ${inr(payment.amount)} · ${escapeHtml(payment.mode || 'UPI')}</span>`)
              .join('')}</div>`
          : '';
        return `
          <div class="due-history-row">
            <span class="due-history-icon">${icon('check')}</span>
            <div class="due-history-main">
              <strong>${escapeHtml(due.title)}</strong>
              <span>${escapeHtml(formatDate(paidOn, { day: 'numeric', month: 'short', year: 'numeric' }))} · ${escapeHtml(mode)}${payments.length > 0 ? ` · ${payments.length} payment${payments.length === 1 ? '' : 's'}` : ''}</span>
              ${paymentRows}
            </div>
            <strong class="due-history-amount">${inr(due.amount)}</strong>
          </div>`;
      })
      .join('');
  }

  /* ───────────────────────── Funding ───────────────────────── */

  function renderFunding(metrics) {
    setMetric('#fundSanctioned', metrics.loanSanctioned);
    setMetric('#fundReceived', metrics.fundingReceived);
    setMetric('#fundPending', metrics.pendingLoan);
    setMetric('#fundOwn', metrics.ownFunds);

    const loanCount = metrics.loanCount || 0;
    const sanctionedNote = $('#fundSanctioned').parentElement.querySelector('small');
    if (sanctionedNote) {
      sanctionedNote.textContent = loanCount > 0
        ? `Across ${loanCount} loan${loanCount === 1 ? '' : 's'}`
        : 'No lenders yet';
    }

    const pendingNote = $('#fundPending').parentElement.querySelector('small');
    if (pendingNote) {
      pendingNote.textContent = metrics.pendingLoan > 0 ? 'Pending disbursement' : 'Nothing pending';
    }

    // Funding mix
    const activeFunds = state.funds.filter((fund) => Number(fund.received) > 0);
    const mixTotal = sum(activeFunds, 'received');

    $('#fundingMixCount').textContent = `${activeFunds.length} source${activeFunds.length === 1 ? '' : 's'}`;

    $('#fundingMixBar').innerHTML = activeFunds.length > 0
      ? activeFunds
          .map((fund) => {
            const share = mixTotal > 0 ? (Number(fund.received) / mixTotal) * 100 : 0;
            const color = FUND_TYPE_META[fund.type]?.color || '#5b7285';
            return `<span style="width:${share.toFixed(2)}%;background:${color}" title="${escapeHtml(fund.name)} · ${compactINR(fund.received)}"></span>`;
          })
          .join('')
      : '<span style="width:100%;background:var(--surface-3)"></span>';

    $('#fundingMixLegend').innerHTML = activeFunds.length > 0
      ? activeFunds
          .map((fund) => {
            const color = FUND_TYPE_META[fund.type]?.color || '#5b7285';
            return `
              <span class="legend-item">
                <i class="legend-dot" style="background:${color}"></i>
                ${escapeHtml(fund.name)}
                <strong>${compactINR(fund.received)}</strong>
              </span>`;
          })
          .join('')
      : '<span class="legend-item">No funding sources added yet.</span>';

    // Funding cards
    $('#fundingCards').innerHTML = state.funds.length > 0
      ? state.funds
          .map((fund) => {
            const typeMeta = FUND_TYPE_META[fund.type] || FUND_TYPE_META.other;
            const isLoan = LOAN_TYPES.has(fund.type);
            const sanctioned = Number(fund.sanctioned) || 0;
            const received = Number(fund.received) || 0;
            const pending = Math.max(0, sanctioned - received);
            const progressPct = sanctioned > 0
              ? clamp((received / sanctioned) * 100, 0, 100)
              : received > 0 ? 100 : 0;

            const chipClass = fund.type === 'home-loan'
              ? 'chip-green'
              : fund.type === 'top-up'
                ? 'chip-orange'
                : 'chip-soft';

            let amountSub;
            if (isLoan) amountSub = `of ${compactINR(sanctioned)}${pending <= 0 ? ' · fully received' : ''}`;
            else if (fund.type === 'family') amountSub = 'family support';
            else if (fund.type === 'savings') amountSub = 'own capital in';
            else amountSub = 'received';

            const rateLabel = Number(fund.rate) > 0
              ? pct(Number(fund.rate), 2)
              : isLoan ? '0%' : 'Interest-free';

            const approvalLabel = fund.approvalDate
              ? formatDate(fund.approvalDate, { day: 'numeric', month: 'short', year: 'numeric' })
              : 'Not set';
            const receivedOnLabel = fund.receivedDate
              ? formatDate(fund.receivedDate, { day: 'numeric', month: 'short', year: 'numeric' })
              : 'Not set';
            const dueLabel = fund.dueDate
              ? formatDate(fund.dueDate, { day: 'numeric', month: 'short', year: 'numeric' })
              : fund.type === 'savings'
                ? 'No due'
                : isLoan
                  ? 'Not set'
                  : 'Flexible';

            const ownType = OWN_TYPES.has(fund.type);
            let noteIcon = pending > 0 ? 'clock' : 'shield';
            let noteText = '';
            if (isLoan && fund.dueDate && Number(fund.dueAmount) > 0) {
              noteIcon = 'calendar';
              noteText = `Reminder: ${inr(fund.dueAmount)} due ${formatDate(fund.dueDate, { day: 'numeric', month: 'short', year: 'numeric' })} · repeats monthly when paid.`;
            } else if (fund.note) {
              noteText = fund.note;
            } else if (pending > 0) {
              noteText = `${compactINR(pending)} still to be received.`;
            }

            const metaItems = ownType
              ? `
                  <div class="funding-meta-item"><span>${fund.type === 'savings' ? 'Saved on' : 'Received on'}</span><strong>${escapeHtml(receivedOnLabel)}</strong></div>
                  <div class="funding-meta-item"><span>Source</span><strong>${escapeHtml(fund.type === 'savings' ? 'Own savings' : 'Family support')}</strong></div>`
              : `
                  <div class="funding-meta-item"><span>Approved</span><strong>${escapeHtml(approvalLabel)}</strong></div>
                  <div class="funding-meta-item"><span>Received on</span><strong>${escapeHtml(receivedOnLabel)}</strong></div>
                  <div class="funding-meta-item"><span>Interest</span><strong>${escapeHtml(rateLabel)}</strong></div>
                  <div class="funding-meta-item"><span>Next due</span><strong>${escapeHtml(dueLabel)}</strong></div>`;

            return `
              <article class="funding-card" data-fund-id="${escapeHtml(fund.id)}">
                <div class="funding-card-head">
                  <span class="lender-mark" style="background:${typeMeta.color}">${escapeHtml(initialsFor(fund.name))}</span>
                  <div class="funding-card-title">
                    <strong>${escapeHtml(fund.name)}</strong>
                    <span>${escapeHtml(typeMeta.description)}</span>
                  </div>
                  <span class="chip ${chipClass}">${escapeHtml(typeMeta.label)}</span>
                  <button type="button" class="icon-btn icon-btn-quiet fund-edit-btn" data-edit-fund="${escapeHtml(fund.id)}" aria-label="Edit ${escapeHtml(fund.name)}" title="Edit funding source">
                    ${icon('edit')}
                  </button>
                  <button type="button" class="icon-btn icon-btn-quiet fund-delete-btn" data-delete-fund="${escapeHtml(fund.id)}" aria-label="Remove ${escapeHtml(fund.name)}" title="Remove funding source">
                    ${icon('trash')}
                  </button>
                </div>

                <div class="funding-card-amount">${compactINR(received)}<small>${escapeHtml(amountSub)}</small></div>

                <div class="funding-card-progress">
                  <div class="funding-progress-label">
                    <span>${isLoan ? 'Disbursed' : fund.type === 'savings' ? 'Saved' : 'Received'}</span>
                    <strong>${pct(progressPct, 0)}</strong>
                  </div>
                  <div class="progress-track"><span style="width:${progressPct}%"></span></div>
                </div>

                <div class="funding-card-meta ${ownType ? 'funding-meta-two' : ''}">
                  ${metaItems}
                </div>

                ${noteText ? `<p class="funding-card-note">${icon(noteIcon)}<span>${escapeHtml(noteText)}</span></p>` : ''}
                ${isLoan ? `<div class="funding-card-actions">
                  <button type="button" class="btn btn-soft btn-small" data-amort-fund="${escapeHtml(fund.id)}">${icon('chart')}<span>Amortisation schedule</span></button>
                  ${Number(fund.tenureMonths) > 0 ? `<span class="funding-tenure-note">${Number(fund.tenureMonths)} months${Number(fund.rate) > 0 ? ` · ${pct(Number(fund.rate), 2)}` : ''}</span>` : ''}
                </div>` : ''}
              </article>`;
          })
          .join('')
      : `<article class="card"><p class="micro-copy">${icon('wallet')} No funding sources yet. Add a loan, family support or personal savings to see your funding health.</p></article>`;
  }

  /* ───────────────────────── Reports ───────────────────────── */

  function renderBudgetHistory(metrics) {
    const revisions = state.budgetRevisions || [];
    const count = revisions.length;
    const countEl = $('#budgetRevisionCount');
    if (countEl) countEl.textContent = count > 0 ? `${count} revision${count === 1 ? '' : 's'}` : 'No revisions';
    const original = count > 0 ? Number(revisions[0].previousBudget) || 0 : metrics.budget;
    const current = Number(metrics.budget) || 0;
    const delta = Math.round((current - original) * 100) / 100;
    $('#budgetOriginal').textContent = inr(original);
    $('#budgetCurrent').textContent = inr(current);
    const deltaEl = $('#budgetDelta');
    if (deltaEl) {
      deltaEl.textContent = `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${inr(Math.abs(delta))}`;
      deltaEl.classList.toggle('is-up', delta > 0);
      deltaEl.classList.toggle('is-down', delta < 0);
    }
    const listEl = $('#budgetHistoryList');
    if (!listEl) return;
    if (count === 0) {
      listEl.innerHTML = `<p class="micro-copy">${icon('refresh')} No budget revisions yet. Edit the project budget and add a reason to keep an original-vs-revised history here.</p>`;
      return;
    }
    listEl.innerHTML = revisions
      .slice()
      .reverse()
      .map((revision, index) => {
        const number = count - index;
        const change = Math.round(((Number(revision.newBudget) || 0) - (Number(revision.previousBudget) || 0)) * 100) / 100;
        const date = revision.createdAt ? String(revision.createdAt).slice(0, 10) : todayISO();
        return `
          <div class="budget-history-row">
            <span class="budget-rev-index">#${number}</span>
            <div class="budget-rev-main">
              <strong>${inr(revision.previousBudget)} → ${inr(revision.newBudget)}</strong>
              <span>${escapeHtml(revision.reason || 'Budget revised')}</span>
            </div>
            <div class="budget-rev-meta">
              <strong class="${change > 0 ? 'is-up' : change < 0 ? 'is-down' : ''}">${change > 0 ? '+' : change < 0 ? '−' : ''}${inr(Math.abs(change))}</strong>
              <span>${escapeHtml(formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }))}</span>
            </div>
          </div>`;
      })
      .join('');
  }

  function getReportExpenses(range = ui.reportRange) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    monthStart.setHours(0, 0, 0, 0);
    const start30 = dayStart();
    start30.setDate(start30.getDate() - 29);

    return state.expenses.filter((expense) => {
      if (range === 'all') return true;
      const date = parseISODate(expense.date);
      date.setHours(0, 0, 0, 0);
      if (range === 'month') return date >= monthStart;
      if (range === '30') return date >= start30;
      return true;
    });
  }

  function getMonthlyTrend() {
    const now = new Date();
    const months = [];

    for (let offset = 5; offset >= 0; offset -= 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      months.push({
        key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
        label: date.toLocaleDateString('en-IN', { month: 'short' }),
        labelLong: date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
        total: 0,
        isCurrent: offset === 0,
      });
    }

    const buckets = new Map(months.map((month) => [month.key, month]));
    state.expenses.forEach((expense) => {
      const date = parseISODate(expense.date);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const bucket = buckets.get(key);
      if (bucket) bucket.total += Number(expense.amount) || 0;
    });

    return months;
  }

  let donutSegments = [];

  function donutGradient(progress) {
    const clamped = clamp(progress, 0, 1);
    const track = 'var(--donut-track, #e9e4d9)';
    if (donutSegments.length === 0 || clamped <= 0) {
      return `conic-gradient(${track} 0 100%)`;
    }
    let cursor = 0;
    const stops = donutSegments.map((segment) => {
      const start = cursor;
      cursor += segment.share * clamped;
      return `${segment.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
    });
    if (cursor < 99.995) stops.push(`${track} ${cursor.toFixed(2)}% 100%`);
    return `conic-gradient(from -90deg, ${stops.join(', ')})`;
  }

  function paintDonut(progress) {
    const donutEl = $('#categoryDonut');
    if (!donutEl) return;
    donutEl.style.background = donutGradient(progress);
  }

  function renderReports(metrics) {
    $$('#reportRanges [data-report-range]').forEach((chip) => {
      chip.classList.toggle('is-active', chip.dataset.reportRange === ui.reportRange);
    });

    const rangeLabel = REPORT_RANGE_LABELS[ui.reportRange] || REPORT_RANGE_LABELS.all;
    $('#reportPeriodLabel').textContent = rangeLabel;
    $('#reportRangeSub').textContent = REPORT_RANGE_SUBS[ui.reportRange] || REPORT_RANGE_SUBS.all;

    const preparedOn = `Prepared ${formatDate(todayISO(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
    const project = state.project;
    $('#printProjectName').textContent = project ? project.name : 'Your project';
    const metaBits = project
      ? [project.location, project.area, preparedOn].filter(Boolean)
      : [preparedOn];
    $('#printMetaLine').textContent = metaBits.join(' · ');

    const reportExpenses = getReportExpenses();
    const total = sum(reportExpenses, 'amount');
    const count = reportExpenses.length;
    const average = count > 0 ? total / count : 0;

    setMetric('#reportTotal', total);
    setMetric('#reportCount', count, 'int');
    setMetric('#reportAvg', average);
    setMetric('#reportBudgetUsed', metrics.utilisation, 'pct1');
    setMetric('#donutTotal', total);

    // Category donut
    const categories = CATEGORY_ORDER.map((name) => ({
      name,
      amount: sum(
        reportExpenses.filter((expense) => expense.category === name),
        'amount'
      ),
      meta: CATEGORY_META[name],
    }))
      .filter((category) => category.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    donutSegments = total > 0
      ? categories.map((category) => ({
          share: (category.amount / total) * 100,
          color: category.meta.accent,
        }))
      : [];

    const donutEl = $('#categoryDonut');
    if (categories.length > 0 && total > 0) {
      donutEl.style.background = donutGradient(1);
      donutEl.setAttribute(
        'aria-label',
        `Spend by category: ${categories.map((category) => `${category.name} ${pct((category.amount / total) * 100, 1)}`).join(', ')}`
      );
    } else {
      donutEl.style.background = donutGradient(0);
      donutEl.setAttribute('aria-label', 'No expenses in this period');
    }

    $('#categoryLegend').innerHTML = categories.length > 0
      ? categories
          .map((category) => {
            const share = total > 0 ? (category.amount / total) * 100 : 0;
            return `
              <div class="legend-row">
                <i class="legend-dot" style="background:${category.meta.accent}"></i>
                <span class="legend-name">${escapeHtml(category.name)}</span>
                <span class="legend-val">
                  <strong>${compactINR(category.amount)}</strong>
                  <small>${pct(share, 1)}</small>
                </span>
              </div>`;
          })
          .join('')
      : `<p class="micro-copy">${icon('search')} No expenses in this period.</p>`;

    // Stage-wise performance
    $('#stageReportRows').innerHTML = metrics.stages
      .map((stage) => {
        const width = clamp(stage.pct, 0, 100);
        const stateLabel = stage.over ? 'Over' : 'On track';
        const remainingLabel = stage.left >= 0
          ? `${compactINR(stage.left)} left`
          : `${compactINR(Math.abs(stage.left))} over`;

        return `
          <div class="stage-report-row">
            <div class="stage-cell">
              <span class="stage-icon" style="--soft:${stage.soft};--accent:${stage.color}">${icon(stage.icon)}</span>
              <div>
                <strong>${escapeHtml(stage.name)}</strong>
                <small>${remainingLabel}</small>
              </div>
            </div>
            <div class="money-cell"><small>Budget</small>${compactINR(stage.budget)}</div>
            <div class="money-cell"><small>Spent</small>${compactINR(stage.spent)}</div>
            <div class="status-cell">
              <div class="status-label ${stage.over ? 'is-over' : ''}">
                <span>${pct(stage.pct, 0)} used</span>
                <span>${stateLabel}</span>
              </div>
              <div class="progress-track">
                <span class="${stage.over ? 'progress-fill-over' : ''}" style="width:${width}%"></span>
              </div>
            </div>
          </div>`;
      })
      .join('');

    // Monthly spend trend
    const trend = getMonthlyTrend();
    const maxTotal = Math.max(...trend.map((month) => month.total), 1);

    $('#trendChart').innerHTML = trend
      .map((month) => {
        const height = month.total > 0 ? Math.max(6, Math.round((month.total / maxTotal) * 100)) : 3;
        return `
          <div class="trend-col ${month.isCurrent ? 'is-current' : ''}" title="${escapeHtml(month.labelLong)}: ${inr(month.total)}">
            <div class="trend-bar-wrap">
              <span class="trend-bar" style="height:${height}%"></span>
            </div>
            <span class="trend-label">${escapeHtml(month.label)}</span>
            <span class="trend-value">${month.total > 0 ? compactINR(month.total) : '—'}</span>
          </div>`;
      })
      .join('');

    renderBudgetHistory(metrics);
  }

  /* ───────────────────────── CSV export ───────────────────────── */

  function csvEscape(value) {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function exportReportCsv() {
    const reportExpenses = getReportExpenses()
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    if (reportExpenses.length === 0) {
      showToast('No expenses in this report range to export.');
      return;
    }

    const header = [
      'Date',
      'Description',
      'Vendor',
      'Category',
      'Stage',
      'Payment mode',
      'Amount (INR)',
      'Status',
      'Bill',
    ];

    const rows = reportExpenses.map((expense) => [
      expense.date,
      expense.title,
      expense.vendor || '',
      expense.category,
      stageLabel(expense.stage),
      expense.mode || '',
      Math.round(Number(expense.amount) || 0),
      expense.credit ? 'On credit' : 'Paid',
      expense.billName || '',
    ]);

    const csv = `\uFEFF${[header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `homebuild-ledger-${ui.reportRange}-${todayISO()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);

    showToast(`CSV exported · ${reportExpenses.length} entr${reportExpenses.length === 1 ? 'y' : 'ies'}`);
  }

  /* ───────────────────────── PDF export (direct download) ─────────────────────────
     Renders the same one-page summary as the Reports screen into a real PDF
     file with pdf-lib (vendored in assets/vendor) and downloads it as a blob,
     so no browser print dialog is involved. Manrope (assets/fonts) is embedded
     subsetted so ₹ and other Indian-format glyphs render correctly. */

  let pdfFontBytesPromise = null;

  function loadPdfFontBytes() {
    if (!pdfFontBytesPromise) {
      pdfFontBytesPromise = Promise.all([
        fetch('assets/fonts/Manrope-Regular.ttf'),
        fetch('assets/fonts/Manrope-SemiBold.ttf'),
        fetch('assets/fonts/Manrope-Bold.ttf'),
      ]).then(async (responses) => {
        const buffers = [];
        for (const response of responses) {
          if (!response.ok) throw new Error('PDF fonts could not be loaded.');
          buffers.push(await response.arrayBuffer());
        }
        return buffers;
      });
    }
    return pdfFontBytesPromise;
  }

  function pdfDonutPng(categories, total) {
    return new Promise((resolve) => {
      const size = 360;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const cx = size / 2;
      const cy = size / 2;
      ctx.lineWidth = 46;
      ctx.beginPath();
      ctx.arc(cx, cy, 128, 0, Math.PI * 2);
      ctx.strokeStyle = '#e9e4d9';
      ctx.stroke();
      if (total > 0 && categories.length > 0) {
        let angle = -Math.PI / 2;
        categories.forEach((category) => {
          const sweep = (category.amount / total) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx, cy, 128, angle, angle + Math.max(0, sweep - (categories.length > 1 ? 0.012 : 0)));
          ctx.strokeStyle = category.meta.accent;
          ctx.stroke();
          angle += sweep;
        });
      }
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  }

  // Builds the one-page A4 report PDF once; both Download and Share reuse it.
  async function buildReportPdf() {
      const { PDFDocument, rgb } = window.PDFLib;
      const metrics = computeMetrics();
      const project = state.project;
      const reportExpenses = getReportExpenses();
      const total = sum(reportExpenses, 'amount');
      const count = reportExpenses.length;
      const average = count > 0 ? total / count : 0;
      const rangeLabel = REPORT_RANGE_LABELS[ui.reportRange] || REPORT_RANGE_LABELS.all;
      const preparedOn = formatDate(todayISO(), { day: 'numeric', month: 'short', year: 'numeric' });
      const categories = CATEGORY_ORDER.map((name) => ({
        name,
        amount: sum(reportExpenses.filter((expense) => expense.category === name), 'amount'),
        meta: CATEGORY_META[name],
      })).filter((category) => category.amount > 0).sort((a, b) => b.amount - a.amount);
      const trend = getMonthlyTrend();

      const [regularBytes, semiboldBytes, boldBytes] = await loadPdfFontBytes();
      const doc = await PDFDocument.create();
      doc.registerFontkit(window.fontkit);
      doc.setTitle(`${project ? project.name : 'HomeBuild Ledger'} — ${rangeLabel} report`);
      doc.setAuthor('HomeBuild Ledger');
      doc.setCreationDate(new Date());
      const regular = await doc.embedFont(regularBytes, { subset: true });
      const semibold = await doc.embedFont(semiboldBytes, { subset: true });
      const bold = await doc.embedFont(boldBytes, { subset: true });

      const page = doc.addPage([595.28, 841.89]); // A4 portrait
      const H = 841.89;
      const M = 40;
      const CW = 595.28 - M * 2;
      const ink = rgb(0.09, 0.13, 0.12);
      const inkSoft = rgb(0.2, 0.25, 0.23);
      const muted = rgb(0.43, 0.47, 0.44);
      const faint = rgb(0.58, 0.61, 0.58);
      const line = rgb(0.89, 0.87, 0.83);
      const green = rgb(0.08, 0.25, 0.2);
      const green2 = rgb(0.12, 0.33, 0.27);
      const lime = rgb(0.85, 0.95, 0.44);
      const rust = rgb(0.74, 0.32, 0.22);
      const cardFill = rgb(0.99, 0.98, 0.96);
      const hexRgb = (hex) => {
        const n = parseInt(hex.slice(1), 16);
        return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
      };
      const text = (str, x, yTop, size, font, color = ink) => {
        page.drawText(String(str), { x, y: H - yTop, size, font, color });
      };
      const textRight = (str, rightX, yTop, size, font, color = ink) => {
        const value = String(str);
        page.drawText(value, { x: rightX - font.widthOfTextAtSize(value, size), y: H - yTop, size, font, color });
      };
      const textCenter = (str, cx, yTop, size, font, color = ink) => {
        const value = String(str);
        page.drawText(value, { x: cx - font.widthOfTextAtSize(value, size) / 2, y: H - yTop, size, font, color });
      };
      const fit = (str, font, size, maxW) => {
        let value = String(str);
        if (font.widthOfTextAtSize(value, size) <= maxW) return value;
        while (value.length > 1 && font.widthOfTextAtSize(`${value}…`, size) > maxW) value = value.slice(0, -1);
        return `${value}…`;
      };
      const rect = (x, yTop, w, h, fill, border) => {
        page.drawRectangle({
          x, y: H - yTop - h, width: w, height: h,
          color: fill, borderColor: border || fill, borderWidth: border ? 1 : 0,
        });
      };

      /* Masthead */
      rect(M, 36, 27, 27, green);
      textCenter('H', M + 13.5, 36 + 19, 13, bold, lime);
      text('HomeBuild Ledger', M + 35, 36 + 18, 14.5, bold, ink);
      const metaLine = [project && project.location, project && project.area,
        `Prepared ${preparedOn}`].filter(Boolean).join(' · ');
      textRight(fit(project ? project.name : 'Your project', bold, 11.5, 230), M + CW, 36 + 15, 11.5, bold, ink);
      textRight(fit(metaLine, regular, 8.5, 260), M + CW, 36 + 28, 8.5, regular, muted);
      rect(M, 72, CW, 1, line);

      /* Title */
      text('EXPENSE SUMMARY', M, 96, 8, bold, green2);
      text(rangeLabel, M, 120, 20, bold, ink);
      textRight(`Budget utilised ${pct(metrics.utilisation, 1)}`, M + CW, 112, 10, semibold, inkSoft);

      /* Summary band */
      const bandY = 134;
      rect(M, bandY, CW, 88, green);
      text('TOTAL SPEND', M + 18, bandY + 24, 8.5, bold, lime);
      text(compactINR(total), M + 18, bandY + 56, 27, bold, rgb(1, 1, 1));
      text(inr(total), M + 18, bandY + 74, 9, regular, rgb(0.72, 0.82, 0.76));
      const stats = [
        ['Transactions', String(count)],
        ['Average ticket', inr(average)],
        ['Estimated budget', metrics.budget > 0 ? inr(metrics.budget) : 'Not set'],
      ];
      const statColW = (CW - 230) / 3;
      stats.forEach(([statLabel, statValue], index) => {
        const x = M + 230 + index * statColW;
        if (index > 0) rect(x - 10, bandY + 18, 1, 52, rgb(0.2, 0.38, 0.32));
        text(statLabel.toUpperCase(), x, bandY + 30, 7.5, bold, rgb(0.72, 0.82, 0.76));
        text(fit(statValue, semibold, 12.5, statColW - 6), x, bandY + 52, 12.5, semibold, rgb(1, 1, 1));
      });

      /* Row 2: spend mix + stage-wise performance */
      const rowY = bandY + 88 + 14;
      const rowH = 246;
      const mixW = 254;
      const stageX = M + mixW + 12;
      const stageW = CW - mixW - 12;
      rect(M, rowY, mixW, rowH, cardFill, line);
      rect(stageX, rowY, stageW, rowH, cardFill, line);
      text('BY CATEGORY', M + 14, rowY + 20, 7.5, bold, muted);
      text('Spend mix', M + 14, rowY + 38, 13, bold, ink);
      text('BUDGET VS ACTUAL', stageX + 14, rowY + 20, 7.5, bold, muted);
      text('Stage-wise performance', stageX + 14, rowY + 38, 13, bold, ink);

      // Donut + legend
      const donutBlob = await pdfDonutPng(categories, total);
      if (donutBlob) {
        const donutBytes = new Uint8Array(await donutBlob.arrayBuffer());
        const donutImage = await doc.embedPng(donutBytes);
        const donutSize = 128;
        const donutX = M + 14;
        const donutTop = rowY + 74;
        page.drawImage(donutImage, { x: donutX, y: H - donutTop - donutSize, width: donutSize, height: donutSize });
        textCenter('TOTAL', donutX + donutSize / 2, donutTop + 58, 7, bold, muted);
        textCenter(compactINR(total), donutX + donutSize / 2, donutTop + 76, 13, bold, ink);
        const legendX = donutX + donutSize + 12;
        const legendW = M + mixW - legendX - 12;
        if (categories.length > 0) {
          categories.slice(0, 6).forEach((category, index) => {
            const ly = rowY + 66 + index * 29;
            rect(legendX, ly + 2, 8, 8, hexRgb(category.meta.accent));
            text(fit(category.name, semibold, 9, legendW), legendX + 13, ly + 10, 9, semibold, ink);
            text(`${compactINR(category.amount)} · ${pct((category.amount / total) * 100, 1)}`, legendX + 13, ly + 23, 8, regular, muted);
          });
        } else {
          text('No expenses in this period.', legendX + 4, rowY + 84, 9, regular, muted);
        }
      }

      // Stage table
      const cols = { budgetR: stageX + stageW - 118, spentR: stageX + stageW - 62, statusR: stageX + stageW - 14 };
      text('STAGE', stageX + 28, rowY + 58, 7.5, bold, faint);
      textRight('BUDGET', cols.budgetR, rowY + 58, 7.5, bold, faint);
      textRight('SPENT', cols.spentR, rowY + 58, 7.5, bold, faint);
      textRight('USED', cols.statusR, rowY + 58, 7.5, bold, faint);
      rect(stageX + 14, rowY + 64, stageW - 28, 1, line);
      metrics.stages.forEach((stage, index) => {
        const ry = rowY + 64 + index * 30;
        page.drawCircle({ x: stageX + 20, y: H - ry - 10, size: 4, color: hexRgb(stage.color) });
        const budgetText = compactINR(stage.budget);
        const nameMaxW = cols.budgetR - regular.widthOfTextAtSize(budgetText, 9.5) - 12 - (stageX + 28);
        text(fit(stage.name, semibold, 9.5, Math.max(40, nameMaxW)), stageX + 28, ry + 12, 9.5, semibold, ink);
        const remaining = stage.left >= 0
          ? `${compactINR(stage.left)} left`
          : `${compactINR(Math.abs(stage.left))} over`;
        text(remaining, stageX + 28, ry + 24, 7.5, regular, stage.over ? rust : muted);
        textRight(budgetText, cols.budgetR, ry + 14, 9.5, regular, inkSoft);
        textRight(compactINR(stage.spent), cols.spentR, ry + 14, 9.5, semibold, ink);
        textRight(pct(stage.pct, 0), cols.statusR, ry + 14, 9.5, bold, stage.over ? rust : green2);
        const barX = stageX + 28;
        const barW = cols.budgetR - barX - 10;
        rect(barX, ry + 27, barW, 3, rgb(0.91, 0.89, 0.85));
        if (stage.pct > 0) {
          rect(barX, ry + 27, Math.min(barW, (barW * clamp(stage.pct, 0, 100)) / 100), 3, stage.over ? rust : hexRgb(stage.color));
        }
        if (index < metrics.stages.length - 1) rect(stageX + 14, ry + 30, stageW - 28, 0.6, rgb(0.93, 0.91, 0.87));
      });

      /* Row 3: monthly trend */
      const trendY = rowY + rowH + 14;
      const trendH = 178;
      rect(M, trendY, CW, trendH, cardFill, line);
      text('LAST 6 MONTHS', M + 14, trendY + 20, 7.5, bold, muted);
      text('Monthly spend', M + 14, trendY + 38, 13, bold, ink);
      const legendItems = [['Current month', green2], ['Previous months', rgb(0.72, 0.79, 0.74)]];
      let legendX = M + CW - 14 - legendItems.reduce((acc, [label]) => acc + 10 + regular.widthOfTextAtSize(label, 8.5) + 16, 0);
      legendItems.forEach(([legendLabel, legendColor]) => {
        rect(legendX, trendY + 24, 8, 8, legendColor);
        text(legendLabel, legendX + 12, trendY + 31, 8.5, regular, muted);
        legendX += 12 + regular.widthOfTextAtSize(legendLabel, 8.5) + 16;
      });
      const baselineTop = trendY + trendH - 36;
      const maxChartH = 82;
      const maxTotalTrend = Math.max(...trend.map((month) => month.total), 1);
      const colW = (CW - 28) / trend.length;
      rect(M + 14, baselineTop, CW - 28, 1, line);
      trend.forEach((month, index) => {
        const cx = M + 14 + colW * index + colW / 2;
        const barH = month.total > 0 ? Math.max(6, (month.total / maxTotalTrend) * maxChartH) : 2;
        const barW = 36;
        const value = month.total > 0 ? compactINR(month.total) : '—';
        textCenter(fit(value, semibold, 8.5, colW - 4), cx, baselineTop - barH - 6, 8.5, semibold, month.isCurrent ? ink : muted);
        rect(cx - barW / 2, baselineTop - barH, barW, barH, month.isCurrent ? green2 : rgb(0.72, 0.79, 0.74));
        textCenter(month.label, cx, baselineTop + 14, 8.5, regular, muted);
      });

      /* Footer */
      const footerY = trendY + trendH + 18;
      rect(M, footerY, CW, 1, line);
      text(`HomeBuild Ledger · ${rangeLabel} report`, M, footerY + 14, 8, regular, faint);
      textRight(`Prepared ${preparedOn} · Page 1 of 1`, M + CW, footerY + 14, 8, regular, faint);

      const bytes = await doc.save();
      return {
        bytes,
        fileName: `homebuild-ledger-report-${ui.reportRange}-${todayISO()}.pdf`,
        count,
        projectName: project ? project.name : 'Your project',
        rangeLabel,
      };
  }

  function downloadPdfBytes(bytes, fileName) {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function exportReportPdf() {
    const button = $('#downloadPdfReport');
    const label = button && button.querySelector('span');
    if (!window.PDFLib || !window.fontkit) {
      showToast('PDF engine could not be loaded. Press Ctrl+P to print instead.');
      return;
    }
    if (button) button.disabled = true;
    if (label) label.textContent = 'Preparing PDF…';
    try {
      const { bytes, fileName, count } = await buildReportPdf();
      downloadPdfBytes(bytes, fileName);
      showToast(`PDF downloaded · ${count} entr${count === 1 ? 'y' : 'ies'}`);
    } catch (error) {
      console.warn('HomeBuild Ledger: PDF export failed.', error);
      showToast('PDF could not be created. Please try again.');
    } finally {
      if (button) button.disabled = false;
      if (label) label.textContent = 'Download PDF';
    }
  }

  // Share PDF hands the freshly built file to the device share sheet. Where
  // file sharing isn't supported (most desktop browsers), it downloads the
  // same PDF so the file can be attached manually.
  async function shareReportPdf() {
    const button = $('#sharePdfReport');
    const label = button && button.querySelector('span');
    if (!window.PDFLib || !window.fontkit) {
      showToast('PDF engine could not be loaded. Press Ctrl+P to print instead.');
      return;
    }
    if (button) button.disabled = true;
    if (label) label.textContent = 'Preparing PDF…';
    try {
      const { bytes, fileName, count, projectName, rangeLabel } = await buildReportPdf();
      const file = new File([bytes], fileName, { type: 'application/pdf' });
      let canShareFiles = false;
      try {
        canShareFiles = Boolean(
          navigator.share && navigator.canShare && navigator.canShare({ files: [file] })
        );
      } catch (capabilityError) {
        canShareFiles = false;
      }
      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: `${projectName} — ${rangeLabel} report`,
            text: 'HomeBuild Ledger expense summary',
          });
          showToast(`PDF shared · ${count} entr${count === 1 ? 'y' : 'ies'}`);
        } catch (shareError) {
          if (shareError && shareError.name === 'AbortError') {
            showToast('Share cancelled.');
          } else {
            downloadPdfBytes(bytes, fileName);
            showToast(`Sharing isn’t available — PDF downloaded · ${count} entr${count === 1 ? 'y' : 'ies'}`);
          }
        }
      } else {
        downloadPdfBytes(bytes, fileName);
        showToast(`Sharing isn’t available here — PDF downloaded · ${count} entr${count === 1 ? 'y' : 'ies'}`);
      }
    } catch (error) {
      console.warn('HomeBuild Ledger: PDF share failed.', error);
      showToast('PDF could not be prepared. Please try again.');
    } finally {
      if (button) button.disabled = false;
      if (label) label.textContent = 'Share PDF';
    }
  }

  /* ───────────────────────── Screen animations ───────────────────────── */

  let animToken = 0;
  let animFrame = null;

  function prefersReducedMotion() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function cancelScreenAnimations() {
    animToken += 1;
    if (animFrame) {
      window.cancelAnimationFrame(animFrame);
      animFrame = null;
    }
  }

  // Restores final values everywhere so a cancelled or interrupted entry
  // animation can never leave partial numbers, bars or a half-drawn donut.
  function finalizeAnimatedValues() {
    $$('[data-count]').forEach((el) => {
      el.textContent = formatMetric(Number(el.dataset.count) || 0, el.dataset.format || 'compact');
    });
    paintDonut(1);
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  // Replays the entry animation for the active screen: totals count up from
  // zero, bars/progress fills grow from zero and the donut sweeps from empty.
  function animateActiveScreen() {
    cancelScreenAnimations();
    finalizeAnimatedValues();
    const screen = ui.screen;
    const section = document.querySelector(`.screen[data-screen="${screen}"]`);
    if (!section) return;

    const token = animToken;
    const reduce = prefersReducedMotion();
    const countTargets = $$('[data-count]', section).map((el) => ({
      el,
      target: Number(el.dataset.count) || 0,
      format: el.dataset.format || 'compact',
    }));

    if (reduce) {
      countTargets.forEach(({ el, target, format }) => {
        el.textContent = formatMetric(target, format);
      });
      if (screen === 'reports') paintDonut(1);
      return;
    }

    // 1. Numbers start at zero
    countTargets.forEach(({ el, format }) => {
      el.textContent = formatMetric(0, format);
    });

    // 2. Progress / chart bars start at zero before transitioning to target
    const barEls = [
      ...$$('.progress-track > span, .stage-fill, .cash-bar > span, .funding-mix-bar > span, .trend-bar', section),
      $('.tranche-mini-progress span'),
    ].filter(Boolean);

    const bars = barEls.map((el) => {
      const prop = el.classList.contains('trend-bar') ? 'height' : 'width';
      return { el, prop, target: el.style[prop] || '0%' };
    });

    bars.forEach(({ el, prop }) => {
      el.style.transition = 'none';
      el.style[prop] = '0%';
      if (prop === 'height') el.style.minHeight = '0';
      if (el.parentElement && el.parentElement.classList.contains('funding-mix-bar')) {
        el.style.minWidth = '0';
      }
    });

    // 3. Donut starts as an empty track
    const animateDonut = screen === 'reports' && donutSegments.length > 0;
    if (animateDonut) paintDonut(0);

    void section.offsetWidth;

    bars.forEach(({ el, prop, target }) => {
      el.style.transition = '';
      el.style[prop] = target;
    });

    window.setTimeout(() => {
      bars.forEach(({ el, prop }) => {
        if (prop === 'height') el.style.minHeight = '';
        el.style.minWidth = '';
      });
    }, 760);

    const duration = 900;
    const start = performance.now();

    function tick(now) {
      if (token !== animToken) return;
      const t = Math.min(1, (now - start) / duration);
      const eased = easeOutCubic(t);

      countTargets.forEach(({ el, target, format }) => {
        el.textContent = formatMetric(target * eased, format);
      });
      if (animateDonut) paintDonut(eased);

      if (t < 1) {
        animFrame = window.requestAnimationFrame(tick);
      } else {
        countTargets.forEach(({ el, target, format }) => {
          el.textContent = formatMetric(target, format);
        });
        if (animateDonut) paintDonut(1);
        animFrame = null;
      }
    }

    animFrame = window.requestAnimationFrame(tick);
  }

  /* ───────────────────────── Render all & navigation ───────────────────────── */

  function renderAll() {
    cancelScreenAnimations();
    const metrics = computeMetrics();
    renderNavBadges(metrics);
    renderProjectChrome(metrics);
    renderOverview(metrics);
    renderExpenses(metrics);
    renderDues(metrics);
    renderFunding(metrics);
    renderReports(metrics);
    $('#topbarPageTitle').textContent = SCREEN_TITLES[ui.screen] || 'Overview';
  }

  let toastTimer = null;

  function showToast(message, options = {}) {
    const toast = $('#toast');
    if (!toast) return;
    const { actionLabel = '', onAction = null, duration = 3600 } = options || {};
    if (toastTimer) window.clearTimeout(toastTimer);
    toast.innerHTML = '';
    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = message;
    toast.appendChild(text);
    if (actionLabel && typeof onAction === 'function') {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'toast-action';
      action.textContent = actionLabel;
      action.addEventListener('click', () => {
        if (toastTimer) {
          window.clearTimeout(toastTimer);
          toastTimer = null;
        }
        toast.classList.remove('is-visible');
        onAction();
      }, { once: true });
      toast.appendChild(action);
    }
    toast.classList.add('is-visible');
    toastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
    }, duration);
  }

  /* ───────────────────────── Stage budget alerts & undo ───────────────────────── */

  function stageSpendSnapshot() {
    const snapshot = {};
    STAGES.forEach((stage) => {
      snapshot[stage.id] = sum(
        state.expenses.filter((expense) => expense.stage === stage.id),
        'amount'
      );
    });
    return snapshot;
  }

  function stageAlertSignature() {
    if (!state.project) return '';
    const weights = state.project.stageWeights || {};
    return `${Number(state.project.budget) || 0}|${STAGES.map((stage) => Number(weights[stage.id]) || 0).join(',')}`;
  }

  function stageAlertStorageKey() {
    const userId = (state.user && state.user.id) || (session && session.user && session.user.id) || 'anon';
    return `homebuild-ledger-stage-alerts:${userId}:${state.project ? state.project.id : 'none'}`;
  }

  function loadStageAlertState() {
    try {
      const saved = JSON.parse(localStorage.getItem(stageAlertStorageKey()) || 'null');
      if (saved && saved.sig === stageAlertSignature() && Array.isArray(saved.keys)) {
        return new Set(saved.keys);
      }
    } catch (error) {
      // ignore corrupt storage
    }
    return new Set();
  }

  function saveStageAlertState(keys) {
    try {
      localStorage.setItem(
        stageAlertStorageKey(),
        JSON.stringify({ sig: stageAlertSignature(), keys: [...keys] })
      );
    } catch (error) {
      // storage may be unavailable in private mode
    }
  }

  function clearStageAlertState() {
    try {
      localStorage.removeItem(stageAlertStorageKey());
    } catch (error) {
      // ignore
    }
  }

  // Fires once per project/stage when spend pushes a stage past 80% (heads-up)
  // or 100% (over budget) of its stage budget. The per-stage spend captured
  // before the mutation is compared, and fired thresholds are remembered in
  // localStorage under the project's current budget/weight signature so they
  // reset automatically when the budget or stage split changes.
  function checkStageBudgetAlerts(beforeSnapshot) {
    if (!state.project || !beforeSnapshot) return [];
    const metrics = computeMetrics();
    const fired = loadStageAlertState();
    const newKeys = [];
    const alerts = [];
    metrics.stages.forEach((stage) => {
      if (!(stage.budget > 0)) return;
      const beforeSpent = Number(beforeSnapshot[stage.id]) || 0;
      const beforePct = (beforeSpent / stage.budget) * 100;
      const afterPct = stage.pct;
      if (beforePct < 100 && afterPct >= 100) {
        const key = `${stage.id}:100`;
        if (fired.has(key)) return;
        newKeys.push(`${stage.id}:80`, key);
        const overPart = stage.spent > stage.budget
          ? ` — over by ${inr(stage.spent - stage.budget)}`
          : '';
        alerts.push({
          level: 100,
          stage,
          message: `${stage.name} hit 100% of its ${inr(stage.budget)} stage budget${overPart}`,
        });
      } else if (beforePct < 80 && afterPct >= 80) {
        const key = `${stage.id}:80`;
        if (fired.has(key)) return;
        newKeys.push(key);
        alerts.push({
          level: 80,
          stage,
          message: `${stage.name} has used ${pct(afterPct, 0)} of its ${inr(stage.budget)} stage budget — crossed the 80% alert`,
        });
      }
    });
    if (alerts.length > 0) {
      newKeys.forEach((key) => fired.add(key));
      saveStageAlertState(fired);
      alerts.sort((a, b) => b.level - a.level);
      showToast(`Stage budget alert · ${alerts[0].message}`);
      showSystemNotification(
        'Stage budget alert',
        alerts.map((alert) => alert.message).join('\n'),
        { tag: 'homebuild-ledger-stage-alerts', hash: '#reports' }
      );
    }
    return alerts;
  }

  function clearPendingUndo() {
    if (ui.undoTimer) {
      window.clearTimeout(ui.undoTimer);
      ui.undoTimer = null;
    }
    ui.pendingUndo = null;
  }

  function setPendingUndo(entry) {
    clearPendingUndo();
    ui.pendingUndo = entry;
    ui.undoTimer = window.setTimeout(() => {
      ui.pendingUndo = null;
      ui.undoTimer = null;
    }, 9000);
  }

  /* ───────────────────────── Custom confirmation dialog ───────────────────────── */

  let confirmResolver = null;

  // Promise-based confirmation built on the app's own dialog instead of the
  // browser's native confirm(), so destructive actions match the rest of the UI.
  function customConfirm({
    eyebrow = 'Please confirm',
    title = 'Are you sure?',
    message = '',
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    tone = 'danger',
  } = {}) {
    const dialog = $('#confirmDialog');
    if (!dialog) return Promise.resolve(false);
    if (confirmResolver) {
      const previous = confirmResolver;
      confirmResolver = null;
      previous(false);
    }
    const destructive = tone === 'danger';
    $('#confirmEyebrow').textContent = eyebrow;
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').textContent = message;
    const okBtn = $('#confirmOkBtn');
    const cancelBtn = $('#confirmCancelBtn');
    okBtn.textContent = confirmLabel;
    cancelBtn.textContent = cancelLabel;
    okBtn.classList.toggle('btn-danger', destructive);
    okBtn.classList.toggle('btn-primary', !destructive);
    $('#confirmIcon').classList.toggle('is-primary', !destructive);
    showDialog(dialog);
    window.setTimeout(() => (destructive ? cancelBtn : okBtn).focus(), 60);
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  function settleConfirm(value) {
    const resolve = confirmResolver;
    confirmResolver = null;
    const dialog = $('#confirmDialog');
    if (dialog && dialog.open) closeDialog(dialog);
    if (resolve) resolve(value);
  }

  function screenFromHash() {
    const name = String(location.hash || '').replace(/^#/, '');
    return SCREEN_TITLES[name] ? name : 'overview';
  }

  function setProfileMenu(open) {
    const menu = $('#profileMenu');
    if (!menu) return;
    menu.hidden = !open;
    $('#profileBtn').setAttribute('aria-expanded', String(open));
    $('#sidebarProfileBtn').setAttribute('aria-expanded', String(open));
  }

  function closeProfileMenu() {
    setProfileMenu(false);
  }

  function resetUiForProject() {
    ui.expenseFilter = 'All';
    ui.expenseQuery = '';
    ui.expenseStageFilter = 'all';
    ui.dueFilter = 'All';
    ui.reportRange = 'all';
    ui.payDueId = null;
    ui.editingProjectId = null;
    ui.editingExpenseId = null;
    ui.editingDueId = null;
    ui.editingFundId = null;
    ui.detailExpenseId = null;
    ui.vendorKey = null;
    ui.amortFundId = null;
    clearPendingUndo();
    ui.projectRequired = false;
    const search = $('#expenseSearch');
    if (search) search.value = '';
    const stageFilter = $('#expenseStageFilter');
    if (stageFilter) stageFilter.value = 'all';
  }

  function resetWorkspaceState() {
    clearPendingUndo();
    state = {
      projects: [],
      project: null,
      expenses: [],
      dues: [],
      funds: [],
      duePayments: [],
      budgetRevisions: [],
    };
  }

  function closeAllDialogs() {
    $$('dialog.modal').forEach((dialog) => {
      if (dialog.open) dialog.close();
    });
    syncDialogBodyClass();
  }

  function setButtonBusy(button, busy, label) {
    if (!button) return;
    button.disabled = busy;
    button.classList.toggle('is-busy', busy);
    const span = button.querySelector('span');
    if (span && label) span.textContent = busy ? 'Please wait…' : label;
  }

  /* ───────────────────────── Theme (dark / light) ───────────────────────── */

  function readStoredTheme() {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch (error) {
      return 'light';
    }
  }

  function applyTheme(theme, { persist = false, announce = false } = {}) {
    const next = theme === 'dark' ? 'dark' : 'light';
    if (next === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;

    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (error) {
        // Storage can be unavailable in private previews; theme still applies for this session.
      }
    }

    const toggle = $('#themeToggleBtn');
    if (toggle) toggle.setAttribute('aria-checked', String(next === 'dark'));

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#0d1512' : '#f4f1ea');

    if (announce) showToast(next === 'dark' ? 'Dark mode on.' : 'Light mode on.');
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next, { persist: true, announce: true });
  }

  /* ───────────────────────── Loading screen ───────────────────────── */

  const SPLASH_HOLD = 1250;
  const SPLASH_FADE = 420;
  let splashActive = false;
  let splashTimers = [];

  function playSplash({ onReveal } = {}) {
    const splash = $('#splash');
    if (!splash) {
      if (onReveal) onReveal();
      return;
    }

    splashTimers.forEach((timer) => window.clearTimeout(timer));
    splashTimers = [];
    splashActive = true;
    cancelScreenAnimations();
    finalizeAnimatedValues();

    document.body.classList.add('has-splash');
    splash.hidden = false;
    splash.classList.remove('is-hiding', 'is-active');
    void splash.offsetWidth;
    splash.classList.add('is-active');

    const reduce = prefersReducedMotion();
    const hold = reduce ? 320 : SPLASH_HOLD;
    const fade = reduce ? 120 : SPLASH_FADE;

    splashTimers.push(window.setTimeout(() => {
      splash.classList.add('is-hiding');
      splashTimers.push(window.setTimeout(() => {
        splash.hidden = true;
        splash.classList.remove('is-hiding', 'is-active');
        document.body.classList.remove('has-splash');
        splashActive = false;
        if (onReveal) onReveal();
      }, fade));
    }, hold));
  }

  function replayBrandLoading() {
    if (splashActive) return;
    if (!session || !state.project) return;
    navigateTo('overview', { animate: false });
    playSplash({ onReveal: animateActiveScreen });
  }

  function setScreen(name, { scroll = true, animate = true } = {}) {
    const next = SCREEN_TITLES[name] ? name : 'overview';
    ui.screen = next;

    $$('.screen').forEach((section) => {
      section.classList.toggle('is-active', section.dataset.screen === next);
    });
    $$('.nav-link, .bottom-link').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.nav === next);
    });

    $('#topbarPageTitle').textContent = SCREEN_TITLES[next];
    document.title = `${SCREEN_TITLES[next]} · HomeBuild Ledger`;
    closeProfileMenu();

    if (animate) animateActiveScreen();
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigateTo(name, options = {}) {
    const next = SCREEN_TITLES[name] ? name : 'overview';
    setScreen(next, options);
    if (location.hash !== `#${next}`) {
      try {
        window.history.pushState(null, '', `#${next}`);
      } catch (error) {
        location.hash = next;
      }
    }
  }

  /* ───────────────────────── Dialog helpers ───────────────────────── */

  function syncDialogBodyClass() {
    document.body.classList.toggle('has-dialog', Boolean(document.querySelector('dialog[open]')));
  }

  function showDialog(dialog) {
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    syncDialogBodyClass();
  }

  function closeDialog(dialogOrId) {
    const dialog = typeof dialogOrId === 'string' ? document.getElementById(dialogOrId) : dialogOrId;
    if (dialog && dialog.open) dialog.close();
    syncDialogBodyClass();
  }

  function markFieldInvalid(field, valid) {
    field.classList.toggle('is-invalid', !valid);
    if (valid) field.removeAttribute('aria-invalid');
    else field.setAttribute('aria-invalid', 'true');
    return valid ? null : field;
  }

  function clearInvalid(form) {
    $$('.is-invalid', form).forEach((field) => {
      field.classList.remove('is-invalid');
      field.removeAttribute('aria-invalid');
    });
  }

  /* ───────────────────────── Optional CAPTCHA (Turnstile) ─────────────────────────
     Supabase can require a Cloudflare Turnstile token on signup and password
     sign-in. The widget is shown only when config.js supplies a public
     captchaSiteKey; the matching secret key stays in the Supabase dashboard. */

  const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  let turnstileLoadPromise = null;
  let turnstileWidgetId = null;
  let turnstileWidgetKey = '';
  let turnstileToken = '';

  function captchaEnabled() {
    return Boolean(config.captchaSiteKey);
  }

  function loadTurnstile() {
    if (window.turnstile && typeof window.turnstile.render === 'function') return Promise.resolve(window.turnstile);
    if (turnstileLoadPromise) return turnstileLoadPromise;
    turnstileLoadPromise = new Promise((resolve, reject) => {
      let script = document.querySelector('script[data-turnstile]');
      const fail = () => {
        turnstileLoadPromise = null;
        if (script && script.parentNode) script.remove();
        reject(new Error('Could not load the CAPTCHA. Check your connection and try again.'));
      };
      if (!script) {
        script = document.createElement('script');
        script.src = TURNSTILE_SCRIPT_URL;
        script.async = true;
        script.defer = true;
        script.dataset.turnstile = 'true';
        document.head.appendChild(script);
      }
      script.addEventListener('load', () => {
        if (window.turnstile && typeof window.turnstile.render === 'function') resolve(window.turnstile);
        else fail();
      }, { once: true });
      script.addEventListener('error', fail, { once: true });
    });
    return turnstileLoadPromise;
  }

  function clearCaptchaWidget() {
    if (turnstileWidgetId !== null && window.turnstile && typeof window.turnstile.remove === 'function') {
      try {
        window.turnstile.remove(turnstileWidgetId);
      } catch (error) {
        // The widget may already have been removed with its container.
      }
    }
    turnstileWidgetId = null;
    turnstileWidgetKey = '';
    turnstileToken = '';
    const box = $('#authCaptcha');
    if (box) {
      box.hidden = true;
      box.innerHTML = '';
      box.classList.remove('is-ready');
    }
  }

  function resetCaptcha() {
    turnstileToken = '';
    if (turnstileWidgetId !== null && window.turnstile && typeof window.turnstile.reset === 'function') {
      try {
        window.turnstile.reset(turnstileWidgetId);
      } catch (error) {
        // A later submit will show the verification prompt if the widget is gone.
      }
    }
  }

  async function ensureCaptchaWidget() {
    const box = $('#authCaptcha');
    if (!box) return;
    const formVisible = !$('#authFormView').hidden;
    if (!captchaEnabled() || !formVisible) {
      clearCaptchaWidget();
      return;
    }
    box.hidden = false;
    const siteKey = config.captchaSiteKey;
    if (turnstileWidgetId !== null && turnstileWidgetKey === siteKey) return;
    clearCaptchaWidget();
    box.hidden = false;
    box.innerHTML = '<p class="auth-captcha-loading">Loading verification…</p>';
    try {
      const turnstile = await loadTurnstile();
      // The screen, view or config may have changed while the script loaded.
      if (!captchaEnabled() || config.captchaSiteKey !== siteKey || $('#authFormView').hidden) return;
      box.innerHTML = '';
      const widgetId = turnstile.render(box, {
        sitekey: siteKey,
        theme: 'auto',
        callback: (token) => {
          turnstileToken = token || '';
        },
        'expired-callback': () => {
          turnstileToken = '';
        },
        'error-callback': () => {
          turnstileToken = '';
        },
      });
      turnstileWidgetId = widgetId;
      turnstileWidgetKey = siteKey;
      box.classList.add('is-ready');
    } catch (error) {
      box.innerHTML = `<p class="auth-error">${escapeHtml(error.message || 'Could not load the CAPTCHA. Check your connection and try again.')}</p>`;
    }
  }

  function friendlyAuthError(error) {
    const message = errorMessage(error);
    if (/captcha/i.test(message)) {
      return 'CAPTCHA verification failed. Please complete the verification again and retry.';
    }
    return message;
  }

  /* ───────────────────────── Auth screen ───────────────────────── */

  function hideAuthMessages() {
    const errorEl = $('#authError');
    const noticeEl = $('#authNotice');
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }
    if (noticeEl) {
      noticeEl.hidden = true;
      noticeEl.textContent = '';
    }
  }

  function syncAuthMode() {
    const signup = ui.authMode === 'signup';
    $$('#authFormView [data-auth-tab]').forEach((button) => {
      const active = button.dataset.authTab === ui.authMode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    $('#authNameField').hidden = !signup;
    $('#authTitle').textContent = signup ? 'Create your account' : 'Welcome back';
    $('#authSubtitle').textContent = signup
      ? 'Start with a secure account — your projects stay private to you.'
      : 'Sign in to open your projects and pick up where you left off.';
    $('#authPassword').setAttribute('autocomplete', signup ? 'new-password' : 'current-password');
    $('#authPassword').placeholder = signup ? 'At least 6 characters' : 'Your password';
    const submitBtn = $('#authSubmitBtn');
    submitBtn.disabled = false;
    submitBtn.textContent = signup ? 'Create account' : 'Sign in';
    $('#authSwitchCopy').innerHTML = signup
      ? 'Already have an account? <button type="button" id="authSwitchLink">Sign in</button>'
      : 'New to HomeBuild Ledger? <button type="button" id="authSwitchLink">Create an account</button>';
    hideAuthMessages();
  }

  function focusAuthInput() {
    const auth = $('#authScreen');
    if (!auth || auth.hidden) return;
    const email = $('#authEmail');
    const password = $('#authPassword');
    if (email.value.trim()) password.focus();
    else email.focus();
  }

  function showAuthScreen({ mode, notice, error } = {}) {
    const auth = $('#authScreen');
    const confirm = $('#confirmScreen');
    if (confirm) {
      confirm.hidden = true;
      delete confirm.dataset.kind;
    }
    document.body.classList.add('is-auth');
    auth.hidden = false;
    $('#authFormView').hidden = false;
    if (mode === 'signup' || mode === 'signin') ui.authMode = mode;
    syncAuthMode();
    if (notice) {
      $('#authNotice').textContent = notice;
      $('#authNotice').hidden = false;
    }
    if (error) {
      $('#authError').textContent = error;
      $('#authError').hidden = false;
    }
    ensureCaptchaWidget();
    window.setTimeout(focusAuthInput, 80);
  }

  function hideAuthScreen() {
    const auth = $('#authScreen');
    if (auth) auth.hidden = true;
    document.body.classList.remove('is-auth');
  }

  function readSavedProjectId(userId) {
    try {
      const saved = JSON.parse(localStorage.getItem(PROJECT_KEY) || 'null');
      if (saved && saved.userId === userId && saved.projectId) return saved.projectId;
    } catch (error) {
      // ignore
    }
    return '';
  }

  function writeSavedProjectId(userId, projectId) {
    try {
      localStorage.setItem(PROJECT_KEY, JSON.stringify({ userId, projectId }));
    } catch (error) {
      // ignore
    }
  }

  function handleSessionLoss(message) {
    stopLiveSync();
    closeAllDialogs();
    resetWorkspaceState();
    resetUiForProject();
    renderAll();
    showAuthScreen({
      mode: 'signin',
      notice: message || 'Your session has expired. Please sign in again.',
    });
  }

  function handleMutationError(error) {
    if (!session) {
      handleSessionLoss(error && error.message);
      return;
    }
    showToast((error && error.message) || 'Something went wrong. Please try again.');
  }

  async function enterApp() {
    if (!session || !session.user) throw new Error('Please sign in again.');
    stopLiveSync();
    currentUser = session.user;
    const projects = await fetchProjects();
    const savedId = readSavedProjectId(currentUser.id);
    const initialProject = projects.find((project) => project.id === savedId) || projects[0] || null;
    let data = { expenses: [], dues: [], funds: [], duePayments: [], budgetRevisions: [] };
    if (initialProject) {
      data = await fetchProjectData(initialProject.id);
      writeSavedProjectId(currentUser.id, initialProject.id);
    }
    state.projects = projects;
    state.project = initialProject;
    state.expenses = data.expenses;
    state.dues = data.dues;
    state.funds = data.funds;
    state.duePayments = data.duePayments || [];
    state.budgetRevisions = data.budgetRevisions || [];
    resetUiForProject();
    closeAllDialogs();
    hideAuthScreen();
    renderAll();
    const initialScreen = screenFromHash();
    setScreen(initialScreen, { scroll: false, animate: false });
    if (!location.hash) {
      try {
        window.history.replaceState(null, '', `#${initialScreen}`);
      } catch (error) {
        // file:// previews may restrict history updates; navigation still works.
      }
    }
    animateActiveScreen();
    if (!initialProject) openProjectDialog({ required: true });
    startLiveSync();
  }

  // Ask the browser to keep this origin's IndexedDB even when disk space runs
  // low. Browsers decide silently; a refusal still leaves local data working.
  function requestPersistentLocalStorage() {
    try {
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(() => {});
      }
    } catch (error) {
      // ignore
    }
  }

  // Opens the workspace without an account. Local mode stores everything in
  // this browser through localApiRequest() and skips Supabase entirely.
  async function enterLocalWorkspace({ remember = false } = {}) {
    stopLiveSync();
    clearSession(true);
    requestPersistentLocalStorage();
    session = createLocalSession();
    currentUser = session.user;
    if (remember) writeLocalModePreference(true);
    await enterApp();
  }

  let resumingStoredSession = false;

  // Email confirmation happens in its own tab. Once that tab stores the
  // session, any app tab still sitting on the sign-in screen picks it up from
  // the storage event (or on focus), so closing the confirmation tab lands
  // straight in the open workspace.
  async function resumeStoredSession() {
    if (resumingStoredSession) return;
    if (session || live.active) return;
    if (!config.configured) return;
    const auth = $('#authScreen');
    const confirm = $('#confirmScreen');
    if (!auth || auth.hidden) return;
    if (confirm && !confirm.hidden) return;
    if (!loadStoredSession()) return;
    resumingStoredSession = true;
    try {
      const restored = await restoreSession();
      if (!restored || !session || !session.user) return;
      await enterApp();
      showToast(`Welcome, ${firstNameOf(session.user)}. Your workspace is ready.`);
    } catch (error) {
      clearSession();
    } finally {
      resumingStoredSession = false;
    }
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (!config.configured) return;
    const submitBtn = $('#authSubmitBtn');
    if (submitBtn.disabled) return;

    const signup = ui.authMode === 'signup';
    const nameInput = $('#authName');
    const emailInput = $('#authEmail');
    const passwordInput = $('#authPassword');
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    hideAuthMessages();
    const invalid = [
      markFieldInvalid(emailInput, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)),
      markFieldInvalid(passwordInput, password.length >= 6),
      signup ? markFieldInvalid(nameInput, name.length > 0) : null,
    ].filter(Boolean);
    if (invalid.length > 0) {
      invalid[0].focus();
      $('#authError').textContent = signup
        ? 'Add your name, a valid email and a password of at least 6 characters.'
        : 'Enter a valid email and a password of at least 6 characters.';
      $('#authError').hidden = false;
      return;
    }

    let captchaToken = '';
    if (captchaEnabled()) {
      captchaToken = turnstileToken;
      if (!captchaToken) {
        $('#authError').textContent = 'Complete the CAPTCHA verification and try again.';
        $('#authError').hidden = false;
        return;
      }
    }

    submitBtn.disabled = true;
    const idleLabel = signup ? 'Create account' : 'Sign in';
    submitBtn.textContent = signup ? 'Creating account…' : 'Signing in…';
    let pendingNotice = '';
    try {
      if (signup) {
        const result = await signUpWithPassword(email, password, name, captchaToken);
        if (result.signedIn) {
          await enterApp();
          showToast(`Welcome, ${firstNameOf(session.user)}. Your workspace is ready.`);
          return;
        }
        pendingNotice = 'Account created. Open the confirmation link in your email — after confirming, close that tab and come back to the app. You can also sign in below once confirmed.';
      } else {
        await signInWithPassword(email, password, captchaToken);
        await enterApp();
        showToast(`Welcome back, ${firstNameOf(session.user)}.`);
        return;
      }
    } catch (error) {
      $('#authError').textContent = friendlyAuthError(error);
      $('#authError').hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = idleLabel;
      if (captchaEnabled()) resetCaptcha();
    }

    if (pendingNotice) {
      ui.authMode = 'signin';
      syncAuthMode();
      emailInput.value = email;
      passwordInput.value = '';
      $('#authNotice').textContent = pendingNotice;
      $('#authNotice').hidden = false;
      window.setTimeout(() => passwordInput.focus(), 40);
    }
  }

  async function handleSignOut() {
    if (isLocalMode()) return;
    closeProfileMenu();
    stopLiveSync();
    await signOutSession();
    closeAllDialogs();
    resetWorkspaceState();
    resetUiForProject();
    renderAll();
    setScreen('overview', { scroll: false, animate: false });
    if (location.hash !== '#overview') {
      try {
        window.history.replaceState(null, '', '#overview');
      } catch (error) {
        // ignore
      }
    }
    showAuthScreen({ mode: 'signin', notice: 'You have been signed out.' });
    showToast('Signed out.');
  }

  async function handleUseLocalMode() {
    const button = $('#localModeBtn');
    if (button) button.disabled = true;
    try {
      await enterLocalWorkspace({ remember: true });
      showToast('Local mode on — data stays in this browser.');
    } catch (error) {
      writeLocalModePreference(false);
      stopLiveSync();
      clearSession(true);
      closeAllDialogs();
      resetWorkspaceState();
      resetUiForProject();
      renderAll();
      showAuthScreen({ mode: 'signin', error: `Could not open local mode: ${errorMessage(error)}` });
    } finally {
      if (button) button.disabled = false;
    }
  }

  // Available from local mode on a configured build: leave the local workspace
  // (its data stays in this browser) and go back to Supabase sign-in.
  async function handleConnectCloud() {
    closeProfileMenu();
    if (!config.configured) return;
    writeLocalModePreference(false);
    stopLiveSync();
    clearSession(true);
    closeAllDialogs();
    resetWorkspaceState();
    resetUiForProject();
    renderAll();
    setScreen('overview', { scroll: false, animate: false });
    if (location.hash !== '#overview') {
      try {
        window.history.replaceState(null, '', '#overview');
      } catch (error) {
        // ignore
      }
    }
    try {
      const restored = await restoreSession();
      if (restored) {
        await enterApp();
        showToast(`Welcome back, ${firstNameOf(session.user)}.`);
        return;
      }
    } catch (error) {
      // Fall through to the sign-in screen.
    }
    showAuthScreen({
      mode: 'signin',
      notice: 'Sign in to sync across devices. Your local workspace stays saved on this device.',
    });
    showToast('Switched to Supabase sign-in.');
  }

  /* ───────────────────────── Projects ───────────────────────── */

  function renderProjectList() {
    const list = $('#projectList');
    if (!list) return;
    list.innerHTML = state.projects
      .map((project) => {
        const active = state.project && state.project.id === project.id;
        const meta = [projectMetaText(project), project.budget > 0 ? `Budget ${compactINR(project.budget)}` : 'Budget not set']
          .filter(Boolean)
          .join(' · ');
        return `
          <div class="project-item-row">
            <button type="button" class="project-item ${active ? 'is-active' : ''}" data-project-id="${escapeHtml(project.id)}">
              <span class="project-item-mark">${escapeHtml(projectMonogram(project.name))}</span>
              <span class="project-item-copy">
                <strong>${escapeHtml(project.name)}</strong>
                <small>${escapeHtml(meta)}</small>
              </span>
              <span class="project-item-state">${active ? `${icon('check')} Active` : 'Open'}</span>
            </button>
            <button type="button" class="icon-btn icon-btn-quiet project-edit-btn" data-edit-project="${escapeHtml(project.id)}" aria-label="Edit ${escapeHtml(project.name)}" title="Edit project">
              ${icon('edit')}
            </button>
          </div>`;
      })
      .join('');
  }

  function setProjectFormMode(editing) {
    $('#projectFormHeading').textContent = editing ? 'Edit project' : 'Create a new project';
    $('#projectBudgetHint').textContent = editing ? 'total budget' : 'optional';
    const submitSpan = $('#projectSubmitBtn span');
    if (submitSpan) submitSpan.textContent = editing ? 'Save changes' : 'Create project';
    const cancelBtn = $('#projectCancelBtn');
    if (cancelBtn) cancelBtn.textContent = editing ? 'Cancel editing' : 'Cancel';
  }

  function buildStageSplitControls() {
    const rows = $('#stageSplitRows');
    if (!rows || rows.dataset.built === 'true') return;
    rows.dataset.built = 'true';
    rows.innerHTML = STAGES.map((stage) => `
      <div class="stage-split-row">
        <span class="stage-split-name">${escapeHtml(stage.name)}</span>
        <input type="range" min="0" max="100" step="1" value="${stage.defaultPct}" data-stage-weight-range="${stage.id}" aria-label="${escapeHtml(stage.name)} budget share">
        <span class="stage-split-pct">
          <input type="number" min="0" max="100" step="1" value="${stage.defaultPct}" data-stage-weight-input="${stage.id}" aria-label="${escapeHtml(stage.name)} budget share percent"><i>%</i>
        </span>
        <span class="stage-split-amount" data-stage-amount="${stage.id}">₹0</span>
      </div>`).join('');
  }

  function readStageWeights() {
    const out = {};
    STAGES.forEach((stage) => {
      const input = document.querySelector(`[data-stage-weight-input="${stage.id}"]`);
      const value = input ? Number(input.value) : NaN;
      out[stage.id] = Number.isFinite(value) ? Math.round(value) : 0;
    });
    return out;
  }

  function setStageWeights(weights) {
    const next = stageWeightsFrom(weights);
    STAGES.forEach((stage) => {
      const range = document.querySelector(`[data-stage-weight-range="${stage.id}"]`);
      const input = document.querySelector(`[data-stage-weight-input="${stage.id}"]`);
      if (range) range.value = String(next[stage.id]);
      if (input) input.value = String(next[stage.id]);
    });
    updateStageSplitSummary();
  }

  function updateStageSplitSummary() {
    const totalEl = $('#stageSplitTotal');
    const hintEl = $('#stageSplitHint');
    if (!totalEl) return;
    const weights = readStageWeights();
    const total = stageWeightsTotal(weights);
    const budget = Number(($('#projectBudget') || {}).value) || 0;
    totalEl.textContent = `Total ${total}%`;
    totalEl.classList.toggle('is-ok', total === 100);
    totalEl.classList.toggle('is-bad', total !== 100);
    if (hintEl) {
      hintEl.textContent = total === 100
        ? 'Stage budgets in reports use this split.'
        : total < 100
          ? `${100 - total}% still to assign — move the sliders to reach 100%.`
          : `${total - 100}% over — reduce the sliders to reach 100%.`;
    }
    STAGES.forEach((stage) => {
      const amount = document.querySelector(`[data-stage-amount="${stage.id}"]`);
      if (amount) amount.textContent = budget > 0 ? compactINR((budget * (weights[stage.id] || 0)) / 100) : '₹0';
    });
  }

  function syncStageSplit() {
    const wrap = $('#stageSplit');
    if (!wrap) return;
    const budget = Number(($('#projectBudget') || {}).value) || 0;
    wrap.hidden = !(budget > 0);
    if (!wrap.hidden) updateStageSplitSummary();
  }

  function editingProjectRecord() {
    return ui.editingProjectId
      ? state.projects.find((project) => project.id === ui.editingProjectId) || null
      : null;
  }

  function projectBudgetInputValue() {
    const input = $('#projectBudget');
    const raw = input ? String(input.value || '').trim() : '';
    const value = raw === '' ? 0 : Number(raw);
    return Number.isFinite(value) ? Math.max(0, Math.round(value * 100) / 100) : NaN;
  }

  // The revision reason only appears while editing a project when the budget
  // actually changes, and it becomes required so every bump is explained.
  function syncProjectBudgetReason() {
    const field = $('#projectBudgetReasonField');
    if (!field) return;
    const input = $('#projectBudgetReason');
    const hint = $('#projectBudgetReasonHint');
    const editing = editingProjectRecord();
    const nextBudget = projectBudgetInputValue();
    const previousBudget = editing ? Number(editing.budget) || 0 : 0;
    const changed = Boolean(editing) && Number.isFinite(nextBudget) && nextBudget !== previousBudget;
    field.hidden = !changed;
    if (hint) hint.textContent = changed ? 'required — stored with the revision' : 'optional — stored with the revision';
    if (!changed && input) {
      input.value = '';
      input.classList.remove('is-invalid');
      input.removeAttribute('aria-invalid');
    }
  }

  function resetProjectForm() {
    const form = $('#projectForm');
    form.reset();
    clearInvalid(form);
    setStageWeights(DEFAULT_STAGE_WEIGHTS);
    ui.editingProjectId = null;
    syncStageSplit();
    syncProjectBudgetReason();
    const errorEl = $('#projectFormError');
    errorEl.hidden = true;
    errorEl.textContent = '';
    setProjectFormMode(false);
  }

  function openProjectDialog({ required = false } = {}) {
    if (!session) return;
    ui.projectRequired = Boolean(required) && state.projects.length === 0;
    resetProjectForm();
    renderProjectList();
    $('#projectDialogClose').hidden = ui.projectRequired;
    $('#projectCancelBtn').hidden = ui.projectRequired;
    $('#projectDialogTitle').textContent = ui.projectRequired ? 'Create your first project' : 'Your projects';
    $('#projectDialogCopy').textContent = ui.projectRequired
      ? 'Create your first project to start your ledger. Each project starts at zero and keeps its own budget, expenses, dues and funding.'
      : 'Each project keeps its own budget, expenses, dues and funding. Switch between them or create a new one.';
    $('#projectList').hidden = ui.projectRequired || state.projects.length === 0;
    closeProfileMenu();
    showDialog($('#projectDialog'));
    window.setTimeout(() => $('#projectName').focus(), 60);
  }

  function beginEditProject(projectId) {
    const project = state.projects.find((item) => item.id === projectId);
    if (!project) return;
    ui.editingProjectId = project.id;
    const errorEl = $('#projectFormError');
    errorEl.hidden = true;
    errorEl.textContent = '';
    clearInvalid($('#projectForm'));
    $('#projectName').value = project.name;
    $('#projectLocation').value = project.location || '';
    $('#projectArea').value = project.areaSqft > 0 ? String(project.areaSqft) : '';
    $('#projectBudget').value = project.budget > 0 ? String(project.budget) : '';
    $('#projectBudgetReason').value = '';
    setStageWeights(project.stageWeights);
    syncStageSplit();
    syncProjectBudgetReason();
    setProjectFormMode(true);
    $('#projectName').focus();
  }

  async function handleProjectSubmit(event) {
    event.preventDefault();
    const submitBtn = $('#projectSubmitBtn');
    if (!session || submitBtn.disabled) return;

    const nameInput = $('#projectName');
    const locationInput = $('#projectLocation');
    const areaInput = $('#projectArea');
    const budgetInput = $('#projectBudget');
    const errorEl = $('#projectFormError');

    const name = nameInput.value.trim();
    const location = locationInput.value.trim();
    const areaRaw = areaInput.value.trim();
    const budgetRaw = budgetInput.value.trim();
    const area = areaRaw === '' ? 0 : Number(areaRaw);
    const budget = budgetRaw === '' ? 0 : Number(budgetRaw);

    errorEl.hidden = true;
    const showError = (message, field) => {
      errorEl.textContent = message;
      errorEl.hidden = false;
      if (field) field.focus();
    };

    const invalid = [
      markFieldInvalid(nameInput, name.length > 0),
      markFieldInvalid(areaInput, areaRaw === '' || (Number.isFinite(area) && area >= 0)),
      markFieldInvalid(budgetInput, budgetRaw === '' || (Number.isFinite(budget) && budget >= 0)),
    ].filter(Boolean);
    if (invalid.length > 0) {
      showError('Add a project name and check that area and budget are valid positive numbers.', invalid[0]);
      return;
    }

    // With a budget, the stage split must assign every percent exactly once.
    const stageWeights = budget > 0 ? readStageWeights() : null;
    if (stageWeights) {
      const outOfRange = STAGES.find((stage) => {
        const value = stageWeights[stage.id];
        return !(Number.isFinite(value) && value >= 0 && value <= 100);
      });
      const splitTotal = stageWeightsTotal(stageWeights);
      if (outOfRange || splitTotal !== 100) {
        const input = outOfRange
          ? document.querySelector(`[data-stage-weight-input="${outOfRange.id}"]`)
          : document.querySelector('[data-stage-weight-range]');
        showError('Stage budget split must add up to 100%. Adjust the sliders so every percent of the estimated budget is assigned.', input);
        return;
      }
    }

    const editingId = ui.editingProjectId;
    const editingProject = editingId
      ? state.projects.find((project) => project.id === editingId) || null
      : null;
    const duplicate = state.projects.find(
      (project) => project.id !== editingId && project.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      markFieldInvalid(nameInput, false);
      showError(`You already have a project named “${duplicate.name}”. Every project needs a unique name.`, nameInput);
      return;
    }

    const payloadBudget = Math.max(0, Math.round(budget * 100) / 100);
    const previousBudget = editingProject ? Number(editingProject.budget) || 0 : 0;
    const budgetChanged = Boolean(editingProject) && payloadBudget !== previousBudget;
    const reasonInput = $('#projectBudgetReason');
    const budgetReason = budgetChanged && reasonInput ? reasonInput.value.trim() : '';
    if (budgetChanged) {
      const reasonValid = budgetReason.length > 0 && budgetReason.length <= 200;
      if (reasonInput) markFieldInvalid(reasonInput, reasonValid);
      if (!reasonValid) {
        showError('Add a short reason for changing the budget — it is stored with the revision.', reasonInput);
        return;
      }
    }

    const payload = {
      name,
      location,
      areaSqft: Math.round(area),
      budget: payloadBudget,
      stageWeights: budget > 0 ? stageWeights : null,
    };
    const label = editingId ? 'Save changes' : 'Create project';
    setButtonBusy(submitBtn, true, label);

    try {
      if (editingId) {
        const updated = await updateProjectRow(editingId, payload);
        state.projects = state.projects.map((project) => (project.id === updated.id ? updated : project));
        if (state.project && state.project.id === updated.id) state.project = updated;
        if (budgetChanged) clearStageAlertState();
        let revisionNote = '';
        if (budgetChanged) {
          try {
            const revision = await insertBudgetRevisionRow({
              projectId: editingId,
              previousBudget,
              newBudget: updated.budget,
              reason: budgetReason,
            });
            state.budgetRevisions.push(revision);
            revisionNote = ` Budget revised ${inr(previousBudget)} → ${inr(updated.budget)}.`;
          } catch (revisionError) {
            if (!isMissingRelationOrColumn(revisionError)) {
              revisionNote = ' Budget revision history could not be saved.';
            }
          }
        }
        ui.editingProjectId = null;
        closeDialog($('#projectDialog'));
        renderAll();
        animateActiveScreen();
        showToast(`Project updated · ${updated.name}.${revisionNote}`);
      } else {
        const created = await createProjectRow(payload);
        state.projects.push(created);
        state.project = created;
        state.expenses = [];
        state.dues = [];
        state.funds = [];
        state.duePayments = [];
        state.budgetRevisions = [];
        writeSavedProjectId(currentUser.id, created.id);
        ui.projectRequired = false;
        closeDialog($('#projectDialog'));
        resetUiForProject();
        renderAll();
        setScreen(screenFromHash(), { scroll: false, animate: false });
        animateActiveScreen();
        showToast(`“${created.name}” created — starting from zero.`);
      }
    } catch (error) {
      if (!session) {
        handleSessionLoss(error.message);
        return;
      }
      const message = /duplicate|unique|23505/i.test(error.message || '')
        ? `You already have a project named “${name}”. Every project needs a unique name.`
        : `Could not save project: ${error.message}`;
      showError(message, nameInput);
    } finally {
      setButtonBusy(submitBtn, false, label);
    }
  }

  async function switchProject(projectId, { silent = false } = {}) {
    const project = state.projects.find((item) => item.id === projectId);
    if (!project) return;
    if (state.project && state.project.id === projectId) {
      closeDialog($('#projectDialog'));
      return;
    }
    try {
      const data = await fetchProjectData(projectId);
      state.project = project;
      state.expenses = data.expenses;
      state.dues = data.dues;
      state.funds = data.funds;
      state.duePayments = data.duePayments || [];
      state.budgetRevisions = data.budgetRevisions || [];
      writeSavedProjectId(currentUser.id, projectId);
      ui.projectRequired = false;
      ui.editingProjectId = null;
      closeDialog($('#projectDialog'));
      resetUiForProject();
      renderAll();
      setScreen(screenFromHash(), { scroll: false, animate: false });
      animateActiveScreen();
      if (!silent) showToast(`Switched to ${project.name}.`);
    } catch (error) {
      handleMutationError(error);
    }
  }

  async function resetProjectData() {
    if (!state.project) {
      showToast('No project selected.');
      return;
    }
    if (!session) {
      handleSessionLoss();
      return;
    }
    const projectId = state.project.id;
    const projectName = state.project.name;
    const confirmed = await customConfirm({
      eyebrow: 'Reset project',
      title: `Reset “${projectName}” to zero?`,
      message: 'All expenses, dues and funding in this project will be permanently deleted and the budget will be set to 0.',
      confirmLabel: 'Reset to zero',
      cancelLabel: 'Keep data',
    });
    if (!confirmed || !session || !state.project || state.project.id !== projectId) return;

    const billPaths = state.expenses.map((expense) => expense.billPath).filter(Boolean);
    try {
      await deleteRows('dues', projectId);
      await deleteRows('expenses', projectId);
      await deleteRows('funds', projectId);
      try {
        await deleteRows('budget_revisions', projectId);
      } catch (revisionError) {
        if (!isMissingRelationOrColumn(revisionError)) throw revisionError;
      }
      const updated = await updateProjectBudget(projectId, 0);
      clearStageAlertState();
      const resetProject = updated || { ...state.project, budget: 0 };
      state.project = resetProject;
      state.projects = state.projects.map((project) => (project.id === projectId ? resetProject : project));
      state.expenses = [];
      state.dues = [];
      state.funds = [];
      state.duePayments = [];
      state.budgetRevisions = [];
      resetUiForProject();
      renderAll();
      navigateTo('overview');
      showToast(`“${projectName}” reset to zero.`);
      if (billPaths.length > 0) deleteBillObjects(billPaths);
    } catch (error) {
      handleMutationError(error);
    }
  }

  /* ───────────────────────── Delete, undo & vendor ledger ───────────────────────── */

  async function handleDeleteExpense(expenseId) {
    const expense = state.expenses.find((item) => item.id === expenseId);
    if (!expense || !session || !state.project) return;
    const projectId = state.project.id;
    const linkedDues = state.dues.filter((due) => due.expenseId === expense.id);
    const confirmed = await customConfirm({
      eyebrow: 'Delete expense',
      title: `Delete “${expense.title}”?`,
      message: linkedDues.length > 0
        ? `This removes the ${inr(expense.amount)} expense. Its linked credit reminder stays in Dues as a standalone payment. You can undo right after.`
        : `This removes the ${inr(expense.amount)} expense from this project. You can undo right after.`,
      confirmLabel: 'Delete expense',
      cancelLabel: 'Keep expense',
    });
    if (!confirmed || !session || !state.project || state.project.id !== projectId) return;

    const unlinked = [];
    let deleted = false;
    try {
      for (const due of linkedDues) {
        const patched = await patchDueRow(due.id, { expense_id: null });
        if (patched) Object.assign(due, patched);
        unlinked.push(due);
      }
      await deleteExpenseById(expense.id);
      deleted = true;
      for (const due of unlinked) {
        if (!due.expenseId) due.expenseId = null;
      }
      state.expenses = state.expenses.filter((item) => item.id !== expense.id);
      if (ui.detailExpenseId === expense.id) {
        closeDialog($('#expenseDetailDialog'));
        ui.detailExpenseId = null;
      }
      renderAll();
      animateActiveScreen();
      setPendingUndo({
        type: 'expense',
        projectId,
        expense: { ...expense },
        linkedDueIds: linkedDues.map((due) => due.id),
      });
      showToast(`Expense deleted · ${expense.title} · ${inr(expense.amount)}.`, {
        actionLabel: 'Undo',
        onAction: performUndo,
        duration: 9000,
      });
    } catch (error) {
      if (!deleted) {
        for (const due of unlinked) {
          try {
            const restored = await patchDueRow(due.id, { expense_id: expense.id });
            if (restored) Object.assign(due, restored);
          } catch (relinkError) {
            // best effort rollback of the unlink
          }
        }
      }
      handleMutationError(error);
    }
  }

  async function handleDeleteDue(dueId) {
    const due = state.dues.find((item) => item.id === dueId && item.status === 'open');
    if (!due || !session || !state.project) return;
    const projectId = state.project.id;
    const payments = duePaymentsFor(due.id).map((payment) => ({ ...payment }));
    const paid = duePaidAmount(due);
    const extra = [
      paid > 0 ? `${inr(paid)} already paid` : '',
      due.expenseId ? 'the linked credit expense stays in Expenses' : '',
      due.fundId ? 'the funding source stays in Funding' : '',
      due.recurrence === 'monthly' ? 'future repeats are cancelled' : '',
    ].filter(Boolean);
    const confirmed = await customConfirm({
      eyebrow: 'Delete due',
      title: `Delete “${due.title}”?`,
      message: `This removes the ${inr(dueRemaining(due))} reminder${payments.length > 0 ? ` and its ${payments.length} payment record${payments.length === 1 ? '' : 's'}` : ''}${extra.length > 0 ? `; ${extra.join('; ')}` : ''}. You can undo right after.`,
      confirmLabel: 'Delete due',
      cancelLabel: 'Keep due',
    });
    if (!confirmed || !session || !state.project || state.project.id !== projectId) return;

    try {
      await deleteDueById(due.id);
      const paymentIds = new Set(payments.map((payment) => payment.id));
      state.dues = state.dues.filter((item) => item.id !== due.id);
      state.duePayments = state.duePayments.filter((payment) => !paymentIds.has(payment.id));
      renderAll();
      animateActiveScreen();
      setPendingUndo({
        type: 'due',
        projectId,
        due: { ...due },
        payments,
      });
      showToast(`Due deleted · ${due.title} · ${inr(due.amount)}.`, {
        actionLabel: 'Undo',
        onAction: performUndo,
        duration: 9000,
      });
    } catch (error) {
      handleMutationError(error);
    }
  }

  async function performUndo() {
    const entry = ui.pendingUndo;
    clearPendingUndo();
    if (!entry || !session || !state.project || state.project.id !== entry.projectId) {
      showToast('Nothing left to undo.');
      return;
    }
    try {
      if (entry.type === 'expense') {
        const before = stageSpendSnapshot();
        const restored = await restoreExpenseRow(entry.expense);
        state.expenses.unshift(restored);
        for (const dueId of entry.linkedDueIds || []) {
          const due = state.dues.find((item) => item.id === dueId);
          if (!due) continue;
          try {
            const patched = await patchDueRow(due.id, { expense_id: restored.id });
            if (patched) Object.assign(due, patched);
            else due.expenseId = restored.id;
          } catch (relinkError) {
            // the expense is restored; the due simply stays unlinked
          }
        }
        renderAll();
        animateActiveScreen();
        showToast(`Expense restored · ${restored.title} · ${inr(restored.amount)}.`);
        checkStageBudgetAlerts(before);
      } else if (entry.type === 'due') {
        const restored = await restoreDueRow(entry.due);
        state.dues.push(restored);
        state.dues.sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));
        for (const payment of entry.payments || []) {
          try {
            const restoredPayment = await restoreDuePaymentRow(payment);
            state.duePayments.push(restoredPayment);
          } catch (paymentError) {
            // the due is restored; its payment history will refresh on sync
          }
        }
        renderAll();
        animateActiveScreen();
        showToast(`Due restored · ${restored.title} · ${inr(restored.amount)}.`);
      }
    } catch (error) {
      handleMutationError(error);
    }
  }

  function normalizeVendorKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  // Vendor ledger derived from expenses + open dues + due payments.
  //   billed  = expenses (incl. credit bills) + remaining balances of open
  //             standalone dues that haven't been billed yet
  //   paid    = paid expenses + partial payments made on open credit dues
  //   balance = billed - paid
  function getVendorLedger() {
    const groups = new Map();
    const ensureGroup = (name) => {
      const display = String(name || '').trim();
      const key = normalizeVendorKey(display);
      if (!key) return null;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          name: display,
          billed: 0,
          paid: 0,
          outstanding: 0,
          entries: [],
        });
      }
      return groups.get(key);
    };

    const expenseById = new Map(state.expenses.map((expense) => [expense.id, expense]));

    state.expenses.forEach((expense) => {
      const group = ensureGroup(expense.vendor);
      if (!group) return;
      group.billed += Number(expense.amount) || 0;
      if (expense.paid && !expense.credit) group.paid += Number(expense.amount) || 0;
      group.entries.push({
        kind: 'expense',
        date: expense.date,
        title: expense.title,
        amount: expense.amount,
        status: expense.credit ? 'On credit' : 'Paid',
        tone: expense.credit ? 'warn' : 'ok',
        meta: [expense.category, expense.credit ? 'Vendor credit' : expense.mode || 'Paid'].filter(Boolean).join(' · '),
      });
    });

    state.dues.forEach((due) => {
      const linkedExpense = due.expenseId ? expenseById.get(due.expenseId) : null;
      if (linkedExpense) {
        const group = ensureGroup(linkedExpense.vendor);
        if (!group) return;
        const payments = duePaymentsFor(due.id);
        // Partial payments on a still-credit bill are real cash out.
        if (!linkedExpense.paid) {
          payments.forEach((payment) => {
            group.paid += Number(payment.amount) || 0;
          });
        }
        payments.forEach((payment) => {
          group.entries.push({
            kind: 'payment',
            date: payment.paidOn,
            title: `${due.title} — payment`,
            amount: payment.amount,
            status: 'Payment',
            tone: 'ok',
            meta: [payment.mode || 'UPI', payment.note].filter(Boolean).join(' · '),
          });
        });
        return;
      }
      if (due.status !== 'open') return;
      const fund = due.fundId ? state.funds.find((item) => item.id === due.fundId) : null;
      const group = ensureGroup(due.vendor || (fund ? fund.name : ''));
      if (!group) return;
      const remaining = dueRemaining(due);
      if (remaining <= 0) return;
      const paidSoFar = duePaidAmount(due);
      group.billed += remaining;
      group.entries.push({
        kind: 'due',
        date: due.dueDate,
        title: due.title,
        amount: remaining,
        status: paidSoFar > 0 ? 'Partially paid' : 'Open due',
        tone: 'warn',
        meta: [
          DUE_TYPE_LABEL[due.type] || 'Payable',
          paidSoFar > 0 ? `${inr(paidSoFar)} paid of ${inr(due.amount)}` : formatDate(due.dueDate),
        ]
          .filter(Boolean)
          .join(' · '),
      });
    });

    const list = Array.from(groups.values()).map((group) => ({
      ...group,
      billed: Math.round(group.billed * 100) / 100,
      paid: Math.round(group.paid * 100) / 100,
      outstanding: Math.max(0, Math.round((group.billed - group.paid) * 100) / 100),
      entries: group.entries.sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))),
    }));
    list.sort((a, b) => b.outstanding - a.outstanding || b.billed - a.billed || a.name.localeCompare(b.name));
    return list;
  }

  function openVendorLedger(key) {
    const group = getVendorLedger().find((item) => item.key === key);
    if (!group) {
      showToast('That vendor has no entries yet.');
      return;
    }
    ui.vendorKey = group.key;
    $('#vendorDialogTitle').textContent = group.name;
    $('#vendorBilled').textContent = inr(group.billed);
    $('#vendorPaid').textContent = inr(group.paid);
    $('#vendorOutstanding').textContent = inr(group.outstanding);
    $('#vendorHistoryList').innerHTML = group.entries.length > 0
      ? group.entries
          .map((entry) => `
            <div class="vendor-history-row">
              <span class="vendor-history-icon ${entry.kind === 'payment' ? 'is-payment' : entry.kind === 'due' ? 'is-due' : ''}">
                ${icon(entry.kind === 'payment' ? 'check' : entry.kind === 'due' ? 'clock' : 'receipt')}
              </span>
              <div class="vendor-history-main">
                <strong>${escapeHtml(entry.title)}</strong>
                <span>${escapeHtml([formatDate(entry.date, { day: 'numeric', month: 'short', year: 'numeric' }), entry.meta].filter(Boolean).join(' · '))}</span>
              </div>
              <div class="vendor-history-amount">
                <strong>${inr(entry.amount)}</strong>
                <span class="vendor-history-tag is-${entry.tone}">${escapeHtml(entry.status)}</span>
              </div>
            </div>`)
          .join('')
      : '<p class="micro-copy">No bills or payments recorded for this vendor yet.</p>';
    closeProfileMenu();
    showDialog($('#vendorDialog'));
  }

  /* ───────────────────────── Loan amortisation ───────────────────────── */

  function amortisationFor(fund, prepayment = 0) {
    if (!fund) return null;
    const principal = Number(fund.sanctioned) > 0 ? Number(fund.sanctioned) : Number(fund.received);
    const months = Math.round(Number(fund.tenureMonths) || 0);
    const annualRate = Number(fund.rate) || 0;
    if (!(principal > 0) || !(months > 0)) return null;
    const monthlyRate = annualRate / 1200;
    const factor = Math.pow(1 + monthlyRate, months);
    const emi = monthlyRate > 0
      ? (principal * monthlyRate * factor) / (factor - 1)
      : principal / months;

    const build = (startBalance, maxMonths) => {
      let balance = startBalance;
      let totalInterest = 0;
      const rows = [];
      for (let month = 1; month <= maxMonths && balance > 0.005; month += 1) {
        const interest = balance * monthlyRate;
        let payment = emi;
        let principalPart = payment - interest;
        if (principalPart > balance) {
          principalPart = balance;
          payment = principalPart + interest;
        }
        if (principalPart < 0) {
          principalPart = 0;
          payment = interest;
        }
        const closing = Math.max(0, balance - principalPart);
        totalInterest += interest;
        rows.push({ month, opening: balance, payment, principal: principalPart, interest, closing });
        balance = closing;
      }
      return { rows, totalInterest, months: rows.length };
    };

    const baseline = build(principal, months);
    const prepay = clamp(Number(prepayment) || 0, 0, principal);
    const reduced = prepay > 0 ? build(principal - prepay, months) : baseline;
    const interestSaved = Math.max(0, baseline.totalInterest - reduced.totalInterest);
    const monthsSaved = Math.max(0, baseline.months - reduced.months);
    const startISO = fund.dueDate
      ? fund.dueDate
      : addMonthsISO(fund.receivedDate || fund.approvalDate || todayISO(), 1);
    const schedule = prepay > 0 ? reduced.rows : baseline.rows;
    const datedSchedule = schedule.map((row) => ({
      ...row,
      date: addMonthsISO(startISO, row.month - 1),
    }));

    return {
      principal,
      annualRate,
      months,
      emi,
      monthlyRate,
      totalInterest: prepay > 0 ? reduced.totalInterest : baseline.totalInterest,
      totalPayable: principal + (prepay > 0 ? reduced.totalInterest : baseline.totalInterest),
      prepayment: prepay,
      baselineInterest: baseline.totalInterest,
      baselineMonths: baseline.months,
      effectiveMonths: prepay > 0 ? reduced.months : baseline.months,
      interestSaved,
      monthsSaved,
      schedule: datedSchedule,
      startISO,
    };
  }

  function renderAmortSchedule(fundId, prepayment = 0) {
    const fund = state.funds.find((item) => item.id === fundId);
    const result = amortisationFor(fund, prepayment);
    const rowsEl = $('#amortScheduleRows');
    const noteEl = $('#amortPrepayNote');
    const prepayField = $('#amortPrepayField');
    if (!result) {
      $('#amortPrincipal').textContent = fund && (fund.sanctioned || fund.received) ? inr(fund.sanctioned || fund.received) : '₹0';
      $('#amortEmi').textContent = '—';
      $('#amortTenure').textContent = '—';
      $('#amortRate').textContent = fund && fund.rate ? pct(fund.rate, 2) : '—';
      $('#amortInterest').textContent = '—';
      $('#amortTotal').textContent = '—';
      if (prepayField) prepayField.hidden = true;
      noteEl.textContent = 'Add a loan tenure in Edit funding to generate the month-by-month schedule.';
      rowsEl.innerHTML = `<p class="micro-copy amort-empty">${icon('clock')} No schedule yet — this loan needs a tenure (months) and a loan amount.</p>`;
      return;
    }
    if (prepayField) prepayField.hidden = false;
    $('#amortPrincipal').textContent = inr(result.principal);
    $('#amortEmi').textContent = inr(result.emi);
    $('#amortTenure').textContent = result.prepayment > 0
      ? `${result.effectiveMonths} of ${result.months} months`
      : `${result.months} months`;
    $('#amortRate').textContent = result.annualRate > 0 ? `${pct(result.annualRate, 2)} p.a.` : '0% (interest-free)';
    $('#amortInterest').textContent = inr(result.totalInterest);
    $('#amortTotal').textContent = inr(result.totalPayable);
    if (result.prepayment > 0) {
      const savedBits = [];
      if (result.interestSaved > 0.5) savedBits.push(`saves ${inr(result.interestSaved)} in interest`);
      if (result.monthsSaved > 0) savedBits.push(`clears ${result.monthsSaved} month${result.monthsSaved === 1 ? '' : 's'} earlier`);
      noteEl.textContent = savedBits.length > 0
        ? `Paying ${inr(result.prepayment)} upfront ${savedBits.join(' and ')}.`
        : `Paying ${inr(result.prepayment)} upfront.`;
    } else {
      noteEl.textContent = `Total interest over ${result.months} months is ${inr(result.totalInterest)}. Enter a prepayment to see what you save.`;
    }
    rowsEl.innerHTML = result.schedule.length > 0
      ? result.schedule
          .map((row) => `
            <div class="amort-row">
              <span>${row.month}</span>
              <span>${escapeHtml(formatDate(row.date, { day: 'numeric', month: 'short', year: '2-digit' }))}</span>
              <span>${inr(row.payment)}</span>
              <span>${inr(row.principal)}</span>
              <span>${inr(row.interest)}</span>
              <span>${inr(row.closing)}</span>
            </div>`)
          .join('')
      : '<p class="micro-copy amort-empty">The prepayment clears the loan immediately — no EMI schedule needed.</p>';
  }

  function openAmortDialog(fundId) {
    const fund = state.funds.find((item) => item.id === fundId);
    if (!fund) {
      showToast('That funding source is no longer available.');
      return;
    }
    if (!LOAN_TYPES.has(fund.type)) {
      showToast(`${fund.name} is not a loan, so it has no amortisation schedule.`);
      return;
    }
    ui.amortFundId = fund.id;
    $('#amortDialogTitle').textContent = fund.name;
    const input = $('#amortPrepay');
    if (input) input.value = '';
    renderAmortSchedule(fund.id, 0);
    closeProfileMenu();
    showDialog($('#amortDialog'));
  }

  /* ───────────────────────── Expense detail & bill viewer ───────────────────────── */

  const billPreview = { token: 0, url: '', blob: null, name: '' };

  function resetBillPreview() {
    billPreview.token += 1;
    if (billPreview.url) {
      try {
        URL.revokeObjectURL(billPreview.url);
      } catch (error) {
        // ignore
      }
    }
    billPreview.url = '';
    billPreview.blob = null;
    billPreview.name = '';
    return billPreview.token;
  }

  function setBillLoading(message) {
    const preview = $('#billPreview');
    if (!preview) return;
    preview.innerHTML = `<div class="bill-loading"><span class="bill-spinner"></span><span>${escapeHtml(message)}</span></div>`;
  }

  async function loadBillIntoPreview(expense, token) {
    const preview = $('#billPreview');
    let localObjectUrl = '';
    try {
      const signedUrl = await getBillSignedUrl(expense.billPath);
      if (isLocalMode()) localObjectUrl = signedUrl;
      const response = await fetch(signedUrl);
      if (!response.ok) throw await parseApiError(response);
      const blob = await response.blob();
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
      if (token !== billPreview.token) return;
      if (!blob || blob.size === 0) throw new Error('The bill file is empty.');

      const url = URL.createObjectURL(blob);
      billPreview.url = url;
      billPreview.blob = blob;
      billPreview.name = expense.billName || 'bill';

      if (!preview) return;
      const type = expense.billType || blob.type || '';
      const isPdf = /pdf/i.test(type) || /\.pdf$/i.test(expense.billPath || '');
      const isImage = /^image\//i.test(type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(expense.billPath || '');
      if (isPdf) {
        preview.innerHTML = `<iframe src="${url}" title="Bill preview: ${escapeHtml(billPreview.name)}"></iframe>`;
      } else if (isImage) {
        preview.innerHTML = `<img src="${url}" alt="Bill preview: ${escapeHtml(billPreview.name)}">`;
      } else {
        preview.innerHTML = `<div class="bill-empty"><span class="soft-icon soft-icon-green">${icon('file')}</span><strong>${escapeHtml(billPreview.name)}</strong><span>Preview is not available for this file type — use Download.</span></div>`;
      }
    } catch (error) {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
      if (token !== billPreview.token || !preview) return;
      preview.innerHTML = `<div class="bill-empty"><span class="soft-icon soft-icon-orange">${icon('alert')}</span><strong>Could not load bill</strong><span>${escapeHtml(errorMessage(error))}</span></div>`;
    }
  }

  function openExpenseDetail(expenseId) {
    const expense = state.expenses.find((item) => item.id === expenseId);
    if (!expense) return;
    ui.detailExpenseId = expense.id;
    const meta = CATEGORY_META[expense.category] || CATEGORY_META.Other;

    $('#detailEyebrow').textContent = expense.credit ? 'Expense · On vendor credit' : 'Expense · Paid';
    $('#detailTitle').textContent = expense.title;
    $('#detailMeta').textContent = [
      formatDate(expense.date, { day: 'numeric', month: 'short', year: 'numeric' }),
      expense.category,
      expense.vendor,
    ]
      .filter(Boolean)
      .join(' · ');
    $('#detailAmount').textContent = inr(expense.amount);

    const statusEl = $('#detailStatus');
    statusEl.textContent = expense.credit ? 'On credit' : 'Paid';
    statusEl.className = `chip ${expense.credit ? 'chip-orange' : 'chip-green'}`;

    const iconEl = $('#detailIcon');
    iconEl.style.setProperty('--soft', meta.soft);
    iconEl.style.setProperty('--accent', meta.accent);
    iconEl.innerHTML = icon(meta.icon);

    $('#detailDate').textContent = formatDate(expense.date, { day: 'numeric', month: 'short', year: 'numeric' });
    $('#detailCategory').textContent = expense.category;
    $('#detailStage').textContent = stageLabel(expense.stage);
    $('#detailVendor').textContent = expense.vendor || '—';
    $('#detailMode').textContent = expense.credit ? 'Chosen when marked paid' : expense.mode || '—';
    $('#detailDueDate').textContent = expense.dueDate
      ? formatDate(expense.dueDate, { day: 'numeric', month: 'short', year: 'numeric' })
      : '—';

    const hasBill = Boolean(expense.billPath);
    $('#billMeta').textContent = hasBill
      ? `${expense.billName || 'Bill'} · ${formatBytes(expense.billSize)}`
      : 'No bill attached';
    $('#downloadBillBtn').hidden = !hasBill;
    $('#billPanelTitle').textContent = hasBill ? 'Bill / receipt' : 'Bill / receipt';

    const preview = $('#billPreview');
    const token = resetBillPreview();
    if (!hasBill) {
      preview.innerHTML = `<div class="bill-empty"><span class="soft-icon soft-icon-green">${icon('file')}</span><strong>No bill attached</strong><span>This entry was saved without a bill or receipt file.</span></div>`;
    } else {
      setBillLoading('Loading bill securely…');
    }

    closeProfileMenu();
    showDialog($('#expenseDetailDialog'));
    if (hasBill) loadBillIntoPreview(expense, token);
  }

  function downloadBillAction() {
    if (!billPreview.blob) {
      showToast('The bill is still loading — try again in a moment.');
      return;
    }
    const url = billPreview.url || URL.createObjectURL(billPreview.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = billPreview.name || 'bill';
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (!billPreview.url) window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Downloading ${billPreview.name || 'bill'}…`);
  }

  /* ───────────────────────── Dialog openers ───────────────────────── */

  function syncCreditFields() {
    const credit = $('#expenseCredit').checked;
    $('#creditFields').hidden = !credit;
    const fieldset = $('#expenseModeField');
    fieldset.classList.toggle('is-disabled', credit);
    $$('input[name="expenseMode"]').forEach((input) => {
      input.disabled = credit;
    });
    const note = $('#expenseModeNote');
    if (note) note.hidden = !credit;
    if (credit) {
      const dueInput = $('#expenseDueDate');
      const baseDate = $('#expenseDate').value || todayISO();
      if (!dueInput.value || dueInput.value < baseDate) {
        dueInput.value = addDaysISO(baseDate, 15);
      }
    } else {
      const anyChecked = $$('input[name="expenseMode"]').some((input) => input.checked);
      if (!anyChecked) {
        const upi = $('input[name="expenseMode"][value="UPI"]');
        if (upi) upi.checked = true;
      }
    }
  }

  function setExpenseFormMode(editing) {
    const eyebrow = $('#expenseDialog .eyebrow');
    const title = $('#expenseDialogTitle');
    const submit = $('#expenseSubmitBtn span');
    if (eyebrow) eyebrow.textContent = editing ? 'Edit entry' : 'Quick add';
    if (title) title.textContent = editing ? 'Edit expense' : 'Log an expense';
    if (submit) submit.textContent = editing ? 'Save changes' : 'Save expense';
  }

  function openExpenseDialog(expenseId) {
    if (!session || !state.project) return;
    const editId = typeof expenseId === 'string' ? expenseId : '';
    const expense = editId ? state.expenses.find((item) => item.id === editId) : null;
    if (editId && !expense) {
      showToast('That expense is no longer available.');
      return;
    }
    const form = $('#expenseForm');
    form.reset();
    clearInvalid(form);
    ui.editingExpenseId = expense ? expense.id : null;
    setExpenseFormMode(Boolean(expense));

    const baseDate = expense ? expense.date : todayISO();
    $('#expenseDate').value = baseDate;
    $('#expenseAmount').value = expense ? String(expense.amount) : '';
    $('#expenseTitle').value = expense ? expense.title : '';
    $('#expenseVendor').value = expense ? expense.vendor || '' : '';
    $('#expenseCategory').value = expense ? expense.category : 'Materials';
    $('#expenseStage').value = expense ? expense.stage : 'structure';
    $('#expenseCredit').checked = expense ? Boolean(expense.credit) : false;
    $('#expenseDueDate').value = expense && expense.dueDate ? expense.dueDate : addDaysISO(baseDate, 15);

    $$('input[name="expenseMode"]').forEach((input) => {
      input.checked = Boolean(expense && !expense.credit && input.value === expense.mode);
    });
    if (!expense || expense.credit) {
      const upi = $('input[name="expenseMode"][value="UPI"]');
      if (upi) upi.checked = true;
    }

    syncCreditFields();
    const hasBill = Boolean(expense && expense.billPath);
    $('#removeBillRow').hidden = !hasBill;
    $('#expenseRemoveBill').checked = false;
    $('#existingBillName').textContent = hasBill && expense.billName ? `(${expense.billName})` : '';
    $('#receiptLabel').textContent = hasBill
      ? `Current: ${expense.billName || 'bill'} — choose a file to replace`
      : 'Snap a photo or upload an image / PDF';
    const uploadAction = $('.receipt-upload-action');
    if (uploadAction) uploadAction.textContent = hasBill ? 'Replace' : 'Attach';
    setButtonBusy($('#expenseSubmitBtn'), false, expense ? 'Save changes' : 'Save expense');

    closeProfileMenu();
    showDialog($('#expenseDialog'));
    window.setTimeout(() => (expense ? $('#expenseAmount') : $('#expenseAmount')).focus(), 60);
  }

  function setDueFormMode(editing) {
    const eyebrow = $('#dueDialog .eyebrow');
    const title = $('#dueDialogTitle');
    const submit = $('#dueSubmitBtn span');
    if (eyebrow) eyebrow.textContent = editing ? 'Edit payment' : 'Upcoming payment';
    if (title) title.textContent = editing ? 'Edit due' : 'Add a due';
    if (submit) submit.textContent = editing ? 'Save changes' : 'Add to timeline';
  }

  function openDueDialog(dueId) {
    if (!session || !state.project) return;
    const editId = typeof dueId === 'string' ? dueId : '';
    const due = editId ? state.dues.find((item) => item.id === editId && item.status === 'open') : null;
    if (editId && !due) {
      showToast('That payment is already settled.');
      return;
    }
    const form = $('#dueForm');
    form.reset();
    clearInvalid(form);
    ui.editingDueId = due ? due.id : null;
    setDueFormMode(Boolean(due));

    if (due) {
      $('#dueTitle').value = due.title;
      $('#dueAmount').value = due.amount > 0 ? String(due.amount) : '';
      $('#dueDate').value = due.dueDate || '';
      $('#dueType').value = ['contractor', 'supplier', 'emi', 'other'].includes(due.type) ? due.type : 'other';
      $('#dueStage').value = due.stage || (due.type === 'emi' ? 'finance' : 'structure');
      $('#dueVendor').value = due.vendor || '';
      $('#dueNote').value = due.note || '';
      $('#dueRecurring').checked = due.recurrence === 'monthly';
    } else {
      $('#dueDate').value = daysAheadISO(4);
      $('#dueType').value = 'contractor';
      $('#dueStage').value = 'structure';
      $('#dueVendor').value = '';
      $('#dueRecurring').checked = false;
    }
    setButtonBusy($('#dueSubmitBtn'), false, due ? 'Save changes' : 'Add to timeline');

    closeProfileMenu();
    showDialog($('#dueDialog'));
    window.setTimeout(() => $('#dueTitle').focus(), 60);
  }

  // Linked reminders are edited through the record that created them so the
  // two stay in sync; standalone dues open their own edit form.
  function editDue(dueId) {
    const due = state.dues.find((item) => item.id === dueId);
    if (!due) return;
    if (due.fundId && state.funds.some((fund) => fund.id === due.fundId)) {
      openFundingDialog(due.fundId);
      return;
    }
    if (due.expenseId && state.expenses.some((expense) => expense.id === due.expenseId)) {
      openExpenseDialog(due.expenseId);
      return;
    }
    openDueDialog(due.id);
  }

  function fundingTypeFlags(type) {
    const value = OWN_TYPES.has(type) ? type : LOAN_TYPES.has(type) ? type : 'home-loan';
    const loanLike = LOAN_TYPES.has(value);
    return {
      type: value,
      loanLike,
      own: !loanLike,
      family: value === 'family',
      savings: value === 'savings',
    };
  }

  function syncFundingFields() {
    const type = $('#fundingType').value || 'home-loan';
    const flags = fundingTypeFlags(type);
    const rateInput = $('#fundingRate');
    const sanctionedInput = $('#fundingSanctioned');
    const approvalInput = $('#fundingApprovalDate');
    const dueDateInput = $('#fundingDueDate');
    const dueAmountInput = $('#fundingDueAmount');
    const tenureInput = $('#fundingTenure');

    // Own contributions (family support / personal savings) have no interest
    // rate, sanction limit, approval date or recurring payment schedule.
    $('#fundingRateField').hidden = !flags.loanLike;
    $('#fundingSanctionedField').hidden = !flags.loanLike;
    $('#fundingApprovalField').hidden = !flags.loanLike;
    $('#fundingDueDateField').hidden = !flags.loanLike;
    $('#fundingDueAmountField').hidden = !flags.loanLike;
    $('#fundingTenureField').hidden = !flags.loanLike;

    if (!flags.loanLike) {
      rateInput.value = '';
      sanctionedInput.value = '';
      approvalInput.value = '';
      dueDateInput.value = '';
      dueAmountInput.value = '';
      if (tenureInput) tenureInput.value = '';
    }

    const receivedLabel = $('#fundingReceivedLabel');
    if (receivedLabel) {
      receivedLabel.textContent = flags.savings
        ? 'Amount saved / added'
        : flags.family
          ? 'Amount received'
          : 'Received so far';
    }
    const receivedDateLabel = $('#fundingReceivedDateLabel');
    if (receivedDateLabel) {
      receivedDateLabel.innerHTML = flags.savings
        ? 'First saved on <small>optional</small>'
        : flags.family
          ? 'First received on <small>optional</small>'
          : 'First received on <small>optional</small>';
    }
    const section = $('#fundingScheduleSection');
    if (section) {
      const title = section.querySelector('span');
      const hint = $('#fundingScheduleHint');
      if (title) title.textContent = flags.loanLike ? 'Dates & schedule' : 'Dates';
      if (hint) {
        hint.textContent = flags.loanLike
          ? 'Add a next due date and amount to create a recurring reminder in Dues.'
          : flags.savings
            ? 'Personal savings are interest-free with no due schedule or reminder.'
            : 'Family support is interest-free with no due schedule or reminder.';
      }
    }
    const nameInput = $('#fundingName');
    const noteInput = $('#fundingNote');
    if (nameInput) {
      nameInput.placeholder = flags.savings
        ? 'e.g. Emergency fund / yearly bonus'
        : flags.family
          ? 'e.g. Dad — family support'
          : 'e.g. HDFC Home Loan';
    }
    if (noteInput) {
      noteInput.placeholder = flags.savings
        ? 'e.g. Built from monthly savings, no repayment'
        : flags.family
          ? 'e.g. Gift for down payment, no repayment'
          : 'e.g. 18-month tenure, repay after handover';
    }

    [rateInput, sanctionedInput, approvalInput, dueDateInput, dueAmountInput, tenureInput].forEach((input) => {
      if (input && (input.closest('.field')?.hidden)) {
        input.classList.remove('is-invalid');
        input.removeAttribute('aria-invalid');
      }
    });
  }

  function setFundingFormMode(editing) {
    const eyebrow = $('#fundingDialog .eyebrow');
    const title = $('#fundingDialogTitle');
    const submit = $('#fundingSubmitBtn span');
    if (eyebrow) eyebrow.textContent = editing ? 'Edit source' : 'New source';
    if (title) title.textContent = editing ? 'Edit funding' : 'Add funding';
    if (submit) submit.textContent = editing ? 'Save changes' : 'Add funding source';
    const form = $('#fundingForm');
    if (form) form.dataset.editing = editing ? 'true' : 'false';
  }

  function openFundingDialog(fundId) {
    if (!session || !state.project) return;
    const editId = typeof fundId === 'string' ? fundId : '';
    const fund = editId ? state.funds.find((item) => item.id === editId) : null;
    if (editId && !fund) {
      showToast('That funding source is no longer available.');
      return;
    }
    const form = $('#fundingForm');
    form.reset();
    clearInvalid(form);
    ui.editingFundId = fund ? fund.id : null;
    setFundingFormMode(Boolean(fund));
    if (fund) {
      $('#fundingName').value = fund.name;
      $('#fundingType').value = fund.type || 'other';
      syncFundingFields();
      if (fundingTypeFlags(fund.type).loanLike) {
        $('#fundingRate').value = fund.rate > 0 ? String(fund.rate) : '';
        $('#fundingSanctioned').value = fund.sanctioned > 0 ? String(fund.sanctioned) : '';
        $('#fundingApprovalDate').value = fund.approvalDate || '';
        $('#fundingDueDate').value = fund.dueDate || '';
        $('#fundingDueAmount').value = fund.dueAmount > 0 ? String(fund.dueAmount) : '';
        $('#fundingTenure').value = Number(fund.tenureMonths) > 0 ? String(fund.tenureMonths) : '';
      }
      $('#fundingReceived').value = fund.received > 0 ? String(fund.received) : '';
      $('#fundingReceivedDate').value = fund.receivedDate || '';
      $('#fundingNote').value = fund.note || '';
    } else {
      $('#fundingType').value = 'home-loan';
      syncFundingFields();
    }
    setButtonBusy($('#fundingSubmitBtn'), false, fund ? 'Save changes' : 'Add funding source');

    closeProfileMenu();
    showDialog($('#fundingDialog'));
    window.setTimeout(() => $('#fundingName').focus(), 60);
  }

  function openPayDialog(dueId) {
    const due = state.dues.find((item) => item.id === dueId && item.status === 'open');
    if (!due) {
      showToast('That payment is already settled.');
      return;
    }
    const remaining = dueRemaining(due);
    if (!(remaining > 0)) {
      showToast('That payment is already settled.');
      return;
    }
    const paidSoFar = duePaidAmount(due);

    ui.payDueId = dueId;
    const info = dueInfo(due.dueDate);
    const form = $('#payForm');
    clearInvalid(form);

    $('#payTitle').textContent = due.title;
    $('#payMeta').textContent = `${DUE_TYPE_LABEL[due.type] || 'Payment'} · ${info.label}${paidSoFar > 0 ? ` · ${inr(paidSoFar)} already paid` : ''}`;
    $('#payAmount').textContent = inr(remaining);
    $('#payDate').value = todayISO();
    $('#payMode').value = due.type === 'emi' ? 'Bank' : 'UPI';
    const amountInput = $('#payAmountInput');
    if (amountInput) {
      amountInput.value = String(remaining);
      amountInput.max = String(remaining);
    }
    const amountHint = $('#payAmountHint');
    if (amountHint) {
      amountHint.textContent = paidSoFar > 0 ? `${inr(paidSoFar)} already paid` : 'Full balance — pay less for a part payment';
    }
    const noteInput = $('#payNote');
    if (noteInput) noteInput.value = '';
    setButtonBusy($('#paySubmitBtn'), false, 'Confirm payment');

    closeProfileMenu();
    showDialog($('#payDialog'));
  }

  /* ───────────────────────── Form submissions ───────────────────────── */

  function expenseFromDue(due, paidDate, mode, amountOverride) {
    let category = 'Other';
    if (due.type === 'emi') category = 'Loan EMI';
    else if (due.type === 'contractor') category = 'Contractor';
    else if (due.type === 'supplier') category = 'Materials';
    const fund = due.fundId ? state.funds.find((item) => item.id === due.fundId) : null;
    const paidAmount = Number(amountOverride) > 0 ? roundMoney(Number(amountOverride)) : roundMoney(Number(due.amount) || 0);

    return {
      date: paidDate,
      title: due.title,
      amount: paidAmount,
      category,
      stage: due.stage || 'structure',
      mode,
      vendor: fund ? fund.name : due.vendor || '',
      paid: true,
      credit: false,
      billName: '',
      billPath: '',
      billType: '',
      billSize: 0,
      dueDate: null,
    };
  }

  function replaceExpenseInState(updated) {
    const index = state.expenses.findIndex((item) => item.id === updated.id);
    if (index >= 0) state.expenses[index] = updated;
    else state.expenses.unshift(updated);
  }

  function creditDueType(category) {
    if (category === 'Loan EMI') return 'emi';
    if (category === 'Contractor' || category === 'Labour') return 'contractor';
    return 'supplier';
  }

  function creditDuePayload(expense, dueDate) {
    return {
      title: `${expense.vendor || expense.title} — credit bill`,
      amount: expense.amount,
      dueDate,
      type: creditDueType(expense.category),
      stage: expense.stage,
      note: 'Added from an expense logged on vendor credit',
    };
  }

  async function handleExpenseSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitBtn = $('#expenseSubmitBtn');
    if (!session || !state.project || (submitBtn && submitBtn.disabled)) return;

    const editing = ui.editingExpenseId
      ? state.expenses.find((item) => item.id === ui.editingExpenseId)
      : null;
    if (ui.editingExpenseId && !editing) {
      closeDialog($('#expenseDialog'));
      showToast('That expense is no longer available.');
      return;
    }

    const amountInput = $('#expenseAmount');
    const titleInput = $('#expenseTitle');
    const dateInput = $('#expenseDate');
    const dueDateInput = $('#expenseDueDate');
    const creditInput = $('#expenseCredit');

    const amount = Number(amountInput.value);
    const title = titleInput.value.trim();
    const date = dateInput.value;
    const credit = creditInput.checked;
    const vendor = $('#expenseVendor').value.trim();
    const category = $('#expenseCategory').value || 'Other';
    const stage = $('#expenseStage').value || 'structure';
    const mode = credit ? '' : String(new FormData(form).get('expenseMode') || 'UPI');

    const fallbackDueDate = date ? addDaysISO(date, 15) : daysAheadISO(15);
    const dueDate = credit ? dueDateInput.value || fallbackDueDate : null;

    const invalid = [
      markFieldInvalid(amountInput, Number.isFinite(amount) && amount > 0),
      markFieldInvalid(titleInput, title.length > 0),
      markFieldInvalid(dateInput, Boolean(date)),
      credit ? markFieldInvalid(dueDateInput, Boolean(dueDate) && (!date || dueDate >= date)) : null,
    ].filter(Boolean);

    if (invalid.length > 0) {
      invalid[0].focus();
      showToast(credit ? 'Check the amount, description, date and credit due date.' : 'Add an amount, description and date to save.');
      return;
    }

    const receiptFile = $('#expenseReceipt').files && $('#expenseReceipt').files[0];
    const removeBill = Boolean($('#expenseRemoveBill') && $('#expenseRemoveBill').checked);
    const beforeStages = stageSpendSnapshot();
    const idleLabel = editing ? 'Save changes' : 'Save expense';
    setButtonBusy(submitBtn, true, idleLabel);

    try {
      const expense = {
        date,
        title,
        vendor,
        category,
        stage,
        amount: Math.round(amount * 100) / 100,
        credit,
        mode: credit ? '' : mode,
        dueDate,
        paid: !credit,
      };
      expense.amount = Math.round(expense.amount * 100) / 100;

      if (editing) {
        const wasCredit = editing.credit;
        const priorBillPath = editing.billPath || '';
        const priorBillName = editing.billName || '';
        const priorBillType = editing.billType || '';
        const priorBillSize = editing.billSize || 0;

        let uploaded = null;
        let billWarning = '';
        if (receiptFile) {
          try {
            uploaded = await uploadBillFile(receiptFile, editing.id);
          } catch (uploadError) {
            billWarning = errorMessage(uploadError);
          }
        }

        const patch = {
          date: expense.date,
          description: expense.title,
          vendor: expense.vendor,
          category: expense.category,
          stage: expense.stage,
          amount: expense.amount,
          status: credit ? 'credit' : 'paid',
          payment_mode: credit ? null : mode,
          due_date: credit ? dueDate : null,
          paid_date: credit ? null : date,
        };
        let oldBillToDelete = '';
        if (uploaded) {
          patch.bill_name = uploaded.name;
          patch.bill_path = uploaded.path;
          patch.bill_type = uploaded.type;
          patch.bill_size = uploaded.size;
          if (priorBillPath && priorBillPath !== uploaded.path) oldBillToDelete = priorBillPath;
        } else if (removeBill && priorBillPath) {
          patch.bill_name = '';
          patch.bill_path = '';
          patch.bill_type = '';
          patch.bill_size = 0;
          oldBillToDelete = priorBillPath;
        }

        let savedRow = null;
        try {
          savedRow = await patchExpenseRow(editing.id, patch);
        } catch (saveError) {
          if (uploaded && uploaded.path !== priorBillPath) deleteBillObjects([uploaded.path]);
          throw saveError;
        }

        let savedExpense;
        if (savedRow) {
          savedExpense = savedRow;
        } else {
          savedExpense = {
            ...editing,
            ...expense,
            paid: !credit,
            credit,
            mode: credit ? '' : mode,
            dueDate: credit ? dueDate : null,
            paidDate: credit ? null : date,
            billName: uploaded ? uploaded.name : removeBill ? '' : priorBillName,
            billPath: uploaded ? uploaded.path : removeBill ? '' : priorBillPath,
            billType: uploaded ? uploaded.type : removeBill ? '' : priorBillType,
            billSize: uploaded ? uploaded.size : removeBill ? 0 : priorBillSize,
          };
        }
        replaceExpenseInState(savedExpense);
        if (oldBillToDelete) deleteBillObjects([oldBillToDelete]);

        const linkedOpen = state.dues.filter((due) => due.expenseId === savedExpense.id && due.status === 'open');
        let dueNote = '';
        let dueError = '';
        try {
          if (credit) {
            const dueFields = creditDuePayload(expense, dueDate);
            if (linkedOpen.length > 0) {
              const updatedDue = await patchDueRow(linkedOpen[0].id, {
                title: dueFields.title,
                amount: dueFields.amount,
                due_date: dueFields.dueDate,
                type: dueFields.type,
                stage: dueFields.stage,
                note: dueFields.note,
              });
              if (updatedDue) Object.assign(linkedOpen[0], updatedDue);
              else {
                Object.assign(linkedOpen[0], {
                  title: dueFields.title,
                  amount: dueFields.amount,
                  dueDate: dueFields.dueDate,
                  type: dueFields.type,
                  stage: dueFields.stage,
                  note: dueFields.note,
                });
              }
              for (const extra of linkedOpen.slice(1)) await deleteRowById('dues', extra.id);
              if (linkedOpen.length > 1) {
                const extraIds = new Set(linkedOpen.slice(1).map((due) => due.id));
                state.dues = state.dues.filter((due) => !extraIds.has(due.id));
                state.duePayments = state.duePayments.filter((payment) => !extraIds.has(payment.dueId));
              }
              if (wasCredit) dueNote = ' Reminder updated in Dues.';
            } else {
              const createdDue = await insertDueRow({ ...dueFields, expenseId: savedExpense.id });
              state.dues.push(createdDue);
              dueNote = ' Reminder added to Dues.';
            }
          } else if (linkedOpen.length > 0) {
            for (const due of linkedOpen) await deleteRowById('dues', due.id);
            const removedIds = new Set(linkedOpen.map((due) => due.id));
            state.dues = state.dues.filter((due) => !removedIds.has(due.id));
            state.duePayments = state.duePayments.filter((payment) => !removedIds.has(payment.dueId));
            dueNote = ' Open reminder removed.';
          }
        } catch (dueFailure) {
          if (!session) {
            handleSessionLoss(dueFailure.message);
            return;
          }
          dueError = errorMessage(dueFailure);
        }

        closeDialog($('#expenseDialog'));
        renderAll();
        animateActiveScreen();
        if (billWarning) {
          showToast(`Expense updated, but the new bill was not saved (${billWarning}). Kept the previous bill.`);
        } else if (dueError) {
          showToast(`Expense updated, but its credit reminder could not be synced: ${dueError}`);
        } else {
          showToast(`Expense updated · ${inr(savedExpense.amount)}.${dueNote}`);
        }
        checkStageBudgetAlerts(beforeStages);
        return;
      }

      expense.billName = '';
      expense.billPath = '';
      expense.billType = '';
      expense.billSize = 0;
      let created = await insertExpenseRow(expense);
      let billWarning = '';
      if (receiptFile) {
        try {
          const uploaded = await uploadBillFile(receiptFile, created.id);
          if (uploaded) {
            const patched = await patchExpenseRow(created.id, {
              bill_name: uploaded.name,
              bill_path: uploaded.path,
              bill_type: uploaded.type,
              bill_size: uploaded.size,
            });
            if (patched) {
              created = patched;
            } else {
              created.billName = uploaded.name;
              created.billPath = uploaded.path;
              created.billType = uploaded.type;
              created.billSize = uploaded.size;
            }
          }
        } catch (uploadError) {
          billWarning = errorMessage(uploadError);
        }
      }

      state.expenses.unshift(created);

      if (credit) {
        try {
          const payload = creditDuePayload(expense, dueDate);
          const due = await insertDueRow({ ...payload, expenseId: created.id });
          state.dues.push(due);
        } catch (dueError) {
          if (!session) {
            handleSessionLoss(dueError.message);
            return;
          }
          showToast(`Expense saved, but its credit reminder could not be added: ${errorMessage(dueError)}`);
        }
      }

      closeDialog($('#expenseDialog'));
      renderAll();

      if (billWarning) {
        showToast(`${credit ? 'Credit bill' : 'Expense'} saved, but the bill upload failed (${billWarning}).`);
      } else if (credit) {
        showToast(`${inr(created.amount)} saved on vendor credit — added to upcoming dues.`);
      } else {
        showToast(`Expense of ${inr(created.amount)} logged${created.billPath ? ' with bill' : ''}.`);
      }
      checkStageBudgetAlerts(beforeStages);
    } catch (error) {
      if (!session) {
        handleSessionLoss(error.message);
        return;
      }
      showToast(`Could not save expense: ${errorMessage(error)}`);
    } finally {
      setButtonBusy(submitBtn, false, idleLabel);
    }
  }

  async function handleDueSubmit(event) {
    event.preventDefault();
    const submitBtn = $('#dueSubmitBtn');
    if (!session || !state.project || (submitBtn && submitBtn.disabled)) return;

    const editing = ui.editingDueId
      ? state.dues.find((item) => item.id === ui.editingDueId && item.status === 'open')
      : null;
    if (ui.editingDueId && !editing) {
      closeDialog($('#dueDialog'));
      showToast('That payment is no longer open.');
      return;
    }

    const titleInput = $('#dueTitle');
    const amountInput = $('#dueAmount');
    const dateInput = $('#dueDate');

    const title = titleInput.value.trim();
    const amount = Number(amountInput.value);
    const dueDate = dateInput.value;
    const type = $('#dueType').value || 'other';
    const stage = type === 'emi' ? 'finance' : $('#dueStage').value || 'structure';
    const vendor = ($('#dueVendor') && $('#dueVendor').value.trim()) || '';
    const note = $('#dueNote').value.trim();
    const monthly = Boolean($('#dueRecurring') && $('#dueRecurring').checked);
    const recurrence = monthly ? 'monthly' : 'none';

    const invalid = [
      markFieldInvalid(titleInput, title.length > 0),
      markFieldInvalid(amountInput, Number.isFinite(amount) && amount > 0),
      markFieldInvalid(dateInput, Boolean(dueDate)),
    ].filter(Boolean);

    if (invalid.length > 0) {
      invalid[0].focus();
      showToast('Add a title, amount and due date.');
      return;
    }

    const rounded = Math.round(amount * 100) / 100;
    const idleLabel = editing ? 'Save changes' : 'Add to timeline';
    setButtonBusy(submitBtn, true, idleLabel);
    try {
      if (editing) {
        const seriesId = monthly ? editing.seriesId || newUuid() : null;
        const patched = await patchDueRow(editing.id, {
          title,
          amount: rounded,
          due_date: dueDate,
          vendor,
          type,
          stage,
          note,
          recurrence,
          series_id: seriesId,
        });
        if (patched) Object.assign(editing, patched);
        else Object.assign(editing, { title, amount: rounded, dueDate, vendor, type, stage, note, recurrence, seriesId });
        closeDialog($('#dueDialog'));
        renderAll();
        animateActiveScreen();
        showToast(`Due updated · ${inr(rounded)} for ${title}.`);
      } else {
        const due = await insertDueRow({
          title,
          amount: rounded,
          dueDate,
          vendor,
          type,
          stage,
          note,
          recurrence,
          seriesId: monthly ? newUuid() : null,
          expenseId: null,
          fundId: null,
        });
        state.dues.push(due);
        closeDialog($('#dueDialog'));
        renderAll();
        animateActiveScreen();
        showToast(`Due added · ${inr(due.amount)} for ${title}.`);
      }
    } catch (error) {
      handleMutationError(error);
    } finally {
      setButtonBusy(submitBtn, false, idleLabel);
    }
  }

  async function handleFundingSubmit(event) {
    event.preventDefault();
    const submitBtn = $('#fundingSubmitBtn');
    if (!session || !state.project || (submitBtn && submitBtn.disabled)) return;

    const nameInput = $('#fundingName');
    const type = $('#fundingType').value || 'home-loan';
    const flags = fundingTypeFlags(type);
    const rateInput = $('#fundingRate');
    const sanctionedInput = $('#fundingSanctioned');
    const receivedInput = $('#fundingReceived');
    const approvalInput = $('#fundingApprovalDate');
    const receivedDateInput = $('#fundingReceivedDate');
    const dueDateInput = $('#fundingDueDate');
    const dueAmountInput = $('#fundingDueAmount');
    const tenureInput = $('#fundingTenure');

    const editingFund = ui.editingFundId
      ? state.funds.find((item) => item.id === ui.editingFundId)
      : null;
    if (ui.editingFundId && !editingFund) {
      closeDialog($('#fundingDialog'));
      return;
    }

    const name = nameInput.value.trim();
    const receivedRaw = receivedInput.value.trim();
    const received = receivedRaw === '' ? 0 : Number(receivedRaw);
    const sanctionedRaw = sanctionedInput.value.trim();
    const rateRaw = rateInput.value.trim();
    const approvalDate = flags.loanLike ? approvalInput.value || '' : '';
    const receivedDate = receivedDateInput.value || '';
    const dueDate = flags.loanLike ? dueDateInput.value || '' : '';
    const dueAmountRaw = flags.loanLike ? dueAmountInput.value.trim() : '';
    const dueAmount = dueAmountRaw === '' ? 0 : Number(dueAmountRaw);
    const tenureRaw = flags.loanLike && tenureInput ? tenureInput.value.trim() : '';
    const tenureParsed = tenureRaw === '' ? 0 : Number(tenureRaw);
    const note = $('#fundingNote').value.trim();

    const sanctionedParsed = !flags.loanLike
      ? received
      : sanctionedRaw === ''
        ? received
        : Number(sanctionedRaw);
    const rateParsed = flags.loanLike && rateRaw !== '' ? Number(rateRaw) : 0;

    const receivedValid = flags.loanLike
      ? Number.isFinite(received) && received >= 0
      : Number.isFinite(received) && received > 0;
    const tenureValid = !flags.loanLike || tenureRaw === '' ||
      (Number.isFinite(tenureParsed) && Number.isInteger(tenureParsed) && tenureParsed >= 1 && tenureParsed <= 600);
    const sanctionedValid = flags.loanLike
      ? Number.isFinite(sanctionedParsed) &&
        sanctionedParsed >= received &&
        (sanctionedParsed > 0 || received > 0)
      : true;
    const rateValid = !flags.loanLike || rateRaw === '' || (Number.isFinite(rateParsed) && rateParsed >= 0 && rateParsed <= 40);
    const hasDueDate = Boolean(dueDate);
    const hasDueAmount = dueAmountRaw !== '' && Number.isFinite(dueAmount) && dueAmount > 0;
    const duePairValid = !flags.loanLike || (!hasDueDate && !hasDueAmount) || (hasDueDate && hasDueAmount);
    const datesOrdered = !(flags.loanLike && approvalDate && receivedDate && receivedDate < approvalDate);
    const receivedDateValid = !(received <= 0 && receivedDate);

    const invalid = [
      markFieldInvalid(nameInput, name.length > 0),
      markFieldInvalid(receivedInput, receivedValid),
      flags.loanLike ? markFieldInvalid(sanctionedInput, sanctionedValid) : null,
      flags.loanLike ? markFieldInvalid(rateInput, rateValid) : null,
      flags.loanLike ? markFieldInvalid(approvalInput, datesOrdered) : null,
      markFieldInvalid(receivedDateInput, datesOrdered && receivedDateValid),
      flags.loanLike && tenureInput ? markFieldInvalid(tenureInput, tenureValid) : null,
    ].filter(Boolean);

    if (flags.loanLike) {
      if (!duePairValid) {
        invalid.push(hasDueDate ? markFieldInvalid(dueAmountInput, false) : markFieldInvalid(dueDateInput, false));
      } else {
        markFieldInvalid(dueDateInput, true);
        markFieldInvalid(dueAmountInput, true);
      }
    }

    if (invalid.length > 0) {
      invalid[0].focus();
      let message;
      if (!flags.loanLike) {
        message = flags.savings
          ? 'Add a source name and the amount you saved.'
          : 'Add a source name and the support amount received.';
      } else if (!receivedValid || !sanctionedValid) {
        message = 'Check the amounts. Sanctioned can’t be below received, and at least one must be above zero.';
      } else if (!rateValid) {
        message = 'Interest rate must be between 0 and 40% p.a.';
      } else if (!tenureValid) {
        message = 'Loan tenure must be a whole number between 1 and 600 months.';
      } else if (!datesOrdered) {
        message = 'First receipt date can’t be before the approval date.';
      } else if (!receivedDateValid) {
        message = 'Add the received amount or clear the first received date.';
      } else {
        message = 'Add both a next due date and next payment amount to create a reminder, or leave both blank.';
      }
      showToast(message);
      return;
    }

    const payload = {
      name,
      type,
      rate: flags.loanLike ? rateParsed : 0,
      sanctioned: flags.loanLike ? Math.max(sanctionedParsed, received) : received,
      received: Math.round(received * 100) / 100,
      approvalDate: flags.loanLike ? approvalDate : '',
      receivedDate: received > 0 ? receivedDate : '',
      dueDate: hasDueDate ? dueDate : '',
      dueAmount: hasDueDate ? Math.round(dueAmount * 100) / 100 : 0,
      tenureMonths: flags.loanLike ? tenureParsed || 0 : 0,
      note,
    };

    const idleLabel = editingFund ? 'Save changes' : 'Add funding source';
    setButtonBusy(submitBtn, true, idleLabel);
    try {
      if (editingFund) {
        const patched = await patchFundRow(editingFund.id, {
          name: payload.name,
          type: payload.type,
          interest_rate: payload.rate,
          sanctioned: payload.sanctioned,
          received: payload.received,
          approval_date: payload.approvalDate || null,
          received_date: payload.receivedDate || null,
          due_date: payload.dueDate || null,
          due_amount: payload.dueAmount,
          tenure_months: payload.tenureMonths,
          note: payload.note,
        });
        const saved = patched || { ...editingFund, ...payload };
        Object.assign(editingFund, saved);

        const linkedOpen = state.dues.filter((due) => due.fundId === saved.id && due.status === 'open');
        const wantsReminder = Boolean(saved.dueDate && Number(saved.dueAmount) > 0);
        let reminderNote = '';
        let reminderError = '';
        try {
          if (wantsReminder) {
            const reminderTitle = `${saved.name} — ${LOAN_TYPES.has(saved.type) ? 'loan payment' : 'payment'}`;
            const reminderType = LOAN_TYPES.has(saved.type) ? 'emi' : 'other';
            const dueFields = {
              title: reminderTitle,
              amount: Number(saved.dueAmount),
              due_date: saved.dueDate,
              type: reminderType,
              stage: 'finance',
              note: `Auto reminder from ${saved.name}`,
            };
            if (linkedOpen.length > 0) {
              const updatedDue = await patchDueRow(linkedOpen[0].id, dueFields);
              if (updatedDue) Object.assign(linkedOpen[0], updatedDue);
              else {
                Object.assign(linkedOpen[0], {
                  title: reminderTitle,
                  amount: Number(saved.dueAmount),
                  dueDate: saved.dueDate,
                  type: reminderType,
                  stage: 'finance',
                  note: dueFields.note,
                });
              }
              for (const extra of linkedOpen.slice(1)) {
                await deleteRowById('dues', extra.id);
              }
              if (linkedOpen.length > 1) {
                const extraIds = new Set(linkedOpen.slice(1).map((due) => due.id));
                state.dues = state.dues.filter((due) => !extraIds.has(due.id));
              }
              reminderNote = ' Reminder updated in Dues.';
            } else {
              const created = await insertDueRow({
                title: reminderTitle,
                amount: Number(saved.dueAmount),
                dueDate: saved.dueDate,
                type: reminderType,
                stage: 'finance',
                note: dueFields.note,
                fundId: saved.id,
              });
              state.dues.push(created);
              reminderNote = ' Reminder updated in Dues.';
            }
          } else if (linkedOpen.length > 0) {
            for (const due of linkedOpen) await deleteRowById('dues', due.id);
            const ids = new Set(linkedOpen.map((due) => due.id));
            state.dues = state.dues.filter((due) => !ids.has(due.id));
            reminderNote = ' Open reminder removed.';
          }
        } catch (reminderFailure) {
          if (!session) {
            handleSessionLoss(reminderFailure.message);
            return;
          }
          reminderError = errorMessage(reminderFailure);
        }

        closeDialog($('#fundingDialog'));
        renderAll();
        animateActiveScreen();
        if (reminderError) {
          showToast(`${saved.name} updated, but its reminder could not be synced: ${reminderError}`);
        } else {
          showToast(`“${saved.name}” updated.${reminderNote}`);
        }
      } else {
        const created = await insertFundRow(payload);
        state.funds.push(created);

        let reminderAdded = false;
        let reminderError = '';
        if (flags.loanLike && created.dueDate && Number(created.dueAmount) > 0) {
          try {
            const due = await insertDueRow({
              title: `${created.name} — ${LOAN_TYPES.has(created.type) ? 'loan payment' : 'payment'}`,
              amount: created.dueAmount,
              dueDate: created.dueDate,
              type: LOAN_TYPES.has(created.type) ? 'emi' : 'other',
              stage: 'finance',
              note: `Auto reminder from ${created.name}`,
              fundId: created.id,
            });
            state.dues.push(due);
            reminderAdded = true;
          } catch (reminderFailure) {
            if (!session) {
              handleSessionLoss(reminderFailure.message);
              return;
            }
            reminderError = errorMessage(reminderFailure);
          }
        }

        closeDialog($('#fundingDialog'));
        renderAll();
        animateActiveScreen();

        if (reminderError) {
          showToast(`${created.name} added, but the due reminder could not be created: ${reminderError}`);
        } else {
          const amountVerb = created.type === 'savings' ? 'saved' : created.type === 'family' ? 'received' : 'received';
          showToast(`${created.name} added · ${compactINR(created.received)} ${amountVerb}${reminderAdded ? ' · reminder added to Dues' : ''}.`);
        }
      }
    } catch (error) {
      handleMutationError(error);
    } finally {
      setButtonBusy(submitBtn, false, idleLabel);
    }
  }

  async function handlePaySubmit(event) {
    event.preventDefault();
    const submitBtn = $('#paySubmitBtn');
    if (!session || (submitBtn && submitBtn.disabled)) return;

    const due = state.dues.find((item) => item.id === ui.payDueId && item.status === 'open');
    if (!due) {
      closeDialog($('#payDialog'));
      showToast('That payment is already settled.');
      return;
    }

    const dateInput = $('#payDate');
    const amountInput = $('#payAmountInput');
    const remainingBefore = dueRemaining(due);
    const rawAmount = amountInput ? Number(amountInput.value) : remainingBefore;
    const amountValid = Number.isFinite(rawAmount) && rawAmount > 0 && rawAmount <= remainingBefore + 0.005;

    const invalid = [
      markFieldInvalid(dateInput, Boolean(dateInput.value)),
      amountInput ? markFieldInvalid(amountInput, amountValid) : null,
    ].filter(Boolean);
    if (invalid.length > 0) {
      invalid[0].focus();
      showToast(
        !dateInput.value
          ? 'Choose a payment date.'
          : `Enter an amount up to the ${inr(remainingBefore)} balance.`
      );
      return;
    }

    const paidDate = dateInput.value;
    const mode = $('#payMode').value || 'UPI';
    const note = ($('#payNote') && $('#payNote').value.trim()) || '';
    const payAmount = roundMoney(Math.min(rawAmount, remainingBefore));
    const paidBefore = duePaidAmount(due);
    const paidAfter = roundMoney(paidBefore + payAmount);
    const fullyPaid = paidAfter >= due.amount - 0.005 || remainingBefore - payAmount <= 0.005;
    const beforeStages = stageSpendSnapshot();
    setButtonBusy(submitBtn, true, 'Confirm payment');

    try {
      // Every payment — full or partial — is stored as its own row so the
      // remaining balance and history stay accurate across devices.
      const payment = await insertDuePaymentRow({
        dueId: due.id,
        amount: payAmount,
        paidOn: paidDate,
        mode,
        note,
      });
      state.duePayments.push(payment);

      const linkedExpense = due.expenseId
        ? state.expenses.find((expense) => expense.id === due.expenseId)
        : null;
      if (linkedExpense) {
        // A credit bill on vendor credit only becomes a paid expense once its
        // linked due is fully settled; partial payments just reduce cash.
        if (fullyPaid) {
          const patched = await patchExpenseRow(linkedExpense.id, {
            status: 'paid',
            payment_mode: mode,
            paid_date: paidDate,
          });
          if (patched) {
            replaceExpenseInState(patched);
          } else {
            linkedExpense.paid = true;
            linkedExpense.credit = false;
            linkedExpense.mode = mode;
            linkedExpense.paidDate = paidDate;
          }
        }
      } else {
        // Standalone dues (and legacy links with no expense left) record a
        // paid expense for the amount actually paid in this instalment.
        const created = await insertExpenseRow(expenseFromDue(due, paidDate, mode, payAmount));
        state.expenses.unshift(created);
      }

      let nextNote = '';
      if (fullyPaid) {
        const patchedDue = await patchDueRow(due.id, {
          status: 'paid',
          paid_date: paidDate,
          payment_mode: mode,
        });
        if (patchedDue) Object.assign(due, patchedDue);
        else {
          due.status = 'paid';
          due.paidDate = paidDate;
          due.paidMode = mode;
        }

        if (due.fundId) {
          const fund = state.funds.find((item) => item.id === due.fundId);
          if (fund && fund.dueDate && Number(fund.dueAmount) > 0) {
            const nextDate = addMonthsISO(fund.dueDate, 1);
            try {
              const updatedFund = await patchFundRow(fund.id, { due_date: nextDate });
              if (updatedFund) Object.assign(fund, updatedFund);
              else fund.dueDate = nextDate;
              const nextDue = await insertDueRow({
                title: `${fund.name} — ${LOAN_TYPES.has(fund.type) ? 'loan payment' : 'payment'}`,
                amount: Number(fund.dueAmount) || due.amount,
                dueDate: nextDate,
                type: due.type || 'emi',
                stage: due.stage || 'finance',
                note: `Auto reminder from ${fund.name}`,
                fundId: fund.id,
              });
              state.dues.push(nextDue);
              nextNote = ` Next reminder: ${formatDate(nextDate, { day: 'numeric', month: 'short', year: 'numeric' })}.`;
            } catch (recurringError) {
              if (!session) {
                handleSessionLoss(recurringError.message);
                return;
              }
              nextNote = ' Could not schedule the next reminder — check Funding.';
            }
          }
        } else if (due.recurrence === 'monthly') {
          // Monthly repeating dues spawn next month's due with a shared series
          // id so the timeline keeps rolling, deduped by series + due date.
          try {
            const seriesId = due.seriesId || newUuid();
            if (!due.seriesId) {
              try {
                const seriesPatched = await patchDueRow(due.id, { series_id: seriesId });
                if (seriesPatched) Object.assign(due, seriesPatched);
                else due.seriesId = seriesId;
              } catch (seriesError) {
                // The next due still carries the series id, so repeats continue.
              }
            }
            const nextDate = addMonthsISO(due.dueDate, 1);
            const exists = state.dues.some(
              (item) => item.id !== due.id && item.seriesId === seriesId && item.dueDate === nextDate
            );
            if (!exists) {
              const nextDue = await insertDueRow({
                title: due.title,
                amount: Number(due.amount) || 0,
                dueDate: nextDate,
                vendor: due.vendor || '',
                type: due.type,
                stage: due.stage,
                note: due.note || '',
                recurrence: 'monthly',
                seriesId,
                expenseId: null,
                fundId: null,
              });
              state.dues.push(nextDue);
              nextNote = ` Next due: ${formatDate(nextDate, { day: 'numeric', month: 'short', year: 'numeric' })}.`;
            }
          } catch (recurringError) {
            if (!session) {
              handleSessionLoss(recurringError.message);
              return;
            }
            nextNote = ' Could not schedule the next monthly due.';
          }
        }
      }

      ui.payDueId = null;
      closeDialog($('#payDialog'));
      renderAll();
      if (fullyPaid) {
        showToast(`${due.title} marked paid · ${inr(due.amount)}.${nextNote}`);
      } else {
        showToast(`${inr(payAmount)} paid toward ${due.title} · ${inr(dueRemaining(due))} remaining.`);
      }
      checkStageBudgetAlerts(beforeStages);
    } catch (error) {
      handleMutationError(error);
    } finally {
      setButtonBusy(submitBtn, false, 'Confirm payment');
    }
  }

  async function handleDeleteFund(fundId) {
    const fund = state.funds.find((item) => item.id === fundId);
    if (!fund || !session) return;
    const linkedOpen = state.dues.filter((due) => due.fundId === fundId && due.status === 'open');
    const confirmed = await customConfirm({
      eyebrow: 'Remove funding source',
      title: `Remove “${fund.name}”?`,
      message: linkedOpen.length > 0
        ? 'Its open payment reminder will also be deleted. This can’t be undone.'
        : 'This funding source will be permanently removed. This can’t be undone.',
      confirmLabel: linkedOpen.length > 0 ? 'Remove source + reminder' : 'Remove source',
      cancelLabel: 'Keep source',
    });
    if (!confirmed || !session) return;

    try {
      for (const due of linkedOpen) {
        await deleteRowById('dues', due.id);
      }
      await deleteRowById('funds', fundId);
      const removedDueIds = new Set(linkedOpen.map((due) => due.id));
      state.funds = state.funds.filter((item) => item.id !== fundId);
      state.dues = state.dues.filter((due) => !removedDueIds.has(due.id));
      state.duePayments = state.duePayments.filter((payment) => !removedDueIds.has(payment.dueId));
      state.dues.forEach((due) => {
        if (due.fundId === fundId) due.fundId = null;
      });
      renderAll();
      animateActiveScreen();
      showToast(`${fund.name} removed${linkedOpen.length > 0 ? ' with its reminder' : ''}.`);
    } catch (error) {
      handleMutationError(error);
    }
  }

  /* ───────────────────────── Init & events ───────────────────────── */

  function populateSelects() {
    const stageOptions = ALL_STAGES
      .map((stage) => `<option value="${stage.id}">${escapeHtml(stage.name)}</option>`)
      .join('');
    const categoryOptions = CATEGORY_ORDER
      .map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`)
      .join('');

    $('#expenseStageFilter').innerHTML = `<option value="all">All stages</option>${stageOptions}`;
    $('#expenseCategory').innerHTML = categoryOptions;
    $('#expenseStage').innerHTML = stageOptions;
    $('#dueStage').innerHTML = stageOptions;

    $('#expenseStageFilter').value = ui.expenseStageFilter;
    $('#expenseCategory').value = 'Materials';
    $('#expenseStage').value = 'structure';
    $('#dueStage').value = 'structure';
  }

  let deferredInstallPrompt = null;

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (!['http:', 'https:'].includes(location.protocol)) return;

    // If a newer app-shell version takes over while this page is already
    // controlled, reload once so stale cached UI is never left on screen.
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadedForUpdate = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloadedForUpdate) return;
      reloadedForUpdate = true;
      window.location.reload();
    });

    const register = () => {
      navigator.serviceWorker.register('sw.js').catch((error) => {
        console.warn('HomeBuild Ledger: service worker registration skipped.', error);
      });
    };

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }

  function bindEvents() {
    // Navigation
    $$('[data-nav]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        // Clicking the logo + name replays the loading screen, then reveals Overview.
        if (button.classList.contains('brand') || button.classList.contains('mobile-brand')) {
          replayBrandLoading();
          return;
        }
        navigateTo(button.dataset.nav);
      });
    });

    function handleLocationChange() {
      const name = String(location.hash || '').replace(/^#/, '');
      if (Object.prototype.hasOwnProperty.call(SCREEN_TITLES, name)) {
        setScreen(name, { scroll: false });
      }
    }

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);

    // Skip link moves focus straight to the active screen without touching the hash route
    $('.skip-link').addEventListener('click', (event) => {
      event.preventDefault();
      const main = $('#mainContent');
      if (main) main.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Auth screen
    $('#authForm').addEventListener('submit', handleAuthSubmit);
    $('#localModeBtn').addEventListener('click', handleUseLocalMode);
    $('#connectCloudBtn').addEventListener('click', handleConnectCloud);
    $$('#authFormView [data-auth-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        if (ui.authMode === button.dataset.authTab) return;
        ui.authMode = button.dataset.authTab === 'signup' ? 'signup' : 'signin';
        syncAuthMode();
        focusAuthInput();
      });
    });
    $('#authFormView').addEventListener('click', (event) => {
      if (event.target.closest('#authSwitchLink')) {
        ui.authMode = ui.authMode === 'signup' ? 'signin' : 'signup';
        syncAuthMode();
        focusAuthInput();
      }
    });
    $('#authForm').addEventListener('input', () => {
      const el = $('#authError');
      if (el && !el.hidden) {
        el.hidden = true;
        el.textContent = '';
      }
    });

    // Top bar & profile
    $('#bellBtn').addEventListener('click', () => navigateTo('dues'));

    $('#profileBtn').addEventListener('click', (event) => {
      event.stopPropagation();
      refreshNotificationUi();
      setProfileMenu($('#profileMenu').hidden);
    });

    $('#sidebarProfileBtn').addEventListener('click', (event) => {
      event.stopPropagation();
      refreshNotificationUi();
      setProfileMenu($('#profileMenu').hidden);
    });

    $('#enableNotificationsBtn').addEventListener('click', handleEnableNotifications);

    $('#themeToggleBtn').addEventListener('click', () => {
      toggleTheme();
    });

    document.addEventListener('click', (event) => {
      const menu = $('#profileMenu');
      if (menu.hidden) return;
      if (event.target.closest('#profileMenu') || event.target.closest('#profileBtn') || event.target.closest('#sidebarProfileBtn')) {
        return;
      }
      closeProfileMenu();
    });

    // Projects
    $('#projectSwitcherBtn').addEventListener('click', () => openProjectDialog());
    $('#topbarProjectBtn').addEventListener('click', () => openProjectDialog());
    $('#projectsMenuBtn').addEventListener('click', () => {
      closeProfileMenu();
      openProjectDialog();
    });
    $('#projectForm').addEventListener('submit', handleProjectSubmit);
    buildStageSplitControls();
    $('#projectBudget').addEventListener('input', () => {
      syncStageSplit();
      syncProjectBudgetReason();
    });
    $('#stageSplitRows').addEventListener('input', (event) => {
      const range = event.target.closest('[data-stage-weight-range]');
      const input = event.target.closest('[data-stage-weight-input]');
      if (range) {
        const linked = document.querySelector(`[data-stage-weight-input="${range.dataset.stageWeightRange}"]`);
        if (linked) linked.value = range.value;
      } else if (input) {
        const linkedRange = document.querySelector(`[data-stage-weight-range="${input.dataset.stageWeightInput}"]`);
        const value = Number(input.value);
        if (linkedRange && Number.isFinite(value)) linkedRange.value = String(Math.min(100, Math.max(0, value)));
      } else {
        return;
      }
      updateStageSplitSummary();
    });
    $('#stageSplitReset').addEventListener('click', () => {
      setStageWeights(DEFAULT_STAGE_WEIGHTS);
      showToast('Stage split reset to the typical shares.');
    });
    $('#projectForm').addEventListener('input', () => {
      const el = $('#projectFormError');
      if (el && !el.hidden) {
        el.hidden = true;
        el.textContent = '';
      }
    });
    $('#projectList').addEventListener('click', (event) => {
      const editBtn = event.target.closest('[data-edit-project]');
      if (editBtn) {
        beginEditProject(editBtn.dataset.editProject);
        return;
      }
      const item = event.target.closest('[data-project-id]');
      if (item) switchProject(item.dataset.projectId);
    });

    // Reset & sign out
    $('#resetProjectBtn').addEventListener('click', () => {
      closeProfileMenu();
      resetProjectData();
    });
    $('#signOutBtn').addEventListener('click', handleSignOut);

    // Open sheets
    $$('[data-open-expense]').forEach((button) => button.addEventListener('click', () => openExpenseDialog()));
    $$('[data-open-due]').forEach((button) => button.addEventListener('click', () => openDueDialog()));
    $$('[data-open-funding]').forEach((button) => button.addEventListener('click', () => openFundingDialog()));

    // Custom confirmation
    $('#confirmOkBtn').addEventListener('click', () => settleConfirm(true));
    $('#confirmCancelBtn').addEventListener('click', () => settleConfirm(false));
    $('#confirmDialog').addEventListener('cancel', (event) => {
      event.preventDefault();
      settleConfirm(false);
    });
    $('#confirmDialog').addEventListener('click', (event) => {
      if (event.target === event.currentTarget) settleConfirm(false);
    });

    $$('[data-close-dialog]').forEach((button) => {
      button.addEventListener('click', () => closeDialog(button.dataset.closeDialog));
    });

    $$('dialog.modal').forEach((dialog) => {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        if (dialog.id === 'projectDialog' && ui.projectRequired) return;
        if (dialog.id === 'confirmDialog') return;
        closeDialog(dialog);
      });
      dialog.addEventListener('cancel', (event) => {
        if (dialog.id === 'projectDialog' && ui.projectRequired) event.preventDefault();
      });
      dialog.addEventListener('close', () => {
        syncDialogBodyClass();
        if (dialog.id === 'expenseDetailDialog') {
          resetBillPreview();
          ui.detailExpenseId = null;
          const preview = $('#billPreview');
          if (preview) preview.innerHTML = '';
        }
        if (dialog.id === 'expenseDialog') {
          ui.editingExpenseId = null;
          const receipt = $('#expenseReceipt');
          if (receipt) receipt.value = '';
          const remove = $('#expenseRemoveBill');
          if (remove) remove.checked = false;
        }
        if (dialog.id === 'dueDialog') ui.editingDueId = null;
        if (dialog.id === 'fundingDialog') ui.editingFundId = null;
        if (dialog.id === 'projectDialog') {
          ui.editingProjectId = null;
          ui.projectRequired = false;
        }
        if (dialog.id === 'payDialog') ui.payDueId = null;
        if (dialog.id === 'vendorDialog') ui.vendorKey = null;
        if (dialog.id === 'amortDialog') ui.amortFundId = null;
        if (dialog.id === 'confirmDialog') settleConfirm(false);
      });
    });

    // Expense dialog helpers
    $('#expenseCredit').addEventListener('change', syncCreditFields);
    $('#expenseDate').addEventListener('change', () => {
      if ($('#expenseCredit').checked) syncCreditFields();
    });
    $('#fundingType').addEventListener('change', syncFundingFields);
    $('#editExpenseBtn').addEventListener('click', () => {
      const expenseId = ui.detailExpenseId;
      closeDialog($('#expenseDetailDialog'));
      if (expenseId) openExpenseDialog(expenseId);
    });
    $('#deleteExpenseBtn').addEventListener('click', () => {
      const expenseId = ui.detailExpenseId;
      if (expenseId) handleDeleteExpense(expenseId);
    });

    $('#expenseReceipt').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      const label = $('#receiptLabel');
      const action = $('.receipt-upload-action');
      if (file) {
        label.textContent = `${file.name} · ${formatBytes(file.size)}`;
        if (action) action.textContent = 'Change';
      } else {
        label.textContent = 'Snap a photo or upload an image / PDF';
        if (action) action.textContent = 'Attach';
      }
    });

    $('#dueType').addEventListener('change', (event) => {
      const select = $('#dueStage');
      if (event.target.value === 'emi') select.value = 'finance';
      else if (select.value === 'finance') select.value = 'structure';
    });

    // Remove invalid state as soon as the user edits a field
    const clearFieldError = (event) => {
      const field = event.target;
      if (field && field.classList && field.classList.contains('is-invalid')) {
        field.classList.remove('is-invalid');
        field.removeAttribute('aria-invalid');
      }
    };
    document.addEventListener('input', clearFieldError);
    document.addEventListener('change', clearFieldError);

    // Forms
    $('#expenseForm').addEventListener('submit', handleExpenseSubmit);
    $('#dueForm').addEventListener('submit', handleDueSubmit);
    $('#fundingForm').addEventListener('submit', handleFundingSubmit);
    $('#payForm').addEventListener('submit', handlePaySubmit);

    // Expense list, filters & details
    $$('#expenseFilters [data-expense-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        ui.expenseFilter = chip.dataset.expenseFilter || 'All';
        renderExpenseList();
      });
    });

    $('#expenseSearch').addEventListener('input', (event) => {
      ui.expenseQuery = event.target.value;
      renderExpenseList();
    });

    $('#expenseStageFilter').addEventListener('change', (event) => {
      ui.expenseStageFilter = event.target.value || 'all';
      renderExpenseList();
    });

    $('#clearExpenseFilters').addEventListener('click', () => {
      ui.expenseFilter = 'All';
      ui.expenseQuery = '';
      ui.expenseStageFilter = 'all';
      $('#expenseSearch').value = '';
      $('#expenseStageFilter').value = 'all';
      renderExpenseList();
    });

    const openDetailFromClick = (event) => {
      const row = event.target.closest('[data-expense-id]');
      if (row) openExpenseDetail(row.dataset.expenseId);
    };
    const openDetailFromKey = (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const row = event.target.closest('[data-expense-id]');
      if (!row) return;
      event.preventDefault();
      openExpenseDetail(row.dataset.expenseId);
    };
    $('#expenseList').addEventListener('click', openDetailFromClick);
    $('#expenseList').addEventListener('keydown', openDetailFromKey);
    $('#recentExpenses').addEventListener('click', openDetailFromClick);
    $('#recentExpenses').addEventListener('keydown', openDetailFromKey);
    $('#downloadBillBtn').addEventListener('click', downloadBillAction);

    // Dues
    $$('#dueFilters [data-due-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        ui.dueFilter = chip.dataset.dueFilter || 'All';
        renderDues(computeMetrics());
      });
    });

    $('#dueList').addEventListener('click', (event) => {
      const deleteButton = event.target.closest('[data-delete-due]');
      if (deleteButton) {
        handleDeleteDue(deleteButton.dataset.deleteDue);
        return;
      }
      const editButton = event.target.closest('[data-edit-due]');
      if (editButton) {
        editDue(editButton.dataset.editDue);
        return;
      }
      const button = event.target.closest('[data-pay-due]');
      if (button) openPayDialog(button.dataset.payDue);
    });

    $('#vendorLedgerList').addEventListener('click', (event) => {
      const row = event.target.closest('[data-vendor-key]');
      if (row) openVendorLedger(row.dataset.vendorKey);
    });

    $('#payNextDueBtn').addEventListener('click', (event) => {
      const dueId = event.currentTarget.dataset.dueId;
      if (dueId) openPayDialog(dueId);
    });

    // Funding
    $('#fundingCards').addEventListener('click', (event) => {
      const amortButton = event.target.closest('[data-amort-fund]');
      if (amortButton) {
        openAmortDialog(amortButton.dataset.amortFund);
        return;
      }
      const editButton = event.target.closest('[data-edit-fund]');
      if (editButton) {
        openFundingDialog(editButton.dataset.editFund);
        return;
      }
      const button = event.target.closest('[data-delete-fund]');
      if (button) handleDeleteFund(button.dataset.deleteFund);
    });
    if ($('#amortPrepay')) {
      $('#amortPrepay').addEventListener('input', (event) => {
        if (ui.amortFundId) renderAmortSchedule(ui.amortFundId, Number(event.target.value) || 0);
      });
    }

    // Reports
    $$('#reportRanges [data-report-range]').forEach((chip) => {
      chip.addEventListener('click', () => {
        ui.reportRange = chip.dataset.reportRange || 'all';
        renderReports(computeMetrics());
        animateActiveScreen();
      });
    });

    // Printing always shows final figures, never a mid-animation snapshot.
    window.addEventListener('beforeprint', finalizeAnimatedValues);

    // Live sync catch-up: focus, returning to the tab and reconnecting all
    // pull a fresh snapshot, so nothing is missed if Realtime was unavailable.
    window.addEventListener('focus', () => {
      refreshNotificationUi();
      if (live.active) refreshFromServer({ reason: 'focus' }).catch(() => {});
      else resumeStoredSession();
    });
    document.addEventListener('visibilitychange', () => {
      refreshNotificationUi();
      if (document.hidden) return;
      if (live.active) refreshFromServer({ reason: 'visible' }).catch(() => {});
      else resumeStoredSession();
    });
    window.addEventListener('storage', (event) => {
      if (event.key !== SESSION_KEY || !event.newValue) return;
      if (live.active && session) {
        // Keep the in-memory tokens of every open tab in step with whichever
        // tab refreshed them, so stale tabs never rotate an already-used token.
        try {
          const next = JSON.parse(event.newValue);
          if (next && next.access_token && next.refresh_token) {
            const nextUser = next.user || (session && session.user) || null;
            if (nextUser && live.userId && nextUser.id !== live.userId) {
              // A different account signed in elsewhere — reload to switch cleanly.
              window.location.reload();
              return;
            }
            session = next;
            currentUser = next.user || currentUser;
          }
        } catch (error) {
          // ignore malformed storage writes
        }
        return;
      }
      resumeStoredSession();
    });
    window.addEventListener('online', () => {
      refreshNotificationUi();
      if (!live.active || isLocalMode()) return;
      setLiveStatus(live.usingRealtime ? 'live' : 'polling');
      if (!live.socket) connectRealtime();
      refreshFromServer({ reason: 'online' }).catch(() => {});
    });
    window.addEventListener('offline', () => {
      if (live.active && !isLocalMode()) setLiveStatus('offline');
    });

    $('#exportCsv').addEventListener('click', exportReportCsv);
    if ($('#exportCsvSecondary')) $('#exportCsvSecondary').addEventListener('click', exportReportCsv);
    $('#downloadPdfReport').addEventListener('click', () => {
      closeProfileMenu();
      exportReportPdf();
    });
    if ($('#sharePdfReport')) {
      $('#sharePdfReport').addEventListener('click', () => {
        closeProfileMenu();
        shareReportPdf();
      });
    }

    // Install app
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      showToast('HomeBuild Ledger installed.');
    });

    $('#installAppBtn').addEventListener('click', async () => {
      closeProfileMenu();
      if (!deferredInstallPrompt) {
        showToast('To install, open your browser menu and choose “Add to Home Screen” or “Install app”.');
        return;
      }
      deferredInstallPrompt.prompt();
      try {
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') showToast('HomeBuild Ledger installed.');
      } catch (error) {
        console.warn('Install prompt was dismissed.', error);
      }
      deferredInstallPrompt = null;
    });
  }

  async function bootstrap() {
    config = readSupabaseConfig();
    // Blank config.js (the open-source build) opens straight into local mode.
    // A configured build (the website) signs in with Supabase, unless this
    // browser previously chose to keep working locally.
    if (!config.configured || readLocalModePreference()) {
      await enterLocalWorkspace();
      return true;
    }
    const restored = await restoreSession();
    if (!restored) {
      showAuthScreen({ mode: 'signin' });
      return false;
    }
    await enterApp();
    return true;
  }

  async function startApp() {
    const splashDone = new Promise((resolve) => playSplash({ onReveal: resolve }));
    const callback = config.configured ? readAuthCallback() : null;
    if (callback) {
      let outcome;
      try {
        outcome = await resolveAuthCallback(callback);
      } catch (error) {
        outcome = { kind: 'error', title: 'Link expired', message: errorMessage(error) };
      }
      clearAuthCallbackUrl();
      await splashDone;
      showConfirmScreen(outcome);
      return;
    }
    let authenticated = false;
    try {
      authenticated = await bootstrap();
    } catch (error) {
      console.warn('HomeBuild Ledger: could not restore your workspace.', error);
      clearSession();
      closeAllDialogs();
      resetWorkspaceState();
      resetUiForProject();
      renderAll();
      if (config.configured) {
        showAuthScreen({ mode: 'signin', error: errorMessage(error) });
      } else {
        hideAuthScreen();
        showToast(`Could not open your local workspace: ${errorMessage(error)}`);
      }
    }
    await splashDone;
    if (authenticated) {
      animateActiveScreen();
      if ($('#projectDialog').open) window.setTimeout(() => $('#projectName').focus(), 60);
    } else {
      focusAuthInput();
    }
  }

  function init() {
    populateSelects();
    bindEvents();
    applyTheme(readStoredTheme());
    refreshNotificationUi();
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch (error) {
      // ignore
    }
    renderAll();

    const initialScreen = screenFromHash();
    setScreen(initialScreen, { scroll: false, animate: false });
    if (!location.hash) {
      try {
        window.history.replaceState(null, '', `#${initialScreen}`);
      } catch (error) {
        // file:// previews may restrict history updates; navigation still works.
      }
    }

    // Keep the app shell hidden behind the splash until auth state is known.
    document.body.classList.add('is-auth');
    registerServiceWorker();
    startApp();
  }

  init();
})();
