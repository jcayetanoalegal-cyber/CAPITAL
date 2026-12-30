// Pruebas de aceptación (sección 24) sobre la lógica contable. Ejecutar: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoState as defaultState } from './fixtures.mjs';
import * as store from '../js/store.js';
import { position, results, balances, obligationStatus, cardSummary } from '../js/ledger.js';
import { budgetReport, itemBudget, dailyAllowance, paydayPending, cashflow } from '../js/budget.js';
import { toCents, usdToPen, toRate, effectiveRate } from '../js/money.js';
import { cityOn } from '../js/calendar.js';

globalThis.self = globalThis;
const mem = {}; globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
console.error = () => {}; // en Node no hay almacenamiento: se ignora el aviso de guardado

function fresh(openings = {}) {
  const s = defaultState();
  for (const a of s.accounts) if (a.id in openings) a.opening = openings[a.id];
  store._setState(s);
  return s;
}
const ok = (r) => { assert.equal(r.ok, true, (r.errors || []).join(' ')); return r; };
const M = { from: '2026-12-01', to: '2026-12-31' };

test('Una transferencia no altera el patrimonio', () => {
  const s = fresh({ 'ibk-pen': 500000, 'bcp-pen': 10000, 'cash-pen': 0, 'ibk-usd': 0, 'bbva-pen': 0, 'bbva-usd': 0 });
  const before = position(s);
  ok(store.saveTx({ type: 'transfer', date: '2026-12-02', amount: 100000, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'bcp-pen' }));
  ok(store.saveTx({ type: 'transfer', date: '2026-12-02', amount: 20000, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'cash-pen' })); // retiro de efectivo
  const after = position(s);
  assert.equal(after.netWorth, before.netWorth);
  assert.equal(after.liquidity, before.liquidity);
  const r = results(s, M.from, M.to);
  assert.equal(r.income, 0); assert.equal(r.expense, 0);
});

test('Una compra con tarjeta incrementa la deuda correctamente', () => {
  const s = fresh();
  const ibk = s.accounts.find((a) => a.id === 'ibk-tc');
  const before = cardSummary(s, ibk);
  ok(store.saveTx({ type: 'expense', date: '2026-12-03', amount: 15990, currency: 'PEN', accountId: 'ibk-tc', category: 'compras' }));
  ok(store.saveTx({ type: 'expense', date: '2026-12-03', amount: 2000, currency: 'USD', accountId: 'ibk-tc', category: 'suscripciones', fxRate: toRate('3.75') }));
  const after = cardSummary(s, ibk);
  assert.equal(after.debtPEN - before.debtPEN, 15990);
  assert.equal(after.debtUSD - before.debtUSD, 2000);
  assert.equal(results(s, M.from, M.to).expense, 15990 + 7500);
  assert.equal(before.debtPEN, 100000); // deuda de apertura facturada
});

test('El pago de la tarjeta no duplica el gasto', () => {
  const s = fresh({ 'ibk-pen': 800000 });
  ok(store.saveTx({ type: 'expense', date: '2026-12-03', amount: 10000, currency: 'PEN', accountId: 'bbva-tc', category: 'comidas' }));
  const nwBefore = position(s).netWorth;
  ok(store.saveTx({ type: 'transfer', date: '2026-12-05', amount: 60000, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'bbva-tc', obligationId: 'ob-bbva-2612' }));
  const r = results(s, M.from, M.to);
  assert.equal(r.expense, 10000);
  assert.equal(position(s).netWorth, nwBefore);
  assert.equal(balances(s)['bbva-tc:PEN'].value, 0);
  assert.equal(obligationStatus(s, s.obligations.find((o) => o.id === 'ob-bbva-2612')).done, true);
});

test('Una compra de dólares no se contabiliza como gasto ordinario', () => {
  const s = fresh({ 'ibk-pen': 500000, 'ibk-usd': 0 });
  ok(store.saveTx({ type: 'exchange', date: '2026-12-04', amount: 375000, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'ibk-usd', toCurrency: 'USD', toAmount: 100000, provider: 'Rextie', fee: { amount: 500, currency: 'PEN', accountId: 'ibk-pen' } }));
  const r = results(s, M.from, M.to);
  assert.equal(r.expense, 500); // solo la comisión identificable
  assert.equal(r.byCategory.comisiones_cambio, 500);
  assert.equal(r.byCategory.compras, undefined);
  const b = balances(s);
  assert.equal(b['ibk-pen:PEN'].value, 500000 - 375000 - 500);
  assert.equal(b['ibk-usd:USD'].value, 100000);
  assert.equal(effectiveRate(375000, 100000), toRate('3.75'));
});

