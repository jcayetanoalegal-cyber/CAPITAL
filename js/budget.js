// Motor de presupuesto: calcula el presupuesto de cada partida según los días efectivos del
// calendario (ciudad, día de la semana y viajes), no multiplicando por 30.

import { daysInRange, weekday, monthStart, monthEnd, diffDays, addMonths, addDays, dayOfMonth } from './dates.js';
import { cityOn, restPeriods, eventsIn } from './calendar.js';
import { mulFrac, toPen } from './money.js';
import { results, obligationsPending, position } from './ledger.js';
import { installmentsInMonth } from './financing.js';
import { activeProjects, projectSummary } from './projects.js';

/** Ocurrencias de viajes por tipo cuyo inicio cae en [from, to]. */
export function tripOccurrences(state, type, from, to) {
  const stored = state.events.filter((e) => e.type === type && e.date >= from && e.date <= to);
  if (type !== 'lima') return stored.map((e) => ({ start: e.date, end: e.endDate || e.date, event: e }));
  const rests = restPeriods(state.settings, from, to).filter((r) => r.start >= from);
  const out = rests.map((r) => ({ start: r.start, end: r.end, generated: true }));
  for (const e of stored) {
    const end = e.endDate || e.date;
    const covered = restPeriods(state.settings, addDays(e.date, -60), addDays(end, 60)).some((r) => e.date <= r.end && end >= r.start);
    if (!covered) out.push({ start: e.date, end, event: e });
  }
  return out;
}

/** Presupuesto (céntimos PEN) de una partida en un rango. */
export function itemBudget(state, item, from, to, dayCity) {
  if (item.archived) return 0;
  const days = daysInRange(from, to);
  const cityOf = dayCity || ((d) => cityOn(state, d).city);
  switch (item.rule) {
    case 'monthly': {
      // prorrateo exacto por los días del mes cubiertos
      let total = 0;
      for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) {
        const mEnd = monthEnd(m);
        const a = from > m ? from : m;
        const b = to < mEnd ? to : mEnd;
        const covered = diffDays(a, b) + 1;
        const len = Number(mEnd.slice(8));
        total += mulFrac(item.amount, covered, len);
      }
      return total;
    }
    case 'daily': {
      let n = 0;
      for (const d of days) {
        if (item.dows && !item.dows.includes(weekday(d))) continue;
        if (item.city && cityOf(d) !== item.city) continue;
        n++;
      }
      return item.amount * n;
    }
    case 'weekly': {
      const n = days.filter((d) => !item.city || cityOf(d) === item.city).length;
      return mulFrac(item.amount, n, 7);
    }
    case 'everyN': {
      const n = days.filter((d) => !item.city || cityOf(d) === item.city).length;
      return mulFrac(item.amount, n, item.everyN || 30);
    }
    case 'perEvent':
      return item.amount * tripOccurrences(state, item.eventType, from, to).length;
    default:
      return 0;
  }
}

/** Presupuesto vs ejecución por categoría en [from, to]. */
export function budgetReport(state, from, to, asOf = to) {
  const cache = {};
  const dayCity = (d) => (cache[d] ||= cityOn(state, d).city);
  const items = state.budgetItems.filter((i) => !i.archived).map((i) => ({ ...i, budget: itemBudget(state, i, from, to, dayCity) }));
  const res = results(state, from, to);
  const cats = {};
  for (const i of items) {
    const c = (cats[i.category] ||= { category: i.category, budget: 0, budgetToDate: 0, spent: 0, items: [] });
    c.budget += i.budget;
    c.items.push(i);
  }
  // presupuesto devengado hasta la fecha de corte (para compensaciones dentro de la categoría)
  if (asOf >= from) {
    const cut = asOf < to ? asOf : to;
    for (const i of items) cats[i.category].budgetToDate += itemBudget(state, i, from, cut, dayCity);
  }
  for (const [cat, v] of Object.entries(res.byCategory)) {
    const c = (cats[cat] ||= { category: cat, budget: 0, budgetToDate: 0, spent: 0, items: [] });
    c.spent += v;
  }
  const list = Object.values(cats).map((c) => ({ ...c, remaining: c.budget - c.spent, toDateBalance: c.budgetToDate - c.spent }));
  const total = list.reduce((t, c) => t + c.budget, 0);
  const spent = list.reduce((t, c) => t + c.spent, 0);
  return { from, to, categories: list.sort((a, b) => b.budget - a.budget), total, spent, remaining: total - spent, income: res.income, expense: res.expense, results: res };
}

