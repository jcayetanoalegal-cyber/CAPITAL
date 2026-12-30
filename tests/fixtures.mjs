// Datos FICTICIOS para las pruebas. No poner aquí cifras reales: el repositorio es público.
import { defaultState } from '../js/seed.js';
import { apply } from '../js/update2027.js';

export function demoState() {
  const s = defaultState();
  Object.assign(s.settings, { monthlyIncome: 400000, payDay: 10, lastPayDate: '2026-11-10', regime: { work: 20, rest: 10 } });
  const card = (id, limit, PEN, USD) => { const a = s.accounts.find((x) => x.id === id); a.limit = limit; a.card.billed = { PEN, USD }; };
  card('ibk-tc', 1000000, 100000, 20000); card('bbva-tc', 100000, 50000, 0); card('fal-tc', 200000, 30000, 0);
  const o = (id, accountId, title, PEN, USD) => ({ id, accountId, title, period: '2026-12', dueDate: null, amount: { PEN, USD }, minimum: { PEN: null, USD: null }, kind: 'card', note: '' });
  s.obligations = [o('ob-ibk-2612', 'ibk-tc', 'Pago exigible Interbank · dic 2026', 100000, 20000), o('ob-bbva-2612', 'bbva-tc', 'Pago exigible BBVA · dic 2026', 50000, 0), o('ob-fal-2612', 'fal-tc', 'Pago exigible Falabella · dic 2026', 30000, 0)];
  const base = { city: null };
  s.budgetItems = [
    { ...base, id: 'casa', name: 'Vivienda', category: 'vivienda', amount: 40000, rule: 'monthly' },
    { ...base, id: 'comida', name: 'Comidas', category: 'comidas', amount: 4500, rule: 'daily', dows: [0, 1, 2, 3, 4, 5, 6], city: 'Trabajo' },
    { ...base, id: 'bus', name: 'Transporte', category: 'transporte', amount: 500, rule: 'daily', dows: [1, 2, 3, 4, 5, 6], city: 'Trabajo' },
    { ...base, id: 'visita-bus', name: 'Pasajes', category: 'pasajes_terrestres', amount: 10000, rule: 'perEvent', eventType: 'cusco' },
    { ...base, id: 'visita', name: 'Salidas', category: 'pareja', amount: 80000, rule: 'perEvent', eventType: 'cusco' },
  ];
  const f = (id, name) => ({ id, name, kind: 'viaje', target: null, targetDate: null, monthly: null, archived: false, note: '' });
  s.funds.push(f('fd-a', 'Fondo A'), f('fd-b', 'Fondo B'));
  return s;
}

/** Estado ficticio con cuotas, CTS, viajes y simulador. */
export function demo2027() {
  const s = apply(demoState()).state;
  s.settings.employment = { end: '2026-12-31', renewalEnd: '2027-03-31' };
  s.settings.lastPayDate = '2026-12-04';
  s.settings.cushion = 200000;
  s.accounts.find((a) => a.id === 'cts').opening = 100000;
  const ibk = s.accounts.find((a) => a.id === 'ibk-tc'); ibk.card.dueDay = 15; ibk.card.installments.PEN = 360156;
  s.obligations[0].dueDate = '2026-12-15';
  const fin = (id, principal, n) => ({ id, accountId: 'ibk-tc', name: id, principal, n, monthlyRate: 0, purchaseMonth: '2026-08', firstMonth: '2026-09', billedThrough: '2026-12', estimated: true });
  s.financings = [fin('fin-1', 360100, 36), fin('fin-2', 60100, 12)];
  const pj = (id, name, start, end, budgetInitial, userSharePct, fundId, extra) => ({ id, name, destination: 'Destino', kind: 'viaje', start, end, datesConfirmed: false, participants: [{ role: 'usuario', name: 'Yo', included: true }, extra], userSharePct, budgetInitial, budgetUpdated: null, budgetWithoutGrandma: null, committed: 0, quoted: null, payBy: null, currency: 'PEN', status: 'planificacion', fundId, archived: false, cancellation: '', notes: '', lines: [{ name: 'Hospedaje', budget: null, quoted: null }] });
  s.projects = [pj('pj-uno', 'Viaje uno', '2027-02-06', '2027-02-09', 300000, 100, 'fd-a', { role: 'abuela', name: 'Acompañante', included: true }), pj('pj-dos', 'Viaje dos', '2027-03-04', '2027-03-12', 360000, 50, 'fd-b', { role: 'pareja', name: 'Acompañante', included: true })];
  Object.assign(s.scenarioVars, { grati: { amount: 150000, date: '2026-12-15', status: 'estimado' }, decSalary: { amount: 400000, date: '2027-01-10' }, liquidation: { vacaciones: 80000, ctsTrunca: 40000, date: null }, newSalary: 400000, growthSalary: 600000, growthStart: '2027-07', fixedUnemployed: { internet: 5000, phone: 3000, subscriptions: 7000 }, titulacion: { on: true, amount: 150000, month: null }, uno: { on: true, month: '2027-02' }, dos: { on: true, month: '2027-03' } });
  return s;
}
