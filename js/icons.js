// Íconos y tonos de la interfaz: categorías, tipos de movimiento, entidades y menú.
// Solo presentación: los colores e ids guardados en tus datos no se modifican.
import { esc } from './ui.js';

// Trazos de 24×24, todos con el mismo grosor.
const G = {
  comidas: '<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 21v-7h-2.5V8c0-3 1-5 2.5-5z"/>',
  transporte: '<path d="M4 16v-4l2-5.5A2 2 0 0 1 7.9 5h8.2A2 2 0 0 1 18 6.5l2 5.5v4zM4 12h16M6 16v2.5M18 16v2.5"/><path d="M7.5 14h.01M16.5 14h.01"/>',
  vivienda: '<path d="M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5.5h4V20"/>',
  telefonia: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
  suscripciones: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m10.5 9 4 3-4 3z"/>',
  lavanderia: '<rect x="4.5" y="3" width="15" height="18" rx="2.5"/><circle cx="12" cy="13.5" r="4"/><path d="M8 6.5h.01M11 6.5h.01"/>',
  cuidado: '<circle cx="6.5" cy="6.5" r="2.5"/><circle cx="6.5" cy="17.5" r="2.5"/><path d="M8.7 8 20 17M8.7 16 20 7"/>',
  limpieza: '<path d="M9 9h6l1.5 3v7A1.5 1.5 0 0 1 15 20.5H9A1.5 1.5 0 0 1 7.5 19v-7zM10.5 9V6h3v3M10.5 6h-2M13.5 4h3.5"/>',
  pareja: '<path d="M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20z"/>',
  pasajes_terrestres: '<rect x="4.5" y="4" width="15" height="13.5" rx="2.5"/><path d="M4.5 11.5h15M7.5 17.5V20M16.5 17.5V20M8 14.5h.01M16 14.5h.01"/>',
  familia: '<circle cx="8.5" cy="8" r="3"/><circle cx="16.5" cy="9.5" r="2.3"/><path d="M3 19.5c0-3.5 2.3-5.5 5.5-5.5s5.5 2 5.5 5.5M16 14.5c3 0 5 1.7 5 4.5"/>',
  pasajes_aereos: '<path d="M10.5 13.5 3.5 11l1.5-1.5 7 .8L16.5 5.8c1-1 2.7-1.3 3.2-.8s.2 2.2-.8 3.2L14.4 12.7l.8 7-1.5 1.5-2.7-6.7-3 3 .2 2.2-1 1-1.7-3.2L2.3 15.8l1-1 2.2.2z"/>',
  salud: '<path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z"/>',
  compras: '<path d="M5 8h14l1 12.5H4zM8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5"/>',
  extraordinarios: '<path d="M13 3 5 13.5h6L10.5 21 19 10.5h-6.5z"/>',
  intereses: '<path d="M18.5 5.5l-13 13"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  comisiones: '<path d="M3.5 9.5 12 4l8.5 5.5zM5.5 9.5V17M10 9.5V17M14 9.5V17M18.5 9.5V17M3.5 20h17"/>',
  comisiones_cambio: '<path d="M4 8.5h14l-3.5-3.5M20 15.5H6L9.5 19"/>',
  otros_gastos: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  remuneracion: '<rect x="3" y="7.5" width="18" height="12" rx="2.5"/><path d="M8.5 7.5V6A1.5 1.5 0 0 1 10 4.5h4A1.5 1.5 0 0 1 15.5 6v1.5M3 12.5h18"/>',
  intereses_ganados: '<path d="M12 20.5v-9M12 14c0-4-2.5-6-7-6 0 4.5 2.5 6 7 6zM12 11.5c0-4 2.5-6.5 7-7 0 5-2.5 7-7 7z"/>',
  dividendos: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5.5c0 1.7 3.1 3 7 3s7-1.3 7-3V6.5M5 12v5.5c0 1.7 3.1 3 7 3s7-1.3 7-3V12"/>',
  otros_ingresos: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.8"/><path d="M6.5 12h.01M17.5 12h.01"/>',
  // Tipos de movimiento
  expense: '<path d="M7 17 17 7M9 7h8v8"/>', income: '<path d="M17 7 7 17M15 17H7V9"/>',
  transfer: '<path d="M4 8.5h15l-3.5-3.5M20 15.5H5L8.5 19"/>',
  exchange: '<path d="M19.5 10A8 8 0 0 0 5.3 7.5L4 9M4 5v4h4M4.5 14a8 8 0 0 0 14.2 2.5L20 15M20 19v-4h-4"/>',
  adjust: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
  payment: '<path d="M20.5 11V8A2.5 2.5 0 0 0 18 5.5H6A2.5 2.5 0 0 0 3.5 8v8A2.5 2.5 0 0 0 6 18.5h5M3.5 10h17M14.5 17l2.2 2.2 4-4.4"/>',
  // Módulos y menú
  budget: '<path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z"/><path d="M15.5 3.8a8.5 8.5 0 0 1 4.7 4.7h-4.7z"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  bill: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5"/>',
  fund: '<path d="M4 7.5h16v4H4zM5.5 11.5v8h13v-8M10 15h4M7 7.5l2-3.5h6l2 3.5"/>',
  trip: '<path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.5"/>',
  scenario: '<path d="M4 19h16M4 15c4 0 5-8 9-8h6M4 15c5 0 7-2 15-2"/>',
  chart: '<path d="M4 20h16M7 16.5v-5M12 16.5V6M17 16.5V9.5"/>',
  edit: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5"/>',
  shield: '<path d="M12 3.5 5 6v5.5c0 4.3 2.8 7.5 7 9 4.2-1.5 7-4.7 7-9V6zM9 12l2.2 2.2L15.2 10"/>',
  sliders: '<path d="M6 4v6M6 14v6M12 4v3M12 11v9M18 4v9M18 17v3"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="9" r="2"/><circle cx="18" cy="15" r="2"/>',
  cycle: '<path d="M4.5 12A7.5 7.5 0 0 1 18 7.5l1.5 1.5M19.5 5v4h-4M19.5 12A7.5 7.5 0 0 1 6 16.5L4.5 15M4.5 19v-4h4"/>',
  wallet: '<path d="M18 8V5.5H6A2.5 2.5 0 0 0 3.5 8v9.5A2.5 2.5 0 0 0 6 20h14.5V8zM20.5 12H16a2 2 0 0 0 0 4h4.5M3.5 8H18"/>',
  tag: '<path d="M4 4h7.5l8.5 8.5-7.5 7.5L4 11.5zM8 8h.01"/>',
  appearance: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M12 7.5h6.5M12 12h8.5M12 16.5h6.5"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4.5v4h4M12 8v4.5l3 1.5"/>',
  export: '<path d="M12 15V4M8 7.5 12 4l4 3.5M5 13v7h14v-7"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5M13.5 11v5"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M12 8v6M9.5 11.5 12 14l2.5-2.5"/>',
  bolt: '<path d="M13 3 5 13.5h6L10.5 21 19 10.5h-6.5z"/>',
  road: '<path d="M6 21V4M6 5h11l-2.5 3.5L17 12H6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  system: '<rect x="3.5" y="5" width="17" height="11.5" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 6 7.5-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
};