/**
 * Proyección de flujo de caja (estimación) desde hoy hasta hoy+N días.
 * Parte de la liquidez conocida; suma abonos esperados; resta presupuesto futuro y obligaciones pendientes.
 */
export function cashflow(state, today, horizon) {
  const end = addDays(today, horizon);
  const s = state.settings;
  const pos = position(state, today);
  let income = 0;
  for (let m = monthStart(today); m <= end; m = addMonths(m, 1)) {
    const d = dayOfMonth(m, s.payDay);
    if (d > today && d <= end) income += s.monthlyIncome;
  }
  const spend = budgetReport(state, addDays(today, 1), end).total;
  const rate = s.fx.budget;
  let obligations = 0;
  const undated = [];
  for (const o of obligationsPending(state)) {
    if (o.dueDate && o.dueDate > end) continue;
    if (!o.dueDate) undated.push(o);
    obligations += o.pending.PEN + toPen(o.pending.USD, 'USD', rate);
  }
  // Cuotas de financiamientos que vencen en el horizonte (solo las no facturadas aún)
  let installments = 0;
  for (let m = monthStart(addDays(today, 1)); m <= end; m = addMonths(m, 1)) {
    const due = state.accounts.find((a) => a.id === 'ibk-tc')?.card?.dueDay || 15;
    const d = dayOfMonth(m, due);
    if (d > today && d <= end) installments += installmentsInMonth(state, m.slice(0, 7));
  }
  // Pagos de viajes/proyectos pendientes en su fecha de pago (o la del viaje si no hay otra)
  let projects = 0;
  for (const p of activeProjects(state)) {
    const ps = projectSummary(state, p);
    if (ps.payDate > today && ps.payDate <= end) projects += ps.pendingPay;
  }
  const start = pos.liquidity;
  return {
    horizon, end, start, income, spend, obligations, installments, projects,
    final: start + income - spend - obligations - installments - projects,
    finalBeforeStart: income - spend - obligations,
    startComplete: pos.complete,
    undatedObligations: undated.length,
  };
}

export const RULE_LABELS = {
  monthly: 'Mensual (prorrateado por días)',
  daily: 'Diario',
  weekly: 'Semanal',
  everyN: 'Cada N días',
  perEvent: 'Por viaje / descanso',
};

/**
 * Margen diario: presupuesto devengado desde el 1 del mes hasta hoy (incluido) en las categorías con
 * partidas diarias, menos lo gastado en ellas en ese mismo tramo. Los excesos de un día se compensan
 * con los excedentes de otros días de la misma categoría.
 */
export function dailyAllowance(state, today) {
  const from = monthStart(today);
  const cats = [...new Set(state.budgetItems.filter((i) => i.rule === 'daily' && !i.archived).map((i) => i.category))];
  const r = budgetReport(state, from, today, today);
  const todayR = budgetReport(state, today, today, today);
  let accrued = 0, spent = 0, todayBudget = 0, todaySpent = 0;
  for (const c of cats) {
    const x = r.categories.find((y) => y.category === c);
    const t = todayR.categories.find((y) => y.category === c);
    accrued += x?.budget || 0; spent += x?.spent || 0;
    todayBudget += t?.budget || 0; todaySpent += t?.spent || 0;
  }
  return { categories: cats, accrued, spent, available: accrued - spent, todayBudget, todaySpent, carry: accrued - spent - (todayBudget - todaySpent) };
}

/** ¿Falta registrar el abono de remuneración de este mes? */
export function paydayPending(state, today) {
  if (!state.settings.monthlyIncome) return null; // sueldo sin configurar
  const d = dayOfMonth(today, state.settings.payDay);
  if (today < d) return null;
  // Abono ya recibido este mes (aunque esté incluido en el saldo de apertura y no como movimiento)
  if (state.settings.lastPayDate && state.settings.lastPayDate >= monthStart(today)) return null;
  const got = state.transactions.some((t) => t.type === 'income' && t.category === 'remuneracion' && t.date >= monthStart(today) && t.date <= monthEnd(today));
  return got ? null : { date: d, amount: state.settings.monthlyIncome, accountId: state.settings.incomeAccountId };
}
