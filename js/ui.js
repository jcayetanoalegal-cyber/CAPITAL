// Utilidades de interfaz: escape, hojas modales, avisos, descargas y gráficos SVG sencillos.
import { fmt } from './money.js';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function money(cents, cur = 'PEN', opts = {}) {
  if (cents == null) return `<span class="badge pend">Pendiente</span>`;
  const cls = opts.sign ? (cents > 0 ? 'pos' : cents < 0 ? 'neg' : '') : '';
  const txt = fmt(cents, cur, opts);
  return `<span class="amount ${cls}">${opts.sign && cents > 0 ? '+' : ''}${txt}</span>`;
}

export const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg>',
  plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/></svg>',
  wealth: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><path d="M6 16v-5M11 16V8M16 16v-3M21 4l-5 5-4-3-6 5"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

// ---------- Hoja modal ----------
let sheetEl, scrimEl, onCloseCb;
export function openSheet(title, html, { onClose, onMount } = {}) {
  closeSheet(true);
  scrimEl = document.createElement('div');
  scrimEl.className = 'scrim';
  sheetEl = document.createElement('div');
  sheetEl.className = 'sheet';
  sheetEl.setAttribute('role', 'dialog');
  sheetEl.setAttribute('aria-label', title);
  sheetEl.innerHTML = `<div class="grab"></div><header><h2>${esc(title)}</h2><button class="link" data-close aria-label="Cerrar">${ICONS.close}</button></header><div class="sheet-body">${html}</div>`;
  document.body.append(scrimEl, sheetEl);
  document.body.style.overflow = 'hidden';
  scrimEl.addEventListener('click', () => closeSheet());
  sheetEl.querySelector('[data-close]').addEventListener('click', () => closeSheet());
  onCloseCb = onClose;
  requestAnimationFrame(() => { scrimEl.classList.add('show'); sheetEl.classList.add('show'); });
  onMount?.(sheetEl);
  return sheetEl;
}
export function closeSheet(immediate = false) {
  if (!sheetEl) return;
  const s = sheetEl, c = scrimEl;
  sheetEl = scrimEl = null;
  document.body.style.overflow = '';
  if (immediate) { s.remove(); c.remove(); }
  else { s.classList.remove('show'); c.classList.remove('show'); setTimeout(() => { s.remove(); c.remove(); }, 260); }
  const cb = onCloseCb; onCloseCb = null; cb?.();
}

let toastT;
export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2200);
}

/** Aviso con botón Deshacer (6 segundos). */
export function toastUndo(msg, onUndo) {
  $('.toast-undo')?.remove();
  const t = document.createElement('div');
  t.className = 'toast-undo'; t.setAttribute('role', 'status');
  t.innerHTML = `<span class="ok">✓</span><span class="msg">${esc(msg)}</span><button type="button">Deshacer</button>`;
  document.body.append(t);
  const timer = setTimeout(() => t.remove(), 6000);
  t.querySelector('button').addEventListener('click', () => { clearTimeout(timer); t.remove(); onUndo(); });
}

export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

export function confirmSheet(title, message, okLabel = 'Confirmar', danger = false) {
  return new Promise((resolve) => {
    let done = false;
    openSheet(title, `<p class="small" style="color:var(--text-2)">${message}</p><div class="btnrow"><button class="btn" data-no>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(okLabel)}</button></div>`, {
      onClose: () => { if (!done) resolve(false); },
      onMount: (el) => {
        el.querySelector('[data-no]').onclick = () => closeSheet();
        el.querySelector('[data-yes]').onclick = () => { done = true; resolve(true); closeSheet(); };
      },
    });
  });
}

export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}

export function bar(value, total) {
  if (!total || total <= 0) return `<div class="bar"><i style="width:0"></i></div>`;
  const pct = Math.max(0, Math.min(100, (value / total) * 100));
  const cls = value > total ? 'over' : pct > 85 ? 'warn' : '';
  return `<div class="bar ${cls}" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>`;
}

/** Barras horizontales de comparación (p.ej. presupuesto vs real) */
export function hbars(rows, cur = 'PEN') {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.a || 0, r.b || 0)));
  return rows.map((r) => `
    <div style="margin:8px 0">
      <div style="display:flex;justify-content:space-between;font-size:var(--t-apoyo)"><span>${esc(r.label)}</span><span class="num">${fmt(r.a, cur)}${r.b != null ? ` <span class="muted">/ ${fmt(r.b, cur)}</span>` : ''}</span></div>
      <div class="bar ${r.b != null && r.a > r.b ? 'over' : ''}"><i style="width:${((r.a || 0) / max) * 100}%;${r.color ? `background:${r.color}` : ''}"></i></div>
    </div>`).join('');
}

/** Gráfico de columnas simple (ingresos vs gastos por mes). */
export function columns(series, { height = 150 } = {}) {
  const W = 320, H = height, pad = 22;
  const max = Math.max(1, ...series.flatMap((s) => [s.income, s.expense]));
  const bw = (W - pad) / series.length;
  let g = '';
  series.forEach((s, i) => {
    const x = pad + i * bw;
    const hi = ((H - 20) * s.income) / max;
    const he = ((H - 20) * s.expense) / max;
    g += `<rect x="${x + bw * 0.15}" y="${H - 16 - hi}" width="${bw * 0.32}" height="${hi}" rx="3" fill="var(--inc-fill)"><title>Ingresos ${fmt(s.income)}</title></rect>`;
    g += `<rect x="${x + bw * 0.52}" y="${H - 16 - he}" width="${bw * 0.32}" height="${he}" rx="3" fill="var(--exp-fill)"><title>Gastos ${fmt(s.expense)}</title></rect>`;
    g += `<text x="${x + bw / 2}" y="${H - 2}" text-anchor="middle">${esc(s.label)}</text>`;
  });
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ingresos y gastos por mes"><line class="axis" x1="${pad}" x2="${W}" y1="${H - 16}" y2="${H - 16}"/>${g}</svg></div>`;
}

// Cifras que se actualizan con una transición breve al cambiar (registro, edición, restauración).
const lastValues = new Map();
export function animateNumbers(root) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const el of root.querySelectorAll('[data-anim]')) {
    const key = el.dataset.anim, to = Number(el.dataset.v), cur = el.dataset.cur || 'PEN';
    const from = lastValues.get(key);
    lastValues.set(key, to);
    if (from == null || from === to || reduce) continue;
    el.classList.add(to > from ? 'up' : 'down');
    const t0 = performance.now(), dur = 600;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
      el.textContent = fmt(Math.round(from + (to - from) * e), cur);
      if (k < 1) requestAnimationFrame(step); else setTimeout(() => el.classList.remove('up', 'down'), 600);
    };
    requestAnimationFrame(step);
  }
}
