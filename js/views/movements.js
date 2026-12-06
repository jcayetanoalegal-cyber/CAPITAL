// Movimientos: lista agrupada por día con filtros, edición y exportación CSV.
import { TX_TYPES, balances } from '../ledger.js';
import { fmt } from '../money.js';
import { fmtDate, monthStart, monthEnd, addMonths } from '../dates.js';
import { esc, download, $ } from '../ui.js';
import { movementsCSV } from '../export.js';
import { txRows } from './txlist.js';

const f = { month: null, type: '', account: '', category: '', q: '' };

export function filtered(s, month) {
  const from = monthStart(month), to = monthEnd(month);
  const q = f.q.trim().toLowerCase();
  return s.transactions.filter((t) => t.date >= from && t.date <= to)
    .filter((t) => !f.type || t.type === f.type)
    .filter((t) => !f.account || t.accountId === f.account || t.toAccountId === f.account)
    .filter((t) => !f.category || t.category === f.category)
    .filter((t) => !q || (t.description || '').toLowerCase().includes(q) || String(t.amount / 100).includes(q))
    .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
}

export function render(s, ctx) {
  f.month ||= monthStart(ctx.today);
  const list = filtered(s, f.month);
  const groups = {};
  for (const t of list) (groups[t.date] ||= []).push(t);
  return `
  <div class="topbar"><h1>Movimientos</h1><button class="btn sm" data-csv>CSV</button></div>
  <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
    <button class="btn sm" data-m="-1" aria-label="Mes anterior">‹</button>
    <div style="flex:1;text-align:center;font-weight:650;text-transform:capitalize">${fmtDate(f.month, 'month')}</div>
    <button class="btn sm" data-m="1" aria-label="Mes siguiente">›</button>
  </div>
  <input class="input" type="search" placeholder="Buscar descripción o importe" value="${esc(f.q)}" data-q style="margin-bottom:8px">
  <div class="fields2" style="margin-bottom:4px">
    <select class="input" data-f="type"><option value="">Todos los tipos</option>${Object.entries(TX_TYPES).map(([k, v]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <select class="input" data-f="account"><option value="">Todas las cuentas</option>${s.accounts.map((a) => `<option value="${a.id}" ${f.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
  </div>
  <select class="input" data-f="category" style="margin:6px 0 4px"><option value="">Todas las categorías</option>${s.categories.map((c) => `<option value="${c.id}" ${f.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
  ${f.account ? (() => { const a = s.accounts.find((x) => x.id === f.account); const b = balances(s); const vals = (a.type === 'credit' ? ['PEN', 'USD'] : [a.currency]).map((c) => { const v = b[a.id + ':' + c]?.value; return v == null ? 'Saldo pendiente' : fmt(a.type === 'credit' || a.type === 'loan' ? -v : v, c); }); return `<div class="card" style="display:flex;justify-content:space-between;align-items:center"><div><div class="small muted">${a.type === 'credit' ? 'Deuda actual' : 'Saldo actual'}</div><div style="font-weight:700;font-size:20px" class="num">${vals.join(' · ')}</div></div><span class="small muted">${esc(a.name)}</span></div>`; })() : ''}
  ${list.length ? Object.entries(groups).map(([d, txs]) => `
    <div class="daygroup">${fmtDate(d, 'day')}</div>
    <div class="list">${txRows(s, txs, { accountId: f.account || null, showDate: false })}</div>`).join('') : `<div class="card empty">No hay movimientos ${f.type || f.account || f.category || f.q ? 'con estos filtros' : 'en este mes'}.<br><br><button class="btn primary" data-new>Registrar el primero</button></div>`}
  <p class="small muted" style="text-align:center">${list.length} movimiento(s). Los saldos y obligaciones de apertura no aparecen aquí porque no son gastos.</p>
  `;
}

export function bind(root, s, ctx) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.m) { f.month = addMonths(f.month, Number(b.dataset.m)); ctx.render(); }
    else if (b.dataset.tx) ctx.quickAdd({ id: b.dataset.tx });
    else if (b.hasAttribute('data-new')) ctx.quickAdd();
    else if (b.hasAttribute('data-csv')) download(`capital-movimientos-${f.month.slice(0, 7)}.csv`, movementsCSV(s, filtered(s, f.month)), 'text/csv;charset=utf-8');
  });
  for (const sel of root.querySelectorAll('[data-f]')) sel.addEventListener('change', () => { f[sel.dataset.f] = sel.value; ctx.render(); });
  const q = $('[data-q]', root);
  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { f.q = q.value; ctx.render(); const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); });
}
