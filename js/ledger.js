// Libro mayor: cada transacción se descompone en líneas {accountId, currency, amount}.
// Convención de signos: saldo positivo = activo; saldo negativo = pasivo (tarjetas, préstamos).
// Solo 'expense' e 'income' (y la comisión de un cambio) afectan resultados.
// Transferencias, cambios de moneda, pagos de tarjeta, préstamos y reservas NO son gasto ni ingreso.

import { toPen, sum } from './money.js';
import { inRange } from './dates.js';

export const TX_TYPES = {
  expense: 'Gasto',
  income: 'Ingreso',
  transfer: 'Transferencia',
  exchange: 'Cambio de moneda',
  adjust: 'Ajuste de conciliación',
};

export const ACCOUNT_TYPES = {
  bank: 'Cuenta bancaria',
  cash: 'Efectivo',
  credit: 'Tarjeta de crédito',
  investment: 'Inversión',
  protected: 'Activo protegido (CTS)',
  loan: 'Préstamo',
};

export const isLiquid = (a) => a.type === 'bank' || a.type === 'cash';
export const isLiability = (a) => a.type === 'credit' || a.type === 'loan';

/** Líneas contables de una transacción. */
export function linesOf(tx) {
  const L = [];
  switch (tx.type) {
    case 'expense':
      L.push({ accountId: tx.accountId, currency: tx.currency, amount: -tx.amount });
      break;
    case 'income':
      L.push({ accountId: tx.accountId, currency: tx.currency, amount: tx.amount });
      break;
    case 'transfer':
      L.push({ accountId: tx.accountId, currency: tx.currency, amount: -tx.amount });
      L.push({ accountId: tx.toAccountId, currency: tx.currency, amount: tx.amount });
      break;
    case 'exchange':
      L.push({ accountId: tx.accountId, currency: tx.currency, amount: -tx.amount });
      L.push({ accountId: tx.toAccountId, currency: tx.toCurrency, amount: tx.toAmount });
      if (tx.fee && tx.fee.amount) L.push({ accountId: tx.fee.accountId || tx.accountId, currency: tx.fee.currency, amount: -tx.fee.amount });
      break;
    case 'adjust':
      L.push({ accountId: tx.accountId, currency: tx.currency, amount: tx.amount });
      break;
  }
  return L;
}

/** Validación de una transacción antes de guardarla. Devuelve lista de errores. */
export function validateTx(tx, state) {
  const errs = [];
  const acc = (id) => state.accounts.find((a) => a.id === id);
  if (!TX_TYPES[tx.type]) errs.push('Tipo de movimiento inválido.');
  if (!tx.date || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date)) errs.push('Fecha inválida.');
  if (tx.type !== 'adjust' && !(Number.isInteger(tx.amount) && tx.amount > 0)) errs.push('El importe debe ser mayor que cero.');
  if (tx.type === 'adjust' && !(Number.isInteger(tx.amount) && tx.amount !== 0)) errs.push('El ajuste no puede ser cero.');
  if (!['PEN', 'USD'].includes(tx.currency)) errs.push('Moneda inválida.');
  const from = acc(tx.accountId);
  if (!from) errs.push('Selecciona una cuenta.');
  if (from && !isLiability(from) && from.type !== 'investment' && from.currency !== tx.currency) {
    errs.push(`${from.name} opera en ${from.currency}.`);
  }
  if (tx.type === 'expense' || tx.type === 'income') {
    const cat = state.categories.find((c) => c.id === tx.category);
    if (!cat) errs.push('Selecciona una categoría.');
    else if (cat.kind !== tx.type) errs.push('La categoría no corresponde al tipo de movimiento.');
    if (from && tx.type === 'income' && from.type === 'credit') errs.push('Un ingreso no puede registrarse en una tarjeta de crédito.');
  }
  if (tx.type === 'transfer' || tx.type === 'exchange') {
    const to = acc(tx.toAccountId);
    if (!to) errs.push('Selecciona la cuenta de destino.');
    if (to && tx.toAccountId === tx.accountId && tx.type === 'transfer') errs.push('Origen y destino deben ser distintos.');
    if (tx.type === 'transfer' && to && !isLiability(to) && to.type !== 'investment' && to.currency !== tx.currency) {
      errs.push('Para mover dinero entre monedas usa "Cambio de moneda".');
    }
    if (tx.type === 'exchange') {
      if (!['PEN', 'USD'].includes(tx.toCurrency) || tx.toCurrency === tx.currency) errs.push('El cambio debe ser entre PEN y USD.');
      if (!(Number.isInteger(tx.toAmount) && tx.toAmount > 0)) errs.push('Indica el importe recibido.');
      if (to && !isLiability(to) && to.type !== 'investment' && to.currency !== tx.toCurrency) errs.push(`${to.name} opera en ${to.currency}.`);
    }
  }
  return errs;
}

