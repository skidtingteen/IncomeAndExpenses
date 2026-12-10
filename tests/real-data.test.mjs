// Invariant tests against a REAL backup file. The file is personal finance data and is
// never committed (see .gitignore): put it in private/backup.json or set REAL_BACKUP=path.
// No real figures are hard-coded here — only properties that must hold for any valid backup.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sanitizeData } from '../src/lib/validate.js';
import { summarize } from '../src/lib/finance.js';
import { serialize } from '../src/lib/storage.js';
import { csvCell } from '../src/lib/csv.js';
import { toDateObj } from '../src/lib/cycle.js';

const file = process.env.REAL_BACKUP || new URL('../private/backup.json', import.meta.url).pathname;
const has = fs.existsSync(file);
const sat = (x) => Math.round((x + Number.EPSILON) * 100);

test('real backup: passes STRICT validation and survives a save/load round trip', { skip: !has }, () => {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = sanitizeData(raw);
  assert.equal(res.fatal, null);
  assert.deepEqual(res.issues, []);
  assert.equal(res.data.transactions.length, raw.transactions.length);
  const again = sanitizeData(JSON.parse(serialize(res.data)));
  assert.deepEqual(again.data, res.data);
});

test('real backup: cycles partition the data and carry-in chains exactly', { skip: !has }, () => {
  const { data } = sanitizeData(JSON.parse(fs.readFileSync(file, 'utf8')));
  const { transactions, monthlyBudgets: budgets, cycleStartDay } = data;
  const ds = transactions.map((t) => toDateObj(t.date)).sort((a, b) => a - b);
  const first = ds[0], last = ds.at(-1);
  let y = first.getFullYear(), m = first.getMonth() - 1;           // start one cycle early
  if (m < 0) { m = 11; y -= 1; }
  const end = new Date(last.getFullYear(), last.getMonth() + 2, 1); // and end one cycle late
  const now = new Date(last.getFullYear(), last.getMonth(), last.getDate());

  let rows = 0, netS = 0, prev = null;
  while (new Date(y, m, 1) < end) {
    const s = summarize({ transactions, budgets, cycleStartDay, viewYear: y, viewMonth: m, now });
    rows += s.monthTx.length;
    netS += sat(s.totals.net);
    if (prev) assert.equal(sat(s.carryIn), sat(prev.cumulativeBalance), `carry-in mismatch entering ${s.mk}`);
    assert.equal(sat(s.cumulativeBalance), sat(s.carryIn) + sat(s.totals.net));
    assert.equal(s.dailyTrend.length, s.dim);
    assert.equal(sat(s.dailyTrend.reduce((n, d) => n + sat(d.amount), 0) / 100), sat(s.totals.expense), `daily trend != expense in ${s.mk}`);
    prev = s; if (++m > 11) { m = 0; y += 1; }
  }
  const overall = transactions.reduce((n, t) => n + (t.type === 'income' ? sat(t.amount) : -sat(t.amount)), 0);
  assert.equal(rows, transactions.length, 'every transaction belongs to exactly one cycle');
  assert.equal(netS, overall, 'sum of cycle nets == overall net');
  assert.equal(sat(prev.cumulativeBalance), overall, 'final running balance == overall net');
});

test('real backup: exact (satang) sums are 2-decimal clean; CSV cells are never formula-capable', { skip: !has }, () => {
  const { data } = sanitizeData(JSON.parse(fs.readFileSync(file, 'utf8')));
  for (const t of data.transactions) {
    assert.equal(sat(t.amount) / 100, t.amount);
    for (const v of [t.note, t.category, t.date]) assert.doesNotMatch(csvCell(v), /^"[=+\-@\t\r]/);
  }
});
