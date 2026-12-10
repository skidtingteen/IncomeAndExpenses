import React, { useState, useEffect, useMemo, useRef } from 'react';
import { DEFAULT_CATEGORIES, COLOR_PALETTE, INCOME_COLOR, isCustomCategory, newCategoryId, buildCatMap } from './lib/categories.js';
import { toISODate, isValidISODate, cycleAnchorForToday } from './lib/cycle.js';
import { parseAmountInput } from './lib/money.js';
import { sanitizeData, describeIssues, MAX_IMPORT_BYTES } from './lib/validate.js';
import { summarize } from './lib/finance.js';
import { buildNoteIndex, suggest } from './lib/suggest.js';
import {
  serialize, loadState, writeState, addSnapshot, maybeAutoSnapshot, readSnapshots, readCorruptCopies,
  readMeta, writeMeta, exportReminderDue, SNOOZE_DAYS,
} from './lib/storage.js';
import { buildCsv } from './lib/csv.js';

/* ---------- hand-drawn icons (no external icon library needed) ---------- */
const Icon = {
  plus: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...p}><path d="M12 5v14M5 12h14" /></svg>,
  chevronLeft: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M15 18l-6-6 6-6" /></svg>,
  chevronRight: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M9 18l6-6-6-6" /></svg>,
  download: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" /></svg>,
  upload: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M12 21V9m0 0l-4 4m4-4l4 4M4 3h16" /></svg>,
  x: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...p}><path d="M18 6L6 18M6 6l12 12" /></svg>,
  trash: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0l-1 14a2 2 0 01-2 2H7a2 2 0 01-2-2L4 6h16z" /></svg>,
  edit: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M12 20h9M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>,
  target: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" fill="currentColor" /></svg>,
  wallet: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M21 12V7H5a2 2 0 010-4h14v4" /><path d="M3 5v14a2 2 0 002 2h16v-5" /><path d="M18 12a2 2 0 000 4h4v-4h-4z" /></svg>,
  trendUp: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M23 6l-9.5 9.5-5-5L1 18" /><path d="M17 6h6v6" /></svg>,
  trendDown: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M23 18l-9.5-9.5-5 5L1 6" /><path d="M17 18h6v-6" /></svg>,
  calendar: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>,
  loader: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...p}><path d="M12 2v4m0 12v4m10-10h-4M6 12H2m15.5-7.5l-2.8 2.8M9.3 14.7l-2.8 2.8m0-11l2.8 2.8m5.6 5.6l2.8 2.8" /></svg>,
  settings: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" /></svg>,
};

/* ---------- hand-drawn charts (no chart library needed) ---------- */
function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = (angleDeg - 90) * Math.PI / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}
function donutSlicePath(cx, cy, rOuter, rInner, startAngle, endAngle) {
  const so = polarToCartesian(cx, cy, rOuter, endAngle);
  const eo = polarToCartesian(cx, cy, rOuter, startAngle);
  const si = polarToCartesian(cx, cy, rInner, endAngle);
  const ei = polarToCartesian(cx, cy, rInner, startAngle);
  const large = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${so.x} ${so.y} A ${rOuter} ${rOuter} 0 ${large} 0 ${eo.x} ${eo.y} L ${ei.x} ${ei.y} A ${rInner} ${rInner} 0 ${large} 1 ${si.x} ${si.y} Z`;
}
function DonutChart({ data, size }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const cx = size / 2, cy = size / 2, rOuter = size / 2 - 2, rInner = rOuter * 0.6;
  let acc = 0;
  const slices = data.map(d => {
    const frac = total > 0 ? d.value / total : 0;
    const start = acc;
    const rawEnd = acc + frac * 360;
    acc = rawEnd;
    const end = (rawEnd - start) >= 359.99 ? start + 359.98 : rawEnd;
    return { id: d.id, name: d.name, value: d.value, color: d.color, path: donutSlicePath(cx, cy, rOuter, rInner, start, end) };
  });
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
      {slices.map(s => (
        <path key={s.id} d={s.path} fill={s.color}>
          <title>{`${s.name}: ฿${fmtMoney(s.value)}`}</title>
        </path>
      ))}
    </svg>
  );
}
function DailyBarChart({ data, height }) {
  const VBW = 400;
  const max = Math.max(...data.map(d => d.amount), 1);
  const barW = VBW / data.length;
  return (
    <svg viewBox={`0 0 ${VBW} ${height}`} width="100%" height={height} preserveAspectRatio="none">
      {data.map((d, i) => {
        const h = (d.amount / max) * (height - 8);
        return (
          <rect key={i} x={i * barW + barW * 0.15} y={height - h} width={Math.max(barW * 0.7, 1)} height={Math.max(h, 0)} rx="2" fill="#1F7A5C">
            <title>{`วันที่ ${d.day}: ฿${fmtMoney(d.amount)}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}


/* ---------- helpers ---------- */
const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TYPE_LABEL = { expense: 'รายจ่าย', income: 'รายรับ', refund: 'เงินคืน' };
const REASON_LABEL = { auto: 'อัตโนมัติ', import: 'ก่อนนำเข้าไฟล์', restore: 'ก่อนกู้คืน' };
const DAY_MS = 86400000;

