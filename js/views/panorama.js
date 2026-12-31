// "Mi panorama": estadísticas a pantalla completa. Cada página es una sola imagen SVG, así que lo que
// se ve es exactamente lo que se guarda o comparte.
import * as store from '../store.js';
import { moneySplit, monthUse, savings, goals, nextGoal, suggestedGoal, goalFor, savingsGoal } from '../panorama.js';
import { fmt, toCents, centsToInput } from '../money.js';
import { fmtDate, monthStart, monthEnd, addDays, weekday } from '../dates.js';
import { catInSvg, catTone } from '../icons.js';
import { esc, toast, openSheet, closeSheet, download, ICONS } from '../ui.js';

const W = 440;
const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', Inter, 'Segoe UI', Roboto, system-ui, sans-serif";
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
// Colores en hexadecimal (y no variables CSS) porque estas páginas se exportan como imagen. Misma paleta que css/tokens.css.
const PAL = {
  light: {
    money: { bg: '#103D30', ink: '#F5F3EB', sub: '#BCCFC5', track: '#F5F3EB24' },
    month: { bg: '#F5F3EB', ink: '#171C21', sub: '#5A6268', track: '#171C2117', main: '#1B5A47', over: '#A3211B' },
    cats: { bg: '#FFFFFF', ink: '#171C21', sub: '#5A6268', track: '#171C2114', over: '#A3211B' },
    save: { bg: '#F5F3EB', ink: '#171C21', sub: '#5A6268', track: '#171C2117', rings: ['#103D30', '#B2955F', '#4F9C82'], over: '#A3211B' },
    goals: { bg: '#171C21', ink: '#F5F3EB', sub: '#B1B8BD', track: '#F5F3EB24', main: '#C5AB7C' },
  },
  dark: {
    money: { bg: '#0D2B22', ink: '#F5F3EB', sub: '#B3C8BE', track: '#F5F3EB24' },
    month: { bg: '#0E1215', ink: '#F0EEE6', sub: '#A3ABB0', track: '#F5F3EB1F', main: '#72B49C', over: '#FF8D7E' },
    cats: { bg: '#171C21', ink: '#F0EEE6', sub: '#A3ABB0', track: '#F5F3EB1F', over: '#FF8D7E' },
    save: { bg: '#0E1215', ink: '#F0EEE6', sub: '#A3ABB0', track: '#F5F3EB1F', rings: ['#3E8A70', '#C5AB7C', '#8CCBB4'], over: '#FF8D7E' },
    goals: { bg: '#171C21', ink: '#F5F3EB', sub: '#B1B8BD', track: '#F5F3EB24', main: '#C5AB7C' },
  },
};

// ---------- Piezas de dibujo ----------
const T = (x, y, s, { size = 16, w = 400, fill, a = 'start', max } = {}) => {
  const fit = max ? Math.min(size, Math.floor(max / (String(s).length * (w >= 600 ? 0.6 : 0.54)))) : size;
  return `<text x="${x}" y="${y}" font-size="${fit}" font-weight="${w}" fill="${fill}" text-anchor="${a}"${fit >= 32 ? ' letter-spacing="-.02em"' : ''}>${esc(s)}</text>`;
};
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
/** Arco de anillo: empieza en `start` (0–1) y ocupa `part`. */
const arc = (cx, cy, r, sw, color, part, start = 0, cap = 'round') => {
  if (part <= 0) return '';
  const c = 2 * Math.PI * r, len = c * Math.min(1, part);
  return `<circle class="arc" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="${part >= 1 ? 'butt' : cap}" stroke-dasharray="${len.toFixed(1)} ${(c + 1).toFixed(1)}" style="--len:${len.toFixed(1)}" transform="rotate(${(-90 + start * 360).toFixed(2)} ${cx} ${cy})"/>`;
};
const track = (cx, cy, r, sw, color) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}"/>`;
const hbar = (x, y, w, h, color, trackC, part) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${trackC}"/>${part > 0 ? `<rect class="grow" x="${x}" y="${y}" width="${Math.max(h, w * Math.min(1, part)).toFixed(1)}" height="${h}" rx="${h / 2}" fill="${color}"/>` : ''}`;
const warnIcon = (x, y, color) => `<path transform="translate(${x} ${y})" fill="${color}" fill-rule="evenodd" d="M6.9 1.6a1.3 1.3 0 0 1 2.2 0l6 10.2a1.3 1.3 0 0 1-1.1 2H2a1.3 1.3 0 0 1-1.1-2zM7.3 5v4h1.4V5zm0 5.4v1.4h1.4v-1.4z"/>`;
const legendRow = (y, color, name, value, c) => `<circle cx="32" cy="${y - 6}" r="8" fill="${color}"/>${T(56, y, name, { fill: c.ink })}${T(416, y, value, { w: 700, fill: c.ink, a: 'end' })}`;
const head = (y, title, sub, c) => T(24, y + 24, title, { size: 32, w: 700, fill: c.ink, max: 392 }) + T(24, y + 56, sub, { fill: c.sub, max: 392 });

