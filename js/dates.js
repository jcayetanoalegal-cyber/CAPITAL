// Fechas como texto ISO 'YYYY-MM-DD' en la zona America/Lima (UTC-5, sin horario de verano).
export const TZ = 'America/Lima';

export function today() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parts; // en-CA => YYYY-MM-DD
}

function toUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function fromUTC(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}
export function addDays(iso, n) {
  return fromUTC(toUTC(iso) + n * 86400000);
}
export function diffDays(a, b) {
  // b - a en días
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}
export function weekday(iso) {
  return new Date(toUTC(iso)).getUTCDay(); // 0 = domingo
}
export function monthStart(iso) {
  return iso.slice(0, 8) + '01';
}
export function monthEnd(iso) {
  const [y, m] = iso.split('-').map(Number);
  return fromUTC(Date.UTC(y, m, 0));
}
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return fromUTC(target.getTime());
}
export function daysInRange(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
export function inRange(iso, from, to) {
  return iso >= from && iso <= to;
}
/** Día X del mes de `iso`, ajustado al último día si no existe. */
export function dayOfMonth(iso, day) {
  const end = monthEnd(iso);
  const last = Number(end.slice(8));
  return iso.slice(0, 8) + String(Math.min(day, last)).padStart(2, '0');
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export function fmtDate(iso, style = 'short') {
  if (!iso) return 'Sin fecha';
  const [y, m, d] = iso.split('-').map(Number);
  if (style === 'short') return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  if (style === 'day') return `${DOW[weekday(iso)]} ${d} ${MONTHS[m - 1].slice(0, 3)}`;
  if (style === 'month') return `${MONTHS[m - 1]} ${y}`;
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
}
export const MONTH_NAMES = MONTHS;
export const DOW_NAMES = DOW;