const wrap = (inner, attrs = '') => `<svg class="gl" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${attrs}>${inner}</svg>`;
export const glyph = (k) => (G[k] ? wrap(G[k]) : '');

/** Tono de cada categoría dentro de la paleta. Las que creaste tú conservan su color. */
const TONE = {
  comidas: '#BE8A45', transporte: '#5C86A0', vivienda: '#7B6C98', telefonia: '#6479A6', suscripciones: '#A8647E', lavanderia: '#559698',
  cuidado: '#4F9C88', limpieza: '#7D9C5E', pareja: '#B85A50', pasajes_terrestres: '#B3713F', familia: '#93709A', pasajes_aereos: '#5590B4',
  salud: '#3F8C74', compras: '#75828B', extraordinarios: '#A8463C', intereses: '#96504A', comisiones: '#8A6263', comisiones_cambio: '#9A6A5C',
  otros_gastos: '#89939A', remuneracion: '#2F7F63', intereses_ganados: '#5C9D86', dividendos: '#B2955F', otros_ingresos: '#60A78D',
};
export const catTone = (c) => TONE[c?.id] || c?.color || '#89939A';
const initial = (c) => (c?.name || '?').trim().slice(0, 1).toUpperCase();
/** Ícono de la categoría o, si la creaste tú, su inicial. */
export const catIcon = (c) => glyph(c?.id) || esc(initial(c));
/** El mismo ícono para incrustar en una imagen SVG (Mi panorama). */
export const catInSvg = (c, x, y, size, color) => (G[c?.id]
  ? `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${G[c.id]}</svg>`
  : `<text x="${x + size / 2}" y="${y + size * 0.82}" font-size="${size * 0.8}" font-weight="600" text-anchor="middle" fill="${color}">${esc(initial(c))}</text>`);

export const catAvatar = (c) => `<span class="avatar cat" style="--c:${esc(catTone(c))}">${catIcon(c)}</span>`;
export const typeAvatar = (k) => `<span class="avatar ty ty-${k}">${glyph(k)}</span>`;

/** Sigla y tono por entidad (no se usan logotipos). Las tarjetas de crédito llevan forma de tarjeta. */
const ENTITY = [
  [/interbank/i, 'IBK', '#1D7F62'], [/bbva/i, 'BBVA', '#2F5D8C'], [/\bbcp\b|cr[eé]dito del per/i, 'BCP', '#C0692F'], [/falabella/i, 'BF', '#6F8A35'],
  [/scotia/i, 'SCO', '#A8463C'], [/efectivo/i, 'S/', '#8C7443'],
];
export function entityAvatar(a) {
  const name = a?.institution || a?.name || '?';
  const hit = ENTITY.find(([re]) => re.test(name));
  const mono = a?.type === 'protected' ? 'CTS' : hit?.[1] || name.trim().slice(0, 2).toUpperCase();
  const tone = a?.type === 'protected' ? '#7A6A94' : a?.type === 'investment' ? '#A88C55' : hit?.[2] || '#66757F';
  return `<span class="avatar ent ${a?.type === 'credit' ? 'ent-card' : ''}" style="--c:${tone}" aria-hidden="true"><i>${esc(mono)}</i></span>`;
}
