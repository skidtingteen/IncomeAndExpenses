import { isValidISODate } from './cycle.js';
import { MAX_AMOUNT, toSatang } from './money.js';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 50000;
const BUDGET_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

const HEX = /^#[0-9a-fA-F]{6}$/;
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function validateTransaction(t) {
  if (!isPlainObject(t)) return { ok: false, reason: 'ไม่ใช่ข้อมูลรายการ' };
  if (typeof t.id !== 'string' || t.id === '' || t.id.length > 128) return { ok: false, reason: 'id ไม่ถูกต้อง' };
  if (t.type !== 'income' && t.type !== 'expense' && t.type !== 'refund') return { ok: false, reason: 'ประเภทต้องเป็น income, expense หรือ refund' };
  if (typeof t.amount !== 'number' || !Number.isFinite(t.amount) || t.amount <= 0 || t.amount > MAX_AMOUNT) {
    return { ok: false, reason: 'จำนวนเงินไม่ถูกต้อง' };
  }
  if (!isValidISODate(t.date)) return { ok: false, reason: 'วันที่ไม่ถูกต้อง' };
  if (typeof t.category !== 'string' || t.category === '' || t.category.length > 64) return { ok: false, reason: 'หมวดหมู่ไม่ถูกต้อง' };
  const note = t.note == null ? '' : t.note;
  if (typeof note !== 'string' || note.length > 1000) return { ok: false, reason: 'โน้ตไม่ถูกต้อง' };
  return {
    ok: true,
    value: { id: t.id, type: t.type, amount: toSatang(t.amount) / 100, category: t.category, date: t.date, note },
  };
}

export function validateCategory(c) {
  if (!isPlainObject(c)) return { ok: false, reason: 'ไม่ใช่ข้อมูลหมวดหมู่' };
  if (typeof c.id !== 'string' || c.id === '' || c.id.length > 64) return { ok: false, reason: 'id หมวดหมู่ไม่ถูกต้อง' };
  if (c.type !== 'expense' && c.type !== 'income') return { ok: false, reason: 'ประเภทหมวดหมู่ไม่ถูกต้อง' };
  if (typeof c.label !== 'string' || c.label.trim() === '' || c.label.length > 30) return { ok: false, reason: 'ชื่อหมวดหมู่ไม่ถูกต้อง' };
  if (typeof c.icon !== 'string' || c.icon === '' || c.icon.length > 16) return { ok: false, reason: 'ไอคอนหมวดหมู่ไม่ถูกต้อง' };
  if (typeof c.color !== 'string' || !HEX.test(c.color)) return { ok: false, reason: 'สีหมวดหมู่ไม่ถูกต้อง' };
  return { ok: true, value: { id: c.id, type: c.type, label: c.label.trim(), icon: c.icon, color: c.color } };
}

// Validates a parsed backup/storage object WITHOUT mutating it.
// Returns { fatal, data, issues }:
//   fatal  - string when the structure is unusable (nothing can be salvaged)
//   data   - normalised { transactions, monthlyBudgets, cycleStartDay } (only valid parts)
//   issues - [{ where, reason }] for everything that was dropped/defaulted
// Strict callers (import) must reject unless fatal === null && issues.length === 0.
export function sanitizeData(raw) {
  const issues = [];
  if (!isPlainObject(raw)) return { fatal: 'ไม่ใช่ไฟล์สำรองของแอปนี้', data: null, issues };
  if (!Array.isArray(raw.transactions)) return { fatal: 'ไม่พบรายการ transactions', data: null, issues };
  if (raw.transactions.length > MAX_ROWS) return { fatal: `มีรายการมากเกิน ${MAX_ROWS}`, data: null, issues };

  const transactions = [];
  const seen = new Set();
  raw.transactions.forEach((t, i) => {
    const r = validateTransaction(t);
    if (!r.ok) { issues.push({ where: `รายการที่ ${i + 1}`, reason: r.reason }); return; }
    if (seen.has(r.value.id)) { issues.push({ where: `รายการที่ ${i + 1}`, reason: 'id ซ้ำ' }); return; }
    seen.add(r.value.id);
    transactions.push(r.value);
  });

  const monthlyBudgets = {};
  const mb = raw.monthlyBudgets;
  if (mb != null) {
    if (!isPlainObject(mb)) {
      issues.push({ where: 'งบประมาณ', reason: 'รูปแบบไม่ถูกต้อง' });
    } else {
      for (const [k, v] of Object.entries(mb)) {
        if (!BUDGET_KEY.test(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > MAX_AMOUNT) {
          issues.push({ where: `งบ ${k}`, reason: 'ค่าไม่ถูกต้อง' });
        } else {
          monthlyBudgets[k] = toSatang(v) / 100;
        }
      }
    }
  }

  let cycleStartDay = 1;
  if (raw.cycleStartDay !== undefined) {
    const c = raw.cycleStartDay;
    if (Number.isInteger(c) && c >= 1 && c <= 28) cycleStartDay = c;
    else issues.push({ where: 'วันเริ่มรอบ', reason: 'ต้องเป็นจำนวนเต็ม 1-28' });
  }

  // Optional custom category list (absent in older backups -> app uses the built-in defaults).
  let categories = null;
  if (raw.categories != null) {
    if (!Array.isArray(raw.categories) || raw.categories.length > 200) {
      issues.push({ where: 'หมวดหมู่', reason: 'รูปแบบไม่ถูกต้อง' });
    } else {
      const list = [], ids = new Set();
      raw.categories.forEach((c, i) => {
        const r = validateCategory(c);
        if (!r.ok) { issues.push({ where: `หมวดหมู่ที่ ${i + 1}`, reason: r.reason }); return; }
        if (ids.has(r.value.id)) { issues.push({ where: `หมวดหมู่ที่ ${i + 1}`, reason: 'id ซ้ำ' }); return; }
        ids.add(r.value.id); list.push(r.value);
      });
      categories = list.length ? list : null;
    }
  }

  return { fatal: null, data: { transactions, monthlyBudgets, cycleStartDay, categories }, issues };
}

export function describeIssues(res) {
  if (res.fatal) return res.fatal;
  const first = res.issues[0];
  const more = res.issues.length > 1 ? ` (และอีก ${res.issues.length - 1} ปัญหา)` : '';
  return `${first.where}: ${first.reason}${more}`;
}