// ---------- Páginas ----------
// Cada una recibe la zona útil: y0 (bajo los controles) e y1 (sobre los botones).
const PAGES = [
  { id: 'money', label: 'Cuánto tengo', draw(s, t, c, y0, y1) {
    const m = moneySplit(s, t), p = m.p, seg = { free: '#72B49C', due: '#8FB3C9', reserved: '#C5AB7C' };
    const rowsY = y1 - 5 * 32, top = y0 + 72, r = Math.min(128, (rowsY - 24 - top) / 2 - 16), cy = (top + rowsY - 16) / 2;
    const f = (v) => (m.liq ? v / m.liq : 0);
    const freePct = Math.round(f(m.free) * 100);
    return head(y0, 'Tu dinero', p.complete ? 'Lo que tienes hoy en cuentas y efectivo' : `Aproximado: falta el saldo de ${p.pending.length} cuenta${p.pending.length > 1 ? 's' : ''}`, c)
      + track(220, cy, r, 24, c.track)
      + arc(220, cy, r, 24, seg.free, f(m.free), 0, 'butt') + arc(220, cy, r, 24, seg.due, f(m.due), f(m.free), 'butt') + arc(220, cy, r, 24, seg.reserved, f(m.reserved), f(m.free) + f(m.due), 'butt')
      + T(220, cy + 4, fmt(p.liquidity, 'PEN', { compact: true }), { size: 48, w: 700, fill: c.ink, a: 'middle', max: 2 * r - 48 })
      + T(220, cy + 36, m.short ? `Te faltan ${fmt(m.short, 'PEN', { compact: true })}` : `${freePct}% está libre`, { w: 600, fill: m.short ? '#F2A79B' : seg.free, a: 'middle' })
      + legendRow(rowsY + 24, seg.free, 'Libre para usar', fmt(m.free), c)
      + legendRow(rowsY + 56, seg.due, 'Para pagos pendientes', fmt(p.obligationsDue), c)
      + legendRow(rowsY + 88, seg.reserved, 'Reservado en fondos', fmt(p.reserved), c)
      + `<rect x="24" y="${rowsY + 104}" width="392" height="1" fill="${c.track}"/>`
      + T(24, rowsY + 136, `Debes ${fmt(p.debt)}`, { size: 14, fill: c.sub }) + T(416, rowsY + 136, `Patrimonio neto ${fmt(p.netWorth)}`, { size: 14, fill: c.sub, a: 'end' });
  } },
  { id: 'month', label: 'Presupuesto', draw(s, t, c, y0, y1) {
    const m = monthUse(s, t), rowsY = y1 - 112, top = y0 + 72, r = Math.min(152, (rowsY - 56 - top) / 2 - 20), cy = (top + rowsY - 40) / 2;
    const color = m.state === 'over' ? c.over : c.main;
    const ang = (m.elapsed / 100) * 2 * Math.PI, px = (k) => (220 + Math.sin(ang) * k).toFixed(1), py = (k) => (cy - Math.cos(ang) * k).toFixed(1);
    const verdict = !m.total ? 'Aún no tienes presupuesto' : !m.spent ? 'Aún no registras gastos' : m.state === 'over' ? `Te pasaste ${fmt(-m.remaining)}` : m.state === 'fast' ? 'Vas más rápido que el mes' : 'Vas bien con tu presupuesto';
    const col = (x, a, name, v, w = 700) => T(x, rowsY + 48, name, { size: 14, fill: c.sub, a }) + T(x, rowsY + 80, v, { size: 24, w, fill: c.ink, a, max: 128 });
    return head(y0, 'Gastado este mes', fmtDate(monthStart(t), 'month').replace(/^./, (x) => x.toUpperCase()), c)
      + track(220, cy, r, 32, c.track) + arc(220, cy, r, 32, color, m.used / 100)
      + `<line x1="${px(r - 24)}" y1="${py(r - 24)}" x2="${px(r + 24)}" y2="${py(r + 24)}" stroke="${c.ink}" stroke-width="4" stroke-linecap="round"/>`
      + T(220, cy + 16, `${m.used}%`, { size: 72, w: 700, fill: c.ink, a: 'middle', max: 2 * r - 56 }) + T(220, cy + 48, 'de tu presupuesto', { fill: c.sub, a: 'middle' })
      + T(220, rowsY - 8, verdict, { size: 20, w: 700, fill: m.state === 'over' ? c.over : c.ink, a: 'middle' }) + T(220, rowsY + 16, `La raya marca hoy: ya pasó el ${m.elapsed}% del mes`, { size: 14, fill: c.sub, a: 'middle' })
      + col(24, 'start', 'Presupuesto', fmt(m.total, 'PEN', { compact: true })) + col(220, 'middle', 'Usado', fmt(m.spent, 'PEN', { compact: true })) + col(416, 'end', m.remaining < 0 ? 'De más' : 'Te queda', fmt(Math.abs(m.remaining), 'PEN', { compact: true }));
  } },
  { id: 'cats', label: 'En qué gasté', draw(s, t, c, y0, y1) {
    const m = monthUse(s, t), top = y0 + 80, n = Math.min(6, Math.floor((y1 - top) / 72)), rows = m.categories.slice(0, n), max = Math.max(1, ...rows.map((x) => x.spent));
    const h = Math.min(96, (y1 - top) / n);
    if (!rows.length) return head(y0, 'En qué se va', 'Aún no registras gastos este mes', c);
    return head(y0, 'En qué se va', `${m.categories.length > n ? `Tus ${n} gastos más grandes del mes` : 'Tus gastos del mes'}`, c) + rows.map((x, i) => {
      const cat = s.categories.find((k) => k.id === x.category) || { id: x.category, name: x.category }, y = top + i * h, over = x.budget > 0 && x.spent > x.budget;
      const share = m.spent ? Math.round((x.spent / m.spent) * 100) : 0;
      const note = over ? `Te pasaste ${fmt(x.spent - x.budget)}` : x.budget > 0 ? `${Math.round((x.spent / x.budget) * 100)}% de ${fmt(x.budget, 'PEN', { compact: true })}` : 'Sin presupuesto';
      return catInSvg(cat, 22, y + 8, 28, c.ink) + T(64, y + 20, clip(cat.name, 24), { w: 600, fill: c.ink }) + T(416, y + 20, fmt(x.spent), { w: 700, fill: c.ink, a: 'end' })
        + hbar(64, y + 28, 352, 12, over ? c.over : catTone(cat), c.track, x.budget > 0 ? x.spent / x.budget : x.spent / max)
        + (over ? warnIcon(64, y + 45, c.over) : '') + T(over ? 84 : 64, y + 58, note, { size: 14, w: over ? 600 : 400, fill: over ? c.over : c.sub }) + T(416, y + 58, `${share}% del total`, { size: 14, fill: c.sub, a: 'end' });
    }).join('');
  } },
  { id: 'save', label: 'Mi ahorro', edit: true, draw(s, t, c, y0, y1) {
    const v = savings(s, t), daysH = 104, rowsY = y1 - daysH - 128, top = y0 + 72, R = Math.min(120, (rowsY - 8 - top) / 2 - 12), cy = (top + rowsY - 8) / 2, sw = Math.min(24, R / 5);
    const mo = v.parts[0], max = Math.max(1, ...v.days.map((d) => Math.max(d.saved, d.target)));
    const money = (x) => fmt(x, 'PEN', { compact: true }), none = !monthUse(s, t).spent;
    if (!v.goal.amount) return head(y0, 'Tu ahorro', 'Tu presupuesto usa todo tu sueldo: elige tu meta', c);
    return head(y0, 'Tu ahorro', none ? 'Sin gastos registrados este mes: sale más alto que el real' : `Estimado · meta${v.goal.own ? '' : ' sugerida'} de ${money(mo.target)} al mes`, c)
      + v.parts.map((p, i) => { const r = R - i * (sw + 4); return track(220, cy, r, sw, c.track) + arc(220, cy, r, sw, c.rings[i], p.pct / 100); }).join('')
      + T(220, cy + 8, `${mo.pct}%`, { size: 24, w: 700, fill: c.ink, a: 'middle', max: 2 * (R - 2 * (sw + 4)) - sw - 8 })
      + v.parts.map((p, i) => { const y = rowsY + 24 + i * 40; return `<circle cx="32" cy="${y - 6}" r="8" fill="${c.rings[i]}"/>` + T(56, y, p.name, { w: 600, fill: c.ink }) + T(352, y, `${money(p.saved)} de ${money(p.target)}`, { fill: p.saved < 0 ? c.over : c.ink, a: 'end' }) + T(416, y, `${p.pct}%`, { w: 700, fill: c.ink, a: 'end' }); }).join('')
      + v.days.map((d, i) => {
        const x = 24 + i * 56, base = y1 - 24, full = daysH - 40, h = Math.max(4, (Math.max(0, d.saved) / max) * full), g = (d.target / max) * full, ok = d.saved >= d.target;
        return `<rect class="rise" x="${x + 8}" y="${(base - h).toFixed(1)}" width="40" height="${h.toFixed(1)}" rx="${Math.min(8, h / 2)}" fill="${d.saved < 0 ? c.over : ok ? c.rings[2] : c.rings[1]}"/><rect x="${x + 4}" y="${(base - g - 1).toFixed(1)}" width="48" height="2" fill="${c.ink}"/>` + T(x + 28, y1 - 4, d.date === t ? 'Hoy' : ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][weekday(d.date)], { size: 14, w: d.date === t ? 700 : 400, fill: d.date === t ? c.ink : c.sub, a: 'middle' });
      }).join('');
  } },
  { id: 'goals', label: 'Mis objetivos', draw(s, t, c, y0, y1) {
    const g = goals(s, t);
    if (!g.length) return head(y0, 'Tus objetivos', 'Aún no tienes objetivos con monto', c);
    const main = nextGoal(s, g), rest = g.filter((x) => x !== main && x.pct < 100), n = Math.min(4, rest.length), rowsY = y1 - n * 64, top = y0 + 72, r = Math.min(136, (rowsY - 48 - top) / 2 - 16), cy = (top + rowsY - 40) / 2;
    return head(y0, 'Tus objetivos', `Ahora toca: ${main.name}`, c)
      + track(220, cy, r, 24, c.track) + arc(220, cy, r, 24, c.main, main.pct / 100)
      + T(220, cy + 16, `${main.pct}%`, { size: 48, w: 700, fill: c.ink, a: 'middle' })
      + T(220, rowsY - 16, `${fmt(main.now, 'PEN', { compact: true })} de ${fmt(main.target, 'PEN', { compact: true })}`, { size: 20, w: 700, fill: c.ink, a: 'middle' })
      + rest.slice(0, n).map((x, i) => { const y = rowsY + i * 64; return T(24, y + 28, clip(x.name, 34), { w: 600, fill: c.ink }) + T(416, y + 28, `${x.pct}%`, { w: 700, fill: c.ink, a: 'end' }) + hbar(24, y + 36, 392, 8, c.main, c.track, x.pct / 100) + T(24, y + 60, `${fmt(x.now, 'PEN', { compact: true })} de ${fmt(x.target, 'PEN', { compact: true })}`, { size: 14, fill: c.sub }); }).join('');
  } },
];

