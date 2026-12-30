// Botones del Centro de Control: el Atajo envía "Gasto 25.5 Comidas" o "Ingreso 100 Otros ingresos"
// (opcionalmente con el medio de pago al final: "Gasto 25.5 Comidas Efectivo").
import { parseAmount } from './parse.js';
import { cityOn } from './calendar.js';

/** Minúsculas, sin tildes, emojis ni signos: así "🍽️ Comidas (casa)" y "comidas casa" son lo mismo. */
export const norm = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Nombres de categoría para pegar en el Atajo, con las más usadas primero. */
export function categoryLines(state, kind) {
  const rank = (id) => { const i = state.recent.categories.indexOf(id); return i < 0 ? 99 : i; };
  return state.categories.filter((c) => c.kind === kind && !c.archived).sort((a, b) => rank(a.id) - rank(b.id)).map((c) => c.name);
}

/**
 * Lee lo que envió un botón. null = no tiene ese formato (es un dictado normal de Siri).
 * Los gastos exigen una categoría que exista; si no, los interpreta el lector de dictados.
 */
export function parseButton(title, state, date) {
  const m = String(title || '').match(/^\s*(gasto|ingreso)\b[\s|:,;-]*(?:S\/\.?\s*)?(\d[\d.,]*)(?=[\s|:;-]|$)[\s|:,;-]*([\s\S]*)$/i);
  if (!m) return null;
  const type = m[1].toLowerCase() === 'gasto' ? 'expense' : 'income';
  const amount = parseAmount(m[2].replace(/[.,]+$/, ''));
  if (!amount) return null;
  const rest = norm(m[3]);
  const starts = (name) => rest === name || rest.startsWith(name + ' ');
  const cat = state.categories.filter((c) => c.kind === type && !c.archived && norm(c.name) && starts(norm(c.name)))
    .sort((a, b) => norm(b.name).length - norm(a.name).length)[0];
  const tail = cat ? rest.slice(norm(cat.name).length).trim() : '';
  const base = { type, date, amount, currency: 'PEN', location: cityOn(state, date).city };
  if (type === 'income') {
    // Los dólares dictados no se convierten a soles: quedan por revisar.
    if (/\b(dolar|dolares|usd)\b/.test(rest)) return { error: 'Ingreso en dólares: regístralo a mano' };
    return { tx: { ...base, category: cat?.id || 'otros_ingresos', accountId: state.settings.incomeAccountId, description: cat ? '' : m[3].replace(/^(?:sol(?:es)?|lucas?)\b\s*/i, '').trim() } };
  }
  if (!cat) return null;
  const d = state.settings.defaults;
  let pay = { accountId: d.accountId, methodId: d.methodId };
  if (tail) {
    const method = (state.settings.paymentMethods || []).find((x) => norm(x.name) === tail);
    const acc = state.accounts.find((a) => !a.archived && norm(a.name) === tail);
    if (method) pay = { accountId: method.accountId, methodId: method.id };
    else if (acc) pay = { accountId: acc.id };
    else return null;
  }
  return { tx: { ...base, category: cat.id, description: '', ...pay } };
}
