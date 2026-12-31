// Filas compartidas: avisos y pagos con su urgencia.
import { fmt } from '../money.js';
import { fmtDate, diffDays } from '../dates.js';
import { esc } from '../ui.js';
import { entityAvatar } from '../icons.js';

export const alertRow = (a) => `<div class="row alert ${a.level}"><span class="sig ${a.level}"></span><div class="main small-text">${a.html}</div></div>`;

/** Texto y urgencia de un vencimiento: rojo solo si está vencido o vence en 7 días o menos. */
export function dueLabel(dueDate, today) {
  if (!dueDate) return { text: 'Falta la fecha de pago', level: 'warn' };
  const n = diffDays(today, dueDate);
  if (n < 0) return { text: `Venció el ${fmtDate(dueDate, 'day')}`, level: 'crit' };
  if (n === 0) return { text: 'Vence hoy', level: 'crit' };
  if (n === 1) return { text: 'Vence mañana', level: 'crit' };
  return { text: `Vence en ${n} días · ${fmtDate(dueDate, 'day')}`, level: n <= 7 ? 'crit' : '' };
}

export function dueRow(o, today, attr) {
  const d = dueLabel(o.dueDate, today);
  const title = o.title.split(' · ')[0].replace('Pago exigible ', '');
  return `<button class="row" ${attr}="${esc(o.id)}">${entityAvatar({ institution: title, type: 'credit' })}<div class="main"><div class="title">${esc(title)}</div><div class="meta ${d.level === 'crit' ? 'neg strong' : d.level === 'warn' ? 'warn' : ''}">${d.text}</div></div>
    <div class="end"><div class="amount due">${fmt(o.pending.PEN)}</div>${o.pending.USD ? `<div class="amount due">${fmt(o.pending.USD, 'USD')}</div>` : ''}</div></button>`;
}
