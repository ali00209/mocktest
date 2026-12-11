import {
  ATTEMPTS_KEY,
  CATEGORIES_KEY,
  QUIZZES_KEY,
  TOMBSTONES_KEY,
} from './config.js';
import { toast } from './dom.js';
import { normalizeQuiz } from './models.js';
import { state } from './state.js';
import { writeJSON } from './storage.js';

// Cross-device sync without a server: one JSON backup file kept in a folder
// that a cloud drive (Dropbox, Drive, iCloud, Syncthing, ...) mirrors between
// devices. Desktop browsers can bind the app to that file and read/write it
// automatically; on other devices, download the backup and restore it by hand.

const DB_NAME = 'mocktest.sync.v1';
const STORE = 'handles';
const HANDLE_KEY = 'backup';
const AUTO_WRITE_DELAY = 800;

let handle = null;
let permission = 'unknown'; // 'granted' | 'prompt' | 'denied' | 'unknown'
let lastSavedAt = null;
let lastError = '';
let syncing = false;
let syncTimer = null;

const supported = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';

function fmtClock(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function syncStatusText() {
  if (!supported()) {
    return 'Automatic file sync needs desktop Chrome or Edge. On this device, download a backup and restore it on the other one.';
  }
  if (!handle) {
    return 'Not connected. Choose one backup file inside a folder your devices share (Dropbox, Google Drive, iCloud, Syncthing…).';
  }
  if (lastError) {
    return `Sync error: ${lastError} Click “Sync now” to retry.`;
  }
  if (permission !== 'granted') {
    return `Sync paused for “${handle.name}”. Click “Sync now” to reconnect it.`;
  }
  return lastSavedAt
    ? `Connected to “${handle.name}” · last saved ${fmtClock(lastSavedAt)}`
    : `Connected to “${handle.name}”.`;
}

export const hasSyncFile = () => !!handle;
export const syncSupported = supported;

// ---------- IndexedDB: remember the chosen file between visits ----------

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadHandle() {
  try {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(HANDLE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

async function storeHandle(fileHandle) {
  try {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const req = db.transaction(STORE, 'readwrite').objectStore(STORE).put(fileHandle, HANDLE_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    /* The handle still works for this visit, it just will not be remembered. */
  }
}

// ---------- Backup shape and merge ----------

function timeValue(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const t = Date.parse(v ?? '');
  return Number.isFinite(t) ? t : 0;
}

const quizVersion = (q) => timeValue(q?.updatedAt);
const categoryVersion = (c) => timeValue(c?.updatedAt);
const attemptVersion = (a) => timeValue(a?.finishedAt);

function normalizeDeleted(raw) {
  const out = { quizzes: {}, categories: {}, attempts: {} };
  for (const kind of Object.keys(out)) {
    const src = raw?.[kind];
    if (!src || typeof src !== 'object') continue;
    for (const [id, ts] of Object.entries(src)) {
      const n = Number(ts);
      if (id && Number.isFinite(n)) out[kind][id] = n;
    }
  }
  return out;
}

function backupData() {
  return {
    format: 'mocktest-backup',
    version: 1,
    savedAt: new Date().toISOString(),
    data: {
      quizzes: state.quizzes,
      categories: state.categories,
      attempts: state.attempts,
    },
    deleted: state.tombstones,
  };
}

function parseBackup(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('this file is not valid JSON.');
  }
  const data = raw && typeof raw.data === 'object' && raw.data ? raw.data : raw;
  if (!data || (!Array.isArray(data.quizzes) && !Array.isArray(data.categories) && !Array.isArray(data.attempts))) {
    throw new Error('this file is not a MockTest backup.');
  }
  return {
    savedAt: timeValue(raw?.savedAt) || Date.now(),
    quizzes: (Array.isArray(data.quizzes) ? data.quizzes : [])
      .filter((q) => q && typeof q.id === 'string' && Array.isArray(q.questions))
      .map(normalizeQuiz),
    categories: (Array.isArray(data.categories) ? data.categories : [])
      .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.code === 'string'),
    attempts: (Array.isArray(data.attempts) ? data.attempts : [])
      .filter((a) => a && typeof a.id === 'string' && Array.isArray(a.questions) && Array.isArray(a.results)),
    deleted: normalizeDeleted(raw?.deleted),
  };
}

function sameDeleted(a, b) {
  for (const kind of ['quizzes', 'categories', 'attempts']) {
    const ka = Object.keys(a[kind]);
    if (ka.length !== Object.keys(b[kind]).length) return false;
    if (ka.some((id) => a[kind][id] !== b[kind][id])) return false;
  }
  return true;
}

function mergeInto(local, incoming, localDeleted, incomingDeleted, versionOf, incomingFallback) {
  const items = new Map();
  for (const item of local) if (item && item.id) items.set(item.id, item);

  const deleted = { ...localDeleted };
  for (const [id, ts] of Object.entries(incomingDeleted)) {
    if ((Number(ts) || 0) > (Number(deleted[id]) || 0)) deleted[id] = Number(ts) || 0;
  }

  let added = 0;
  let updated = 0;
  for (const item of incoming) {
    const tomb = Number(deleted[item.id]) || 0;
    const version = versionOf(item) || incomingFallback;
    if (tomb > version) continue; // deleted after this copy was made
    const cur = items.get(item.id);
    if (!cur) {
      items.set(item.id, item);
      added++;
    } else if ((versionOf(cur) || 0) < version) {
      items.set(item.id, item);
      updated++;
    }
    const kept = items.get(item.id);
    if (kept && tomb <= (versionOf(kept) || 0)) delete deleted[item.id];
  }

  let removed = 0;
  for (const [id, tomb] of Object.entries(deleted)) {
    const cur = items.get(id);
    if (!cur) continue;
    if (tomb > (versionOf(cur) || 0)) {
      items.delete(id);
      removed++;
    } else {
      // A copy newer than the delete wins, so forget the delete.
      delete deleted[id];
    }
  }
  return { items: [...items.values()], deleted, added, updated, removed };
}

function applyParsed(parsed) {
  const before = state.tombstones;
  const fallback = parsed.savedAt;
  const quizzes = mergeInto(state.quizzes, parsed.quizzes, before.quizzes, parsed.deleted.quizzes, quizVersion, fallback);
  const categories = mergeInto(state.categories, parsed.categories, before.categories, parsed.deleted.categories, categoryVersion, fallback);
  const attempts = mergeInto(state.attempts, parsed.attempts, before.attempts, parsed.deleted.attempts, attemptVersion, 0);
  const orderedAttempts = attempts.items
    .sort((a, b) => attemptVersion(b) - attemptVersion(a))
    .slice(0, 500);

  const counts = {
    added: quizzes.added + categories.added + attempts.added,
    updated: quizzes.updated + categories.updated + attempts.updated,
    removed: quizzes.removed + categories.removed + attempts.removed,
  };
  const tombstones = {
    quizzes: quizzes.deleted,
    categories: categories.deleted,
    attempts: attempts.deleted,
  };
  const tombstoneChange = !sameDeleted(before, tombstones);
  counts.changed = counts.added + counts.updated + counts.removed > 0 || tombstoneChange;
  if (!counts.changed) return counts;

  state.quizzes = quizzes.items;
  state.categories = categories.items;
  state.attempts = orderedAttempts;
  state.tombstones = tombstones;
  writeJSON(QUIZZES_KEY, state.quizzes);
  writeJSON(CATEGORIES_KEY, state.categories);
  writeJSON(ATTEMPTS_KEY, state.attempts);
  writeJSON(TOMBSTONES_KEY, state.tombstones);
  // Let the current screen redraw with the merged data.
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('mocktest:synced'));
  return counts;
}

function mergeSummary(counts) {
  const parts = [];
  if (counts?.added) parts.push(`${counts.added} added`);
  if (counts?.updated) parts.push(`${counts.updated} updated`);
  if (counts?.removed) parts.push(`${counts.removed} removed`);
  return parts.length ? `Backup merged: ${parts.join(', ')}.` : 'Already up to date.';
}

// ---------- Reading and writing the chosen file ----------

async function ensurePermission(request) {
  if (!handle) return false;
  try {
    permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted' && request) {
      permission = await handle.requestPermission({ mode: 'readwrite' });
    }
  } catch {
    permission = 'denied';
  }
  updateStatusEl();
  return permission === 'granted';
}

async function readParsed() {
  const file = await handle.getFile();
  const text = (await file.text()).trim();
  return text ? parseBackup(text) : null;
}

async function writeBackup() {
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(backupData(), null, 2));
  await writable.close();
  lastSavedAt = Date.now();
}

