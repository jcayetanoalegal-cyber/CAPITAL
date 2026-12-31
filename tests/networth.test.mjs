// La evolución del patrimonio solo lee: usa la misma fórmula de Patrimonio y no cambia los datos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { demo2027 } from './fixtures.mjs';
import { position } from '../js/ledger.js';
import { netWorthHistory, netWorthChart } from '../js/views/networth.js';

const base = () => {
  const s = demo2027();
  s.settings.openingDate = '2026-12-01';
  s.accounts.find((a) => a.id === 'bcp-pen').opening = 100000;
  s.transactions = [{ id: 't1', type: 'expense', date: '2026-12-10', amount: 2500, currency: 'PEN', accountId: 'bcp-pen', category: 'comidas', createdAt: '2026-12-10T10:00:00Z' }];
  return s;
};

test('empieza en los saldos iniciales y termina en el patrimonio de hoy', () => {
  const s = base(), h = netWorthHistory(s, '2026-12-20');
  assert.equal(h[0].date, '2026-12-01');
  assert.equal(h.at(-1).date, '2026-12-20');
  assert.equal(h.at(-1).value, position(s, '2026-12-20').netWorth);
  assert.equal(h[0].value - h.at(-1).value, 2500);
});

test('no modifica los datos', () => {
  const s = base(), before = JSON.stringify(s);
  netWorthChart(s, '2026-12-20');
  assert.equal(JSON.stringify(s), before);
});

test('un historial largo se resume y siempre incluye hoy', () => {
  const h = netWorthHistory(base(), '2029-05-03');
  assert.ok(h.length <= 62);
  assert.equal(h.at(-1).date, '2029-05-03');
});

test('sin historia o sin cambios no dibuja nada', () => {
  const s = base();
  assert.equal(netWorthChart(s, '2026-12-02'), '');
  s.transactions = [];
  assert.equal(netWorthChart(s, '2026-12-20'), '');
});
