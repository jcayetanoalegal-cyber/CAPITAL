// Lee el texto de un correo o notificación de consumo y propone un movimiento para confirmar.
// No se conecta a ningún banco: solo interpreta texto que el usuario pega o comparte.
import { toCents } from './money.js';

const MONTHS = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12 };

/** "1,234.56" / "1.234,56" / "1234,5" -> céntimos */
export function parseAmount(raw) {
  let s = String(raw).trim();
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc > -1) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  else if (ld > -1 && /\.\d{3}$/.test(s) && (s.match(/\./g) || []).length >= 1 && !/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '');
  return toCents(s);
}

const AMOUNT_RES = [
  // S/ 25.90 · S/. 25.90 · PEN 25.90 · US$ 20.00 · USD 20.00 · $ 20.00
  /(S\/\.?|PEN|US\$|USD|U\$S|\$)\s*([0-9][0-9.,]*)/i,
  // 25.90 soles · 20.00 dólares · 25.90 PEN
  /([0-9][0-9.,]*)\s*(soles|nuevos soles|d[oó]lares|PEN|USD)/i,
];

function currencyOf(sym) {
  const s = sym.toLowerCase();
  return /us|usd|d[oó]lar|^\$$/.test(s) ? 'USD' : 'PEN';
}

/** Busca un importe preferentemente junto a palabras como "monto", "importe", "consumo". */
function findAmount(text) {
  const labelled = text.match(/(monto|importe|total|consumo|valor|cargo)[^\n0-9$S]{0,25}((S\/\.?|PEN|US\$|USD|\$)\s*[0-9][0-9.,]*|[0-9][0-9.,]*\s*(soles|d[oó]lares|PEN|USD))/i);
  const scope = labelled ? labelled[2] : text;
  for (const re of AMOUNT_RES) {
    const m = scope.match(re);
    if (!m) continue;
    const symFirst = re === AMOUNT_RES[0];
    const cents = parseAmount(symFirst ? m[2] : m[1]);
    if (cents) return { amount: cents, currency: currencyOf(symFirst ? m[1] : m[2]) };
  }
  return null;
}

