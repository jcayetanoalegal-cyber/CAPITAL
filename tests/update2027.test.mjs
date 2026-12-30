// Pruebas de financiamientos, CTS, viajes y escenarios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/seed.js';
import { demoState, demo2027 } from './fixtures.mjs';
import * as store from '../js/store.js';
import { apply, plan } from '../js/update2027.js';
import { position, results, cardSummary, obligationStatus } from '../js/ledger.js';
import { schedule, financingSummary, yearlyCommitments, installmentsInMonth, pendingAfter } from '../js/financing.js';
import { projectSummary, personalBudget } from '../js/projects.js';
import { simulate, preliminary } from '../js/scenarios.js';
import { cashflow } from '../js/budget.js';

globalThis.self = globalThis;
const mem = {}; globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
console.error = () => {};
const ok = (r) => { assert.equal(r.ok, true, (r.errors || []).join(' ')); return r; };
function fresh(openings = {}) {
  const s = demo2027();
  for (const a of s.accounts) if (a.id in openings) a.opening = openings[a.id];
  store._setState(s);
  return s;
}
const fin = (s, id) => s.financings.find((f) => f.id === id);

test('Cronograma: cuota redondeada y última ajustada; saldo exacto', () => {
  const s = fresh();
  const f1 = schedule(fin(s, 'fin-1')), f2 = schedule(fin(s, 'fin-2'));
  assert.equal(f1.length, 36); assert.equal(f1[0].amount, 10003); assert.equal(f1[35].amount, 9995); assert.equal(f1[35].month, '2029-08');
  assert.equal(f1.reduce((t, q) => t + q.amount, 0), 360100);
  assert.equal(f2[0].amount, 5008); assert.equal(f2[11].amount, 5012); assert.equal(f2[11].month, '2027-08');
  assert.equal(f2.reduce((t, q) => t + q.amount, 0), 60100);
  const a = financingSummary(s, fin(s, 'fin-1')), b = financingSummary(s, fin(s, 'fin-2'));
  assert.deepEqual([a.paidCount, a.pendingCount, a.pending], [4, 32, 320088]);
  assert.deepEqual([b.paidCount, b.pendingCount, b.pending], [4, 8, 40068]);
  const y = yearlyCommitments(s);
  assert.deepEqual([y['2027'], y['2028'], y['2029']], [160104, 120036, 80016]);
  assert.equal(y['2027'] + y['2028'] + y['2029'], 360156);
  assert.equal(installmentsInMonth(s, '2027-01'), 15011);
  assert.equal(installmentsInMonth(s, '2027-08'), 10003 + 5012);
  assert.equal(installmentsInMonth(s, '2027-09'), 10003);
  assert.equal(installmentsInMonth(s, '2026-12'), 0); // ya facturada: no se duplica
});

test('Línea Interbank: cuotas futuras usan línea; tras pagar diciembre queda libre el resto', () => {
  const s = fresh({ 'ibk-pen': 1000000, 'ibk-usd': 200000 });
  const ibk = s.accounts.find((a) => a.id === 'ibk-tc');
  ok(store.saveTx({ type: 'transfer', date: '2026-12-15', amount: 100000, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'ibk-tc', obligationId: 'ob-ibk-2612' }));
  ok(store.saveTx({ type: 'transfer', date: '2026-12-15', amount: 20000, currency: 'USD', accountId: 'ibk-usd', toAccountId: 'ibk-tc', obligationId: 'ob-ibk-2612' }));
  const c = cardSummary(s, ibk);
  assert.equal(c.debtPEN, 360156);
  assert.equal(c.available, 1000000 - 360156);
  assert.equal(obligationStatus(s, s.obligations.find((o) => o.id === 'ob-ibk-2612')).done, true);
  assert.equal(results(s, '2026-01-01', '2029-12-31').expense, 0); // ni el financiamiento ni los pagos son gasto
});

test('Pagar una cuota reduce liquidez y pasivo, no el patrimonio ni genera gasto', () => {
  const s = fresh({ 'ibk-pen': 500000 });
  const nw = position(s).netWorth;
  ok(store.saveTx({ type: 'transfer', date: '2027-01-15', amount: 15011, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'ibk-tc' }));
  assert.equal(position(s).netWorth, nw);
  assert.equal(results(s, '2027-01-01', '2027-01-31').expense, 0);
});

test('Pago anticipado reduce el cronograma desde las últimas cuotas', () => {
  const s = fresh({ 'ibk-pen': 500000 });
  ok(store.saveTx({ type: 'transfer', date: '2027-01-20', amount: 9995 + 10003, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'ibk-tc', financingId: 'fin-1' }));
  const a = financingSummary(s, fin(s, 'fin-1'));
  assert.equal(a.pending, 320088 - 19998);
  assert.equal(a.lastMonth, '2029-06');
});

test('CTS protegida: es activo, no liquidez', () => {
  const s = fresh({ 'ibk-pen': 100000 });
  const p = position(s);
  assert.equal(p.protectedAssets, 100000);
  assert.equal(p.liquidity, 100000);
  assert.equal(p.financialAssets, 200000);
  const r = store.fundMove('fd-b', 'assign', 150000, '2026-12-10'); // no puede reservar con la CTS
  assert.equal(r.ok, false);
});

