// Lee la lista de gastos dictados a Siri (un Atajo los va anotando en una nota) y propone movimientos.
// Cada línea es un gasto: "17 dic 2026, 14:35 | 25 soles almuerzo con yape".
// Nada se registra solo: la pantalla "Gastos de Siri" muestra la lista para confirmar.
import { parseAmount, guessCategory, findDate, findAccount } from './parse.js';

const UNITS = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, dieciséis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21, veintidos: 22, veintidós: 22, veintitres: 23, veintitrés: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintiséis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29 };
const TENS = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const HUNDREDS = { cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900, mil: 1000 };

/** "veinticinco" / "treinta y cinco" / "ciento veinte" -> número (hasta 1999). Siri casi siempre ya escribe cifras. */
function wordsToNumber(text) {
  return text.replace(/\b((?:mil|cien|ciento|\w+ientos|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|veint\w*|dieci\w+|diez|once|doce|trece|catorce|quince|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)(?:\s+(?:y\s+)?(?:cien|ciento|\w+ientos|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|veint\w*|dieci\w+|diez|once|doce|trece|catorce|quince|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve))*)\b(?=\s*(?:sol(?:es)?|lucas?|d[oó]lar(?:es)?|con\s)|\s*$)/gi, (m) => {
    let total = 0, ok = true;
    for (const w of m.toLowerCase().split(/\s+/)) {
      if (w === 'y') continue;
      if (w === 'mil') { total = (total || 1) * 1000; continue; }
      const v = UNITS[w] ?? TENS[w] ?? HUNDREDS[w];
      if (v == null) { ok = false; break; }
      total += v;
    }
    return ok && total ? String(total) : m;
  });
}

/** "un sol" mal oído ("con sol", "um sol") -> "1 sol", solo si no se dijo ninguna otra cifra. */
const fixOneSol = (t) => (/[0-9]/.test(t) ? t : t.replace(/(?<!\p{L})(?:con|um|hun|ún)\s+sol(?!\p{L})/iu, '1 sol'));

const PEN_WORD = /(?:sol(?:es)?|lucas?|nuevos soles|pen)\b/i;
const USD_WORD = /(?:d[oó]lar(?:es)?|usd|us\$)/i;