function findMerchant(text) {
  const label = text.match(/(comercio|establecimiento|lugar|negocio|empresa|destino)\s*[:\-]\s*([^\n]{2,60})/i);
  if (label) return clean(label[2]);
  const en = text.match(/\ben\s+([A-Z0-9][A-Za-z0-9 .&'*\-\/]{1,50}?)(?=\s+(?:el|por|con|a las|del|,|\.|$)|[\n,.]|$)/m);
  if (en) return clean(en[1]);
  const a = text.match(/\b(?:pago|yapeo|yapeaste|enviaste)\s+a\s+([A-Za-zÁÉÍÓÚÑáéíóúñ][^\n,.]{1,40})/i);
  return a ? clean(a[1]) : '';
}
const clean = (s) => s.replace(/\s+/g, ' ').replace(/[*]+/g, '').trim().replace(/[.,;:]$/, '');

export function findDate(text, today) {
  let m = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return iso(y, Number(m[2]), Number(m[1])) || today;
  }
  m = text.match(/\b(\d{1,2})\s*(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|set|sep|oct|nov|dic)[a-z]*\.?\s*(?:de\s+|del\s+)?(\d{4})?/i);
  if (m) return iso(Number(m[3] || today.slice(0, 4)), MONTHS[m[2].toLowerCase()], Number(m[1])) || today;
  return today;
}
function iso(y, mo, d) {
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const CATEGORY_RULES = [
  [/netflix|spotify|openai|chatgpt|anthropic|claude|apple\.com|icloud|google|youtube|disney|prime video|hbo|max\b/i, 'suscripciones'],
  [/claro|movistar|entel|bitel/i, 'telefonia'],
  [/uber|cabify|didi|indriver|taxi|beat\b|combi|bus\b/i, 'transporte'],
  [/latam|sky airline|jetsmart|jet smart|star peru|aerol[ií]nea/i, 'pasajes_aereos'],
  [/cruz del sur|oltursa|civa|julsa|power|flores|tepsa|terminal/i, 'pasajes_terrestres'],
  [/airbnb|hotel|hostal|cine|cineplanet|cinemark|cancha/i, 'pareja'],
  [/farmacia|inkafarma|mifarma|boticas|cl[ií]nica|laboratorio/i, 'salud'],
  [/lavander/i, 'lavanderia'],
  [/barber|peluquer|sal[oó]n/i, 'cuidado'],
  [/rappi|pedidosya|restaurant|restaurante|poller|pollo|chifa|kfc|bembos|mcdonald|burger|pizza|starbucks|caf[eé]|tambo|oxxo|panader|cevich|men[uú]|food|market|mercado|plaza vea|tottus|metro|wong|vivanda|mass\b/i, 'comidas'],
  [/saga|ripley|oechsle|falabella\.com|mercadolibre|amazon|aliexpress|shein|promart|sodimac/i, 'compras'],
];
export function guessCategory(merchant, text = '') {
  for (const [re, cat] of CATEGORY_RULES) if (re.test(merchant) || re.test(text)) return cat;
  return null;
}

/** Cuenta o tarjeta mencionada en el texto. */
export function findAccount(text, state) {
  const t = text.toLowerCase();
  const isCredit = /cr[eé]dito|tarjeta de cr|visa signature|mastercard|cmr/.test(t);
  const isDebit = /d[eé]bito|cuenta de ahorro|cuenta sueldo/.test(t);
  const usd = /d[oó]lares|usd|us\$/.test(t);
  if (/yape/.test(t)) return { accountId: 'bcp-pen', methodId: 'yape' };
  const banks = [['interbank', 'Interbank'], ['bbva', 'BBVA'], ['falabella', 'Banco Falabella'], ['cmr', 'Banco Falabella'], ['bcp', 'BCP'], ['viabcp', 'BCP']];
  const hit = banks.find(([k]) => t.includes(k));
  if (!hit) return null;
  const accs = state.accounts.filter((a) => !a.archived && a.institution === hit[1]);
  const credit = accs.find((a) => a.type === 'credit');
  const mentionsCard = /tarjeta|visa|mastercard|amex|cmr/.test(t);
  if (credit && (isCredit || (mentionsCard && !isDebit) || !accs.some((a) => a.type === 'bank'))) return { accountId: credit.id };
  const bank = accs.find((a) => a.type === 'bank' && a.currency === (usd ? 'USD' : 'PEN')) || accs.find((a) => a.type === 'bank');
  return bank ? { accountId: bank.id } : credit ? { accountId: credit.id } : null;
}

/**
 * Devuelve una propuesta de movimiento o null si no se encuentra un importe.
 * El resultado siempre se muestra para confirmar: nunca se registra solo.
 */
export function parseConsumo(text, state, today) {
  if (!text || typeof text !== 'string') return null;
  const t = text.replace(/ /g, ' ').slice(0, 5000);
  const amt = findAmount(t);
  if (!amt) return null;
  const merchant = findMerchant(t);
  const acc = findAccount(t, state) || {};
  const withdrawal = /retiro|disposici[oó]n de efectivo|cajero/i.test(t);
  const income = /abono|dep[oó]sito recibido|te (?:yape[oó]|envi[oó])|recibiste/i.test(t) && !/consumo|compra|pago a/i.test(t);
  const out = {
    type: withdrawal ? 'transfer' : income ? 'income' : 'expense',
    amount: amt.amount,
    currency: amt.currency,
    date: findDate(t, today),
    description: merchant,
    accountId: acc.accountId,
    methodId: acc.methodId,
  };
  if (withdrawal) out.toAccountId = 'cash-pen';
  else if (income) out.category = /sueldo|remuneraci|haberes|planilla/i.test(t) ? 'remuneracion' : 'otros_ingresos';
  else out.category = guessCategory(merchant, t);
  return out;
}
