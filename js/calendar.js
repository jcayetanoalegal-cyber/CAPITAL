// Calendario financiero básico: ciudad por día (régimen de trabajo y descanso + viajes + excepciones manuales)
// y eventos (guardados por el usuario + generados: abonos, vencimientos, descansos).

import { addDays, diffDays, daysInRange, dayOfMonth, addMonths, monthStart } from './dates.js';

export const EVENT_TYPES = {
  cusco: 'Visita',
  lima: 'Viaje a casa',
  haircut: 'Corte de cabello',
  subscription: 'Suscripción',
  usd: 'Compra de dólares',
  fund: 'Aporte a fondo',
  extra: 'Gasto extraordinario',
  due: 'Vencimiento',
  payday: 'Abono de remuneración',
  rest: 'Descanso',
  other: 'Otro',
};

/** Nombre de un tipo de evento con la ciudad que configuró el usuario. */
export const eventLabel = (type, settings) => (type === 'cusco' ? `Visita a ${settings.visitCity}` : type === 'lima' ? `Viaje a ${settings.homeCity}` : EVENT_TYPES[type] || '');

/** Fase del régimen para una fecha: 'work' | 'rest' | null (ciclo sin configurar). */
export function cyclePhase(settings, iso) {
  const start = settings.cycleStart;
  if (!start) return null;
  const { work, rest } = settings.regime;
  const len = work + rest;
  const n = ((diffDays(start, iso) % len) + len) % len;
  return n < work ? 'work' : 'rest';
}

/** Periodos de descanso que intersectan [from, to]. */
export function restPeriods(settings, from, to) {
  if (!settings.cycleStart) return [];
  const { work, rest } = settings.regime;
  const len = work + rest;
  const k0 = Math.floor(diffDays(settings.cycleStart, from) / len) - 1;
  const out = [];
  for (let k = k0; ; k++) {
    const s = addDays(settings.cycleStart, k * len + work);
    const e = addDays(s, rest - 1);
    if (s > to) break;
    if (e >= from) out.push({ start: s, end: e });
  }
  return out;
}

/** Eventos guardados que ocupan un día (viajes con rango). */
function tripOn(state, iso) {
  return state.events.find((e) => (e.type === 'cusco' || e.type === 'lima') && e.date <= iso && (e.endDate || e.date) >= iso);
}

/**
 * Ciudad de un día. Prioridad: excepción manual > viaje registrado > régimen > supuesto (ciudad de trabajo).
 * Devuelve {city, source, phase}. source 'assumed' indica dato pendiente (ciclo sin configurar).
 */
export function cityOn(state, iso) {
  const s = state.settings;
  const phase = cyclePhase(s, iso);
  if (state.dayOverrides[iso]) return { city: state.dayOverrides[iso], source: 'manual', phase };
  const trip = tripOn(state, iso);
  if (trip) return { city: trip.type === 'cusco' ? s.visitCity : s.homeCity, source: 'trip', phase, trip };
  if (phase === 'work') return { city: s.workCity, source: 'cycle', phase };
  if (phase === 'rest') return { city: s.homeCity, source: 'cycle', phase };
  return { city: s.workCity, source: 'assumed', phase };
}

/** Eventos (guardados + generados) en un rango. */
export function eventsIn(state, from, to) {
  const s = state.settings;
  const out = [];
  for (const e of state.events) {
    const end = e.endDate || e.date;
    if (end >= from && e.date <= to) out.push({ ...e, stored: true });
  }
  // Abonos de remuneración
  for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) {
    const d = dayOfMonth(m, s.payDay);
    if (d >= from && d <= to) out.push({ id: 'gen-pay-' + d, type: 'payday', title: 'Abono de remuneración', date: d, amount: s.monthlyIncome, currency: 'PEN', generated: true });
    // Vencimientos de tarjetas con día configurado
    for (const a of state.accounts) {
      if (a.type !== 'credit' || a.archived || !a.card?.dueDay) continue;
      const dd = dayOfMonth(m, a.card.dueDay);
      if (dd >= from && dd <= to) out.push({ id: `gen-due-${a.id}-${dd}`, type: 'due', title: `Vence ${a.name}`, date: dd, generated: true, accountId: a.id });
    }
    // Suscripciones con día de cobro
    for (const b of state.budgetItems) {
      if (b.rule !== 'monthly' || !b.chargeDay) continue;
      const dd = dayOfMonth(m, b.chargeDay);
      if (dd >= from && dd <= to) out.push({ id: `gen-sub-${b.id}-${dd}`, type: 'subscription', title: b.name, date: dd, amount: b.forecast?.amount ?? b.amount, currency: b.forecast?.currency ?? 'PEN', generated: true });
    }
  }
  // Obligaciones con fecha de vencimiento
  for (const o of state.obligations) {
    if (o.dueDate && o.dueDate >= from && o.dueDate <= to) out.push({ id: 'gen-ob-' + o.id, type: 'due', title: o.title, date: o.dueDate, generated: true, obligationId: o.id });
  }
  // Descansos del régimen
  for (const r of restPeriods(s, from, to)) {
    out.push({ id: 'gen-rest-' + r.start, type: 'rest', title: `Descanso en ${s.homeCity} (${s.regime.rest} días)`, date: r.start, endDate: r.end, generated: true });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Superposiciones: visitas dentro de un descanso, o viajes que se cruzan entre sí. */
export function overlaps(state, from, to) {
  const warns = [];
  const trips = state.events.filter((e) => e.type === 'cusco' || e.type === 'lima');
  const rests = restPeriods(state.settings, addDays(from, -60), addDays(to, 60));
  for (const t of trips) {
    const tEnd = t.endDate || t.date;
    if (tEnd < from || t.date > to) continue;
    if (t.type === 'cusco') {
      for (const r of rests) if (t.date <= r.end && tEnd >= r.start) warns.push(`"${t.title || eventLabel('cusco', state.settings)}" (${t.date}) se superpone con el descanso del ${r.start} al ${r.end}.`);
    }
    for (const u of trips) {
      if (u.id <= t.id) continue;
      const uEnd = u.endDate || u.date;
      if (t.date <= uEnd && tEnd >= u.date) warns.push(`"${t.title || eventLabel(t.type, state.settings)}" y "${u.title || eventLabel(u.type, state.settings)}" se superponen.`);
    }
  }
  return warns;
}

/** Recuento de días por ciudad en un rango. */
export function cityDays(state, from, to) {
  const res = {};
  for (const d of daysInRange(from, to)) {
    const c = cityOn(state, d).city;
    res[c] = (res[c] || 0) + 1;
  }
  return res;
}

/** Exporta eventos a iCalendar (.ics) para Calendario de Apple. */
export function toICS(events) {
  const esc = (s) => String(s || '').replace(/[\\,;]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CAPITAL//Finanzas personales//ES', 'CALSCALE:GREGORIAN', 'X-WR-TIMEZONE:America/Lima'];
  for (const e of events) {
    const start = e.date.replace(/-/g, '');
    const end = addDays(e.endDate || e.date, 1).replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${e.id}@capital.local`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`, `SUMMARY:${esc(e.title || EVENT_TYPES[e.type])}`);
    if (e.note) lines.push(`DESCRIPTION:${esc(e.note)}`);
    if (e.type === 'due' || e.type === 'payday' || e.type === 'subscription') {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'TRIGGER:-P2D', 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