/** Importe dictado: "25 soles", "S/ 25.50", "25 con 50", "12,5 lucas", "20 dólares". */
function findSpokenAmount(t) {
  let m = t.match(/(S\/\.?|US\$|\$)\s*([0-9][0-9.,]*)/i);
  if (m) return { amount: parseAmount(m[2]), currency: /us|\$/i.test(m[1]) && !/s\//i.test(m[1]) ? 'USD' : 'PEN', raw: m[0] };
  m = t.match(/\b([0-9][0-9.,]*)(?:\s+(?:sol(?:es)?|lucas?|d[oó]lar(?:es)?))?\s+con\s+([0-9]{1,2})\b(?:\s*(?:c[eé]ntimos?|centavos?))?(\s+(?:sol(?:es)?|lucas?|d[oó]lar(?:es)?))?/i);
  if (m) {
    const cents = parseAmount(m[1]) + Number(m[2].padEnd(2, '0').slice(0, 2));
    return { amount: cents, currency: USD_WORD.test(m[0]) ? 'USD' : 'PEN', raw: m[0] };
  }
  m = t.match(/\b([0-9][0-9.,]*)\s*(sol(?:es)?|lucas?|nuevos soles|d[oó]lar(?:es)?|pen|usd)\b/i);
  if (m) return { amount: parseAmount(m[1]), currency: USD_WORD.test(m[2]) ? 'USD' : 'PEN', raw: m[0] };
  m = t.match(/\b([0-9]+(?:[.,][0-9]{1,2})?)\b/);
  if (m) return { amount: parseAmount(m[1]), currency: 'PEN', raw: m[0] };
  return null;
}

const EXTRA_CATS = [
  [/almuerzo|desayuno|cena|lonche|men[uú]|comida|snack|gaseosa|agua|fruta|pan\b|golosina|helado|jugo|caf[eé]|bodega|mercado|super/i, 'comidas'],
  [/mototaxi|colectivo|pasaje urbano|micro|carro|gasolina|combustible|uber|taxi|combi|bus/i, 'transporte'],
  [/pasaje a|bus a|ticket de bus/i, 'pasajes_terrestres'],
  [/medicina|pastilla|doctor|m[eé]dico|consulta/i, 'salud'],
  [/recarga|celular|internet|plan m[oó]vil/i, 'telefonia'],
  [/corte|peluquer|barber/i, 'cuidado'],
  [/detergente|limpieza|jab[oó]n|lej[ií]a/i, 'limpieza'],
  [/ropa|zapatill|polo|regalo/i, 'compras'],
  [/luz|agua potable|alquiler|cuarto|gas\b/i, 'vivienda'],
];

// Como Siri suele escribir los bancos cuando no los entiende bien.
const HEARD = [
  [/inter[\s-]*ban(?:k|c|co|g|que|ck)?|(?<=(?:con|tarjeta|cuenta|d[eé]bito|cr[eé]dito)\s+)inter/, 'interbank'],
  [/b[\s.]*b[\s.]*[vb][\s.]*a\.?|[bv]e\s*[bv]e\s*(?:u[vb]e|[bv]e|v)\s*a|doble\s+(?:b|be|ve)\s*(?:u[vb]e|[bv]e|v)\s*a/, 'BBVA'],
  [/b[\s.]*c[\s.]*p\.?|[bv]e\s*[cs]e\s*pe|banco\s+de\s+cr[eé]dito(?:\s+del\s+per[uú])?/, 'BCP'],
  [/pl[ií][nm]g?|blin/, 'plin'],
  [/(?:ll|y)ap[eé]e?|yapie|ya\s+pe/, 'yape'],
].map(([re, name]) => [new RegExp(`(?<!\\p{L})(?:${re.source})(?!\\p{L})`, 'giu'), name]);

/** "inter bank", "be be uve a", "ve ce pe", "plim" -> nombre correcto del banco o medio de pago. */
export function fixBankNames(text) {
  return HEARD.reduce((t, [re, name]) => t.replace(re, name), text);
}

/** Medio de pago dicho en voz: "con yape", "en efectivo", "con la tarjeta bbva", "con débito interbank". */
function spokenPayment(t, state) {
  const l = t.toLowerCase();
  if (/efectivo|cash|sencillo/.test(l)) return { accountId: 'cash-pen', raw: /(?:en|con|pagu[eé] en)?\s*efectivo/i };
  const m = (state.settings.paymentMethods || []).find((pm) => new RegExp(`\\b${pm.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(l));
  if (m) {
    // "plin con BBVA": si nombras otro banco, manda el banco.
    const named = m.id === 'yape' ? null : findAccount(t, state);
    const inst = (id) => state.accounts.find((a) => a.id === id)?.institution;
    return named && inst(named.accountId) !== inst(m.accountId) ? named : { accountId: m.accountId, methodId: m.id };
  }
  const acc = findAccount(t, state);
  return acc || null;
}

const FILLER = /(?<!\p{L})(?:gast[eé]|pagu[eé]|compr[eé]|me cost[oó]|cost[oó]|sali[oó]|por|de|del|en|el|la|los|las|un|una|con|mi|tarjeta|cr[eé]dito|d[eé]bito|yape|plin|efectivo|sol(?:es)?|lucas?|d[oó]lar(?:es)?|interbank|bbva|bcp|falabella|cmr)(?!\p{L})/giu;

function describeSpoken(t, amtRaw) {
  let d = t.replace(amtRaw || '', ' ').replace(/S\/\.?|US\$|\$/gi, ' ').replace(/[0-9][0-9.,]*/g, ' ');
  d = d.replace(FILLER, ' ').replace(/\s+/g, ' ').trim().replace(/^[,.;:\- ]+|[,.;:\- ]+$/g, '');
  return d ? d[0].toUpperCase() + d.slice(1) : '';
}

/** Huella de una línea para no importarla dos veces. */
export function lineKey(line) {
  const s = line.trim().replace(/\s+/g, ' ').toLowerCase();
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return 'siri-' + h.toString(36);
}

/**
 * Convierte el texto de la nota en propuestas de gasto.
 * Devuelve [{ key, line, ok, tx?, error? }] en el mismo orden de la nota.
 */
export function parseSiriList(text, state, today) {
  if (!text || typeof text !== 'string') return [];
  const done = new Set(state.transactions.map((x) => x.siriKey).filter(Boolean));
  const d = state.settings.defaults || {};
  const out = [];
  // Si dos gastos quedaron pegados en una línea, se separan donde empieza la siguiente fecha.
  const lines = text.replace(/\u00a0/g, ' ').split(/\r?\n/)
    .flatMap((l) => ((l.match(/\|/g) || []).length > 1 ? l.split(/(?<!\d)(?=\d{1,2}(?:\/\d{1,2}\/\d{2,4}|\s+de\s+\p{L}+\s+de\s+\d{4}|\s+\p{L}{3,}\.?\s+\d{4})[^|]{0,15}\|)/u) : [l]));
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || /^gastos?\s+(de\s+)?capital$/i.test(line)) continue;
    const key = lineKey(line);
    const bar = line.indexOf('|');
    const datePart = bar >= 0 ? line.slice(0, bar) : '';
    const spoken = fixOneSol(wordsToNumber(fixBankNames((bar >= 0 ? line.slice(bar + 1) : line).trim())));
    const date = datePart ? findDate(datePart, today) : today;
    const amt = findSpokenAmount(spoken);
    if (!amt || !amt.amount) { out.push({ key, line, ok: false, dup: done.has(key), error: 'No entendí el monto' }); continue; }
    const pay = spokenPayment(spoken, state) || {};
    const description = describeSpoken(spoken, amt.raw);
    let category = null;
    for (const [re, c] of EXTRA_CATS) if (re.test(spoken)) { category = c; break; }
    category ||= guessCategory(description, spoken) || d.category || 'otros_gastos';
    let accountId = pay.accountId, methodId = pay.methodId;
    if (!accountId) { accountId = d.accountId; methodId = d.methodId; }
    const acc = state.accounts.find((a) => a.id === accountId);
    // Un gasto en dólares desde una cuenta en soles no cuadra: se pide revisar la cuenta.
    if (acc && acc.type !== 'credit' && acc.currency !== amt.currency) {
      const alt = state.accounts.find((a) => !a.archived && a.type === 'bank' && a.institution === acc.institution && a.currency === amt.currency);
      if (alt) { accountId = alt.id; methodId = undefined; }
    }
    out.push({
      key, line, ok: true, dup: done.has(key),
      tx: { type: 'expense', date, amount: amt.amount, currency: amt.currency, accountId, methodId, category, description: description || 'Gasto dictado', siriKey: key, ...(amt.currency === 'USD' ? { fxRate: state.settings.fx.valuation } : {}) },
    });
  }
  return out;
}
