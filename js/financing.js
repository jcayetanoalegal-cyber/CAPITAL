// Financiamientos en cuotas de tarjetas (p.ej. compras sin intereses).
// La compra ya se registró como gasto cuando ocurrió (o es deuda de apertura): aquí solo se
// calcula el cronograma, el saldo pendiente y los compromisos mensuales. Nunca se genera gasto.
import { addMonths } from './dates.js';
import { sum } from './money.js';

/** Cuotas de un financiamiento: cuota redondeada al céntimo; la última absorbe el redondeo. */
export function schedule(fin) {
  const n = fin.n;
  const rate = Number(fin.monthlyRate || 0); // 0 en compras sin intereses
  const out = [];
  if (rate === 0) {
    const base = Math.round(fin.principal / n);
    for (let k = 1; k <= n; k++) {
      out.push({ k, month: addMonths(fin.firstMonth + '-01', k - 1).slice(0, 7), amount: k < n ? base : fin.principal - base * (n - 1), principal: k < n ? base : fin.principal - base * (n - 1), interest: 0 });
    }
  }
  return out;
}

/** Pagos anticipados registrados (transferencias a la tarjeta marcadas con el financiamiento). */
export function prepaid(state, fin) {
  return sum(state.transactions.filter((t) => t.type === 'transfer' && t.financingId === fin.id && t.currency === 'PEN').map((t) => t.amount));
}

/**
 * Cuotas pendientes después de un mes (YYYY-MM), descontando pagos anticipados desde las últimas cuotas.
 * Devuelve la lista con el importe restante de cada cuota.
 */
export function remaining(state, fin, afterMonth = fin.billedThrough) {
  let pre = prepaid(state, fin);
  const list = schedule(fin).filter((q) => q.month > afterMonth).map((q) => ({ ...q }));
  for (let i = list.length - 1; i >= 0 && pre > 0; i--) {
    const take = Math.min(pre, list[i].amount);
    list[i].amount -= take; pre -= take;
  }
  return list.filter((q) => q.amount > 0);
}

export const pendingAfter = (state, fin, month) => sum(remaining(state, fin, month).map((q) => q.amount));

/** Compromiso de cuotas en un mes concreto (todas las tarjetas), sin las ya facturadas. */
export function installmentsInMonth(state, month) {
  let total = 0;
  for (const fin of financings(state)) {
    if (month <= fin.billedThrough) continue;
    // Si ya existe una obligación registrada para ese mes y tarjeta, la cuota está dentro de ella.
    if (state.obligations.some((o) => !o.archived && o.accountId === fin.accountId && o.period === month)) continue;
    total += sum(remaining(state, fin).filter((q) => q.month === month).map((q) => q.amount));
  }
  return total;
}

export function financings(state) {
  return (state.financings || []).filter((f) => !f.archived);
}

/** Resumen de un financiamiento para mostrar. */
export function financingSummary(state, fin) {
  const sch = schedule(fin);
  const rest = remaining(state, fin);
  const paidCount = sch.filter((q) => q.month <= fin.billedThrough).length;
  return {
    fin, schedule: sch, remaining: rest, paidCount, pendingCount: rest.length,
    pending: sum(rest.map((q) => q.amount)), installment: sch[0]?.amount || 0,
    lastMonth: rest.length ? rest[rest.length - 1].month : null, prepaid: prepaid(state, fin),
  };
}

/** Compromiso anual de cuotas pendientes. */
export function yearlyCommitments(state) {
  const by = {};
  for (const fin of financings(state)) for (const q of remaining(state, fin)) by[q.month.slice(0, 4)] = (by[q.month.slice(0, 4)] || 0) + q.amount;
  return by;
}