test('Viajes: reparto, reserva no es gasto, gasto con tarjeta no se duplica', () => {
  const s = fresh({ 'ibk-pen': 800000 });
  const cand = s.projects.find((p) => p.id === 'pj-uno'), uy = s.projects.find((p) => p.id === 'pj-dos');
  assert.equal(personalBudget(cand), 300000);
  assert.equal(personalBudget(uy), 180000);
  cand.participants.find((x) => x.role === 'abuela').included = false;
  assert.equal(personalBudget(cand), 300000); // no se reduce un tercio automáticamente
  ok(store.fundMove('fd-b', 'assign', 100000, '2026-12-10'));
  let ps = projectSummary(s, uy);
  assert.deepEqual([ps.reserved, ps.spent, ps.toFinance, ps.pendingPay], [100000, 0, 80000, 180000]);
  assert.equal(results(s, '2026-12-01', '2026-12-31').expense, 0);
  ok(store.saveTx({ type: 'expense', date: '2027-01-05', amount: 60000, currency: 'PEN', accountId: 'bbva-tc', category: 'pasajes_aereos', projectId: 'pj-dos' }));
  ok(store.saveTx({ type: 'transfer', date: '2027-01-15', amount: 60000, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'bbva-tc' }));
  ps = projectSummary(s, uy);
  assert.equal(ps.spent, 60000);
  assert.equal(results(s, '2027-01-01', '2027-01-31').expense, 60000);
});

test('La actualización es idempotente y no sobrescribe datos del usuario', () => {
  const s = demo2027();
  s.updates = {};
  const before = JSON.stringify({ ...s, updates: null });
  apply(s); apply(s, { force: true });
  assert.equal(JSON.stringify({ ...s, updates: null }), before); // ya estaba completo: no cambia nada
  const n = demoState(); apply(n); apply(n, { force: true });
  assert.equal(n.accounts.filter((a) => a.id === 'cts').length, 1);
  assert.equal(n.transactions.length, 0);
  assert.ok(plan(demoState()).length > 0);
});

test('La plantilla pública no trae importes personales', () => {
  const s = apply(defaultState()).state;
  assert.deepEqual([s.settings.monthlyIncome, s.settings.annualIncome, s.settings.declaredSavings, s.obligations, s.projects, s.financings, s.events, s.transactions], [0, 0, 0, [], [], [], [], []]);
  assert.ok(s.budgetItems.every((i) => i.amount === 0));
  assert.ok(s.accounts.every((a) => a.opening == null && a.limit == null && (!a.card || Object.values(a.card.billed).every((x) => x == null))));
  for (const k of ['A', 'B', 'C', 'D']) assert.equal(simulate(s, k, '2026-12-31').months.length, 12);
});

test('Resumen preliminar', () => {
  const s = fresh();
  const p = preliminary(s);
  assert.equal(p.income, 670000);
  assert.equal(p.liquidity, 40000);
  assert.equal(p.assets, 140000);
  assert.equal(p.debt, 360156);
  assert.equal(p.netWorth, -220156);
});

test('Escenarios: C no suma liquidación; cuotas salen mes a mes; reservar no cambia patrimonio', () => {
  const s = fresh({ 'ibk-pen': 0, 'ibk-usd': 0, 'bbva-pen': 0, 'bbva-usd': 0, 'bcp-pen': 0, 'cash-pen': 0 });
  s.scenarioVars.personalMonthly = 50000;
  const today = '2026-12-31';
  const A = simulate(s, 'A', today), C = simulate(s, 'C', today);
  assert.ok(!C.months.some((m) => m.lines.some((l) => l[0].startsWith('Liquidación estimada'))));
  assert.ok(A.months[0].lines.some((l) => l[0].startsWith('Liquidación')));
  assert.equal(A.months[0].installments, 15011);
  // C: sueldos ene–mar cobrados feb–abr + diciembre en enero = 4 cobros
  const cobros = C.months.filter((m) => m.lines.some((l) => l[0].startsWith('Remuneración'))).length;
  assert.equal(cobros, 4);
  assert.equal(C.months.slice(0, 4).reduce((t, m) => t + m.lines.filter((l) => l[0].startsWith('Remuneración') && !l[0].includes('diciembre')).reduce((a, l) => a + l[1], 0), 0), 1200000);
  // La deuda baja con las cuotas
  assert.equal(A.months[0].debt, 360156 - 15011);
  // Patrimonio: pagar cuotas no lo reduce (solo ingresos − gastos − viajes)
  assert.equal(A.months[1].netWorth - A.months[0].netWorth, A.months[1].income - A.months[1].ordinary - A.months[1].projects);
  assert.equal(A.months[1].liquidity - A.months[0].liquidity, A.months[1].income - A.months[1].ordinary - A.months[1].projects - A.months[1].installments);
  assert.ok(A.autonomy > 0);
});

test('Proyección de caja incluye cuotas y viajes sin duplicar', () => {
  const s = fresh({ 'ibk-pen': 1000000, 'ibk-usd': 0, 'bbva-pen': 0, 'bbva-usd': 0, 'bcp-pen': 0, 'cash-pen': 0 });
  const f = cashflow(s, '2026-12-20', 90); // hasta 2027-03-20
  assert.equal(f.installments, 15011 * 3); // ene, feb, mar (día 15)
  assert.equal(f.projects, 300000 + 180000);
  assert.equal(f.final, f.start + f.income - f.spend - f.obligations - f.installments - f.projects);
});

test('Sueldo adelantado: no se pide otra vez en diciembre', async () => {
  const { paydayPending } = await import('../js/budget.js');
  const s = fresh();
  assert.equal(paydayPending(s, '2026-12-12'), null);
  assert.equal(paydayPending(s, '2027-01-10').amount, 400000);
});
