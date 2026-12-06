// Actualización de datos "diciembre 2026 / escenarios 2027".
// Se aplica una sola vez y con confirmación. Nunca sobrescribe un dato que el usuario ya cambió:
// solo completa campos vacíos y añade elementos por id fijo (idempotente).
import { DEFAULT_POLICY } from './projects.js';

export const UPDATE_ID = '2026-12-escenarios-2027';

export function defaultScenarioVars() {
  return {
    grati: { amount: 327000, date: '2026-12-15', status: 'estimado' }, // fecha límite legal habitual; editable
    decSalary: { amount: 719963, date: '2027-01-10' },
    liquidation: { vacaciones: 150000, ctsTrunca: 108333, date: null }, // fecha de pago por confirmar
    renewalLiquidation: null, // C: liquidación al 31/03/2027 pendiente de cálculo
    newSalary: 719963, // B: remuneración neta al reincorporarse (editable)
    growthSalary: 1000000, // D: hipotética
    growthStart: '2027-07', // D: mes de incorporación (editable)
    unemployedA: 6, unemployedB: 3,
    fixedUnemployed: { internet: 8000, phone: 3990, subscriptions: 26000 },
    personalMonthly: null, // gastos personales durante el desempleo: por definir (no se asume cero)
    candelaria: { on: true, month: '2027-02' }, uyuni: { on: true, month: '2027-03' },
    titulacion: { on: true, amount: 300000, month: null },
    useCTS: false,
    horizon: 12,
  };
}

function project(id, data) {
  return { id, archived: false, committed: 0, quoted: null, budgetUpdated: null, payBy: null, currency: 'PEN', fxRate: null, cancellation: '', notes: '', ...data };
}

/** Lista de cambios que se aplicarán (para mostrar antes de confirmar). */
export function plan(state) {
  return apply(JSON.parse(JSON.stringify(state)), { dryRun: true }).log;
}

