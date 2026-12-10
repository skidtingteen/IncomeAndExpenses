import test from 'node:test';
import assert from 'node:assert/strict';
import { toSatang, parseAmountInput } from '../src/lib/money.js';
import { isValidISODate, cycleAnchorForToday, cycleRange } from '../src/lib/cycle.js';
import { csvCell, buildCsv } from '../src/lib/csv.js';
import { sanitizeData, validateTransaction } from '../src/lib/validate.js';
import { summarize } from '../src/lib/finance.js';

const tx = (id, date, type, amount, category = 'food', note = '') => ({ id, date, type, amount, category, note });
const D = (y, m, d) => new Date(y, m - 1, d);

test('money: satang rounding and input parsing', () => {
  assert.equal(toSatang(0.1) + toSatang(0.2), toSatang(0.3));
  assert.equal(toSatang(1.005), 101);
  assert.equal(parseAmountInput('125.50'), 125.5);
  for (const bad of ['', '  ', '0', '-5', 'abc', 'Infinity', '1e12']) assert.equal(parseAmountInput(bad), null, bad);
});

test('dates: strict validation', () => {
  assert.equal(isValidISODate('2026-02-28'), true);
  assert.equal(isValidISODate('2028-02-29'), true);   // leap year
  assert.equal(isValidISODate('2026-02-29'), false);
  for (const bad of ['', 'not-a-date', '2026-13-01', '2026-02-30', '26-01-01', null, 20260101]) assert.equal(isValidISODate(bad), false, String(bad));
});

test('cycle anchor: before/after payday and year boundary', () => {
  assert.deepEqual(cycleAnchorForToday(10, D(2026, 9, 9)), { y: 2026, m: 7 });   // Sep 9 -> Aug cycle
  assert.deepEqual(cycleAnchorForToday(10, D(2026, 9, 10)), { y: 2026, m: 8 });  // Sep 10 -> Sep cycle
  assert.deepEqual(cycleAnchorForToday(10, D(2027, 1, 5)), { y: 2026, m: 11 });  // Jan 5 -> Dec cycle of prior year
  assert.deepEqual(cycleAnchorForToday(1, D(2026, 9, 9)), { y: 2026, m: 8 });
});

test('cycle range lengths: Feb non-leap / leap, start day 28', () => {
  assert.equal(cycleRange(2026, 1, 28).dim, 28);
  assert.equal(cycleRange(2028, 1, 28).dim, 29);
  assert.equal(cycleRange(2026, 11, 10).dim, 31);
  assert.equal(cycleRange(2026, 11, 10).endExclusive.getFullYear(), 2027);
});

