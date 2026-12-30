// "Mi mes" en Inicio: selector de mes, totales y una barra de color por categoría.
import { budgetReport } from '../budget.js';
import { fmt } from '../money.js';
import { fmtDate, monthStart, monthEnd, addMonths } from '../dates.js';
import { esc, bar } from '../ui.js';
import { catIcon } from '../caticons.js';

const TOP = 4;
const ui = { offset: 0, all: false };

/** Categorías del mes: primero lo gastado (mayor a menor) y luego lo presupuestado sin usar. */
export function monthRows(s, from, to) {
  return budgetReport(s, from, to, to).categories
    .filter((c) => c.spent > 0 || c.budget > 0)
    .sort((a, b) => b.spent - a.spent || b.budget - a.budget);
}

export function monthCard(s, today) {
  const from = addMonths(monthStart(today), ui.offset), to = monthEnd(from);
  const r = budgetReport(s, from, to, to);
  const rows = monthRows(s, from, to);
  const shown = ui.all ? rows : rows.slice(0, TOP);
  const maxSpent = Math.max(1, ...rows.map((c) => c.spent));
  const left = r.income - r.expense;
  return `
  <div class="section-title"><span class="cap">${fmtDate(from, 'month')}</span><span class="mm-nav"><button data-mm="-1" aria-label="Mes anterior">‹</button><button data-mm="1" aria-label="Mes siguiente" ${ui.offset >= 0 ? 'disabled' : ''}>›</button></span></div>
  <div class="card mm-sum sum-exp">
    <div class="mm-label">Gastaste</div>
    <div class="mm-num num exp" data-anim="mm.exp${ui.offset}" data-v="${r.expense}">${fmt(r.expense)}</div>
    ${bar(r.spent, r.total)}
    <div class="mm-note">${r.remaining < 0 ? `<b class="neg">Te pasaste ${fmt(-r.remaining)}</b>` : `<b>Quedan ${fmt(r.remaining)}</b>`} de ${fmt(r.total)} presupuestados</div>
    <div class="mm-split"><div><span>Ingresos</span><b class="num inc">${fmt(r.income)}</b></div><div><span>Balance</span><b class="num ${left < 0 ? 'neg' : ''}">${fmt(left)}</b></div></div>
  </div>
  <div class="mm-bars">
    ${shown.map((c) => {
      const cat = s.categories.find((x) => x.id === c.category) || { id: c.category, name: c.category, color: '#94A3B8' };
      const over = c.budget > 0 && c.spent > c.budget;
      const pct = c.budget > 0 ? Math.min(100, (c.spent / c.budget) * 100) : (c.spent / maxSpent) * 100;
      const note = c.budget > 0 ? (over ? `Te pasaste ${fmt(c.spent - c.budget)}` : `Quedan ${fmt(c.budget - c.spent)}`) : 'Sin presupuesto';
      return `<button class="mm-bar ${c.spent ? '' : 'empty'}" data-mm-cat="${esc(c.category)}" data-month="${from}" style="--c:${esc(cat.color)};--p:${pct.toFixed(1)}%">
        <span class="ic">${catIcon(cat)}</span><span class="tx"><b>${esc(cat.name)}</b><small class="${over ? 'over' : ''}">${note}</small></span><span class="num am">${fmt(c.spent)}</span></button>`;
    }).join('')}
    ${rows.length > TOP ? `<button class="link" data-mm-all>${ui.all ? 'Ver menos' : `Ver todas (${rows.length})`}</button>` : ''}
  </div>`;
}

/** Devuelve true si el toque era de esta tarjeta. */
export function monthClick(e, openCategory, rerender) {
  const nav = e.target.closest('[data-mm]');
  if (nav) { ui.offset = Math.min(0, ui.offset + Number(nav.dataset.mm)); rerender(); return true; }
  if (e.target.closest('[data-mm-all]')) { ui.all = !ui.all; rerender(); return true; }
  const c = e.target.closest('[data-mm-cat]');
  if (c) { openCategory(c.dataset.mmCat, c.dataset.month); return true; }
  return false;
}
