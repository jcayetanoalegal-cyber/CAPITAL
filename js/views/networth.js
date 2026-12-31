// Evolución del patrimonio neto, calculada con tus saldos y movimientos ya registrados.
// Solo lectura: llama a position() (la misma fórmula de Patrimonio) en cada fecha pasada.
import { position } from '../ledger.js';
import { fmt } from '../money.js';
import { fmtDate, addDays, diffDays } from '../dates.js';
import { esc } from '../ui.js';

const MAX_POINTS = 60;

/** Puntos [{date, value}] desde la fecha de tus saldos iniciales hasta hoy. */
export function netWorthHistory(s, today) {
  const start = s.settings.openingDate;
  const span = start ? diffDays(start, today) : 0;
  if (span < 2) return [];
  const step = Math.max(1, Math.ceil(span / MAX_POINTS));
  const out = [];
  for (let d = span; d >= 0; d -= step) { const date = addDays(today, -d); out.push({ date, value: position(s, date).netWorth }); }
  if (out[out.length - 1].date !== today) out.push({ date: today, value: position(s, today).netWorth });
  return out;
}

/** Gráfico compacto. Vacío si todavía no hay ninguna variación que mostrar. */
export function netWorthChart(s, today, { H = 72 } = {}) {
  const pts = netWorthHistory(s, today);
  const vals = pts.map((p) => p.value), max = Math.max(...vals), min = Math.min(...vals);
  if (pts.length < 3 || max === min) return '';
  const W = 344, pad = 6;
  const X = (i) => pad + (i * (W - 2 * pad)) / (pts.length - 1), Y = (v) => pad + ((max - v) * (H - 2 * pad)) / (max - min);
  const line = pts.map((p, i) => `${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1], diff = last.value - pts[0].value;
  const adj = s.transactions.filter((t) => t.type === 'adjust' && t.date >= pts[0].date && t.date <= today).length;
  const since = `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmt(Math.abs(diff))} desde el ${fmtDate(pts[0].date, 'day')}`;
  return `<div class="nw" data-nw='${esc(JSON.stringify(pts.map((p) => [p.date, p.value])))}'>
    <div class="nw-top"><span data-nw-text data-rest="${esc(since)}">${since}</span></div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución del patrimonio neto: ${esc(since)}, mínimo ${fmt(min)}, máximo ${fmt(max)}">
      <polyline class="nw-line" points="${line}"/><line class="nw-cur" y1="0" y2="${H}" x1="-99" x2="-99"/><circle class="nw-dot" r="4.5" cx="${X(pts.length - 1)}" cy="${Y(last.value).toFixed(1)}"/></svg>
    <div class="nw-ends"><span>${fmtDate(pts[0].date, 'day')}</span><span>${adj ? `Incluye ${adj} ajuste${adj > 1 ? 's' : ''} de saldo` : ''}</span><span>Hoy</span></div></div>`;
}

/** Al deslizar el dedo o el cursor se lee la fecha y el valor de cada punto. */
export function bindNetWorth(root) {
  for (const el of root.querySelectorAll('[data-nw]')) {
    const pts = JSON.parse(el.dataset.nw), svg = el.querySelector('svg'), txt = el.querySelector('[data-nw-text]');
    const xy = el.querySelector('.nw-line').getAttribute('points').split(' ').map((p) => p.split(',').map(Number));
    const cur = el.querySelector('.nw-cur'), dot = el.querySelector('.nw-dot');
    const at = (i, on) => { dot.setAttribute('cx', xy[i][0]); dot.setAttribute('cy', xy[i][1]); const x = on ? xy[i][0] : -99; cur.setAttribute('x1', x); cur.setAttribute('x2', x); txt.textContent = on ? `${fmtDate(pts[i][0], 'day')}: ${fmt(pts[i][1])}` : txt.dataset.rest; };
    const move = (e) => { const r = svg.getBoundingClientRect(); at(Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1)))), true); };
    const rest = () => at(pts.length - 1, false);
    svg.addEventListener('pointerdown', move); svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerleave', rest); svg.addEventListener('pointercancel', rest);
  }
}
