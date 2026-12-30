import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/seed.js';
import { parseConsumo, parseAmount } from '../js/parse.js';
const s = defaultState();
const T = '2026-12-06';

test('importes en distintos formatos', () => {
  assert.equal(parseAmount('1,234.56'), 123456);
  assert.equal(parseAmount('1.234,56'), 123456);
  assert.equal(parseAmount('25,9'), 2590);
  assert.equal(parseAmount('80'), 8000);
});

test('consumo con tarjeta de crédito Interbank en soles', () => {
  const r = parseConsumo('Interbank\nHola, realizaste un consumo con tu Tarjeta de Crédito Visa **** 1234\nMonto: S/ 45.90\nComercio: TAMBO CENTRO\nFecha: 05/12/2026 13:22', s, T);
  assert.deepEqual([r.type, r.amount, r.currency, r.accountId, r.description, r.category, r.date], ['expense', 4590, 'PEN', 'ibk-tc', 'TAMBO CENTRO', 'comidas', '2026-12-05']);
});

test('consumo en dólares BBVA (suscripción)', () => {
  const r = parseConsumo('BBVA: Se realizó un consumo de US$ 20.00 con tu tarjeta de crédito en OPENAI *CHATGPT el 03/12/2026.', s, T);
  assert.equal(r.amount, 2000); assert.equal(r.currency, 'USD'); assert.equal(r.accountId, 'bbva-tc'); assert.equal(r.category, 'suscripciones');
});

test('Falabella CMR y débito BCP', () => {
  assert.equal(parseConsumo('Banco Falabella: compra por S/ 120.00 con tu CMR en SAGA FALABELLA', s, T).accountId, 'fal-tc');
  const b = parseConsumo('BCP - Consumo con tarjeta de débito por S/ 12.50 en POLLERIA EL REY', s, T);
  assert.equal(b.accountId, 'bcp-pen'); assert.equal(b.category, 'comidas');
});

test('Yape y retiro de efectivo', () => {
  const y = parseConsumo('Yapeaste S/ 15.00 a Persona Ejemplo', s, T);
  assert.equal(y.accountId, 'bcp-pen'); assert.equal(y.methodId, 'yape'); assert.equal(y.amount, 1500);
  const w = parseConsumo('Interbank: Retiro en cajero por S/ 200.00 de tu cuenta de ahorro', s, T);
  assert.equal(w.type, 'transfer'); assert.equal(w.accountId, 'ibk-pen'); assert.equal(w.toAccountId, 'cash-pen');
});

test('sin importe no propone nada', () => {
  assert.equal(parseConsumo('Hola, tu estado de cuenta está disponible', s, T), null);
});