test('Una reserva no duplica los activos', () => {
  const s = fresh({ 'ibk-pen': 300000 });
  const before = position(s);
  ok(store.fundMove('fd-a', 'assign', 70000, '2026-12-10'));
  ok(store.fundMove('fd-b', 'assign', 30000, '2026-12-10'));
  const after = position(s);
  assert.equal(after.netWorth, before.netWorth);
  assert.equal(after.liquidity, before.liquidity);
  assert.equal(after.reserved, 100000);
  assert.equal(after.available, before.liquidity - 100000);
  // No se puede asignar más de lo que existe
  const r = store.fundMove('fd-emergencias', 'assign', 300000, '2026-12-10');
  assert.equal(r.ok, false);
  // Usar el fondo en un gasto reduce reservado y liquidez a la vez
  assert.equal(store.saveTx({ type: 'expense', date: '2026-12-20', amount: 48000, currency: 'PEN', accountId: 'ibk-pen', category: 'pasajes_aereos', fundId: 'fd-b' }).ok, false); // el fondo solo tiene 300
  ok(store.saveTx({ type: 'expense', date: '2026-12-20', amount: 30000, currency: 'PEN', accountId: 'ibk-pen', category: 'pasajes_aereos', fundId: 'fd-b' }));
  const used = position(s);
  assert.equal(used.reserved, 70000);
  assert.equal(used.liquidity, before.liquidity - 30000);
  assert.equal(used.available, before.liquidity - 100000); // lo disponible no cambia: se gastó dinero ya reservado
});

test('Los movimientos en PEN y USD se consolidan correctamente', () => {
  const s = fresh({ 'ibk-pen': 100000, 'ibk-usd': 50000, 'bbva-usd': 1234 });
  s.settings.fx.valuation = toRate('3.60');
  const p = position(s);
  assert.equal(p.liquidity, 100000 + usdToPen(50000, toRate('3.60')) + usdToPen(1234, toRate('3.60')));
  assert.equal(usdToPen(12345, toRate('3.60')), 44442); // 123.45 x 3.60 = 444.42
  assert.equal(toCents('0.1') + toCents('0.2'), toCents('0.3'));
});

test('El presupuesto cambia según el calendario', () => {
  const s = fresh();
  const item = s.budgetItems.find((i) => i.id === 'bus');
  const workOnly = itemBudget(s, item, M.from, M.to);
  // diciembre 2026: 31 días, 4 domingos -> 27 días lun–sáb
  assert.equal(workOnly, 500 * 27);
  // Configurar ciclo: trabajo desde 2026-11-16 -> descanso 2026-12-06 a 2026-12-15
  s.settings.cycleStart = '2026-11-16';
  assert.equal(cityOn(s, '2026-12-10').city, 'Casa');
  const withRest = itemBudget(s, item, M.from, M.to);
  assert.ok(withRest < workOnly);
  // Una visita quita los gastos diarios de trabajo y suma pasajes + salidas
  const before = budgetReport(s, M.from, M.to);
  s.events.push({ id: 'ev1', type: 'cusco', title: 'Visita', date: '2026-12-04', endDate: '2026-12-05' });
  const after = budgetReport(s, M.from, M.to);
  const cat = (r, c) => r.categories.find((x) => x.category === c)?.budget || 0;
  assert.ok(cat(after, 'comidas') < cat(before, 'comidas'));
  assert.equal(cat(after, 'pareja') - cat(before, 'pareja'), 80000);
  assert.equal(cat(after, 'pasajes_terrestres') - cat(before, 'pasajes_terrestres'), 10000);
  // Los fijos no desaparecen al cambiar de ciudad
  assert.equal(cat(after, 'vivienda'), 40000);
});

test('Los datos pendientes no se convierten automáticamente en ceros', () => {
  const s = fresh();
  const p = position(s);
  assert.equal(p.complete, false);
  assert.ok(p.pending.length >= 6);
  assert.equal(balances(s)['ibk-pen:PEN'].value, null);
  assert.ok(p.partial.length === 3); // tarjetas sin consumos no facturados/cuotas
});

test('Las obligaciones iniciales no generan gastos duplicados', () => {
  const s = fresh({ 'ibk-pen': 1000000, 'ibk-usd': 200000 });
  assert.equal(s.transactions.length, 0);
  assert.equal(results(s, '2026-01-01', '2026-12-31').expense, 0);
  ok(store.saveTx({ type: 'transfer', date: '2026-12-10', amount: 100000, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'ibk-tc', obligationId: 'ob-ibk-2612' }));
  ok(store.saveTx({ type: 'transfer', date: '2026-12-10', amount: 20000, currency: 'USD', accountId: 'ibk-usd', toAccountId: 'ibk-tc', obligationId: 'ob-ibk-2612' }));
  assert.equal(results(s, '2026-01-01', '2026-12-31').expense, 0);
  assert.equal(obligationStatus(s, s.obligations[0]).done, true);
  const ibk = s.accounts.find((a) => a.id === 'ibk-tc');
  assert.equal(cardSummary(s, ibk).used, 0);
});

test('Eliminar un movimiento elimina el consumo de fondo vinculado', () => {
  const s = fresh({ 'ibk-pen': 300000 });
  ok(store.fundMove('fd-a', 'assign', 50000, '2026-12-01'));
  const r = ok(store.saveTx({ type: 'expense', date: '2026-12-06', amount: 20000, currency: 'PEN', accountId: 'ibk-pen', category: 'pareja', fundId: 'fd-a' }));
  assert.equal(position(s).reserved, 30000);
  store.deleteTx(r.tx.id);
  assert.equal(position(s).reserved, 50000);
  assert.equal(s.fundMoves.length, 1);
});

