// Quick-fill from earlier entries: group by (type, note) and offer the most recent
// category/amount for that note. Built once per data change, filtered per keystroke.
export function buildNoteIndex(transactions) {
  const groups = new Map();
  for (const t of transactions) {
    const note = (t.note || '').trim();
    if (!note) continue;
    const key = t.type + '|' + note.toLowerCase();
    let g = groups.get(key);
    if (!g) { g = { note, type: t.type, count: 0, lastDate: '', category: t.category, amount: t.amount }; groups.set(key, g); }
    g.count++;
    if (t.date >= g.lastDate) { g.lastDate = t.date; g.category = t.category; g.amount = t.amount; g.note = note; }
  }
  return [...groups.values()];
}

export function suggest(index, query = '', limit = 6) {
  const q = query.trim().toLowerCase();
  let list = q ? index.filter((g) => g.note.toLowerCase().includes(q)) : index.slice();
  list.sort((a, b) => {
    if (q) {
      const as = a.note.toLowerCase().startsWith(q), bs = b.note.toLowerCase().startsWith(q);
      if (as !== bs) return as ? -1 : 1;
    }
    return b.count - a.count || (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : 0);
  });
  return list.slice(0, limit);
}