test('csv: formula injection is neutralised, quotes escaped', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  for (const s of ['+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '  =1']) assert.ok(csvCell(s).startsWith(`"'`), JSON.stringify(s));
  assert.equal(csvCell('ข้าวเที่ยง'), '"ข้าวเที่ยง"');
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell(1500), '"1500"');
  assert.ok(buildCsv([['x']], ['h']).startsWith('\uFEFF'));
});

test('validate: rejects malformed rows, dedupes ids, normalises', () => {
  const bad = [
    null, 5, {}, tx('', '2026-01-01', 'income', 1), tx('1', '2026-01-01', 'unknown', 1),
    tx('1', 'not-a-date', 'income', 1), tx('1', '2026-01-01', 'income', 'invalid'),
    tx('1', '2026-01-01', 'income', -5), tx('1', '2026-01-01', 'income', Infinity),
    tx('1', '2026-01-01', 'income', NaN), tx('1', '2026-01-01', 'income', 0),
    tx('1', '', 'income', 5), tx('1', '2026-01-01', 'income', 5, ''), tx('1', '2026-01-01', 'income', 5, 'x', 'n'.repeat(1001)),
  ];
  for (const b of bad) assert.equal(validateTransaction(b).ok, false, JSON.stringify(b));

  const res = sanitizeData({ transactions: [tx('a', '2026-01-01', 'income', 10.005), tx('a', '2026-01-02', 'expense', 3)] });
  assert.equal(res.data.transactions.length, 1);
  assert.equal(res.data.transactions[0].amount, 10.01);
  assert.equal(res.issues.length, 1);
  assert.match(res.issues[0].reason, /ซ้ำ/);
});

test('validate: fatal structures, budgets, cycleStartDay', () => {
  for (const f of [null, [], 'x', 5, {}, { transactions: {} }]) assert.ok(sanitizeData(f).fatal, JSON.stringify(f));
  const ok = sanitizeData({ transactions: [], monthlyBudgets: { '2026-08': 9000 }, cycleStartDay: 10 });
  assert.equal(ok.fatal, null); assert.equal(ok.issues.length, 0); assert.equal(ok.data.cycleStartDay, 10);
  assert.equal(sanitizeData({ transactions: [] }).data.cycleStartDay, 1); // old files: field absent
  // JSON.parse (not an object literal) is what really creates an own "__proto__" key
  const evil = JSON.parse('{"2026-13":1,"__proto__":2,"2026-08":-1,"2026-09":"x"}');
  const bad = sanitizeData({ transactions: [], monthlyBudgets: evil, cycleStartDay: 31 });
  assert.equal(bad.issues.length, 5);
  assert.deepEqual(bad.data.monthlyBudgets, {});
  assert.equal(bad.data.cycleStartDay, 1);
});

test('finance: payday on the 10th, carry-in chains across cycles incl. deficit', () => {
  const transactions = [
    tx('1', '2026-06-15', 'income', 10000), tx('2', '2026-06-20', 'expense', 8000),   // Jun cycle +2000
    tx('3', '2026-07-15', 'income', 10000), tx('4', '2026-07-25', 'expense', 11500),  // Jul cycle -1500
    tx('5', '2026-08-12', 'income', 10000), tx('6', '2026-08-28', 'expense', 9000),   // Aug cycle +1000
  ];
  const base = { transactions, budgets: {}, cycleStartDay: 10, now: D(2026, 9, 5) };
  const jun = summarize({ ...base, viewYear: 2026, viewMonth: 5 });
  const jul = summarize({ ...base, viewYear: 2026, viewMonth: 6 });
  const aug = summarize({ ...base, viewYear: 2026, viewMonth: 7 });
  assert.deepEqual([jun.carryIn, jun.cumulativeBalance], [0, 2000]);
  assert.deepEqual([jul.carryIn, jul.cumulativeBalance], [2000, 500]);
  assert.deepEqual([aug.carryIn, aug.cumulativeBalance], [500, 1500]);
  assert.equal(aug.isCurrentMonth, true);       // Sep 5 is inside Aug 10 - Sep 9
  assert.equal(aug.daysElapsed, 27);            // Aug 10 .. Sep 5
  assert.equal(aug.remainingDays, 5);           // Sep 5..Sep 9 inclusive
});

test('finance: boundary days belong to exactly one cycle', () => {
  const transactions = [tx('a', '2026-08-09', 'expense', 1), tx('b', '2026-08-10', 'expense', 2), tx('c', '2026-09-09', 'expense', 4), tx('d', '2026-09-10', 'expense', 8)];
  const aug = summarize({ transactions, budgets: {}, cycleStartDay: 10, viewYear: 2026, viewMonth: 7, now: D(2026, 9, 1) });
  assert.equal(aug.totals.expense, 6);          // b + c only
  assert.equal(aug.carryIn, -1);                // a belongs to the previous cycle
  assert.equal(aug.dailyTrend[0].amount, 2);    // Aug 10 = cycle day 1
  assert.equal(aug.dailyTrend[30].amount, 4);   // Sep 9 = cycle day 31
});

test('finance: no float drift, budget math with carry-in, deficit and negative effective budget', () => {
  const t = [tx('1', '2026-08-11', 'expense', 0.1), tx('2', '2026-08-11', 'expense', 0.2)];
  const s = summarize({ transactions: t, budgets: {}, cycleStartDay: 10, viewYear: 2026, viewMonth: 7, now: D(2026, 8, 20) });
  assert.equal(s.totals.expense, 0.3);

  const mk = (txs, budget) => summarize({ transactions: txs, budgets: { '2026-08': budget }, cycleStartDay: 10, viewYear: 2026, viewMonth: 7, now: D(2026, 8, 20) });
  const surplus = mk([tx('i', '2026-07-12', 'income', 2000), tx('e', '2026-08-12', 'expense', 3000)], 8000);
  assert.equal(surplus.effectiveBudget, 10000);
  assert.equal(surplus.remainingBudget, 7000);
  assert.equal(surplus.remainingDays, 21);      // Aug 20 .. Sep 9 inclusive (12 + 9)
  const underwater = mk([tx('e', '2026-07-12', 'expense', 9000)], 8000);
  assert.equal(underwater.effectiveBudget, -1000);
  assert.equal(underwater.remainingBudget, -1000);
  assert.ok(underwater.suggestedDaily < 0);
});

test('finance: future and past cycles', () => {
  const base = { transactions: [], budgets: { '2026-10': 5000 }, cycleStartDay: 10, now: D(2026, 9, 5) };
  const fut = summarize({ ...base, viewYear: 2026, viewMonth: 9 });
  assert.equal(fut.isFutureMonth, true); assert.equal(fut.daysElapsed, 0); assert.equal(fut.remainingDays, 31);
  const past = summarize({ ...base, viewYear: 2026, viewMonth: 5 });
  assert.equal(past.daysElapsed, past.dim); assert.equal(past.remainingDays, 0); assert.equal(past.suggestedDaily, null);
});

import { validateCategory } from '../src/lib/validate.js';
import { buildNoteIndex, suggest } from '../src/lib/suggest.js';
import { DEFAULT_CATEGORIES } from '../src/lib/categories.js';
import { serialize } from '../src/lib/storage.js';

test('refund: reduces expense, counts as cash in, keeps balance exact', () => {
  const t = [
    tx('1', '2026-09-29', 'expense', 643, 'food', 'เซเว่น'),
    { id: '2', date: '2026-11-06', type: 'refund', amount: 172.4, category: 'food', note: 'โอนคืน' },
    tx('0', '2026-10-01', 'expense', 100, 'food'),
  ];
  const nov = summarize({ transactions: t, budgets: { '2026-11': 1000 }, cycleStartDay: 10, viewYear: 2026, viewMonth: 9, now: D(2026, 11, 20) });
  // Oct 10 - Nov 9 cycle: refund of 172.40 arrives, nothing else spent in-cycle
  assert.equal(nov.totals.refund, 172.4);
  assert.equal(nov.totals.expense, -172.4);                 // net of refunds
  assert.equal(nov.totals.income, 0);
  assert.equal(nov.cumulativeBalance, -743 + 172.4);        // 643+100 spent before, refund back in
  assert.equal(nov.categoryTotals.food, -172.4);
  // later cycle: refund counts as cash in via carry-in
  const dec = summarize({ transactions: t, budgets: {}, cycleStartDay: 10, viewYear: 2026, viewMonth: 10, now: D(2026, 12, 7) });
  assert.equal(dec.carryIn, -743 + 172.4);
  assert.equal(sanitizeData({ transactions: t }).issues.length, 0); // refund is a valid type
});

test('categories: validation, defaults are valid, serialize only when customised', () => {
  for (const c of DEFAULT_CATEGORIES) assert.equal(validateCategory(c).ok, true, c.id);
  const good = { id: 'c-abc', type: 'expense', label: ' ซักผ้า ', icon: '🧺', color: '#3D7EA6' };
  assert.equal(validateCategory(good).value.label, 'ซักผ้า');
  for (const bad of [null, { ...good, id: '' }, { ...good, type: 'x' }, { ...good, label: '  ' }, { ...good, label: 'x'.repeat(31) }, { ...good, icon: '' }, { ...good, color: 'red' }, { ...good, color: '#12345' }]) {
    assert.equal(validateCategory(bad).ok, false, JSON.stringify(bad));
  }
  const r = sanitizeData({ transactions: [], categories: [good, { ...good }, { ...good, id: 'c-bad', color: 'nope' }] });
  assert.equal(r.data.categories.length, 1);
  assert.equal(r.issues.length, 2);
  assert.equal(sanitizeData({ transactions: [] }).data.categories, null);
  assert.equal('categories' in JSON.parse(serialize({ transactions: [], monthlyBudgets: {}, cycleStartDay: 1, categories: null })), false);
  assert.equal(JSON.parse(serialize({ transactions: [], monthlyBudgets: {}, cycleStartDay: 1, categories: [good] })).categories.length, 1);
});

test('suggest: most recent category/amount per note, frequency ranking, query filter', () => {
  const t = [
    tx('1', '2026-09-13', 'expense', 140, 'other_expense', 'ซักผ้า'), tx('2', '2026-10-17', 'expense', 140, 'food', 'ซักผ้า'),
    tx('3', '2026-11-28', 'expense', 120, 'laundry', 'ซักผ้า '),
    tx('4', '2026-10-01', 'expense', 35, 'food', '7'), tx('5', '2026-10-02', 'expense', 40, 'food', '7'),
    tx('6', '2026-10-03', 'expense', 50, 'food', '7'), tx('7', '2026-10-03', 'expense', 25, 'food', ''),
    { id: '8', date: '2026-11-06', type: 'income', amount: 172.4, category: 'other_income', note: '7' },
  ];
  const idx = buildNoteIndex(t);
  assert.equal(idx.some((g) => g.note === ''), false);                  // empty notes never suggested
  const top = suggest(idx, '', 6);
  assert.equal(top[0].note, 'ซักผ้า');                                   // 3 uses beats 3 uses of '7'? tie -> more recent
  const wash = top.find((g) => g.note === 'ซักผ้า');
  assert.deepEqual([wash.category, wash.amount, wash.count], ['laundry', 120, 3]); // latest wins, trimmed note merged
  assert.equal(suggest(idx, '7').length, 2);                             // expense '7' and income '7' are separate
  assert.equal(suggest(idx, 'ซัก')[0].note, 'ซักผ้า');
  assert.deepEqual(suggest(idx, 'zzz'), []);
  assert.equal(suggest(idx, '', 1).length, 1);
});
