// App-level tests: the real production bundle (docs/app.js) running in jsdom with a FIXED clock.
// Run `npm run build` first (npm test does it for you).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8');
const JS = fs.readFileSync(path.join(root, 'docs', 'app.js'), 'utf8');
const KEY = 'expense-tracker-data-v1', SNAP = 'expense-tracker-snapshots-v1', CORRUPT = 'expense-tracker-corrupt-v1';
const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const tx = (id, date, type, amount, category = 'food', note = '') => ({ id, date, type, amount, category, note });
const store = (o) => JSON.stringify(o);

async function boot({ now = new Date(2026, 8, 9, 12), storage = {} } = {}) {
  const dom = new JSDOM(HTML, { runScripts: 'outside-only', url: 'https://example.com/app/', pretendToBeVisual: true });
  const w = dom.window;
  const Real = w.Date, FIXED = now.getTime();
  w.Date = class extends Real { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } };
  for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  const errors = [];
  w.addEventListener('error', (e) => errors.push(e.message));
  w.eval(JS);
  await tick();
  const doc = w.document;
  const api = {
    w, doc, errors, ls: w.localStorage,
    text: () => doc.getElementById('root').textContent,
    q: (sel) => doc.querySelector(sel),
    all: (sel) => [...doc.querySelectorAll(sel)],
    btn: (label) => [...doc.querySelectorAll('button')].find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label),
    async click(el) { assert.ok(el, 'element to click not found'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await tick(); },
    async type(el, value) {
      assert.ok(el, 'input not found');
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(el, value);
      el.dispatchEvent(new w.Event('input', { bubbles: true })); await tick();
    },
    async importFile(content, name = 'backup.json') {
      const input = doc.querySelector('[data-testid=import-input]');
      Object.defineProperty(input, 'files', { value: [new w.File([content], name, { type: 'application/json' })], configurable: true });
      input.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(150);
    },
    data: () => JSON.parse(w.localStorage.getItem(KEY)),
    snaps: () => JSON.parse(w.localStorage.getItem(SNAP) || '[]'),
    done: () => w.close(),
  };
  return api;
}

test('fresh install renders, anchors to calendar month, no errors', async () => {
  const a = await boot();
  assert.match(a.text(), /บัญชีรายรับ-รายจ่าย/);
  assert.equal(a.q('[data-testid=cycle-label]').textContent, 'กันยายน 2569');
  assert.match(a.text(), /ยังไม่มีรายการในเดือนนี้/);
  assert.equal(a.ls.getItem(KEY), null, 'nothing is written until the user changes something');
  assert.deepEqual(a.errors, []);
  a.done();
});

test('payday on the 10th: on Sep 9 the app opens on the Aug 10-Sep 9 cycle with correct numbers', async () => {
  const a = await boot({ storage: { [KEY]: store({
    cycleStartDay: 10, monthlyBudgets: { '2026-08': 12000 },
    transactions: [tx('1', '2026-08-12', 'income', 20000, 'salary'), tx('2', '2026-08-15', 'expense', 3000), tx('3', '2026-09-02', 'expense', 1500, 'transport')],
  }) } });
  assert.equal(a.q('[data-testid=cycle-label]').textContent, '10 ส.ค. – 9 ก.ย. 2569');
  for (const n of ['20,000', '4,500', '15,500']) assert.ok(a.text().includes(n), n);
  assert.equal(a.q('[data-testid=suggested-daily]').textContent, '฿7,500/วัน'); // 12000-4500 over the last day
  assert.equal(a.text().includes('ยังไม่มีรายการในเดือนนี้'), false);
  a.done();
});

test('corrupt storage: original kept byte-for-byte, copy quarantined, banner shown, no overwrite on load', async () => {
  const BAD = '{"transactions":[{"id":"1","date":"2026-08-12",';
  const a = await boot({ storage: { [KEY]: BAD } });
  assert.equal(a.ls.getItem(KEY), BAD);
  assert.equal(JSON.parse(a.ls.getItem(CORRUPT))[0].raw, BAD);
  assert.match(a.text(), /อ่านไม่ได้/);
  assert.ok(a.btn('ดาวน์โหลดข้อมูลดิบ'));
  // only when the user actually adds something does the main key change, and the copy survives
  await a.click(a.btn('เพิ่มรายการ'));
  await a.type(a.q('[data-testid=amount-input]'), '50');
  await a.click(a.q('[data-testid=cat-btn]'));
  await a.click(a.q('[data-testid=save-tx]'));
  assert.equal(a.data().transactions.length, 1);
  assert.equal(JSON.parse(a.ls.getItem(CORRUPT))[0].raw, BAD);
  a.done();
});