function updateStatusEl() {
  const el = document.getElementById('sync-status');
  if (el) el.textContent = syncStatusText();
}

// Read the other device's latest copy, merge it, then write the union back.
async function pullThenPush({ request = false, notify = false } = {}) {
  if (!handle || syncing) return null;
  const allowed = await ensurePermission(request);
  if (!allowed) {
    if (notify) toast('File access was not granted.', true);
    return null;
  }
  syncing = true;
  try {
    lastError = '';
    let counts = null;
    const parsed = await readParsed();
    if (parsed) counts = applyParsed(parsed);
    await writeBackup();
    if (notify) toast(mergeSummary(counts));
    return counts;
  } catch (err) {
    lastError = err.message;
    if (notify) toast(`Sync failed: ${err.message}`, true);
    return null;
  } finally {
    syncing = false;
    updateStatusEl();
  }
}

// Pick up changes written by another device without writing back.
async function pullOnly() {
  if (!handle || syncing || permission !== 'granted') return;
  syncing = true;
  let changed = false;
  try {
    lastError = '';
    const parsed = await readParsed();
    if (parsed) changed = !!applyParsed(parsed).changed;
  } catch (err) {
    lastError = err.message;
  } finally {
    syncing = false;
    updateStatusEl();
  }
  if (changed) scheduleSync();
}