function fmtMoney(n) {
  const v = Number(n) || 0;
  return v.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
function toBE(y) { return y + 543; }
function dateLabel(iso, todayISO) {
  const d = new Date(iso + 'T00:00:00');
  const t = new Date(todayISO + 'T00:00:00');
  const diff = Math.round((t - d) / DAY_MS);
  if (diff === 0) return 'วันนี้';
  if (diff === 1) return 'เมื่อวาน';
  return `${d.getDate()} ${THAI_MONTHS_SHORT[d.getMonth()]} ${toBE(d.getFullYear())}`;
}
function cycleLabel(y, m, startDay) {
  if (startDay === 1) return `${THAI_MONTHS[m]} ${toBE(y)}`;
  const start = new Date(y, m, startDay);
  const endIncl = new Date(y, m + 1, startDay - 1);
  return `${start.getDate()} ${THAI_MONTHS_SHORT[start.getMonth()]} – ${endIncl.getDate()} ${THAI_MONTHS_SHORT[endIncl.getMonth()]} ${toBE(endIncl.getFullYear())}`;
}
function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function SummaryCard({ label, value, icon, tone, caption }) {
  const bgCls = {
    income: 'et-income-bg et-income',
    expense: 'et-expense-bg et-expense',
    ink: 'bg-stone-100 text-stone-500',
  }[tone] || 'bg-stone-100 text-stone-500';
  const valCls = { income: 'et-income', expense: 'et-expense', ink: '' }[tone] || '';
  return (
    <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm">
      <div className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full mb-2.5 ${bgCls}`}>
        {icon}<span>{label}</span>
      </div>
      <div className={`et-display text-xl font-semibold tabular-nums ${valCls}`}>฿{fmtMoney(value)}</div>
      {caption && <div className="text-xs et-ink-soft mt-1">{caption}</div>}
    </div>
  );
}

function Banner({ tone = 'warn', children, actions }) {
  const cls = tone === 'error' ? 'et-expense-bg et-expense' : 'bg-amber-50 text-amber-800';
  return (
    <div className={`rounded-xl px-3.5 py-3 mb-4 text-sm ${cls}`}>
      <div>{children}</div>
      {actions && <div className="flex flex-wrap gap-2 mt-2">{actions}</div>}
    </div>
  );
}
const bannerBtn = 'px-3 py-1.5 rounded-lg bg-white/80 text-stone-800 text-xs font-medium border border-stone-200';

/* ---------- main app ---------- */
function ExpenseTracker() {
  const [transactions, setTransactions] = useState([]);
  const [budgets, setBudgets] = useState({});
  const [cycleStartDay, setCycleStartDay] = useState(1);
  const [categories, setCategories] = useState(null); // null = built-in defaults
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState('idle');
  const [saveFailed, setSaveFailed] = useState(null); // null | 'write' | 'unavailable'
  const [loadIssue, setLoadIssue] = useState(null);
  const [meta, setMeta] = useState({});
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [showDataMenu, setShowDataMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [cycleStartInput, setCycleStartInput] = useState('1');
  const [budgetInput, setBudgetInput] = useState('');
  const [editingBudget, setEditingBudget] = useState(false);
  const [pendingImport, setPendingImport] = useState(null);
  const [snapshots, setSnapshots] = useState(null);
  const [showCats, setShowCats] = useState(false);
  const [catDraft, setCatDraft] = useState([]);
  const [toast, setToast] = useState(null);
  const fileInputRef = useRef(null);
  const lastSavedRef = useRef(null);

  const todayISO = toISODate(new Date());
  const emptyForm = { type: 'expense', amount: '', category: null, date: todayISO, note: '' };
  const [form, setForm] = useState(emptyForm);

  const cats = categories || DEFAULT_CATEGORIES;
  const catMap = useMemo(() => buildCatMap(cats), [cats]);
  const catOf = (id) => catMap[id] || { id, label: id, icon: '📦', color: '#8A8275', type: 'expense' };
  const expenseCats = cats.filter((c) => c.type === 'expense');
  const incomeCats = cats.filter((c) => c.type === 'income');
  const currentJson = () => serialize({ transactions, monthlyBudgets: budgets, cycleStartDay, categories });

  function applyData(d) {
    setTransactions(d.transactions);
    setBudgets(d.monthlyBudgets);
    setCycleStartDay(d.cycleStartDay);
    setCategories(d.categories || null);
    const a = cycleAnchorForToday(d.cycleStartDay);
    setViewYear(a.y);
    setViewMonth(a.m);
  }

  /* ----- load (never writes: a bad value stays on disk until the user changes something) ----- */
  useEffect(() => {
    const res = loadState();
    const st = res.state;
    applyData({ ...st, categories: st.categories || null });
    lastSavedRef.current = serialize({ ...st, categories: st.categories || null });
    if (res.status === 'unreadable' || res.status === 'recovered') setLoadIssue({ status: res.status, count: res.issues.length });
    if (res.status === 'unavailable') setSaveFailed('unavailable');
    const m = readMeta();
    setMeta(m.firstSeenAt ? m : writeMeta({ firstSeenAt: Date.now() }));
    setLoaded(true);
  }, []);

  /* ----- save: only when something really changed; snapshot yesterday's state first ----- */
  useEffect(() => {
    if (!loaded) return;
    const json = serialize({ transactions, monthlyBudgets: budgets, cycleStartDay, categories });
    if (json === lastSavedRef.current) return;
    if (lastSavedRef.current) maybeAutoSnapshot(lastSavedRef.current);
    const r = writeState(json);
    if (r.ok) { lastSavedRef.current = json; setSaveState('saved'); setSaveFailed((f) => (f === 'write' ? null : f)); }
    else { setSaveState('error'); setSaveFailed((f) => f || 'write'); }
  }, [transactions, budgets, cycleStartDay, categories, loaded]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.type === 'error' ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const S = useMemo(
    () => summarize({ transactions, budgets, cycleStartDay, viewYear, viewMonth, now: new Date() }),
    [transactions, budgets, cycleStartDay, viewYear, viewMonth, todayISO]
  );
  const { mk, dim, monthTx, totals, carryIn, cumulativeBalance, avgPerDay, budget, effectiveBudget,
    remainingDays, remainingBudget, suggestedDaily, dailyTrend, daysElapsed, isCurrentMonth, isFutureMonth } = S;

  const suggestedBudgetDefault = useMemo(() => {
    const keys = Object.keys(budgets).filter((k) => k < mk).sort();
    return keys.length ? String(budgets[keys[keys.length - 1]]) : '';
  }, [budgets, mk]);

  const categoryBreakdown = useMemo(() => Object.entries(S.categoryTotals)
    .filter(([, v]) => v > 0)
    .map(([id, value]) => ({ id, name: catOf(id).label, value, icon: catOf(id).icon, color: catOf(id).color }))
    .sort((a, b) => b.value - a.value), [S, catMap]);

  const groupedTx = useMemo(() => {
    const groups = [];
    let last = null;
    for (const t of monthTx) {
      if (t.date !== last) { groups.push({ date: t.date, items: [] }); last = t.date; }
      groups[groups.length - 1].items.push(t);
    }
    return groups;
  }, [monthTx]);

  const noteIndex = useMemo(() => buildNoteIndex(transactions), [transactions]);
  const suggestions = showForm && !editingId ? suggest(noteIndex, form.note, 6) : [];
  const usage = useMemo(() => {
    const m = {};
    for (const t of transactions) m[t.category] = (m[t.category] || 0) + 1;
    return m;
  }, [transactions]);

  const reminderDue = exportReminderDue(meta, transactions.length > 0, Date.now());

  /* ----- transaction form ----- */
  const amountValue = parseAmountInput(form.amount);
  const dateOk = isValidISODate(form.date);
  const catOk = !!form.category;
  const formValid = amountValue != null && dateOk && catOk;

  function openAdd() { setForm({ ...emptyForm, date: todayISO }); setEditingId(null); setShowForm(true); }
  function openEdit(t) {
    setForm({ type: t.type, amount: String(t.amount), category: t.category, date: t.date, note: t.note || '' });
    setEditingId(t.id);
    setShowForm(true);
  }
  function setFormType(type) {
    setForm((f) => ({ ...f, type, category: (f.type === 'income') === (type === 'income') ? f.category : null }));
  }
  function applySuggestion(sg) {
    setForm((f) => {
      const c = catMap[sg.category];
      const compatible = c && (c.type === 'income') === (sg.type === 'income');
      return { ...f, type: sg.type, note: sg.note, category: compatible ? sg.category : null, amount: f.amount ? f.amount : String(sg.amount) };
    });
  }
  function handleSaveForm() {
    if (!formValid) return;
    const body = { type: form.type, amount: amountValue, category: form.category, date: form.date, note: form.note.trim().slice(0, 1000) };
    if (editingId) setTransactions((prev) => prev.map((t) => (t.id === editingId ? { ...t, ...body } : t)));
    else setTransactions((prev) => [...prev, { id: newId(), ...body }]);
    setShowForm(false);
  }
  function confirmDelete() {
    setTransactions((prev) => prev.filter((t) => t.id !== deleteId));
    setDeleteId(null);
  }
  function goPrevMonth() {
    if (viewMonth === 0) { setViewYear((y) => y - 1); setViewMonth(11); } else { setViewMonth((m) => m - 1); }
  }
  function goNextMonth() {
    if (viewMonth === 11) { setViewYear((y) => y + 1); setViewMonth(0); } else { setViewMonth((m) => m + 1); }
  }
  function saveBudget() {
    const val = parseAmountInput(budgetInput);
    if (val != null || Number(budgetInput) === 0) setBudgets((prev) => ({ ...prev, [mk]: val || 0 }));
    setEditingBudget(false);
  }
  function saveCycleStart() {
    const val = parseInt(cycleStartInput, 10);
    if (!isNaN(val) && val >= 1 && val <= 28) {
      setCycleStartDay(val);
      const a = cycleAnchorForToday(val);
      setViewYear(a.y);
      setViewMonth(a.m);
      setShowSettings(false);
      setToast({ type: 'success', message: 'อัปเดตรอบบัญชีแล้ว' });
    } else {
      setToast({ type: 'error', message: 'กรุณาใส่วันที่ระหว่าง 1-28' });
    }
  }

  /* ----- categories ----- */
  function openCats() { setCatDraft(cats.map((c) => ({ ...c }))); setShowSettings(false); setShowCats(true); }
  const updateDraft = (id, patch) => setCatDraft((d) => d.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  function addDraft(type) {
    setCatDraft((d) => [...d, {
      id: newCategoryId(), type, label: '', icon: '🏷️',
      color: type === 'income' ? INCOME_COLOR : COLOR_PALETTE[d.filter((c) => c.type === 'expense').length % COLOR_PALETTE.length],
    }]);
  }
  function cycleColor(c) {
    updateDraft(c.id, { color: COLOR_PALETTE[(COLOR_PALETTE.indexOf(c.color) + 1) % COLOR_PALETTE.length] });
  }
  function saveCats() {
    const cleaned = catDraft.map((c) => ({ ...c, label: c.label.trim(), icon: c.icon.trim() }));
    if (cleaned.some((c) => !c.label || !c.icon)) { setToast({ type: 'error', message: 'กรุณากรอกชื่อและไอคอนของทุกหมวดหมู่' }); return; }
    setCategories(cleaned);
    setShowCats(false);
    setToast({ type: 'success', message: 'บันทึกหมวดหมู่แล้ว' });
  }

  /* ----- export / import / restore ----- */
  function handleExportJSON() {
    const payload = {
      app: 'income-and-expenses', schemaVersion: 1,
      transactions, monthlyBudgets: budgets, cycleStartDay,
      ...(categories ? { categories } : {}),
      exportedAt: new Date().toISOString(),
    };
    downloadBlob(JSON.stringify(payload, null, 2), `expense-tracker-backup-${todayISO}.json`, 'application/json');
    setMeta(writeMeta({ lastExportAt: Date.now(), snoozeUntil: 0 }));
    setShowDataMenu(false);
    setToast({ type: 'success', message: 'ดาวน์โหลดไฟล์สำรองแล้ว' });
  }
  function handleExportCSV() {
    const rows = [...transactions].sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => [t.date, TYPE_LABEL[t.type] || t.type, catOf(t.category).label, t.amount, t.note || '']);
    downloadBlob(buildCsv(rows, ['วันที่', 'ประเภท', 'หมวดหมู่', 'จำนวนเงิน', 'โน้ต']), `expense-tracker-${todayISO}.csv`, 'text/csv;charset=utf-8;');
    setShowDataMenu(false);
    setToast({ type: 'success', message: 'ดาวน์โหลด CSV แล้ว' });
  }
  function handleImportJSON(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowDataMenu(false);
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) { setToast({ type: 'error', message: 'ไฟล์ใหญ่เกิน 5 MB — ไม่ได้นำเข้า' }); return; }
    const reader = new FileReader();
    reader.onerror = () => setToast({ type: 'error', message: 'อ่านไฟล์ไม่ได้ — ไม่ได้นำเข้า' });
    reader.onload = (ev) => {
      let parsed;
      try { parsed = JSON.parse(ev.target.result); } catch { setToast({ type: 'error', message: 'ไฟล์ไม่ใช่ JSON ที่อ่านได้ — ไม่ได้นำเข้า' }); return; }
      const res = sanitizeData(parsed);
      if (res.fatal || res.issues.length) { setToast({ type: 'error', message: `ไม่ได้นำเข้า: ${describeIssues(res)}` }); return; }
      setPendingImport({ data: res.data, name: file.name });
    };
    reader.readAsText(file);
  }
  // Snapshot the current data before replacing it. Refuse to continue if the snapshot cannot be kept.
  function snapshotOrAbort(reason) {
    if (transactions.length === 0) return true;
    if (addSnapshot(currentJson(), reason)) return true;
    if (saveFailed === 'unavailable') return true; // nothing persists anyway
    setToast({ type: 'error', message: 'สำรองข้อมูลปัจจุบันไม่สำเร็จ (พื้นที่ไม่พอ) — กรุณาส่งออกไฟล์สำรองก่อน' });
    return false;
  }
  function confirmImport() {
    const p = pendingImport;
    if (!p) return;
    if (!snapshotOrAbort('import')) { setPendingImport(null); return; }
    applyData(p.data);
    setPendingImport(null);
    setLoadIssue(null);
    setToast({ type: 'success', message: `นำเข้า ${p.data.transactions.length} รายการแล้ว (สำรองของเดิมไว้ให้)` });
  }
  function openRestore() { setSnapshots(readSnapshots().slice().reverse()); setShowDataMenu(false); }
  function restoreSnapshot(snap) {
    let parsed;
    try { parsed = JSON.parse(snap.json); } catch { setToast({ type: 'error', message: 'สำเนานี้อ่านไม่ได้' }); return; }
    const res = sanitizeData(parsed);
    if (res.fatal) { setToast({ type: 'error', message: 'สำเนานี้อ่านไม่ได้' }); return; }
    if (!snapshotOrAbort('restore')) return;
    applyData(res.data);
    setSnapshots(null);
    setToast({ type: 'success', message: `กู้คืน ${res.data.transactions.length} รายการแล้ว` });
  }
  function downloadUnreadable() {
    const copy = readCorruptCopies().at(-1);
    if (!copy) { setToast({ type: 'error', message: 'ไม่พบสำเนาข้อมูลดิบ' }); return; }
    downloadBlob(copy.raw, `expense-tracker-unreadable-${todayISO}.json`, 'application/json');
  }

  if (!loaded) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: '#F8F6F1' }}>
        <Icon.loader className="w-6 h-6 animate-spin" style={{ color: '#1F7A5C' }} />
      </div>
    );
  }

  const expenseTone = totals.refund > 0 ? `หักเงินคืน ฿${fmtMoney(totals.refund)}` : undefined;

  return (
    <div className="et-root min-h-screen pb-8">
      <div className="max-w-5xl mx-auto px-4 pt-6 sm:pt-10">
        {/* Header */}
        <div className="flex items-start justify-between mb-6 gap-4">
          <div>
            <h1 className="et-display text-2xl font-semibold" style={{ color: '#2B2620' }}>บัญชีรายรับ-รายจ่าย</h1>
            <p className="text-sm et-ink-soft mt-0.5">ติดตามการเงินประจำวันของคุณ • เก็บข้อมูลในเครื่องนี้</p>
          </div>
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <div className="flex items-center gap-2">
              <button onClick={() => { setCycleStartInput(String(cycleStartDay)); setShowSettings(true); }} aria-label="ตั้งค่า" className="p-2.5 rounded-full bg-white border border-stone-200 shadow-sm hover:bg-stone-50 transition-colors">
                <Icon.settings className="w-5 h-5 text-stone-600" />
              </button>
              <div className="relative">
                <button onClick={() => setShowDataMenu((v) => !v)} aria-label="จัดการข้อมูล" className="p-2.5 rounded-full bg-white border border-stone-200 shadow-sm hover:bg-stone-50 transition-colors">
                  <Icon.download className="w-5 h-5 text-stone-600" />
                </button>
                {showDataMenu && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowDataMenu(false)} />
                    <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-lg border border-stone-200 py-1.5 z-20">
                      <button onClick={handleExportJSON} className="w-full text-left px-4 py-2.5 text-sm text-stone-700 hover:bg-stone-50 flex items-center gap-2.5"><Icon.download className="w-4 h-4 text-stone-400" /> ส่งออกไฟล์สำรอง (.json)</button>
                      <button onClick={handleExportCSV} className="w-full text-left px-4 py-2.5 text-sm text-stone-700 hover:bg-stone-50 flex items-center gap-2.5"><Icon.download className="w-4 h-4 text-stone-400" /> ส่งออก CSV</button>
                      <div className="h-px bg-stone-100 my-1" />
                      <button onClick={() => fileInputRef.current?.click()} className="w-full text-left px-4 py-2.5 text-sm text-stone-700 hover:bg-stone-50 flex items-center gap-2.5"><Icon.upload className="w-4 h-4 text-stone-400" /> นำเข้าไฟล์สำรอง</button>
                      <button onClick={openRestore} className="w-full text-left px-4 py-2.5 text-sm text-stone-700 hover:bg-stone-50 flex items-center gap-2.5"><Icon.upload className="w-4 h-4 text-stone-400" /> กู้คืนจากสำเนาอัตโนมัติ</button>
                    </div>
                  </>
                )}
                <input ref={fileInputRef} data-testid="import-input" type="file" accept="application/json" className="hidden" onChange={handleImportJSON} />
              </div>
            </div>
            <span className="text-xs et-ink-soft">
              {saveState === 'saved' && 'บันทึกแล้ว'}
              {saveState === 'error' && <span style={{ color: '#BE4B3F' }}>บันทึกไม่สำเร็จ</span>}
            </span>
          </div>
        </div>

        {/* Banners */}
        {saveFailed === 'unavailable' && (
          <Banner tone="error">เบราว์เซอร์บล็อกการเก็บข้อมูลในเครื่อง ข้อมูลที่กรอกจะหายเมื่อปิดแอป — กรุณาส่งออกไฟล์สำรองไว้ทุกครั้ง</Banner>
        )}
        {saveFailed === 'write' && (
          <Banner tone="error" actions={<button className={bannerBtn} onClick={handleExportJSON}>ส่งออกไฟล์สำรองตอนนี้</button>}>
            บันทึกลงเครื่องไม่สำเร็จ (พื้นที่อาจเต็ม) ข้อมูลล่าสุดยังไม่ถูกเก็บ — ส่งออกไฟล์สำรองไว้ก่อน
          </Banner>
        )}
        {loadIssue && loadIssue.status === 'unreadable' && (
          <Banner tone="error" actions={<>
            <button className={bannerBtn} onClick={downloadUnreadable}>ดาวน์โหลดข้อมูลดิบ</button>
            <button className={bannerBtn} onClick={() => setLoadIssue(null)}>รับทราบ</button>
          </>}>
            ข้อมูลที่บันทึกไว้เดิมอ่านไม่ได้ ระบบเก็บสำเนาไว้ให้แล้ว (ไม่ได้ลบ) — นำเข้าไฟล์สำรอง (.json) เพื่อกู้คืน
          </Banner>
        )}
        {loadIssue && loadIssue.status === 'recovered' && (
          <Banner actions={<>
            <button className={bannerBtn} onClick={downloadUnreadable}>ดาวน์โหลดข้อมูลเดิม</button>
            <button className={bannerBtn} onClick={() => setLoadIssue(null)}>รับทราบ</button>
          </>}>
            พบ {loadIssue.count} รายการที่ข้อมูลผิดปกติ จึงข้ามไว้ (สำเนาของเดิมเก็บไว้ให้แล้ว)
          </Banner>
        )}
        {reminderDue && (
          <Banner actions={<>
            <button className={bannerBtn} onClick={handleExportJSON}>สำรองเลย</button>
            <button className={bannerBtn} onClick={() => setMeta(writeMeta({ snoozeUntil: Date.now() + SNOOZE_DAYS * DAY_MS }))}>ไว้ก่อน {SNOOZE_DAYS} วัน</button>
          </>}>
            ยังไม่ได้สำรองข้อมูลเกิน 30 วัน — ข้อมูลอยู่ในเครื่องนี้เท่านั้น
          </Banner>
        )}

        {/* Month nav */}
        <div className="flex items-center justify-center gap-4 mb-6">
          <button onClick={goPrevMonth} aria-label="เดือนก่อนหน้า" className="p-3 -m-1 rounded-full hover:bg-stone-200/60 active:bg-stone-200 transition-colors"><Icon.chevronLeft className="w-5 h-5" /></button>
          <div data-testid="cycle-label" className="et-display text-base sm:text-lg font-medium text-center px-1">{cycleLabel(viewYear, viewMonth, cycleStartDay)}</div>
          <button onClick={goNextMonth} aria-label="เดือนถัดไป" className="p-3 -m-1 rounded-full hover:bg-stone-200/60 active:bg-stone-200 transition-colors"><Icon.chevronRight className="w-5 h-5" /></button>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <SummaryCard label="รายรับ" value={totals.income} icon={<Icon.trendUp className="w-3.5 h-3.5" />} tone="income" />
          <SummaryCard label="รายจ่าย" value={totals.expense} icon={<Icon.trendDown className="w-3.5 h-3.5" />} tone="expense" caption={expenseTone} />
          <SummaryCard label="คงเหลือ" value={cumulativeBalance} icon={<Icon.wallet className="w-3.5 h-3.5" />} tone={cumulativeBalance >= 0 ? 'income' : 'expense'} caption={carryIn !== 0 ? `รวมยกมา ${carryIn >= 0 ? '+' : '-'}฿${fmtMoney(Math.abs(carryIn))}` : undefined} />
          <SummaryCard label="เฉลี่ยรายจ่าย/วัน" value={avgPerDay} icon={<Icon.calendar className="w-3.5 h-3.5" />} tone="ink" caption={`จาก ${daysElapsed} วัน`} />
        </div>

        {/* Budget */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-sm mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-stone-700"><Icon.target className="w-4 h-4 et-budget" /> งบประมาณเดือนนี้</div>
            {budget != null && !editingBudget && (
              <button onClick={() => { setBudgetInput(String(budget)); setEditingBudget(true); }} className="text-xs et-ink-soft hover:text-stone-700">แก้ไข</button>
            )}
          </div>

          {budget == null && !editingBudget && (
            <button onClick={() => { setBudgetInput(suggestedBudgetDefault); setEditingBudget(true); }} className="mt-2.5 text-sm et-budget font-medium">+ ตั้งงบประมาณ</button>
          )}

          {editingBudget && (
            <div className="mt-2.5 flex items-center gap-2">
              <span className="et-ink-soft">฿</span>
              <input autoFocus type="number" inputMode="decimal" value={budgetInput} onChange={(e) => setBudgetInput(e.target.value)} placeholder="เช่น 15000" className="flex-1 border-b border-stone-300 focus:border-stone-500 outline-none py-1 text-sm bg-transparent" />
              <button onClick={saveBudget} className="text-xs et-btn-primary px-3 py-1.5 rounded-lg">บันทึก</button>
              <button onClick={() => setEditingBudget(false)} className="text-xs et-ink-soft px-2">ยกเลิก</button>
            </div>
          )}

          {budget != null && !editingBudget && (
            <div className="mt-3">
              <div className="flex justify-between text-sm mb-1.5">
                <span className="et-ink-soft">ใช้ไป ฿{fmtMoney(totals.expense)} จาก ฿{fmtMoney(effectiveBudget)}</span>
                <span className={(effectiveBudget <= 0 || totals.expense > effectiveBudget) ? 'et-expense font-medium' : 'et-ink-soft'}>{effectiveBudget > 0 ? `${Math.round(totals.expense / effectiveBudget * 100)}%` : 'เกินงบ'}</span>
              </div>
              {carryIn !== 0 && (
                <div className="text-xs et-ink-soft mb-1.5">(งบที่ตั้ง ฿{fmtMoney(budget)} {carryIn >= 0 ? '+ ยกมา' : '- ยอดติดลบยกมา'} ฿{fmtMoney(Math.abs(carryIn))})</div>
              )}
              <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${effectiveBudget > 0 ? Math.max(Math.min(totals.expense / effectiveBudget * 100, 100), 0) : 100}%`, background: (effectiveBudget <= 0 || totals.expense > effectiveBudget) ? '#BE4B3F' : '#453F8C' }} />
              </div>
              {suggestedDaily != null && (
                <div className="mt-2.5 text-sm et-ink-soft">
                  {remainingBudget >= 0 ? (
                    <>เหลืองบ <span className="font-medium" style={{ color: '#2B2620' }}>฿{fmtMoney(remainingBudget)}</span> สำหรับอีก {remainingDays} วัน &rarr; ควรใช้ไม่เกิน <span data-testid="suggested-daily" className="et-budget font-semibold">฿{fmtMoney(suggestedDaily)}/วัน</span></>
                  ) : (
                    <>เกินงบไปแล้ว <span className="et-expense font-semibold">฿{fmtMoney(Math.abs(remainingBudget))}</span> สำหรับ {remainingDays} วันที่เหลือ</>
                  )}
                </div>
              )}
              {suggestedDaily == null && !isCurrentMonth && !isFutureMonth && (
                <div className="mt-2.5 text-sm et-ink-soft">{totals.expense > effectiveBudget ? `เกินงบไป ฿${fmtMoney(totals.expense - effectiveBudget)}` : `ต่ำกว่างบ ฿${fmtMoney(effectiveBudget - totals.expense)}`}</div>
              )}
            </div>
          )}
        </div>

        {/* Charts */}
        <div className="grid sm:grid-cols-2 gap-4 mb-6">
          <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm">
            <div className="text-sm font-medium text-stone-700 mb-3">สัดส่วนรายจ่ายตามหมวดหมู่</div>
            {categoryBreakdown.length === 0 ? (
              <div style={{ height: 150 }} className="flex items-center justify-center text-sm et-ink-soft">ยังไม่มีรายจ่ายเดือนนี้</div>
            ) : (
              <div className="flex items-center gap-4">
                <div className="shrink-0"><DonutChart data={categoryBreakdown} size={150} /></div>
                <div style={{ maxHeight: 150 }} className="flex-1 space-y-1.5 text-xs overflow-y-auto pr-1">
                  {categoryBreakdown.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-stone-600 truncate"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: c.color }} />{c.icon} {c.name}</span>
                      <span className="font-medium tabular-nums shrink-0" style={{ color: '#2B2620' }}>฿{fmtMoney(c.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm">
            <div className="text-sm font-medium text-stone-700 mb-3">รายจ่ายรายวัน</div>
            {totals.expense <= 0 ? (
              <div style={{ height: 150 }} className="flex items-center justify-center text-sm et-ink-soft">ยังไม่มีรายจ่ายเดือนนี้</div>
            ) : (
              <div>
                <DailyBarChart data={dailyTrend} height={150} />
                <div className="flex justify-between text-xs et-ink-soft mt-1 px-0.5"><span>1</span><span>{dim}</span></div>
              </div>
            )}
          </div>
        </div>

        {/* Transaction list */}
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm mb-24 sm:mb-6">
          <div className="p-4 sm:p-5 border-b border-stone-100 text-sm font-medium text-stone-700">รายการเดือนนี้ ({monthTx.length})</div>
          {groupedTx.length === 0 ? (
            <div className="py-14 text-center text-sm et-ink-soft">ยังไม่มีรายการในเดือนนี้ กดปุ่ม + เพื่อเพิ่มรายการแรก</div>
          ) : (
            <div>
              {groupedTx.map((g) => (
                <div key={g.date}>
                  <div className="px-4 sm:px-5 pt-3 pb-1 text-xs font-medium et-ink-soft">{dateLabel(g.date, todayISO)}</div>
                  <div className="divide-y divide-dashed divide-stone-200">
                    {g.items.map((t) => (
                      <div key={t.id} className="px-4 sm:px-5 py-3 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-stone-100 flex items-center justify-center text-lg shrink-0">{catOf(t.category).icon}</div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-stone-800 truncate">
                            {catOf(t.category).label}
                            {t.type === 'refund' && <span className="ml-1.5 text-[11px] et-income et-income-bg rounded px-1.5 py-0.5 align-middle">เงินคืน</span>}
                          </div>
                          {t.note && <div className="text-xs et-ink-soft truncate mt-0.5">{t.note}</div>}
                        </div>
                        <div className={`et-display text-sm font-semibold tabular-nums shrink-0 ${t.type === 'expense' ? 'et-expense' : 'et-income'}`}>{t.type === 'expense' ? '-' : '+'}฿{fmtMoney(t.amount)}</div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => openEdit(t)} aria-label="แก้ไข" className="p-2.5 -m-0.5 rounded-lg hover:bg-stone-100 active:bg-stone-200 text-stone-400 hover:text-stone-600"><Icon.edit className="w-3.5 h-3.5" /></button>
                          <button onClick={() => setDeleteId(t.id)} aria-label="ลบ" className="p-2.5 -m-0.5 rounded-lg hover:bg-stone-100 active:bg-rose-100 text-stone-400 hover:text-rose-500"><Icon.trash className="w-3.5 h-3.5" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* FAB */}
      <button onClick={openAdd} aria-label="เพิ่มรายการ" className="et-fab fixed bottom-6 right-6 sm:bottom-8 sm:right-8 w-14 h-14 rounded-full text-white shadow-xl flex items-center justify-center transition-colors z-10">
        <Icon.plus className="w-6 h-6" />
      </button>

      {/* Add/Edit modal */}
      {showForm && (
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center z-30" onClick={() => setShowForm(false)}>
          <div className="et-root et-sheet bg-white rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md p-5 sm:p-6 max-h-screen overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="et-display text-lg font-semibold">{editingId ? 'แก้ไขรายการ' : 'เพิ่มรายการ'}</h2>
              <button onClick={() => setShowForm(false)} aria-label="ปิด" className="p-1 text-stone-400 hover:text-stone-600"><Icon.x className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-3 gap-1 mb-4 bg-stone-100 rounded-xl p-1">
              {['expense', 'income', 'refund'].map((ty) => (
                <button key={ty} onClick={() => setFormType(ty)} className={`py-2 rounded-lg text-sm font-medium transition-colors ${form.type === ty ? `bg-white shadow-sm ${ty === 'expense' ? 'et-expense' : 'et-income'}` : 'text-stone-500'}`}>{TYPE_LABEL[ty]}</button>
              ))}
            </div>

            <div className="mb-4">
              <label className="text-xs et-ink-soft mb-1 block">โน้ต (ไม่บังคับ)</label>
              <input data-testid="note-input" type="text" maxLength={200} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} placeholder="เช่น ข้าวเที่ยง" className="w-full border border-stone-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-stone-500" />
              {suggestions.length > 0 && (
                <div className="mt-2">
                  <div className="text-[11px] et-ink-soft mb-1">{form.note.trim() ? 'เคยบันทึกไว้' : 'ใช้บ่อย — แตะเพื่อเติมให้'}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.map((s) => (
                      <button key={s.type + s.note} data-testid="suggestion" onClick={() => applySuggestion(s)} className="px-2.5 py-1 rounded-full border border-stone-200 bg-stone-50 text-xs text-stone-700 hover:bg-stone-100 max-w-full truncate">
                        {catOf(s.category).icon} {s.note} · ฿{fmtMoney(s.amount)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mb-4">
              <label className="text-xs et-ink-soft mb-1 block">จำนวนเงิน</label>
              <div className="flex items-center border-b-2 border-stone-200 focus-within:border-stone-500 pb-1.5">
                <span className="et-display text-xl et-ink-soft mr-1.5">฿</span>
                <input data-testid="amount-input" type="number" inputMode="decimal" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} placeholder="0" className="et-display flex-1 text-xl font-medium outline-none bg-transparent" />
              </div>
            </div>

            <div className="mb-4">
              <label className="text-xs et-ink-soft mb-1.5 block">หมวดหมู่{form.type === 'refund' ? ' ที่ได้เงินคืน' : ''}</label>
              <div className="grid grid-cols-3 gap-2 max-h-60 overflow-y-auto">
                {(form.type === 'income' ? incomeCats : expenseCats).map((c) => {
                  const selected = form.category === c.id;
                  return (
                    <button key={c.id} data-testid="cat-btn" onClick={() => setForm((f) => ({ ...f, category: c.id }))}
                      className="flex flex-col items-center gap-1 py-2.5 rounded-xl border text-xs transition-colors"
                      style={selected ? { borderColor: c.color, background: c.color + '14', color: c.color } : { borderColor: '#E7E5E4', color: '#78716C' }}>
                      <span className="text-lg">{c.icon}</span>{c.label}
                    </button>
                  );
                })}
              </div>
              {!catOk && <div className="text-xs mt-1.5" style={{ color: '#BE4B3F' }}>กรุณาเลือกหมวดหมู่</div>}
            </div>

            <div className="mb-5">
              <label className="text-xs et-ink-soft mb-1 block">วันที่</label>
              <input data-testid="date-input" type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className="w-full border border-stone-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-stone-500" />
              {!dateOk && <div className="text-xs mt-1.5" style={{ color: '#BE4B3F' }}>กรุณาเลือกวันที่ให้ถูกต้อง</div>}
            </div>

            <button data-testid="save-tx" onClick={handleSaveForm} disabled={!formValid} className="et-btn-primary w-full py-3 rounded-xl font-medium transition-colors">
              {editingId ? 'บันทึกการแก้ไข' : 'เพิ่มรายการ'}
            </button>
          </div>
        </div>
      )}

      {/* Settings modal */}
      {showSettings && (
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-40 p-4" onClick={() => setShowSettings(false)}>
          <div className="et-root bg-white rounded-2xl p-5 sm:p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="et-display text-lg font-semibold">ตั้งค่า</h2>
              <button onClick={() => setShowSettings(false)} aria-label="ปิด" className="p-1 text-stone-400 hover:text-stone-600"><Icon.x className="w-5 h-5" /></button>
            </div>
            <label className="text-xs et-ink-soft mb-1.5 block">วันเริ่มต้นรอบบัญชี (1 = นับแบบเดือนปกติ)</label>
            <input type="number" min="1" max="28" inputMode="numeric" value={cycleStartInput} onChange={(e) => setCycleStartInput(e.target.value)} className="w-full border border-stone-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-stone-500 mb-2" />
            <p className="text-xs et-ink-soft mb-4">เช่น เงินเดือนเข้าวันที่ 10 ให้ตั้งเป็น 10 ระบบจะนับ "เดือน" ของคุณจากวันที่ 10 ถึงวันที่ 9 ของเดือนถัดไป</p>
            <button onClick={saveCycleStart} className="et-btn-primary w-full py-2.5 rounded-xl font-medium mb-2.5">บันทึกรอบบัญชี</button>
            <button onClick={openCats} className="w-full py-2.5 rounded-xl font-medium border border-stone-200 text-stone-700 hover:bg-stone-50">จัดการหมวดหมู่</button>
          </div>
        </div>
      )}

      {/* Categories modal */}
      {showCats && (
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center z-40" onClick={() => setShowCats(false)}>
          <div className="et-root et-sheet bg-white rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md p-5 sm:p-6 max-h-screen overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="et-display text-lg font-semibold">จัดการหมวดหมู่</h2>
              <button onClick={() => setShowCats(false)} aria-label="ปิด" className="p-1 text-stone-400 hover:text-stone-600"><Icon.x className="w-5 h-5" /></button>
            </div>
            <p className="text-xs et-ink-soft mb-4">แก้ชื่อ/ไอคอนได้ทุกหมวด รายการเก่าจะเปลี่ยนตามอัตโนมัติ หมวดที่เพิ่มเองลบได้เมื่อไม่มีรายการใช้อยู่</p>
            {['expense', 'income'].map((ty) => (
              <div key={ty} className="mb-4">
                <div className="text-xs font-medium et-ink-soft mb-2">{TYPE_LABEL[ty]}</div>
                <div className="space-y-2">
                  {catDraft.filter((c) => c.type === ty).map((c) => (
                    <div key={c.id} className="flex items-center gap-2">
                      <input aria-label="ไอคอน" value={c.icon} maxLength={8} onChange={(e) => updateDraft(c.id, { icon: e.target.value })} className="w-12 text-center border border-stone-200 rounded-lg py-1.5 text-lg outline-none focus:border-stone-500" />
                      <input aria-label="ชื่อหมวดหมู่" value={c.label} maxLength={30} placeholder="ชื่อหมวดหมู่" onChange={(e) => updateDraft(c.id, { label: e.target.value })} className="flex-1 min-w-0 border border-stone-200 rounded-lg px-2.5 py-2 text-sm outline-none focus:border-stone-500" />
                      {ty === 'expense' && (
                        <button aria-label="เปลี่ยนสี" onClick={() => cycleColor(c)} className="w-7 h-7 rounded-full shrink-0 border border-stone-200" style={{ background: c.color }} />
                      )}
                      {isCustomCategory(c.id) && !usage[c.id] ? (
                        <button aria-label="ลบหมวดหมู่" onClick={() => setCatDraft((d) => d.filter((x) => x.id !== c.id))} className="p-2 text-stone-400 hover:text-rose-500"><Icon.trash className="w-4 h-4" /></button>
                      ) : (
                        <span className="w-8 shrink-0 text-[11px] text-center et-ink-soft">{usage[c.id] ? `${usage[c.id]}` : ''}</span>
                      )}
                    </div>
                  ))}
                </div>
                <button onClick={() => addDraft(ty)} className="mt-2 text-sm et-budget font-medium">+ เพิ่มหมวด{TYPE_LABEL[ty]}</button>
              </div>
            ))}
            <button onClick={saveCats} className="et-btn-primary w-full py-3 rounded-xl font-medium">บันทึกหมวดหมู่</button>
          </div>
        </div>
      )}

      {/* Import confirm */}
      {pendingImport && (
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-40 p-4" onClick={() => setPendingImport(null)}>
          <div className="et-root bg-white rounded-2xl p-5 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="text-sm font-medium text-stone-800 mb-1">นำเข้าไฟล์สำรองนี้?</div>
            <div className="text-xs et-ink-soft mb-1">{pendingImport.name}</div>
            <div className="text-sm text-stone-700 mb-3">
              นำเข้า <b>{pendingImport.data.transactions.length}</b> รายการ แทนที่ข้อมูลปัจจุบัน <b>{transactions.length}</b> รายการ
            </div>
            <div className="text-xs et-ink-soft mb-4">ระบบจะสำรองข้อมูลปัจจุบันไว้ให้ก่อน กู้คืนได้จากเมนู "กู้คืนจากสำเนาอัตโนมัติ"</div>
            <div className="flex gap-2">
              <button onClick={() => setPendingImport(null)} className="flex-1 py-2 rounded-lg border border-stone-200 text-sm text-stone-600 hover:bg-stone-50">ยกเลิก</button>
              <button data-testid="confirm-import" onClick={confirmImport} className="flex-1 py-2 rounded-lg text-sm et-btn-primary">นำเข้า</button>
            </div>
          </div>
        </div>
      )}

      {/* Restore from snapshots */}
      {snapshots && (
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-40 p-4" onClick={() => setSnapshots(null)}>
          <div className="et-root bg-white rounded-2xl p-5 w-full max-w-sm max-h-screen overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="et-display text-lg font-semibold">กู้คืนจากสำเนา</h2>
              <button onClick={() => setSnapshots(null)} aria-label="ปิด" className="p-1 text-stone-400 hover:text-stone-600"><Icon.x className="w-5 h-5" /></button>
            </div>
            {snapshots.length === 0 ? (
              <div className="text-sm et-ink-soft py-6 text-center">ยังไม่มีสำเนา (ระบบสร้างให้อัตโนมัติวันละครั้งเมื่อมีการแก้ไขข้อมูล และก่อนนำเข้า/กู้คืนทุกครั้ง)</div>
            ) : (
              <div className="divide-y divide-stone-100">
                {snapshots.map((s) => (
                  <div key={s.ts} className="py-3 flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-stone-800">{new Date(s.ts).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                      <div className="text-xs et-ink-soft">{REASON_LABEL[s.reason] || s.reason} • {s.count} รายการ</div>
                    </div>
                    <button data-testid="restore-btn" onClick={() => restoreSnapshot(s)} className="px-3 py-1.5 rounded-lg text-xs et-btn-primary">กู้คืน</button>
                  </div>
                ))}
              </div>
            )}
            <div className="text-xs et-ink-soft mt-3">สำเนาเก็บในเครื่องเดียวกับข้อมูล ไม่ช่วยถ้าล้างข้อมูลเบราว์เซอร์ — ควรส่งออกไฟล์สำรองด้วย</div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deleteId && (
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center z-40 p-4" onClick={() => setDeleteId(null)}>
          <div className="et-root bg-white rounded-2xl p-5 w-full max-w-xs" onClick={(e) => e.stopPropagation()}>
            <div className="text-sm font-medium text-stone-800 mb-1">ลบรายการนี้?</div>
            <div className="text-xs et-ink-soft mb-4">ลบแล้วกู้คืนได้เฉพาะจากสำเนาอัตโนมัติ</div>
            <div className="flex gap-2">
              <button onClick={() => setDeleteId(null)} className="flex-1 py-2 rounded-lg border border-stone-200 text-sm text-stone-600 hover:bg-stone-50">ยกเลิก</button>
              <button data-testid="confirm-delete" onClick={confirmDelete} className="flex-1 py-2 rounded-lg text-white text-sm" style={{ background: '#BE4B3F' }}>ลบ</button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div data-testid="toast" className="fixed top-4 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium z-50 text-white max-w-sm text-center" style={{ background: toast.type === 'error' ? '#BE4B3F' : '#2B2620' }}>
          {toast.message}
        </div>
      )}
    </div>
  );
}
export default ExpenseTracker;
