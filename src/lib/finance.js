import { monthKey, cycleRange, daysBetween, toDateObj } from './cycle.js';
import { toSatang } from './money.js';

// Everything the UI needs for one viewed cycle. Money is summed in integer satang.
export function summarize({ transactions, budgets, cycleStartDay, viewYear, viewMonth, now = new Date() }) {
  const mk = monthKey(viewYear, viewMonth);
  const { start: cycleStart, endExclusive, dim } = cycleRange(viewYear, viewMonth, cycleStartDay);
  const todayObj = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isCurrentMonth = todayObj >= cycleStart && todayObj < endExclusive;
  const isFutureMonth = cycleStart > todayObj;
  const daysElapsed = isFutureMonth ? 0 : (isCurrentMonth ? daysBetween(cycleStart, todayObj) + 1 : dim);

  const monthTx = [];
  const daily = new Array(dim).fill(0);
  const byCategory = {};
  let carryInS = 0, incomeS = 0, expenseS = 0, refundS = 0;

  for (const t of transactions) {
    const d = toDateObj(t.date);
    const s = toSatang(t.amount);
    if (d < cycleStart) {
      carryInS += t.type === 'expense' ? -s : s; // income and refunds are cash in
    } else if (d < endExclusive) {
      monthTx.push(t);
      if (t.type === 'income') incomeS += s;
      else if (t.type === 'refund') { // money given back: reduces what was spent
        refundS += s; expenseS -= s;
        daily[daysBetween(cycleStart, d)] -= s;
        byCategory[t.category] = (byCategory[t.category] || 0) - s;
      } else {
        expenseS += s;
        daily[daysBetween(cycleStart, d)] += s;
        byCategory[t.category] = (byCategory[t.category] || 0) + s;
      }
    }
  }
  monthTx.sort((a, b) => b.date.localeCompare(a.date));

  const budget = budgets[mk];
  const effS = budget != null ? toSatang(budget) + carryInS : null;

  let remainingDays = 0;
  if (isCurrentMonth) remainingDays = Math.max(dim - daysElapsed + 1, 0);
  else if (isFutureMonth) remainingDays = dim;
  const remS = effS != null ? effS - expenseS : null;

  return {
    mk, cycleStart, dim, isCurrentMonth, isFutureMonth, daysElapsed, monthTx,
    totals: { income: incomeS / 100, expense: expenseS / 100, net: (incomeS - expenseS) / 100, refund: refundS / 100 },
    carryIn: carryInS / 100,
    cumulativeBalance: (carryInS + incomeS - expenseS) / 100,
    avgPerDay: expenseS / 100 / Math.max(daysElapsed, 1),
    budget,
    effectiveBudget: effS != null ? effS / 100 : null,
    remainingDays,
    remainingBudget: remS != null ? remS / 100 : null,
    suggestedDaily: remS != null && remainingDays > 0 ? remS / 100 / remainingDays : null,
    dailyTrend: daily.map((s, i) => ({ day: i + 1, amount: s / 100 })),
    categoryTotals: Object.fromEntries(Object.entries(byCategory).map(([k, s]) => [k, s / 100])),
  };
}
