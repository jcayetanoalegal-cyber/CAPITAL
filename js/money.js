// Aritmética monetaria exacta: los importes se guardan como enteros en céntimos
// y los tipos de cambio como enteros escalados x 1,000,000 (6 decimales).
// Las multiplicaciones usan BigInt para evitar errores de coma flotante.

export const RATE_SCALE = 1_000_000n;

/** Convierte un texto o número ("1,234.56", 1234.56) a céntimos enteros. null si vacío/ inválido. */
export function toCents(input) {
  if (input === null || input === undefined) return null;
  let s = String(input).trim().replace(/\s/g, '').replace(/^S\/|^US\$|^\$/i, '');
  if (s === '') return null;
  // Admite coma decimal si no hay punto: "12,50" -> 12.50
  if (s.includes(',') && !s.includes('.')) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) s = parts[0] + '.' + parts[1];
    else s = s.replace(/,/g, '');
  } else {
    s = s.replace(/,/g, '');
  }
  if (!/^-?\d*(\.\d*)?$/.test(s) || s === '-' || s === '.') return null;
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  const [int = '0', frac = ''] = s.split('.');
  const frac3 = (frac + '000').slice(0, 3);
  let cents = BigInt(int || '0') * 100n + BigInt(frac3.slice(0, 2));
  if (Number(frac3[2]) >= 5) cents += 1n; // redondeo half-up al céntimo
  const n = Number(cents);
  return neg ? -n : n;
}

/** Convierte un tipo de cambio ("3.60") a entero escalado. */
export function toRate(input) {
  if (input === null || input === undefined || String(input).trim() === '') return null;
  const s = String(input).trim().replace(',', '.');
  if (!/^\d*(\.\d*)?$/.test(s)) return null;
  const [int = '0', frac = ''] = s.split('.');
  const r = BigInt(int || '0') * RATE_SCALE + BigInt((frac + '000000').slice(0, 6));
  return r > 0n ? Number(r) : null;
}

export function rateToString(rate) {
  if (rate == null) return '';
  const b = BigInt(rate);
  const int = b / RATE_SCALE;
  let frac = (b % RATE_SCALE).toString().padStart(6, '0').replace(/0+$/, '');
  if (frac.length < 2) frac = frac.padEnd(2, '0');
  return `${int}.${frac}`;
}

function divRound(num, den) {
  // división entera con redondeo half-away-from-zero
  const neg = (num < 0n) !== (den < 0n);
  const a = num < 0n ? -num : num;
  const d = den < 0n ? -den : den;
  let q = a / d;
  if ((a % d) * 2n >= d) q += 1n;
  return neg ? -q : q;
}

/** céntimos USD -> céntimos PEN con un tipo de cambio escalado */
export function usdToPen(usdCents, rate) {
  if (usdCents == null || rate == null) return null;
  return Number(divRound(BigInt(usdCents) * BigInt(rate), RATE_SCALE));
}

export function penToUsd(penCents, rate) {
  if (penCents == null || rate == null) return null;
  return Number(divRound(BigInt(penCents) * RATE_SCALE, BigInt(rate)));
}

/** Convierte a PEN equivalente. */
export function toPen(cents, currency, rate) {
  if (cents == null) return null;
  return currency === 'USD' ? usdToPen(cents, rate) : cents;
}

/** Tipo de cambio efectivo de una operación: PEN / USD */
export function effectiveRate(penCents, usdCents) {
  if (!penCents || !usdCents) return null;
  return Number(divRound(BigInt(Math.abs(penCents)) * RATE_SCALE, BigInt(Math.abs(usdCents))));
}

export function sum(list) {
  let t = 0;
  for (const x of list) t += x || 0;
  return t;
}

/** Multiplica céntimos por una fracción (num/den) con redondeo. */
export function mulFrac(cents, num, den) {
  return Number(divRound(BigInt(cents) * BigInt(num), BigInt(den)));
}

const fmtCache = {};
export function fmt(cents, currency = 'PEN', opts = {}) {
  if (cents == null) return opts.pending ?? 'Pendiente';
  const key = currency + (opts.compact ? 'c' : '');
  const nf = fmtCache[key] ||= new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: opts.compact ? 0 : 2,
    maximumFractionDigits: opts.compact ? 0 : 2,
  });
  const sym = currency === 'USD' ? 'US$' : 'S/';
  const neg = cents < 0;
  const v = nf.format(Math.abs(cents) / 100);
  return `${neg ? '−' : ''}${sym}${v}`;
}

/** Texto para inputs: 123456 -> "1234.56" */
export function centsToInput(cents) {
  if (cents == null) return '';
  const neg = cents < 0;
  const a = Math.abs(cents);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}
