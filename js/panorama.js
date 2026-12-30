// Cálculos de "Mi panorama": metas de ahorro por día, semana y mes, y avance de los objetivos.
import { budgetReport } from './budget.js';
import { position, results, fundBalance } from './ledger.js';
import { installmentsInMonth } from './financing.js';
import { activeProjects, projectSummary } from './projects.js';
import { monthStart, monthEnd, addDays, weekday, diffDays, fmtDate } from './dates.js';

const daysOf = (iso) => diffDays(monthStart(iso), monthEnd(iso)) + 1;
/** Días de un rango, uno a uno. */
const each = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };

/** Meta mensual sugerida: sueldo − presupuesto del mes − cuotas del mes, redondeada hacia abajo a S/10. */
export function suggestedGoal(s, today) {
  const from = monthStart(today), to = monthEnd(today);
  const free = s.settings.monthlyIncome - budgetReport(s, from, to, to).total - installmentsInMonth(s, from.slice(0, 7));
  return Math.max(0, Math.floor(free / 1000) * 1000);
}

/** Meta vigente. Si no se ha elegido una, se usa la sugerida y se indica. */
export function savingsGoal(s, today) {
  const g = s.settings.savingsGoal;
  return g?.amount > 0 ? { ...g, own: true } : { amount: suggestedGoal(s, today), per: 'month', own: false };
}

const perDay = (g, iso) => (g.per === 'day' ? g.amount : g.per === 'week' ? g.amount / 7 : g.amount / daysOf(iso));
export const goalFor = (g, from, to) => Math.round(each(from, to).reduce((t, d) => t + perDay(g, d), 0));

/**
 * Ahorro de un tramo = parte del sueldo que corresponde a esos días + otros ingresos − gastos registrados.
 * Repartir el sueldo por días permite medir hoy y la semana sin esperar al día de pago.
 */
export function savedIn(s, from, to) {
  const share = each(from, to).reduce((t, d) => t + s.settings.monthlyIncome / daysOf(d), 0);
  const r = results(s, from, to);
  const salary = results({ ...s, transactions: s.transactions.filter((t) => t.type === 'income' && t.category === 'remuneracion') }, from, to).income;
  return Math.round(share) + (r.income - salary) - r.expense;
}

export const pct = (now, target) => (target > 0 ? Math.round((Math.max(0, now) / target) * 100) : 0);

export function savings(s, today) {
  const goal = savingsGoal(s, today);
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const part = (key, name, from, end) => {
    const saved = savedIn(s, from, today), target = goalFor(goal, from, end);
    return { key, name, from, saved, target, pct: pct(saved, target) };
  };
  return {
    goal,
    parts: [part('month', 'Este mes', monthStart(today), monthEnd(today)), part('week', 'Esta semana', monday, addDays(monday, 6)), part('day', 'Hoy', today, today)],
    days: each(addDays(today, -6), today).map((d) => ({ date: d, saved: savedIn(s, d, d), target: goalFor(goal, d, d) })),
  };
}

export function monthUse(s, today) {
  const from = monthStart(today), to = monthEnd(today);
  const r = budgetReport(s, from, to, today);
  const elapsed = Math.round(((diffDays(from, today) + 1) / daysOf(today)) * 100);
  const used = pct(r.spent, r.total);
  return { total: r.total, spent: r.spent, remaining: r.remaining, used, elapsed, state: r.remaining < 0 ? 'over' : used > elapsed + 5 ? 'fast' : 'ok', categories: r.categories.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent) };
}

/** Dinero en cuentas dividido en: reservado, por pagar y libre. Las partes suman la liquidez. */
export function moneySplit(s, today) {
  const p = position(s, today);
  const liq = Math.max(0, p.liquidity);
  const reserved = Math.min(liq, Math.max(0, p.reserved));
  const due = Math.min(liq - reserved, p.obligationsDue);
  return { p, liq, reserved, due, free: liq - reserved - due, short: Math.max(0, -p.freeAfterObligations) };
}

export function goals(s, today) {
  const p = position(s, today);
  const g = s.settings.netWorthGoal, ms = s.settings.milestones || [];
  const row = (name, now, target, note) => ({ name, now, target, note, pct: Math.min(100, pct(now, target)) });
  const out = [];
  if (g?.amount) out.push(row(`Patrimonio a ${fmtDate(g.date, 'month')}`, p.netWorth, g.amount, 'Lo que tienes menos lo que debes'));
  ms.forEach((m, i) => out.push(row(m.name, i === ms.length - 1 ? p.netWorth : p.freeAfterObligations, m.amount)));
  for (const x of activeProjects(s).map((y) => projectSummary(s, y))) if (x.personal) out.push(row(x.p.name, x.reserved + x.spent, x.personal));
  const tripFunds = new Set((s.projects || []).map((x) => x.fundId));
  for (const f of s.funds) if (!f.archived && f.target && !tripFunds.has(f.id)) out.push(row(f.name, fundBalance(s, f.id), f.target));
  return out;
}

/** El objetivo que toca ahora: el primer hito sin cumplir; si no hay, la primera meta de la lista. */
export function nextGoal(s, list) {
  const names = (s.settings.milestones || []).map((m) => m.name);
  return list.find((g) => names.includes(g.name) && g.pct < 100) || list[0];
}
