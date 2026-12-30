// Lista de movimientos reutilizable (Movimientos, Inicio, detalle de cada cuenta).
import { TX_TYPES, linesOf } from '../ledger.js';
import { fmt, rateToString } from '../money.js';
import { fmtDate } from '../dates.js';
import { esc } from '../ui.js';
import { catIcon } from '../caticons.js';

export function describe(s, tx) {
  const acc = (id) => s.accounts.find((a) => a.id === id)?.name || '—';
  const cat = s.categories.find((c) => c.id === tx.category);
  const method = (s.settings.paymentMethods || []).find((m) => m.id === tx.methodId);
  switch (tx.type) {
    case 'expense': return { title: tx.description || cat?.name || 'Gasto', meta: `${cat?.name || ''} · ${method ? method.name + ' · ' : ''}${acc(tx.accountId)}${tx.fundId ? ' · con fondo' : ''}`, color: cat?.color, sign: -1 };
    case 'income': return { title: tx.description || cat?.name || 'Ingreso', meta: `${cat?.name || ''} · ${acc(tx.accountId)}`, color: cat?.color, sign: 1 };
    case 'transfer': return { title: tx.description || `${acc(tx.accountId)} → ${acc(tx.toAccountId)}`, meta: `${tx.obligationId ? 'Pago de obligación' : 'Transferencia'} · ${acc(tx.accountId)} → ${acc(tx.toAccountId)}`, color: '#64748B', sign: 0 };
    case 'exchange': return { title: tx.description || `Cambio ${tx.currency} → ${tx.toCurrency}`, meta: `${tx.provider || 'Banco'} · T.C. ${rateToString(tx.fxRate)} · recibe ${fmt(tx.toAmount, tx.toCurrency)}${tx.fee?.amount ? ' · comisión ' + fmt(tx.fee.amount, tx.fee.currency) : ''}`, color: '#0EA5E9', sign: 0 };
    case 'adjust': return { title: tx.description || 'Ajuste de conciliación', meta: acc(tx.accountId), color: '#94A3B8', sign: Math.sign(tx.amount) };
  }
  return { title: TX_TYPES[tx.type], meta: '', sign: 0 };
}

/** Filas de movimientos. Con accountId, el signo e importe son los de esa cuenta (entra + / sale −). */
export function txRows(s, txs, { accountId = null, showDate = true } = {}) {
  if (!txs.length) return '<div class="empty">Sin movimientos.</div>';
  return txs.map((t) => {
    const x = describe(s, t);
    let amount = t.amount, cur = t.currency, sign = x.sign;
    if (accountId) {
      const ls = linesOf(t).filter((l) => l.accountId === accountId);
      if (ls.length) { amount = ls.reduce((a, l) => a + l.amount, 0); cur = ls[0].currency; sign = Math.sign(amount); amount = Math.abs(amount); }
    }
    const cls = sign < 0 ? 'exp' : sign > 0 ? 'inc' : '';
    return `<button class="row" data-tx="${t.id}">
      ${t.category ? `<span class="avatar cat" style="--c:${esc(x.color || '#94A3B8')}">${catIcon(s.categories.find((c) => c.id === t.category))}</span>` : `<span class="avatar cat" style="--c:${x.color || '#94A3B8'}">${esc((x.title || '?').slice(0, 1).toUpperCase())}</span>`}
      <div class="main"><div class="title">${esc(x.title)}</div><div class="meta">${showDate ? fmtDate(t.date, 'day') + ' · ' : ''}${esc(x.meta)}</div></div>
      <div class="end"><div class="amount ${cls}">${sign < 0 ? '−' : sign > 0 ? '+' : ''}${fmt(amount, cur)}</div></div>
    </button>`;
  }).join('');
}

export const byRecent = (a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || ''));