export function apply(state, opts = {}) {
  const log = [];
  const done = (t) => log.push({ ok: true, text: t });
  const skip = (t) => log.push({ ok: false, text: t });
  state.updates ||= {};
  if (state.updates[UPDATE_ID] && !opts.force) return { state, log: [{ ok: false, text: 'La actualización ya estaba aplicada.' }] };
  const s = state.settings;

  // 1. Situación laboral
  if (!s.employment) {
    s.employment = { start: '2026-10-01', end: '2026-12-31', gross: 600000, nonRemunerative: 200000, net: 719963, lag: 'La remuneración de cada mes se paga el día 10 del mes siguiente', renewal: 'no confirmada', renewalEnd: '2027-03-31' };
    done('Situación laboral: contrato hasta 31/12/2026, renovación no confirmada (posible hasta 31/03/2027).');
  }
  if (!s.lastPayDate || s.lastPayDate < '2026-12-04') { s.lastPayDate = '2026-12-04'; done('Último abono recibido: 04/12/2026 (remuneración de noviembre, adelantada). El próximo se espera el 10/01/2027.'); }
  s.travelPolicy ||= { ...DEFAULT_POLICY };
  if (s.cushion == null) { s.cushion = 500000; done('Colchón mínimo de liquidez: S/5,000 (genera alertas, no bloquea).'); }
  if (!s.milestones) {
    s.milestones = [
      { name: 'Primer colchón financiero', amount: 500000 },
      { name: 'Segundo objetivo', amount: 1000000 },
      { name: 'Fondo de emergencia consolidado', amount: 2500000 },
      { name: 'Acumulación patrimonial', amount: 4000000 },
    ];
    done('Objetivos: S/5,000 · S/10,000 · S/25,000 (fondo de emergencia) · S/40,000 (patrimonio).');
  }

  // 2. Tarjeta Interbank Visa Benefit
  const ibk = state.accounts.find((a) => a.id === 'ibk-tc');
  if (ibk) {
    if (ibk.name === 'Tarjeta Interbank') { ibk.name = 'Interbank Visa Benefit'; done('Tarjeta Interbank renombrada a "Interbank Visa Benefit".'); }
    ibk.card ||= {};
    if (!ibk.card.dueDay) { ibk.card.dueDay = 15; done('Vencimiento mensual de Interbank: día 15.'); }
    ibk.card.installments ||= { PEN: null, USD: null };
    if (ibk.card.installments.PEN == null) { ibk.card.installments.PEN = 618693; ibk.card.installmentsSource = 'financings'; done('Cuotas futuras Interbank (no facturadas): S/6,186.93 según el cronograma de los 2 financiamientos.'); }
    else skip(`Cuotas futuras Interbank: ya tenías ${(ibk.card.installments.PEN / 100).toFixed(2)} registrado; no se cambió. Revisa que coincida con S/6,186.93.`);
  }
  const ob = state.obligations.find((o) => o.id === 'ob-ibk-2612');
  if (ob && !ob.dueDate) { ob.dueDate = '2026-12-15'; done('Pago exigible Interbank de diciembre: vence el 15/12/2026 (sigue pendiente hasta que registres el pago).'); }

  state.financings ||= [];
  const fins = [
    { id: 'fin-ibk-1', accountId: 'ibk-tc', name: 'Financiamiento 1 · 36 cuotas 0%', principal: 649600, n: 36, monthlyRate: 0, purchaseMonth: '2026-08', firstMonth: '2026-09', billedThrough: '2026-12', estimated: true },
    { id: 'fin-ibk-2', accountId: 'ibk-tc', name: 'Financiamiento 2 · 12 cuotas 0%', principal: 61901, n: 12, monthlyRate: 0, purchaseMonth: '2026-08', firstMonth: '2026-09', billedThrough: '2026-12', estimated: true },
  ];
  for (const f of fins) if (!state.financings.some((x) => x.id === f.id)) { state.financings.push(f); done(`${f.name}: S/${(f.principal / 100).toFixed(2)}, primera cuota sep 2026 (estimada).`); }

  // 3. CTS protegida
  if (!state.accounts.some((a) => a.id === 'cts')) {
    state.accounts.push({ id: 'cts', institution: 'CTS', name: 'CTS acumulada', type: 'protected', currency: 'PEN', opening: 221620, archived: false, order: state.accounts.length, note: 'Activo protegido: no forma parte de la liquidez ordinaria.' });
    done('CTS acumulada: S/2,216.20 como activo protegido (fuera de la liquidez disponible).');
  }

  // 4. Fondos y proyectos
  const fund = (id, name, kind, target = null, targetDate = null) => {
    if (state.funds.some((f) => f.id === id)) return;
    state.funds.push({ id, name, kind, target, targetDate, monthly: null, archived: false, note: '' });
    done(`Fondo "${name}"${target ? ` con meta S/${(target / 100).toFixed(2)}` : ''}.`);
  };
  fund('fd-candelaria', 'Viaje Candelaria 2027', 'viaje', 500000, '2027-02-05');
  fund('fd-uyuni', 'Viaje Uyuni 2027', 'viaje', 200000, '2027-03-03');
  fund('fd-titulacion', 'Titulación y colegiatura', 'profesional', 300000, null);
  const emerg = state.funds.find((f) => f.id === 'fd-emergencias');
  if (emerg && emerg.target == null) { emerg.target = 2500000; done('Fondo de emergencia: meta S/25,000.'); }

  state.projects ||= [];
  if (!state.projects.some((p) => p.id === 'pj-candelaria')) {
    state.projects.push(project('pj-candelaria', {
      name: 'Candelaria 2027', destination: 'Puno, Perú', kind: 'familiar', start: '2027-02-06', end: '2027-02-09', datesConfirmed: false,
      participants: [{ role: 'usuario', name: 'Yo', included: true }, { role: 'madre', name: 'Madre', included: true, origin: 'Lima' }, { role: 'abuela', name: 'Abuela', included: true, origin: 'Lima' }],
      userSharePct: 100, budgetInitial: 500000, budgetWithoutGrandma: null, status: 'planificacion', priority: 'alta', fundId: 'fd-candelaria',
      notes: 'Hasta 5 días y 4 noches. Sin cotizar. Requiere evaluar permisos o descansos adicionales.',
      lines: [
        { name: 'Vuelos Lima–Juliaca i/v (2 personas)', budget: 140000, quoted: null },
        { name: 'Hospedaje', budget: 120000, quoted: null },
        { name: 'Alimentación', budget: 90000, quoted: null },
        { name: 'Traslados terrestres', budget: 25000, quoted: null },
        { name: 'Entradas y actividades de la festividad', budget: 45000, quoted: null },
        { name: 'Actividades turísticas adicionales', budget: 30000, quoted: null },
        { name: 'Contingencias', budget: 50000, quoted: null },
      ],
    }));
    done('Proyecto Candelaria 2027 (6–9 feb, fechas por confirmar): S/5,000, asumes 100%.');
  }
  if (!state.projects.some((p) => p.id === 'pj-uyuni')) {
    state.projects.push(project('pj-uyuni', {
      name: 'Salar de Uyuni 2027', destination: 'Salar de Uyuni, Bolivia', kind: 'pareja', start: '2027-03-04', end: '2027-03-12', datesConfirmed: false,
      participants: [{ role: 'usuario', name: 'Yo', included: true }, { role: 'pareja', name: 'Enamorada', included: true }],
      userSharePct: 50, budgetInitial: 400000, status: 'planificacion', priority: 'alta', fundId: 'fd-uyuni',
      notes: 'Presupuesto global sin cotizar. Coincide con el descanso tentativo 04–12/03/2027.',
      lines: ['Transporte internacional', 'Transporte terrestre', 'Hospedaje', 'Alimentación', 'Tours', 'Entradas', 'Seguro de viaje', 'Contingencias', 'Otros gastos'].map((name) => ({ name, budget: null, quoted: null })),
    }));
    done('Proyecto Uyuni 2027 (4–12 mar): conjunto S/4,000, tu parte 50% = S/2,000.');
  }

  // 5. Calendario: descanso de Navidad y viajes tentativos
  const ev = (e, text) => { if (!state.events.some((x) => x.id === e.id)) { state.events.push(e); done(text); } };
  ev({ id: 'ev-navidad-2026', type: 'lima', title: 'Descanso de Navidad en Lima', date: '2026-12-24', endDate: '2027-01-01', note: 'Retorno hipotético 02/01/2027, sujeto a renovación.' }, 'Calendario: descanso de Navidad 24/12/2026 – 01/01/2027 en Lima.');
  ev({ id: 'ev-candelaria-2027', type: 'other', title: 'Candelaria 2027 (tentativo)', date: '2027-02-06', endDate: '2027-02-09', note: 'Permisos no confirmados.' }, 'Calendario: Candelaria 6–9 feb 2027 (tentativo).');
  ev({ id: 'ev-uyuni-2027', type: 'other', title: 'Uyuni 2027 (tentativo)', date: '2027-03-04', endDate: '2027-03-12' }, 'Calendario: Uyuni 4–12 mar 2027 (tentativo).');

  state.scenarioVars ||= defaultScenarioVars();
  if (!opts.dryRun) state.updates[UPDATE_ID] = new Date().toISOString();
  return { state, log };
}