/** Saldo de apertura por (cuenta, moneda). null = pendiente. */
export function openingOf(account, currency) {
  if (account.type === 'credit') {
    const c = account.card || {};
    const billed = c.billed?.[currency] ?? 0;
    const unb = c.unbilled?.[currency] ?? 0;
    const inst = c.installments?.[currency] ?? 0;
    return -(billed + unb + inst);
  }
  if (account.type === 'loan') {
    if (currency !== account.currency) return 0;
    return account.opening == null ? null : -Math.abs(account.opening);
  }
  if (currency !== account.currency) return 0;
  return account.opening;
}

/** ¿La deuda de la tarjeta está incompleta (consumos no facturados o cuotas sin declarar)? */
export function cardIsPartial(account) {
  if (account.type !== 'credit') return false;
  const c = account.card || {};
  return ['PEN', 'USD'].some((cur) => c.unbilled?.[cur] == null || c.installments?.[cur] == null);
}

export function currenciesOf(account) {
  return account.type === 'credit' ? ['PEN', 'USD'] : [account.currency];
}

/** Calcula saldos de todas las cuentas hasta una fecha (incluida). */
export function balances(state, upTo = '9999-12-31') {
  const map = {};
  for (const a of state.accounts) {
    for (const cur of currenciesOf(a)) {
      map[a.id + ':' + cur] = { accountId: a.id, currency: cur, opening: openingOf(a, cur), movements: 0 };
    }
  }
  for (const tx of state.transactions) {
    if (tx.date > upTo) continue;
    for (const l of linesOf(tx)) {
      const k = l.accountId + ':' + l.currency;
      if (!map[k]) map[k] = { accountId: l.accountId, currency: l.currency, opening: 0, movements: 0 };
      map[k].movements += l.amount;
    }
  }
  for (const k in map) {
    const b = map[k];
    b.value = b.opening == null ? null : b.opening + b.movements;
  }
  return map;
}

export function accountBalance(state, accountId, currency, bal = balances(state)) {
  return bal[accountId + ':' + currency] || { value: 0, opening: 0, movements: 0 };
}

/** Indicadores patrimoniales consolidados en PEN (tipo de cambio de valoración). */
export function position(state, upTo) {
  const rate = state.settings.fx.valuation;
  const bal = balances(state, upTo);
  let liquidity = 0, investments = 0, debt = 0, protectedAssets = 0;
  const pending = [];
  const partial = [];
  const byCurrency = { PEN: 0, USD: 0 };
  for (const a of state.accounts) {
    if (a.archived && !hasMovements(state, a.id)) continue;
    for (const cur of currenciesOf(a)) {
      const b = bal[a.id + ':' + cur];
      if (b.value == null) {
        if (!a.archived) pending.push(a);
        continue;
      }
      const pen = toPen(b.value, cur, rate);
      if (isLiquid(a)) { liquidity += pen; byCurrency[cur] += b.value; }
      else if (a.type === 'investment') investments += pen;
      else if (a.type === 'protected') protectedAssets += pen;
      else if (isLiability(a)) debt += -pen; // deuda positiva
    }
    if (cardIsPartial(a) && !a.archived) partial.push(a);
  }
  const reserved = fundsReserved(state);
  const obligationsDue = obligationsPending(state).reduce((t, o) => t + o.pendingPen, 0);
  return {
    rate,
    liquidity,
    investments,
    debt,
    protectedAssets,
    financialAssets: liquidity + investments + protectedAssets,
    netWorth: liquidity + investments + protectedAssets - debt,
    reserved,
    available: liquidity - reserved,
    freeAfterObligations: liquidity - reserved - obligationsDue,
    obligationsDue,
    byCurrency,
    pending: uniq(pending),
    partial,
    complete: pending.length === 0,
  };
}

function uniq(list) {
  return [...new Map(list.map((a) => [a.id, a])).values()];
}

export function hasMovements(state, accountId) {
  return state.transactions.some((t) => t.accountId === accountId || t.toAccountId === accountId || t.fee?.accountId === accountId);
}

/** Importe en PEN de un movimiento según su tipo de cambio propio (o el de valoración). */
export function txPen(tx, state, amount = tx.amount, currency = tx.currency) {
  return toPen(amount, currency, tx.fxRate || state.settings.fx.valuation);
}

