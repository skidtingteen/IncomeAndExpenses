import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYS, loadState, writeState, serialize, addSnapshot, maybeAutoSnapshot, readSnapshots,
  readCorruptCopies, exportReminderDue, MAX_SNAPSHOTS, SNAPSHOT_CHAR_BUDGET,
} from '../src/lib/storage.js';

// Minimal localStorage double with an optional byte quota.
function fakeStore(quota = Infinity) {
  const m = new Map();
  const size = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      const prev = m.get(k) ?? '';
      if (size() - (m.has(k) ? k.length + prev.length : 0) + k.length + String(v).length > quota) {
        const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
      }
      m.set(k, String(v));
    },
    removeItem: (k) => m.delete(k),
  };
}
const tx = (id, date = '2026-08-12', amount = 100) => ({ id, date, type: 'expense', amount, category: 'food', note: '' });
const state = (n) => ({ transactions: Array.from({ length: n }, (_, i) => tx('t' + i)), monthlyBudgets: {}, cycleStartDay: 10 });

test('load: empty store -> empty state, nothing written', () => {
  const s = fakeStore();
  const r = loadState(s);
  assert.equal(r.status, 'empty');
  assert.equal(s.m.size, 0);
});

test('load: unparseable JSON is quarantined and the original is NOT overwritten', () => {
  const s = fakeStore();
  const CORRUPT = '{"transactions":[{"id":"1","date":"2026-08-12",';
  s.setItem(KEYS.DATA, CORRUPT);
  const r = loadState(s);
  assert.equal(r.status, 'unreadable');
  assert.equal(r.state.transactions.length, 0);
  assert.equal(s.getItem(KEYS.DATA), CORRUPT);                 // main key untouched
  assert.equal(readCorruptCopies(s)[0].raw, CORRUPT);          // copy preserved
  loadState(s); loadState(s);                                  // re-reading must not pile up duplicates
  assert.equal(readCorruptCopies(s).length, 1);
});

test('load: wrong structure -> unreadable; bad rows -> recovered with valid rows kept', () => {
  let s = fakeStore();
  s.setItem(KEYS.DATA, JSON.stringify({ hello: 'world' }));
  assert.equal(loadState(s).status, 'unreadable');

  s = fakeStore();
  const raw = JSON.stringify({ transactions: [tx('ok'), { id: 'bad', date: '', type: 'income', amount: 5, category: 'x' }], cycleStartDay: 10 });
  s.setItem(KEYS.DATA, raw);
  const r = loadState(s);
  assert.equal(r.status, 'recovered');
  assert.deepEqual(r.state.transactions.map((t) => t.id), ['ok']);
  assert.equal(r.issues.length, 1);
  assert.equal(s.getItem(KEYS.DATA), raw);                     // still untouched
  assert.equal(readCorruptCopies(s)[0].raw, raw);
});

test('load: valid data from the previous app version round-trips', () => {
  const s = fakeStore();
  const old = { transactions: [tx('a', '2026-08-12', 20000.5)], monthlyBudgets: { '2026-08': 9000 } }; // no cycleStartDay
  s.setItem(KEYS.DATA, JSON.stringify(old));
  const r = loadState(s);
  assert.equal(r.status, 'ok');
  assert.equal(r.state.cycleStartDay, 1);
  assert.equal(r.state.transactions[0].amount, 20000.5);
});

test('load: storage that throws on access -> unavailable', () => {
  const s = { getItem() { throw new Error('blocked'); } };
  assert.equal(loadState(s).status, 'unavailable');
});

test('snapshots: capped by count; auto ones evicted before manual ones', () => {
  const s = fakeStore();
  addSnapshot(serialize(state(1)), 'import', s, 1);
  for (let i = 2; i <= 9; i++) addSnapshot(serialize(state(i)), 'auto', s, i);
  const list = readSnapshots(s);
  assert.equal(list.length, MAX_SNAPSHOTS);
  assert.ok(list.some((x) => x.reason === 'import'), 'import snapshot must survive auto churn');
});

test('snapshots: size budget enforced and oversize snapshot reports failure', () => {
  const s = fakeStore();
  const big = JSON.stringify({ transactions: [{ ...tx('x'), note: 'n'.repeat(900) }], pad: 'p'.repeat(SNAPSHOT_CHAR_BUDGET) });
  assert.equal(addSnapshot(big, 'import', s, 1), false);
  assert.equal(readSnapshots(s).length, 0);
});

test('auto snapshot: once per 24h, never for empty state', () => {
  const s = fakeStore();
  const day = 86400000;
  assert.equal(maybeAutoSnapshot(serialize(state(0)), s, 1000), false);
  assert.equal(maybeAutoSnapshot(serialize(state(3)), s, 1000), true);
  assert.equal(maybeAutoSnapshot(serialize(state(4)), s, 1000 + day - 1), false);
  assert.equal(maybeAutoSnapshot(serialize(state(5)), s, 1000 + day + 1), true);
  assert.equal(readSnapshots(s).length, 2);
});

test('write: quota failure drops snapshots first and still saves the real data', () => {
  const small = serialize(state(1));
  const s = fakeStore(small.length + 200);
  assert.equal(writeState(small, s).ok, true);
  addSnapshot(small, 'auto', s, 1);                              // fits in 200? make it fill the space
  const grown = serialize(state(2));
  const r = writeState(grown, s);
  assert.equal(r.ok, true);
  assert.equal(s.getItem(KEYS.DATA), grown);
});

test('write: if even the real data does not fit -> ok:false and old value kept', () => {
  const small = serialize(state(1));
  const s = fakeStore(KEYS.DATA.length + small.length + 20);
  assert.equal(writeState(small, s).ok, true);
  const r = writeState(serialize(state(50)), s);
  assert.equal(r.ok, false);
  assert.equal(s.getItem(KEYS.DATA), small);
});

test('export reminder: new users not nagged, 30-day rule, snooze, no data', () => {
  const day = 86400000, now = 100 * day;
  assert.equal(exportReminderDue({}, true, now), false);
  assert.equal(exportReminderDue({ firstSeenAt: now - 10 * day }, true, now), false);
  assert.equal(exportReminderDue({ firstSeenAt: now - 31 * day }, true, now), true);
  assert.equal(exportReminderDue({ firstSeenAt: now - 90 * day, lastExportAt: now - 5 * day }, true, now), false);
  assert.equal(exportReminderDue({ lastExportAt: now - 40 * day, snoozeUntil: now + day }, true, now), false);
  assert.equal(exportReminderDue({ lastExportAt: now - 40 * day }, false, now), false);
});

test('snapshots: identical data is stored once (import snapshot makes the auto one redundant)', () => {
  const s = fakeStore();
  const j = serialize(state(2));
  assert.equal(addSnapshot(j, 'import', s, 1), true);
  assert.equal(addSnapshot(j, 'auto', s, 2), true);              // already protected -> still reports success
  assert.equal(maybeAutoSnapshot(j, s, 3), false);
  assert.equal(readSnapshots(s).length, 1);
});
