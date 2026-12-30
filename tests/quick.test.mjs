import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/seed.js';
import { issueToItem } from '../js/cloud.js';
import { categoryLines } from '../js/buttons.js';
import { validateTx } from '../js/ledger.js';
import { pressKey } from '../js/views/quickpanel.js';
const T = '2026-12-28';
const item = (title, s = defaultState()) => issueToItem({ id: 1, number: 1, title, created_at: '2026-12-29T02:00:00Z' }, s, T);

test('botón: gasto con categoría de la lista, fecha de Lima y medio habitual', () => {
  const r = item('Gasto 25.5 Comidas');
  assert.deepEqual([r.ok, r.tx.type, r.tx.amount, r.tx.category, r.tx.date, r.tx.accountId, r.tx.methodId], [true, 'expense', 2550, 'comidas', T, 'bcp-pen', 'yape']);
  assert.equal(item('Gasto 25,5 Comidas').tx.amount, 2550);
  assert.equal(item('Gasto 1200 Vivienda y servicios').tx.amount, 120000);
});

test('botón: todas las categorías que se copian al Atajo se reconocen', () => {
  const s = defaultState();
  for (const [kind, word] of [['expense', 'Gasto'], ['income', 'Ingreso']]) {
    for (const name of categoryLines(s, kind)) {
      const r = item(`${word} 10 ${name}`, s);
      assert.equal(r.ok, true, name);
      assert.equal(s.categories.find((c) => c.id === r.tx.category).name, name);
      assert.deepEqual(validateTx({ ...r.tx, id: 'x' }, s), []);
    }
  }
});

test('botón: medio de pago opcional al final', () => {
  assert.equal(item('Gasto 8 Transporte local Efectivo').tx.accountId, 'cash-pen');
});

test('ingreso: va a la cuenta de sueldo y nunca como gasto', () => {
  const r = item('Ingreso 100 Otros ingresos');
  assert.deepEqual([r.tx.type, r.tx.accountId, r.tx.category], ['income', 'ibk-pen', 'otros_ingresos']);
  assert.equal(item('ingreso 50 soles venta de libro').tx.description, 'venta de libro');
  assert.equal(item('Ingreso 50 dólares').ok, false);
});

test('los dictados de Siri siguen igual', () => {
  const r = item('gasto 25 soles almuerzo en efectivo');
  assert.deepEqual([r.ok, r.tx.amount, r.tx.category, r.tx.accountId], [true, 2500, 'comidas', 'cash-pen']);
  assert.equal(item('Gasto Comidas').ok, false);
});

test('teclado: dos decimales, un punto y borrar', () => {
  const type = (keys) => keys.reduce(pressKey, '');
  assert.equal(type(['0', '1', '2', '.', '5', '.', '0', '9']), '12.50');
  assert.equal(type(['.', '5']), '0.5');
  assert.equal(type(['1', 'del', 'del']), '');
});
