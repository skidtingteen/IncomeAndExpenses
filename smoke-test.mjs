import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const html = fs.readFileSync('/home/claude/pwa/docs/index.html', 'utf8');
const dom = new JSDOM(html, {
  runScripts: 'outside-only',
  url: 'https://example.com/expense-tracker/',
  pretendToBeVisual: true,
});
const { window } = dom;

// jsdom lacks these; the app guards for SW but let's mimic a plain browser without SW.
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} }));

const errors = [];
window.addEventListener('error', e => errors.push('window error: ' + e.message));
const origErr = console.error;
console.error = (...a) => { errors.push('console.error: ' + a.join(' ')); origErr(...a); };

const code = fs.readFileSync('/home/claude/pwa/docs/app.js', 'utf8');
window.eval(code);

// let React flush
await new Promise(r => setTimeout(r, 300));

const root = window.document.getElementById('root');
const text = root.textContent || '';
console.log('--- render check ---');
console.log('root child count:', root.children.length);
console.log('contains Thai title:', text.includes('บัญชีรายรับ-รายจ่าย'));
console.log('contains summary labels:', text.includes('รายรับ') && text.includes('รายจ่าย') && text.includes('คงเหลือ'));
console.log('contains avg/day card:', text.includes('เฉลี่ยรายจ่าย/วัน'));
console.log('contains budget section:', text.includes('งบประมาณเดือนนี้'));
console.log('contains empty state:', text.includes('ยังไม่มีรายการในเดือนนี้'));
console.log('buttons rendered:', root.querySelectorAll('button').length);
console.log('errors:', errors.length ? errors : 'none');