function svg(page, s, today, H, y0, y1, forImage = false) {
  const c = PAL[isDark() ? 'dark' : 'light'][page.id];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" ${forImage ? `width="${W * 3}" height="${H * 3}"` : 'preserveAspectRatio="xMidYMid meet" role="img"'} aria-label="${page.label}" font-family="${FONT}" style="font-variant-numeric:tabular-nums"><rect width="${W}" height="${H}" fill="${c.bg}"/>${page.draw(s, today, c, y0, y1)}${forImage ? T(24, H - 32, 'CAPITAL', { size: 14, w: 700, fill: c.sub }) + T(416, H - 32, fmtDate(today, 'long'), { size: 14, fill: c.sub, a: 'end' }) : ''}</svg>`;
}

/** Tarjeta de Inicio: tres anillos que siempre están a la vista y abren la pantalla completa. */
export function panoramaCard(s, today) {
  const m = monthUse(s, today), v = savings(s, today).parts[0], g = nextGoal(s, goals(s, today));
  const ring = (page, name, p, color, note, over) => `<button data-pano="${page}"><svg viewBox="0 0 88 88" role="img" aria-label="${name} ${p}%">${track(44, 44, 38, 10, 'var(--track)')}${arc(44, 44, 38, 10, over ? 'var(--neg)' : color, p / 100)}<text x="44" y="50" text-anchor="middle">${p}%</text></svg><b>${name}</b><small>${note}</small></button>`;
  const k = (x) => fmt(x, 'PEN', { compact: true });
  return `<div class="section-title">Cómo vas <button class="link" data-pano="money">Pantalla completa</button></div>
  <div class="card pano">
    ${ring('month', 'Presupuesto', m.used, 'var(--exp-fill)', m.remaining < 0 ? `${k(-m.remaining)} de más` : `quedan ${k(m.remaining)}`, m.remaining < 0)}
    ${ring('save', 'Ahorro', v.pct, 'var(--inc-fill)', v.target ? `de ${k(v.target)}` : 'elige tu meta')}
    ${g ? ring('goals', 'Objetivo', g.pct, 'var(--save-fill)', `de ${k(g.target)}`) : ''}
  </div>`;
}