function scheduleSync() {
  if (!handle || permission !== 'granted' || syncing) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    pullThenPush().catch(() => {});
  }, AUTO_WRITE_DELAY);
}

// ---------- Public actions ----------

export function downloadBackup() {
  const blob = new Blob([JSON.stringify(backupData(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mocktest-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function restoreBackupFile(file) {
  if (!file) return null;
  try {
    const parsed = parseBackup(await file.text());
    const counts = applyParsed(parsed);
    toast(mergeSummary(counts));
    return counts;
  } catch (err) {
    toast(`Restore failed: ${err.message}`, true);
    return null;
  }
}

export async function chooseSyncFile() {
  if (!supported()) return toast('Choosing a sync file needs desktop Chrome or Edge.', true);
  try {
    const picked = await window.showSaveFilePicker({
      suggestedName: 'mocktest-backup.json',
      types: [{ description: 'MockTest backup', accept: { 'application/json': ['.json'] } }],
    });
    // Read before writing, so picking an existing backup merges its contents.
    let parsed = null;
    try {
      const existing = await picked.getFile();
      const text = (await existing.text()).trim();
      if (text) parsed = parseBackup(text);
    } catch (err) {
      // A brand-new file can report NotFoundError until the first write.
      if (err?.name !== 'NotFoundError') throw err;
    }
    handle = picked;
    permission = 'granted';
    lastError = '';
    lastSavedAt = null;
    await storeHandle(picked);
    let counts = null;
    if (parsed) counts = applyParsed(parsed);
    await pullThenPush();
    updateStatusEl();
    toast(parsed && counts?.changed ? `Sync file connected. ${mergeSummary(counts)}` : 'Sync file connected.');
  } catch (err) {
    if (err?.name === 'AbortError') return;
    toast(`Could not connect the sync file: ${err.message}`, true);
  }
}

export async function syncNow() {
  if (!handle) return chooseSyncFile();
  const counts = await pullThenPush({ request: true, notify: false });
  if (counts === null) return; // permission denied or error: status/toast already set
  toast(mergeSummary(counts));
}

// Read the file before the first render so the device opens with the latest data.
export async function initSync() {
  if (typeof window === 'undefined') return;
  window.addEventListener('mocktest:datachanged', scheduleSync);
  window.addEventListener('focus', pullOnly);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) pullOnly();
  });
  if (!supported()) return;
  try {
    handle = await loadHandle();
    if (!handle) return;
    permission = await handle.queryPermission({ mode: 'readwrite' });
    updateStatusEl();
    if (permission === 'granted') {
      const parsed = await readParsed();
      if (parsed) applyParsed(parsed);
      scheduleSync(); // and push anything this device has that the file lacks
    }
  } catch (err) {
    lastError = err.message;
    handle = null;
    permission = 'unknown';
    updateStatusEl();
  }
}