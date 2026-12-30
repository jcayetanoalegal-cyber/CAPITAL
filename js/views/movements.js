// Movimientos: lista agrupada por día con filtros, edición y exportación CSV.
import { TX_TYPES, balances, results } from '../ledger.js';
import { fmt } from '../money.js';
import { fmtDate, monthStart, monthEnd, addMonths } from '../dates.js';
import { esc, download, $ } from '../ui.js';
import { movementsCSV } from '../export.js';
import { txRows } from './txlist.js';

const f = { month: null, type: '', account: '', category: '', q: '', open: false };

/** Abre la lista ya filtrada por categoría y mes (desde las barras de Inicio). */
export function showCategory(category, month) { Object.assign(f, { month, type: '', account: '', category, q: '', open: false }); }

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

/** Total gastado en un grupo de movimientos, en soles. */
const dayOut = (s, txs) => results({ ...s, transactions: txs }, '0000-01-01', '9999-12-31').expense;

export function render(s, ctx) {
  f.month ||= monthStart(ctx.today);
  const list = filtered(s, f.month);
  const tot = results({ ...s, transactions: list }, monthStart(f.month), monthEnd(f.month));
  const active = [f.type, f.account, f.category].filter(Boolean).length;
  const groups = {};
  for (const t of list) (groups[t.date] ||= []).push(t);
  return `
  <div class="topbar"><h1>Movimientos</h1><button class="btn sm" data-csv>Exportar</button></div>
  <div class="monthbar"><button data-m="-1" aria-label="Mes anterior">‹</button><b>${fmtDate(f.month, 'month')}</b><button data-m="1" aria-label="Mes siguiente">›</button></div>
  <div class="card mm-sum"><div class="mm-label">${active ? 'Gastos con estos filtros' : 'Gastaste'}</div><div class="mm-num num exp">${fmt(tot.expense)}</div>
    <div class="mm-split"><div><span>Ingresos</span><b class="num inc">${fmt(tot.income)}</b></div><div><span>Movimientos</span><b class="num">${list.length}</b></div></div></div>
  <div class="searchbar"><input class="input" type="search" placeholder="Buscar" aria-label="Buscar descripción o importe" value="${esc(f.q)}" data-q><button class="btn ${active ? 'primary' : ''}" data-toggle aria-expanded="${f.open}">Filtros${active ? ` (${active})` : ''}</button></div>
  ${f.open ? `<div class="card filters">
    <select class="input" data-f="type" aria-label="Tipo"><option value="">Todos los tipos</option>${Object.entries(TX_TYPES).map(([k, v]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <select class="input" data-f="account" aria-label="Cuenta"><option value="">Todas las cuentas</option>${s.accounts.map((a) => `<option value="${a.id}" ${f.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
    <select class="input" data-f="category" aria-label="Categoría"><option value="">Todas las categorías</option>${s.categories.map((c) => `<option value="${c.id}" ${f.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` : ''}
  ${active ? `<div class="quiet"><button data-clear>Quitar filtros${f.category ? ': ' + esc(s.categories.find((c) => c.id === f.category)?.name || '') : ''}</button></div>` : ''}
  ${f.account ? (() => { const a = s.accounts.find((x) => x.id === f.account); const b = balances(s); const vals = (a.type === 'credit' ? ['PEN', 'USD'] : [a.currency]).map((c) => { const v = b[a.id + ':' + c]?.value; return v == null ? 'Saldo pendiente' : fmt(a.type === 'credit' || a.type === 'loan' ? -v : v, c); }); return `<div class="card" style="display:flex;justify-content:space-between;align-items:center"><div><div class="small muted">${a.type === 'credit' ? 'Deuda actual' : 'Saldo actual'}</div><div style="font-weight:700;font-size:var(--t-seccion)" class="num">${vals.join(' · ')}</div></div><span class="small muted">${esc(a.name)}</span></div>`; })() : ''}
  ${list.length ? Object.entries(groups).map(([d, txs]) => `
    <div class="daygroup"><span>${fmtDate(d, 'day')}</span>${txs.length > 1 && dayOut(s, txs) ? `<span class="num exp">${fmt(dayOut(s, txs))}</span>` : ''}</div>
    <div class="list">${txRows(s, txs, { accountId: f.account || null, showDate: false })}</div>`).join('') : `<div class="card empty">No hay movimientos ${f.type || f.account || f.category || f.q ? 'con estos filtros' : 'en este mes'}.<br><br><button class="btn primary" data-new>Registrar el primero</button></div>`}
  <p class="small muted" style="text-align:center">Los saldos y obligaciones de apertura no aparecen aquí porque no son gastos.</p>
  `;
}

export function bind(root, s, ctx) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.m) { f.month = addMonths(f.month, Number(b.dataset.m)); ctx.render(); }
    else if (b.hasAttribute('data-toggle')) { f.open = !f.open; ctx.render(); }
    else if (b.hasAttribute('data-clear')) { Object.assign(f, { type: '', account: '', category: '' }); ctx.render(); }
    else if (b.dataset.tx) ctx.quickAdd({ id: b.dataset.tx });
    else if (b.hasAttribute('data-new')) ctx.quickAdd();
    else if (b.hasAttribute('data-csv')) download(`capital-movimientos-${f.month.slice(0, 7)}.csv`, movementsCSV(s, filtered(s, f.month)), 'text/csv;charset=utf-8');
  });
  for (const sel of root.querySelectorAll('[data-f]')) sel.addEventListener('change', () => { f[sel.dataset.f] = sel.value; ctx.render(); });
  const q = $('[data-q]', root);
  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { f.q = q.value; ctx.render(); const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); });
}