let el = null, unsub = null;
export function openPanorama(ctx, first = 'money') {
  close();
  el = document.createElement('div');
  el.className = 'pano-full'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Mi panorama'); el.tabIndex = -1;
  el.innerHTML = `<div class="pf-pages"></div><div class="pf-top"><div class="pf-dots">${PAGES.map((p) => `<button data-p="${p.id}" aria-label="${p.label}"><i></i></button>`).join('')}</div><button class="pf-x" data-x aria-label="Cerrar">${ICONS.close}</button></div>
    <div class="pf-bottom"><button data-save>Guardar imagen</button><button data-goal>Cambiar meta</button></div>`;
  document.body.append(el);
  document.body.style.overflow = 'hidden';
  const pages = el.querySelector('.pf-pages');
  let cur = Math.max(0, PAGES.findIndex((p) => p.id === first)), geo;
  const mark = () => {
    const c = PAL[isDark() ? 'dark' : 'light'][PAGES[cur].id];
    el.style.setProperty('--ink', c.ink); el.style.setProperty('--pbg', c.bg);
    el.querySelectorAll('.pf-dots button').forEach((b, i) => { b.classList.toggle('on', i === cur); b.setAttribute('aria-current', i === cur); });
    [...pages.children].forEach((x, i) => { x.classList.toggle('on', i === cur); x.setAttribute('aria-hidden', i !== cur); });
    el.querySelector('[data-goal]').hidden = !PAGES[cur].edit;
  };
  const draw = () => {
    const w = el.clientWidth, h = el.clientHeight, cs = getComputedStyle(el), k = W / w;
    const H = Math.round(Math.max(680, Math.min(960, h * k))), narrow = h * k >= 680 && h * k <= 960;
    const st = narrow ? parseFloat(cs.paddingTop) * k : 0, sb = narrow ? parseFloat(cs.paddingBottom) * k : 0;
    geo = { H, y0: Math.round(st + 72 * (narrow ? k : 1)), y1: Math.round(H - sb - 88 * (narrow ? k : 1)) };
    pages.innerHTML = PAGES.map((p) => `<section style="background:${PAL[isDark() ? 'dark' : 'light'][p.id].bg}">${svg(p, store.get(), ctx.today, geo.H, geo.y0, geo.y1)}</section>`).join('');
    pages.scrollLeft = cur * pages.clientWidth; mark();
  };
  const go = (i) => { i = Math.max(0, Math.min(PAGES.length - 1, i)); pages.scrollTo({ left: i * pages.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  pages.addEventListener('scroll', () => { const i = Math.round(pages.scrollLeft / pages.clientWidth); if (i !== cur && PAGES[i]) { cur = i; mark(); } }, { passive: true });
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-x]')) return close();
    const d = e.target.closest('[data-p]'); if (d) return go(PAGES.findIndex((p) => p.id === d.dataset.p));
    if (e.target.closest('[data-goal]')) return goalSheet(ctx);
    if (e.target.closest('[data-save]')) return saveImage(PAGES[cur], ctx.today, geo);
    const sec = e.target.closest('section'); // tocar el borde pasa de página, como en las historias
    if (sec) { const x = e.clientX / el.clientWidth; if (x > 0.75) go(cur + 1); else if (x < 0.25) go(cur - 1); }
  });
  const key = (e) => { if (document.querySelector('.sheet')) return; if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(cur + 1); if (e.key === 'ArrowLeft') go(cur - 1); };
  addEventListener('keydown', key); addEventListener('resize', draw); addEventListener('hashchange', close);
  const off = store.subscribe((_, err) => { if (!err) draw(); });
  unsub = () => { off(); removeEventListener('keydown', key); removeEventListener('resize', draw); removeEventListener('hashchange', close); };
  draw(); el.focus({ preventScroll: true });
}
function close() { if (!el) return; unsub?.(); el.remove(); el = unsub = null; document.body.style.overflow = ''; }