test('add form: needs amount + category + valid date; saves exact 2-decimal amount', async () => {
  const a = await boot();
  await a.click(a.btn('เพิ่มรายการ'));
  const save = () => a.q('[data-testid=save-tx]');
  assert.equal(save().disabled, true);
  await a.type(a.q('[data-testid=amount-input]'), '125.5');
  assert.equal(save().disabled, true, 'category is not preselected any more');
  assert.match(a.text(), /กรุณาเลือกหมวดหมู่/);
  await a.click(a.q('[data-testid=cat-btn]'));
  assert.equal(save().disabled, false);
  await a.type(a.q('[data-testid=date-input]'), '');
  assert.equal(save().disabled, true, 'empty date must block saving');
  assert.match(a.text(), /กรุณาเลือกวันที่/);
  await a.type(a.q('[data-testid=date-input]'), '2026-09-08');
  await a.click(save());
  const t = a.data().transactions;
  assert.equal(t.length, 1);
  assert.deepEqual([t[0].amount, t[0].category, t[0].date, t[0].type], [125.5, 'food', '2026-09-08', 'expense']);
  a.done();
});

test('quick-fill: tapping a past note fills category + amount', async () => {
  const a = await boot({ storage: { [KEY]: store({ transactions: [
    tx('1', '2026-09-01', 'expense', 140, 'other_expense', 'ซักผ้า'), tx('2', '2026-09-05', 'expense', 35, 'food', '7'), tx('3', '2026-09-06', 'expense', 40, 'food', '7'),
  ] }) } });
  await a.click(a.btn('เพิ่มรายการ'));
  const chips = a.all('[data-testid=suggestion]');
  assert.equal(chips.length, 2);
  assert.match(chips[0].textContent, /^.*7 · ฿40$/);            // most used first, latest amount
  await a.click(chips.find((c) => c.textContent.includes('ซักผ้า')));
  assert.equal(a.q('[data-testid=amount-input]').value, '140');
  assert.equal(a.q('[data-testid=note-input]').value, 'ซักผ้า');
  assert.equal(a.q('[data-testid=save-tx]').disabled, false);
  await a.click(a.q('[data-testid=save-tx]'));
  const added = a.data().transactions.at(-1);
  assert.deepEqual([added.note, added.category, added.amount], ['ซักผ้า', 'other_expense', 140]);
  a.done();
});

test('import: malformed file is rejected whole, data and snapshots untouched', async () => {
  const seeded = store({ transactions: [tx('1', '2026-09-01', 'expense', 10), tx('2', '2026-09-02', 'expense', 20)] });
  const a = await boot({ storage: { [KEY]: seeded } });
  await a.importFile(JSON.stringify({ transactions: [{ id: '1', type: 'unknown', amount: 'invalid', date: 'not-a-date' }] }));
  assert.match(a.q('[data-testid=toast]').textContent, /ไม่ได้นำเข้า/);
  assert.equal(a.q('[data-testid=confirm-import]'), null);
  assert.equal(a.ls.getItem(KEY), seeded);
  assert.equal(a.ls.getItem(SNAP), null);
  await a.importFile('not json at all');
  assert.match(a.q('[data-testid=toast]').textContent, /ไม่ใช่ JSON/);
  assert.equal(a.ls.getItem(KEY), seeded);
  a.done();
});

