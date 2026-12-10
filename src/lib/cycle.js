// Pay-cycle date math. A cycle is labelled by the calendar month it STARTS in
// and spans [day S of that month, day S of the next month).
export const pad = (n) => String(n).padStart(2, '0');
export const monthKey = (y, m) => `${y}-${pad(m + 1)}`;
export const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function toDateObj(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function daysBetween(a, b) {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

// Strict YYYY-MM-DD that is a real calendar date (rejects 2026-02-30, '', etc.)
export function isValidISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1900 || y > 2200) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function cycleRange(y, m, startDay) {
  const start = new Date(y, m, startDay);
  const endExclusive = new Date(y, m + 1, startDay);
  return { start, endExclusive, dim: daysBetween(start, endExclusive) };
}

// Which cycle contains `now`? Before the start day we are still in last month's cycle.
export function cycleAnchorForToday(startDay, now = new Date()) {
  let y = now.getFullYear();
  let m = now.getMonth();
  if (now.getDate() < startDay) {
    m -= 1;
    if (m < 0) { m = 11; y -= 1; }
  }
  return { y, m };
}