async function saveImage(page, today, { H, y0, y1 }) {
  const name = `capital-${page.id}-${today}.png`;
  try {
    // En la imagen no hay botones: se recorta el espacio de los controles.
    const cut = y0 - 40, h = y1 + 72 - cut;
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(page, store.get(), today, h, 40, h - 72, true));
    await img.decode();
    const cv = document.createElement('canvas'); cv.width = W * 3; cv.height = h * 3;
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    download(name, blob, 'image/png'); toast('Imagen guardada');
  } catch (e) { if (e?.name !== 'AbortError') toast('No se pudo crear la imagen'); }
}

const PER = { day: 'Al día', week: 'A la semana', month: 'Al mes' };
export function goalSheet(ctx) {
  const s = store.get(), t = ctx.today, g = savingsGoal(s, t), sug = suggestedGoal(s, t);
  let per = g.per;
  openSheet('Tu meta de ahorro', `
    <div class="seg" role="group" aria-label="Cada cuánto">${Object.entries(PER).map(([k, v]) => `<button type="button" data-per="${k}">${v}</button>`).join('')}</div>
    <label class="field" style="margin-top:16px"><span>¿Cuánto quieres ahorrar? (soles)</span><input class="input" data-amt inputmode="decimal" value="${g.amount ? centsToInput(g.amount) : ''}"></label>
    <div class="card kv" data-eq></div>
    <p class="small muted">${sug ? `Sugerida: ${fmt(sug)} al mes. Es tu sueldo menos tu presupuesto y tus cuotas de este mes.` : 'Tu presupuesto y tus cuotas usan todo tu sueldo este mes, así que no hay una meta sugerida.'} El ahorro se mide así: la parte de tu sueldo que toca a esos días, más otros ingresos, menos lo que gastaste.</p>
    <div class="btnrow">${sug ? '<button class="btn" data-sug>Usar la sugerida</button>' : ''}<button class="btn primary" data-ok>Guardar meta</button></div>`, { onMount(sh) {
    const inp = sh.querySelector('[data-amt]');
    const monday = addDays(t, -((weekday(t) + 6) % 7));
    const eq = (cents, p) => ({ day: goalFor({ amount: cents, per: p }, t, t), week: goalFor({ amount: cents, per: p }, monday, addDays(monday, 6)), month: goalFor({ amount: cents, per: p }, monthStart(t), monthEnd(t)) });
    const show = () => {
      sh.querySelectorAll('[data-per]').forEach((b) => { b.classList.toggle('on', b.dataset.per === per); b.setAttribute('aria-pressed', b.dataset.per === per); });
      const v = eq(toCents(inp.value) || 0, per);
      sh.querySelector('[data-eq]').innerHTML = Object.keys(PER).map((k) => `<div><span>${PER[k]}</span><b class="num">${fmt(v[k])}</b></div>`).join('');
    };
    sh.addEventListener('click', (e) => {
      const b = e.target.closest('[data-per]');
      if (b) { const v = eq(toCents(inp.value) || 0, per); per = b.dataset.per; if (v[per]) inp.value = centsToInput(v[per]); show(); }
      if (e.target.closest('[data-sug]')) { store.commit((x) => { delete x.settings.savingsGoal; }); done(); }
      if (e.target.closest('[data-ok]')) { const a = toCents(inp.value); if (!(a > 0)) { toast('Escribe un monto mayor que cero'); return; } store.commit((x) => { x.settings.savingsGoal = { amount: a, per }; }); done(); }
    });
    const done = () => { closeSheet(); if (el) document.body.style.overflow = 'hidden'; toast('Meta guardada'); };
    inp.addEventListener('input', show); show();
  }, onClose: () => { if (el) document.body.style.overflow = 'hidden'; } });
}