test('import + restore: confirm step, snapshot of old data, one-tap restore', async () => {
  const a = await boot({ storage: { [KEY]: store({ transactions: [tx('1', '2026-09-01', 'expense', 10), tx('2', '2026-09-02', 'expense', 20)] }) } });
  await a.importFile(JSON.stringify({ transactions: [tx('x', '2026-09-03', 'income', 999, 'salary')], cycleStartDay: 10 }));
  assert.match(a.text(), /แทนที่ข้อมูลปัจจุบัน/);
  assert.equal(a.data().transactions.length, 2, 'nothing changes before the user confirms');
  await a.click(a.q('[data-testid=confirm-import]'));
  assert.deepEqual(a.data().transactions.map((t) => t.id), ['x']);
  assert.equal(a.data().cycleStartDay, 10);
  assert.deepEqual(a.snaps().map((s) => [s.reason, s.count]), [['import', 2]]);
  // restore the pre-import data from the menu
  await a.click(a.btn('จัดการข้อมูล'));
  await a.click(a.btn('กู้คืนจากสำเนาอัตโนมัติ'));
  await a.click(a.all('[data-testid=restore-btn]')[0]);
  assert.deepEqual(a.data().transactions.map((t) => t.id), ['1', '2']);
  assert.ok(a.snaps().some((s) => s.reason === 'restore' && s.count === 1), 'the data being replaced is snapshotted too');
  a.done();
});

test('auto snapshot: previous state saved once per day before the first change', async () => {
  const a = await boot({ storage: { [KEY]: store({ transactions: [tx('1', '2026-09-01', 'expense', 10)] }) } });
  const add = async (amt) => {
    await a.click(a.btn('เพิ่มรายการ'));
    await a.type(a.q('[data-testid=amount-input]'), amt);
    await a.click(a.q('[data-testid=cat-btn]'));
    await a.click(a.q('[data-testid=save-tx]'));
  };
  await add('5'); await add('6');
  const auto = a.snaps().filter((s) => s.reason === 'auto');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].count, 1);                      // the state BEFORE today's first change
  a.done();
});

test('refund: nets against expenses, shown in the card caption', async () => {
  const a = await boot({ storage: { [KEY]: store({ transactions: [tx('1', '2026-09-01', 'expense', 643, 'food', 'เซเว่น')] }) } });
  await a.click(a.btn('เพิ่มรายการ'));
  await a.click(a.btn('เงินคืน'));
  await a.type(a.q('[data-testid=amount-input]'), '172.4');
  await a.click(a.q('[data-testid=cat-btn]'));
  await a.click(a.q('[data-testid=save-tx]'));
  assert.equal(a.data().transactions.at(-1).type, 'refund');
  assert.ok(a.text().includes('470.6'), 'expense card = 643 - 172.40');
  assert.ok(a.text().includes('หักเงินคืน ฿172.4'));
  a.done();
});

test('custom categories: add, persist, usable in the form', async () => {
  const a = await boot();
  await a.click(a.btn('ตั้งค่า'));
  await a.click(a.btn('จัดการหมวดหมู่'));
  await a.click(a.btn('+ เพิ่มหมวดรายจ่าย'));
  // the new expense row is the one with an empty name (income rows render after the expense rows)
  const names = a.all('input[aria-label="ชื่อหมวดหมู่"]');
  await a.type(names.find((i) => i.value === ''), 'ซักผ้า');
  await a.click(a.btn('บันทึกหมวดหมู่'));
  const saved = a.data().categories;
  assert.ok(saved.some((c) => c.label === 'ซักผ้า' && c.id.startsWith('c-') && c.type === 'expense'));
  assert.equal(saved.length, 14);
  await a.click(a.btn('เพิ่มรายการ'));
  assert.ok(a.all('[data-testid=cat-btn]').some((b) => b.textContent.includes('ซักผ้า')));
  a.done();
});

test('CSV export neutralises formulas', async () => {
  const a = await boot({ storage: { [KEY]: store({ transactions: [tx('1', '2026-09-01', 'expense', 10, 'food', '=HYPERLINK("http://x")')] }) } });
  let blob = null;
  a.w.URL.createObjectURL = (b) => { blob = b; return 'blob:test'; };
  a.w.URL.revokeObjectURL = () => {};
  a.w.HTMLAnchorElement.prototype.click = function () {};
  await a.click(a.btn('จัดการข้อมูล'));
  await a.click(a.btn('ส่งออก CSV'));
  assert.ok(blob, 'a CSV blob was produced');
  const csv = await new Promise((res) => { const r = new a.w.FileReader(); r.onload = () => res(r.result); r.readAsText(blob); });
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")"`), csv);
  assert.doesNotMatch(csv, /,"=HYPERLINK/);
  a.done();
});
