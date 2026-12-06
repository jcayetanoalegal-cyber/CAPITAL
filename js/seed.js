// Configuración inicial editable de CAPITAL. Importes en céntimos; tipos de cambio x1e6.
// Los saldos que el usuario no ha declarado se guardan como null (= "pendiente"), nunca como 0.

export const SCHEMA_VERSION = 1;

export const CITIES = ['Juliaca', 'Lima', 'Cusco', 'Otra'];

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
    e('pareja', 'Pareja (Cusco)', '#F43F5E'),
    e('pasajes_terrestres', 'Pasajes terrestres', '#F97316'),
    e('familia', 'Familia (Lima)', '#A855F7'),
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

const card = (billedPEN, billedUSD) => ({
  closingDay: null, // día de cierre de facturación
  dueDay: null, // día de vencimiento
  tea: null, // tasa efectiva anual (%), texto
  billed: { PEN: billedPEN, USD: billedUSD }, // deuda facturada de apertura
  unbilled: { PEN: null, USD: null }, // consumos no facturados de apertura (pendiente)
  installments: { PEN: null, USD: null }, // cuotas futuras de apertura (pendiente)
  interest: { PEN: null, USD: null },
  fees: { PEN: null, USD: null },
});

export function defaultAccounts() {
  let order = 0;
  const bank = (id, institution, name, currency, extra = {}) => ({
    id, institution, name, type: 'bank', currency, opening: null, archived: false, order: order++, note: '', ...extra,
  });
  return [
    bank('ibk-pen', 'Interbank', 'Interbank Soles', 'PEN', { note: 'Recibe la remuneración. Preferente para retiros de efectivo.' }),
    bank('ibk-usd', 'Interbank', 'Interbank Dólares', 'USD'),
    bank('bbva-pen', 'BBVA', 'BBVA Soles', 'PEN'),
    bank('bbva-usd', 'BBVA', 'BBVA Dólares', 'USD'),
    bank('bcp-pen', 'BCP', 'BCP Soles', 'PEN', { note: 'Gastos cotidianos con Yape.' }),
    { id: 'cash-pen', institution: 'Efectivo', name: 'Efectivo', type: 'cash', currency: 'PEN', opening: null, archived: false, order: order++, note: '' },
    { id: 'ibk-tc', institution: 'Interbank', name: 'Tarjeta Interbank', type: 'credit', currency: 'PEN', limit: 1745000, archived: false, order: order++, note: 'Bimoneda', card: card(304335, 101610) },
    { id: 'bbva-tc', institution: 'BBVA', name: 'Tarjeta BBVA', type: 'credit', currency: 'PEN', limit: 70000, archived: false, order: order++, note: 'Mantener buen comportamiento de pago para evaluar incrementos de línea.', card: card(62366, 0) },
    { id: 'fal-tc', institution: 'Banco Falabella', name: 'Tarjeta Falabella', type: 'credit', currency: 'PEN', limit: 200000, archived: false, order: order++, note: 'Cuentas de ahorro Falabella pendientes de confirmación.', card: card(81475, 0) },
  ];
}

