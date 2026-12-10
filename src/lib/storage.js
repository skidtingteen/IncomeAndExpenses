import { sanitizeData } from './validate.js';

export const KEYS = {
  DATA: 'expense-tracker-data-v1',
  SNAP: 'expense-tracker-snapshots-v1',
  CORRUPT: 'expense-tracker-corrupt-v1',
  META: 'expense-tracker-meta-v1',
};
export const MAX_SNAPSHOTS = 5;
export const SNAPSHOT_CHAR_BUDGET = 1_500_000; // keep copies from eating the ~5 MB origin quota
export const MAX_CORRUPT_COPIES = 2;
const DAY_MS = 86400000;

const defaultStore = () => globalThis.localStorage;
export const EMPTY_STATE = Object.freeze({ transactions: [], monthlyBudgets: {}, cycleStartDay: 1 });

// Key order here is the on-disk format (unchanged from earlier versions).
export function serialize(s) {
  const o = { transactions: s.transactions, monthlyBudgets: s.monthlyBudgets, cycleStartDay: s.cycleStartDay };
  if (Array.isArray(s.categories)) o.categories = s.categories; // only once the user customised them
  return JSON.stringify(o);
}

function readJSON(key, store) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function writeJSON(key, value, store) {
  try { store.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

/* ---------- corrupt-data quarantine ---------- */
export function readCorruptCopies(store = defaultStore()) {
  const list = readJSON(KEYS.CORRUPT, store);
  return Array.isArray(list) ? list : [];
}
function keepCorruptCopy(raw, reason, store) {
  const list = readCorruptCopies(store);
  if (list.length && list[list.length - 1].raw === raw) return true; // already kept (same bad value re-read)
  list.push({ ts: Date.now(), reason, raw });
  while (list.length > MAX_CORRUPT_COPIES) list.shift();
  return writeJSON(KEYS.CORRUPT, list, store);
}

/* ---------- load ---------- */
// status: 'empty' | 'ok' | 'recovered' | 'unreadable' | 'unavailable'
// Never writes to KEYS.DATA — the original value stays untouched until the user changes something.
export function loadState(store = defaultStore()) {
  let raw;
  try { raw = store.getItem(KEYS.DATA); } catch { return { status: 'unavailable', state: { ...EMPTY_STATE }, issues: [] }; }
  if (raw == null) return { status: 'empty', state: { ...EMPTY_STATE }, issues: [] };

  let parsed;
  try { parsed = JSON.parse(raw); } catch {
    keepCorruptCopy(raw, 'JSON อ่านไม่ได้', store);
    return { status: 'unreadable', state: { ...EMPTY_STATE }, issues: [] };
  }
  const res = sanitizeData(parsed);
  if (res.fatal) {
    keepCorruptCopy(raw, res.fatal, store);
    return { status: 'unreadable', state: { ...EMPTY_STATE }, issues: [{ where: 'ไฟล์', reason: res.fatal }] };
  }
  if (res.issues.length) {
    keepCorruptCopy(raw, `ข้าม ${res.issues.length} รายการที่ผิดปกติ`, store);
    return { status: 'recovered', state: res.data, issues: res.issues };
  }
  return { status: 'ok', state: res.data, issues: [] };
}

/* ---------- snapshots ---------- */
export function readSnapshots(store = defaultStore()) {
  const list = readJSON(KEYS.SNAP, store);
  return Array.isArray(list) ? list : [];
}
function pruneSnapshots(list) {
  const total = () => list.reduce((n, s) => n + s.json.length, 0);
  const dropOne = () => {
    const i = list.findIndex((s) => s.reason === 'auto');
    list.splice(i === -1 ? 0 : i, 1); // oldest auto first, else oldest overall
  };
  while (list.length > MAX_SNAPSHOTS) dropOne();
  while (list.length > 0 && total() > SNAPSHOT_CHAR_BUDGET) dropOne();
  return list;
}
// Returns true only if the snapshot is really persisted.
export function addSnapshot(json, reason, store = defaultStore(), now = Date.now()) {
  let count = 0;
  try { count = JSON.parse(json).transactions.length; } catch { return false; }
  const list = readSnapshots(store);
  if (list.some((x) => x.json === json)) return true; // this exact data is already protected
  list.push({ ts: now, reason, count, json });
  pruneSnapshots(list);
  if (!list.some((s) => s.ts === now && s.json === json)) return false; // too big for the budget
  return writeJSON(KEYS.SNAP, list, store);
}
// Snapshot the state as it was BEFORE today's first change (max one 'auto' per 24h).
export function maybeAutoSnapshot(prevJson, store = defaultStore(), now = Date.now()) {
  let count = 0;
  try { count = JSON.parse(prevJson).transactions.length; } catch { return false; }
  if (count === 0) return false;
  const all = readSnapshots(store);
  if (all.some((s) => s.json === prevJson)) return false;     // an import/restore snapshot already holds it
  const last = all.filter((s) => s.reason === 'auto').pop();
  if (last && now - last.ts < DAY_MS) return false;
  return addSnapshot(prevJson, 'auto', store, now);
}

/* ---------- save ---------- */
export function writeState(json, store = defaultStore()) {
  try { store.setItem(KEYS.DATA, json); return { ok: true }; } catch (e1) {
    // Quota: sacrifice the convenience copies, never the user's real data.
    try { store.removeItem(KEYS.SNAP); store.setItem(KEYS.DATA, json); return { ok: true, droppedSnapshots: true }; }
    catch (e2) { return { ok: false, error: e2 }; }
  }
}

/* ---------- meta (export reminder) ---------- */
export function readMeta(store = defaultStore()) {
  const m = readJSON(KEYS.META, store);
  return m && typeof m === 'object' ? m : {};
}
export function writeMeta(patch, store = defaultStore()) {
  const next = { ...readMeta(store), ...patch };
  writeJSON(KEYS.META, next, store);
  return next;
}
export const REMIND_AFTER_DAYS = 30;
export const SNOOZE_DAYS = 7;
export function exportReminderDue(meta, hasData, now = Date.now()) {
  if (!hasData) return false;
  if (meta.snoozeUntil && now < meta.snoozeUntil) return false;
  const ref = meta.lastExportAt || meta.firstSeenAt;
  if (!ref) return false;
  return now - ref > REMIND_AFTER_DAYS * DAY_MS;
}

/* ---------- durability ---------- */
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch { /* unsupported */ }
  return false;
}
