// Asistente "Completar mis datos" y retiro de CTS.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.self = globalThis;
const mem = {}; globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
console.error = () => {};
const { defaultState } = await import('../js/seed.js');
const store = await import('../js/store.js');
const { apply } = await import('../js/update2027.js');
const { position, balances } = await import('../js/ledger.js');
const { applySetup, setupNeeds } = await import('../js/views/setup.js');

const T = '2026-12-06';
function fresh() { const s = apply(defaultState()).state; store._setState(s); return s; }

test('Saldo de hoy: la apertura descuenta movimientos ya registrados (no se cuentan dos veces)', () => {
  const s = fresh();
  assert.equal(store.saveTx({ type: 'expense', date: '2026-12-05', amount: 2000, currency: 'PEN', accountId: 'bbva-pen', category: s.categories.find((c) => c.kind === 'expense').id }).ok, true);
  const r = applySetup(s, { balances: { 'bbva-pen': 150000 } }, T);
  assert.deepEqual(r.errors, []);
  assert.equal(balances(s, T)['bbva-pen:PEN'].value, 150000);
  assert.equal(s.accounts.find((a) => a.id === 'bbva-pen').opening, 152000);
});

test('Saldo conocido distinto: ajuste de conciliación, no cambia la apertura', () => {
  const s = fresh();
  s.accounts.find((a) => a.id === 'bcp-pen').opening = 10000;
  applySetup(s, { balances: { 'bcp-pen': 12500 } }, T);
  assert.equal(s.accounts.find((a) => a.id === 'bcp-pen').opening, 10000);
  assert.equal(s.transactions.at(-1).type, 'adjust');
  assert.equal(balances(s, T)['bcp-pen:PEN'].value, 12500);
});

test('Retiro de CTS a BBVA: sube liquidez, baja CTS, patrimonio igual, no es ingreso', () => {
  const s = fresh();
  for (const a of s.accounts) if (a.opening === null && a.type !== 'credit') a.opening = 0;
  const p0 = position(s, T);
  const r = applySetup(s, { cts: { kind: 'withdraw', amount: 50000, date: T, toAccountId: 'bbva-pen' } }, T);
  assert.deepEqual(r.errors, []);
  const p1 = position(s, T);
  assert.equal(p1.liquidity - p0.liquidity, 50000);
  assert.equal(p1.protectedAssets, 221620 - 50000);
  assert.equal(p1.netWorth, p0.netWorth);
  assert.equal(s.transactions.filter((t) => t.type === 'income').length, 0);
});

test('Retiro de CTS ya incluido en el saldo anotado: la CTS queda en S/2,216.20', () => {
  const s = fresh();
  applySetup(s, { cts: { kind: 'withdraw', amount: 50000, date: T, toAccountId: 'bbva-pen', included: true } }, T);
  assert.equal(position(s, T).protectedAssets, 221620);
});

test('Saldo de hoy después del retiro: BBVA queda exactamente en lo escrito', () => {
  const s = fresh();
  applySetup(s, { cts: { kind: 'withdraw', amount: 50000, date: T, toAccountId: 'bbva-pen' }, balances: { 'bbva-pen': 80000 } }, T);
  assert.equal(balances(s, T)['bbva-pen:PEN'].value, 80000);
});

test('Tarjetas, vencimientos y simulador; el aviso de pendientes baja', () => {
  const s = fresh();
  const before = setupNeeds(s, T).total;
  const ob = s.obligations.find((o) => !o.dueDate);
  applySetup(s, { cards: { 'bbva-tc': { dueDay: 5, unbilled: { PEN: 0, USD: 0 }, installments: { PEN: 0, USD: 0 } } }, dueDates: { [ob.id]: '2026-12-20' }, personalMonthly: 150000, titMonth: '2027-06' }, T);
  assert.equal(s.accounts.find((a) => a.id === 'bbva-tc').card.dueDay, 5);
  assert.equal(ob.dueDate, '2026-12-20');
  assert.equal(s.scenarioVars.personalMonthly, 150000);
  assert.ok(setupNeeds(s, T).total < before);
});
