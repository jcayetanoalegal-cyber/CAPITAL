// Plantilla inicial de CAPITAL, SIN datos personales: este archivo es público.
// Los importes reales se escriben en la app y viven solo en el dispositivo. Importes en céntimos; tipos de cambio x1e6.
// Los saldos que el usuario no ha declarado se guardan como null (= "pendiente"), nunca como 0.

export const SCHEMA_VERSION = 1;

/** Ubicaciones disponibles: las configuradas por el usuario y las que ya usa en sus datos. */
export function cities(s, ...extra) {
  const { workCity, homeCity, visitCity } = s.settings;
  return [...new Set([workCity, homeCity, visitCity, ...s.budgetItems.map((i) => i.city), ...Object.values(s.dayOverrides || {}), ...extra, 'Otra'].filter(Boolean))];
}

export function defaultCategories() {
  const e = (id, name, color) => ({ id, name, kind: 'expense', color });
  const i = (id, name, color) => ({ id, name, kind: 'income', color });
  return [
    e('comidas', 'Comidas', '#E0A100'),
    e('transporte', 'Transporte local', '#3B82F6'),
    e('vivienda', 'Vivienda y servicios', '#8B5CF6'),
    e('telefonia', 'Telefonía', '#6366F1'),
    e('suscripciones', 'Suscripciones', '#EC4899'),
    e('lavanderia', 'Lavandería', '#06B6D4'),
    e('cuidado', 'Cuidado personal', '#14B8A6'),
    e('limpieza', 'Limpieza', '#22C55E'),
    e('pareja', 'Pareja', '#F43F5E'),
    e('pasajes_terrestres', 'Pasajes terrestres', '#F97316'),
    e('familia', 'Familia', '#A855F7'),
    e('pasajes_aereos', 'Pasajes aéreos', '#0EA5E9'),
    e('salud', 'Salud', '#10B981'),
    e('compras', 'Compras', '#64748B'),
    e('extraordinarios', 'Extraordinarios', '#DC2626'),
    e('intereses', 'Intereses pagados', '#B91C1C'),
    e('comisiones', 'Comisiones bancarias', '#9F1239'),
    e('comisiones_cambio', 'Comisiones cambiarias', '#BE123C'),
    e('otros_gastos', 'Otros gastos', '#94A3B8'),
    i('remuneracion', 'Remuneración', '#16A34A'),
    i('intereses_ganados', 'Intereses ganados', '#15803D'),
    i('dividendos', 'Dividendos', '#166534'),
    i('otros_ingresos', 'Otros ingresos', '#4ADE80'),
  ];
}

const card = () => ({
  closingDay: null, // día de cierre de facturación
  dueDay: null, // día de vencimiento
  tea: null, // tasa efectiva anual (%), texto
  billed: { PEN: null, USD: null }, // deuda facturada de apertura (pendiente)
  unbilled: { PEN: null, USD: null }, // consumos no facturados de apertura (pendiente)
  installments: { PEN: null, USD: null }, // cuotas futuras de apertura (pendiente)
  interest: { PEN: null, USD: null },
  fees: { PEN: null, USD: null },
});

export function defaultAccounts() {
  let order = 0;
  const bank = (id, institution, name, currency) => ({ id, institution, name, type: 'bank', currency, opening: null, archived: false, order: order++, note: '' });
  const credit = (id, institution, name) => ({ id, institution, name, type: 'credit', currency: 'PEN', limit: null, archived: false, order: order++, note: '', card: card() });
  return [
    bank('ibk-pen', 'Interbank', 'Interbank Soles', 'PEN'),
    bank('ibk-usd', 'Interbank', 'Interbank Dólares', 'USD'),
    bank('bbva-pen', 'BBVA', 'BBVA Soles', 'PEN'),
    bank('bbva-usd', 'BBVA', 'BBVA Dólares', 'USD'),
    bank('bcp-pen', 'BCP', 'BCP Soles', 'PEN'),
    { id: 'cash-pen', institution: 'Efectivo', name: 'Efectivo', type: 'cash', currency: 'PEN', opening: null, archived: false, order: order++, note: '' },
    credit('ibk-tc', 'Interbank', 'Tarjeta Interbank'),
    credit('bbva-tc', 'BBVA', 'Tarjeta BBVA'),
    credit('fal-tc', 'Banco Falabella', 'Tarjeta Falabella'),
  ];
}

/** Partidas de ejemplo en cero: cada quien escribe sus importes en Planificación. */
export function defaultBudgetItems() {
  const m = (id, name, category) => ({ id, name, category, amount: 0, rule: 'monthly', city: null });
  const d = (id, name, category) => ({ id, name, category, amount: 0, rule: 'daily', dows: [0, 1, 2, 3, 4, 5, 6], city: null });
  return [
    m('fx-vivienda', 'Vivienda y servicios', 'vivienda'),
    m('fx-movil', 'Telefonía móvil', 'telefonia'),
    m('fx-suscripciones', 'Suscripciones', 'suscripciones'),
    d('dd-comidas', 'Comidas', 'comidas'),
    d('dd-transporte', 'Transporte', 'transporte'),
  ];
}

export function defaultFunds() {
  const f = (id, name, kind) => ({ id, name, kind, target: null, targetDate: null, monthly: null, archived: false, note: '' });
  return [
    f('fd-emergencias', 'Emergencias', 'emergencias'),
    f('fd-extra', 'Compras extraordinarias', 'extra'),
    f('fd-inversiones', 'Inversiones', 'inversiones'),
  ];
}

export const defaultObligations = () => [];

export function defaultState() {
  return {
    schema: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    settings: {
      startDate: '2026-12-01',
      openingDate: '2026-12-01',
      monthlyIncome: 0,
      payDay: 30,
      incomeAccountId: 'ibk-pen',
      lastPayDate: null,
      annualIncome: 0,
      declaredSavings: 0,
      regime: { work: 14, rest: 7 },
      cycleStart: null, // primer día de un periodo de trabajo (pendiente)
      workCity: 'Trabajo',
      homeCity: 'Casa',
      visitCity: 'Visita',
      fx: { budget: 3600000, valuation: 3600000, updatedAt: null },
      fxProviders: [],
      paymentMethods: [{ id: 'yape', name: 'Yape', accountId: 'bcp-pen' }, { id: 'plin', name: 'Plin', accountId: 'ibk-pen' }],
      stage: 1,
      netWorthGoal: { amount: 1000000, date: '2027-12-31' },
      flightThresholds: [30000, 40000, 50000],
      theme: 'auto',
      pinHash: null,
      defaults: { currency: 'PEN', accountId: 'bcp-pen', methodId: 'yape', category: 'comidas' },
    },
    accounts: defaultAccounts(),
    categories: defaultCategories(),
    budgetItems: defaultBudgetItems(),
    obligations: defaultObligations(),
    funds: defaultFunds(),
    fundMoves: [],
    transactions: [],
    events: [],
    dayOverrides: {},
    flights: {}, // fecha de inicio del viaje/descanso -> {bought: true}
    financings: [],
    projects: [],
    updates: {}, // actualizaciones de datos ya aplicadas
    recent: { accounts: [], categories: [] },
  };
}