export function defaultBudgetItems() {
  const m = (id, name, category, amount, extra = {}) => ({ id, name, category, amount, rule: 'monthly', city: null, ...extra });
  const d = (id, name, category, amount, dows) => ({ id, name, category, amount, rule: 'daily', dows, city: 'Juliaca' });
  const W = [1, 2, 3, 4, 5, 6];
  const S = [0];
  return [
    // Gastos fijos mensuales (no dependen de la ciudad)
    m('fx-alquiler', 'Alquiler Juliaca (luz, agua, internet)', 'vivienda', 35000),
    m('fx-internet-lima', 'Internet hogar Lima', 'vivienda', 8000),
    m('fx-movil', 'Telefonía móvil', 'telefonia', 3990),
    m('fx-chatgpt', 'ChatGPT', 'suscripciones', 8000, { forecast: { currency: 'USD', amount: 2000 } }),
    m('fx-claude', 'Claude', 'suscripciones', 8000, { forecast: { currency: 'USD', amount: 2000 } }),
    m('fx-netflix', 'Netflix', 'suscripciones', 8000, { forecast: { currency: 'USD', amount: 2000 } }),
    m('fx-spotify', 'Spotify', 'suscripciones', 2000),
    // Juliaca lunes a sábado
    d('jl-desayuno', 'Desayuno (lun–sáb)', 'comidas', 1200, W),
    d('jl-mm', 'Media mañana (lun–sáb)', 'comidas', 500, W),
    d('jl-almuerzo', 'Almuerzo (lun–sáb)', 'comidas', 1500, W),
    d('jl-mt', 'Media tarde (lun–sáb)', 'comidas', 500, W),
    d('jl-cena', 'Cena (lun–sáb)', 'comidas', 3000, W),
    d('jl-transporte', 'Transporte al trabajo (ida)', 'transporte', 700, W),
    // Juliaca domingos
    d('jd-desayuno', 'Desayuno (domingo)', 'comidas', 1500, S),
    d('jd-mm', 'Media mañana (domingo)', 'comidas', 500, S),
    d('jd-almuerzo', 'Almuerzo (domingo)', 'comidas', 5000, S),
    d('jd-mt', 'Media tarde (domingo)', 'comidas', 500, S),
    d('jd-cena', 'Cena (domingo)', 'comidas', 3000, S),
    // Otros
    { id: 'ot-lavanderia', name: 'Lavandería', category: 'lavanderia', amount: 3000, rule: 'weekly', city: 'Juliaca' },
    { id: 'ot-corte', name: 'Corte de cabello', category: 'cuidado', amount: 5000, rule: 'everyN', everyN: 21, city: null },
    m('ot-higiene', 'Higiene personal (estimado)', 'cuidado', 10000),
    m('ot-limpieza', 'Productos de limpieza (estimado)', 'limpieza', 5000),
    // Por visita a Cusco
    { id: 'cz-pasajes', name: 'Pasajes Juliaca–Cusco–Juliaca', category: 'pasajes_terrestres', amount: 12000, rule: 'perEvent', eventType: 'cusco' },
    { id: 'cz-pareja', name: 'Gastos en pareja (ordinario)', category: 'pareja', amount: 120000, rule: 'perEvent', eventType: 'cusco', maxReference: 162500 },
    // Por descanso en Lima
    { id: 'lm-salida', name: 'Salida familiar (3 personas)', category: 'familia', amount: 120000, rule: 'perEvent', eventType: 'lima' },
    { id: 'lm-pasajes', name: 'Pasajes aéreos ida y vuelta', category: 'pasajes_aereos', amount: 50000, rule: 'perEvent', eventType: 'lima' },
  ];
}

export function defaultFunds() {
  const f = (id, name, kind, monthly = null, target = null, targetDate = null) => ({ id, name, kind, target, targetDate, monthly, archived: false, note: '' });
  return [
    f('fd-emergencias', 'Emergencias', 'emergencias'),
    f('fd-salidas-lima', 'Salidas familiares Lima', 'lima', 70000),
    f('fd-pasajes-lima', 'Pasajes aéreos Lima', 'lima', 30000),
    f('fd-cusco', 'Viajes a Cusco', 'cusco'),
    f('fd-extra', 'Compras extraordinarias', 'extra'),
    f('fd-inversiones', 'Inversiones', 'inversiones'),
    f('fd-empresa', 'Capital empresarial', 'empresa'),
  ];
}

export function defaultObligations() {
  const o = (id, accountId, title, PEN, USD) => ({
    id, accountId, title, period: '2026-12', dueDate: null, amount: { PEN, USD }, minimum: { PEN: null, USD: null }, kind: 'card', note: 'Saldo de apertura: no genera gasto.',
  });
  return [
    o('ob-ibk-2612', 'ibk-tc', 'Pago exigible Interbank · dic 2026', 304335, 101610),
    o('ob-bbva-2612', 'bbva-tc', 'Pago exigible BBVA · dic 2026', 62366, 0),
    o('ob-fal-2612', 'fal-tc', 'Pago exigible Falabella · dic 2026', 81475, 0),
  ];
}

export function defaultState() {
  return {
    schema: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    settings: {
      startDate: '2026-12-01',
      openingDate: '2026-12-01',
      monthlyIncome: 719963,
      payDay: 10,
      incomeAccountId: 'ibk-pen',
      lastPayDate: '2026-11-10',
      annualIncome: 8639556,
      declaredSavings: 0,
      regime: { work: 45, rest: 9 },
      cycleStart: null, // primer día de un periodo de trabajo de 45 días (pendiente)
      workCity: 'Juliaca',
      homeCity: 'Lima',
      visitCity: 'Cusco',
      fx: { budget: 3600000, valuation: 3600000, updatedAt: null },
      fxProviders: ['Rextie', 'TKambio'],
      paymentMethods: [{ id: 'yape', name: 'Yape', accountId: 'bcp-pen' }],
      stage: 1,
      netWorthGoal: { amount: 3000000, date: '2027-12-31' },
      flightThresholds: [50000, 65000, 80000],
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