/** Resultados del periodo: ingresos y gastos (en PEN equivalentes). */
export function results(state, from, to) {
  let income = 0, expense = 0;
  const byCategory = {};
  const byCity = {};
  for (const tx of state.transactions) {
    if (!inRange(tx.date, from, to)) continue;
    if (tx.type === 'income') {
      income += txPen(tx, state);
    } else if (tx.type === 'expense') {
      const v = txPen(tx, state);
      expense += v;
      byCategory[tx.category] = (byCategory[tx.category] || 0) + v;
      const city = tx.location || 'Sin ubicación';
      byCity[city] = (byCity[city] || 0) + v;
    } else if (tx.type === 'exchange' && tx.fee?.amount) {
      const v = txPen(tx, state, tx.fee.amount, tx.fee.currency);
      expense += v;
      byCategory.comisiones_cambio = (byCategory.comisiones_cambio || 0) + v;
      const city = tx.location || 'Sin ubicación';
      byCity[city] = (byCity[city] || 0) + v;
    }
  }
  return { income, expense, savings: income - expense, byCategory, byCity };
}

// ---------- Fondos (asignaciones internas, no activos adicionales) ----------

export function fundBalance(state, fundId) {
  return sum(state.fundMoves.filter((m) => m.fundId === fundId).map((m) => m.amount));
}

export function fundsReserved(state) {
  return sum(state.funds.map((f) => fundBalance(state, f.id)));
}

/** Liquidez conocida aún no asignada a ningún fondo. */
export function unassigned(state) {
  const p = position(state);
  return p.liquidity - p.reserved;
}

/**
 * Valida un movimiento de fondo. kind: 'assign' (reservar), 'release' (liberar), 'use' (utilizar).
 * Impide que el mismo dinero se asigne dos veces: lo reservado nunca supera la liquidez conocida.
 */
export function validateFundMove(state, fundId, kind, amount, ignoreMoveId = null) {
  const errs = [];
  if (!(Number.isInteger(amount) && amount > 0)) errs.push('El importe debe ser mayor que cero.');
  const others = ignoreMoveId ? { ...state, fundMoves: state.fundMoves.filter((m) => m.id !== ignoreMoveId) } : state;
  const bal = fundBalance(others, fundId);
  if (kind === 'assign') {
    const free = unassigned(others);
    if (amount > free) errs.push(`Solo hay ${(free / 100).toFixed(2)} PEN de liquidez conocida sin asignar. Registra tus saldos o libera otro fondo.`);
  } else if (amount > bal) {
    errs.push(`El fondo solo tiene ${(bal / 100).toFixed(2)} PEN reservados.`);
  }
  return errs;
}

// ---------- Obligaciones ----------

/** Pagos aplicados a una obligación (transferencias o cambios vinculados). */
export function obligationPaid(state, ob) {
  const paid = { PEN: 0, USD: 0 };
  for (const tx of state.transactions) {
    if (tx.obligationId !== ob.id) continue;
    if (tx.type === 'transfer') paid[tx.currency] += tx.amount;
    if (tx.type === 'exchange') paid[tx.toCurrency] += tx.toAmount;
  }
  return paid;
}

export function obligationsPending(state) {
  const rate = state.settings.fx.valuation;
  return state.obligations.filter((o) => !o.archived).map((o) => {
    const paid = obligationPaid(state, o);
    const pendPEN = Math.max(0, (o.amount.PEN || 0) - paid.PEN);
    const pendUSD = Math.max(0, (o.amount.USD || 0) - paid.USD);
    return { ...o, paid, pending: { PEN: pendPEN, USD: pendUSD }, pendingPen: pendPEN + toPen(pendUSD, 'USD', rate), done: pendPEN === 0 && pendUSD === 0 };
  }).filter((o) => !o.done);
}

export function obligationStatus(state, ob) {
  const paid = obligationPaid(state, ob);
  const pending = { PEN: Math.max(0, (ob.amount.PEN || 0) - paid.PEN), USD: Math.max(0, (ob.amount.USD || 0) - paid.USD) };
  return { paid, pending, done: pending.PEN === 0 && pending.USD === 0 };
}

/** Datos de una tarjeta: línea total, utilizada y disponible (PEN eq.). */
export function cardSummary(state, account, bal = balances(state)) {
  const rate = state.settings.fx.valuation;
  const pen = -(bal[account.id + ':PEN']?.value || 0);
  const usd = -(bal[account.id + ':USD']?.value || 0);
  const used = pen + toPen(usd, 'USD', rate);
  return {
    debtPEN: pen,
    debtUSD: usd,
    used,
    limit: account.limit ?? null,
    available: account.limit == null ? null : account.limit - used,
    utilization: account.limit ? used / account.limit : null,
    partial: cardIsPartial(account),
  };
}
