import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const html = fs.readFileSync('./docs/index.html', 'utf8');
const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://example.com/t/', pretendToBeVisual: true });
const { window } = dom;

// Seed: salary lands on the 10th. Data sits in the Aug10–Sep9 cycle (the one "today" 2026-09-09 is inside).
window.localStorage.setItem('expense-tracker-data-v1', JSON.stringify({
  cycleStartDay: 10,
  monthlyBudgets: { '2026-08': 12000 },
  transactions: [
    { id:'1', date:'2026-08-12', type:'income',  amount:20000, category:'salary',    note:'' },
    { id:'2', date:'2026-08-15', type:'expense', amount:3000,  category:'food',      note:'' },
    { id:'3', date:'2026-09-02', type:'expense', amount:1500,  category:'transport', note:'' },
  ],
}));

const errors = [];
console.error = (...a) => errors.push(a.join(' '));
window.eval(fs.readFileSync('./docs/app.js','utf8'));
await new Promise(r => setTimeout(r, 300));

const text = window.document.getElementById('root').textContent;
console.log('today is:', new Date().toDateString());
console.log('---');
console.log('shows Aug10-Sep9 cycle label?  ', /10 ส\.ค\..*9 ก\.ย\./.test(text));
console.log('cycle label found:', (text.match(/\d+ [ก-๙.]+ – \d+ [ก-๙.]+ \d{4}/) || ['NONE'])[0]);
console.log('shows the seeded 20,000 income?', text.includes('20,000'));
console.log('shows the seeded 4,500 expense?', text.includes('4,500'));
console.log('shows empty state (should be FALSE if anchored right):', text.includes('ยังไม่มีรายการในเดือนนี้'));
console.log('errors:', errors.length ? errors : 'none');