test('Validaciones: moneda de cuenta y transferencias entre monedas', () => {
  fresh({ 'ibk-pen': 1000 });
  assert.equal(store.saveTx({ type: 'expense', date: '2026-12-02', amount: 100, currency: 'USD', accountId: 'ibk-pen', category: 'comidas' }).ok, false);
  assert.equal(store.saveTx({ type: 'transfer', date: '2026-12-02', amount: 100, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'ibk-usd' }).ok, false);
  assert.equal(store.saveTx({ type: 'income', date: '2026-12-02', amount: 100, currency: 'PEN', accountId: 'ibk-pen', category: 'comidas' }).ok, false);
});

test('Préstamo: no es ingreso; amortización reduce deuda; intereses son gasto', () => {
  const s = fresh({ 'ibk-pen': 0 });
  s.accounts.push({ id: 'loan1', name: 'Préstamo', type: 'loan', currency: 'PEN', opening: 0 });
  const nw0 = position(s).netWorth;
  ok(store.saveTx({ type: 'transfer', date: '2026-12-02', amount: 100000, currency: 'PEN', accountId: 'loan1', toAccountId: 'ibk-pen' }));
  assert.equal(position(s).netWorth, nw0);
  assert.equal(results(s, M.from, M.to).income, 0);
  ok(store.saveTx({ type: 'transfer', date: '2026-12-20', amount: 10000, currency: 'PEN', accountId: 'ibk-pen', toAccountId: 'loan1' }));
  ok(store.saveTx({ type: 'expense', date: '2026-12-20', amount: 1500, currency: 'PEN', accountId: 'ibk-pen', category: 'intereses' }));
  assert.equal(balances(s)['loan1:PEN'].value, -90000);
  assert.equal(results(s, M.from, M.to).expense, 1500);
});

test('La exportación y restauración recuperan la información', async () => {
  const s = fresh({ 'ibk-pen': 250000 });
  ok(store.saveTx({ type: 'expense', date: '2026-12-02', amount: 1250, currency: 'PEN', accountId: 'ibk-pen', category: 'comidas', description: 'Almuerzo' }));
  ok(store.fundMove('fd-a', 'assign', 10000, '2026-12-02'));
  const json = store.exportJSON();
  const before = position(s);
  const restored = store.parseBackup(json);
  await store.restore(restored);
  const after = position(store.get());
  assert.deepEqual(JSON.parse(JSON.stringify(store.get().transactions)), JSON.parse(json).state.transactions);
  assert.equal(after.netWorth, before.netWorth);
  assert.equal(after.reserved, 10000);
  assert.throws(() => store.parseBackup('{"foo":1}'));
});

test('Margen diario: compensa excesos con excedentes del mes', () => {
  const s = fresh({ 'ibk-pen': 100000 });
  // 1–3 dic 2026 (mar–jue) en trabajo: 3 x 50.00 = 150.00 devengado en comidas + transporte
  let d = dailyAllowance(s, '2026-12-03');
  assert.equal(d.accrued, 3 * 5000);
  assert.equal(d.todayBudget, 5000);
  ok(store.saveTx({ type: 'expense', date: '2026-12-01', amount: 9000, currency: 'PEN', accountId: 'ibk-pen', category: 'comidas' }));
  ok(store.saveTx({ type: 'expense', date: '2026-12-02', amount: 3000, currency: 'PEN', accountId: 'ibk-pen', category: 'comidas' }));
  ok(store.saveTx({ type: 'expense', date: '2026-12-02', amount: 2000, currency: 'PEN', accountId: 'ibk-pen', category: 'suscripciones' })); // no cuenta
  d = dailyAllowance(s, '2026-12-03');
  assert.equal(d.available, 15000 - 12000);
  assert.equal(d.carry, 10000 - 12000); // margen de días anteriores
});

test('Abono pendiente de registrar a partir del día 10', () => {
  const s = fresh({ 'ibk-pen': 0 });
  assert.equal(paydayPending(s, '2026-12-09'), null);
  assert.equal(paydayPending(s, '2026-12-10').amount, 400000);
  ok(store.saveTx({ type: 'income', date: '2026-12-10', amount: 400000, currency: 'PEN', accountId: 'ibk-pen', category: 'remuneracion' }));
  assert.equal(paydayPending(s, '2026-12-11'), null);
});

test('Proyección de caja: cuadra liquidez + abonos − presupuesto − obligaciones', () => {
  const s = fresh({ 'ibk-pen': 500000, 'ibk-usd': 0, 'bbva-pen': 0, 'bbva-usd': 0, 'bcp-pen': 0, 'cash-pen': 0 });
  const f = cashflow(s, '2026-12-01', 30);
  assert.equal(f.start, 500000);
  assert.equal(f.income, 400000); // solo el abono del 10 dic
  assert.equal(f.obligations, 180000 + 72000); // 1,800 + 200 x 3.60
  assert.equal(f.final, f.start + f.income - f.spend - f.obligations);
  assert.equal(f.spend, budgetReport(s, '2026-12-02', '2026-12-31').total);
});
