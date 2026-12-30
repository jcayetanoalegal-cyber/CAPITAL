import test from 'node:test';
import assert from 'node:assert/strict';
import { demoState as defaultState } from './fixtures.mjs';
import { savedIn, goalFor, savings, savingsGoal, moneySplit, monthUse, goals, nextGoal } from '../js/panorama.js';
const T = '2026-12-30';
const base = () => { const s = defaultState(); s.settings.monthlyIncome = 310000; return s; };
const tx = (date, amount, type = 'expense', category = 'comidas') => ({ id: date + amount + type, type, date, amount, currency: 'PEN', category, accountId: 'bcp-pen' });

test('ahorro: reparte el sueldo por días y no lo cuenta dos veces', () => {
  const s = base();
  s.transactions = [tx(T, 3000), tx('2026-12-10', 310000, 'income', 'remuneracion'), tx(T, 5000, 'income', 'otros_ingresos')];
  assert.equal(savedIn(s, T, T), 10000 + 5000 - 3000);
  assert.equal(savedIn(s, '2026-12-01', T), 300000 + 5000 - 3000);
  assert.equal(savedIn(s, '2026-12-10', '2026-12-10'), 10000);
});
test('meta: día, semana y mes son equivalentes, también al cruzar de mes', () => {
  assert.equal(goalFor({ amount: 31000, per: 'month' }, T, T), 1000);
  assert.equal(goalFor({ amount: 31000, per: 'month' }, '2026-12-01', '2026-12-31'), 31000);
  assert.equal(goalFor({ amount: 7000, per: 'week' }, '2026-12-28', '2027-01-03'), 7000);
  assert.equal(goalFor({ amount: 1000, per: 'day' }, '2026-12-28', '2027-01-03'), 7000);
});
test('meta: usa la sugerida hasta que se elija una', () => {
  const s = base();
  assert.equal(savingsGoal(s, T).own, false);
  s.settings.savingsGoal = { amount: 2000, per: 'day' };
  const v = savings(s, T);
  assert.deepEqual([v.goal.own, v.parts.map((p) => p.target)], [true, [62000, 14000, 2000]]);
  assert.equal(v.parts[1].from, '2026-12-28');
});
test('dinero: las partes suman lo que hay y avisa si falta para pagar', () => {
  const s = base();
  for (const a of s.accounts) if (['bank', 'cash'].includes(a.type)) a.opening = 10000;
  const m = moneySplit(s, T);
  assert.equal(m.reserved + m.due + m.free, m.liq);
  assert.ok(m.short > 0); assert.equal(m.free, 0);
});
test('presupuesto: porcentaje usado y exceso', () => {
  const s = base(); s.transactions = [tx('2026-12-02', 5000000)];
  const m = monthUse(s, T);
  assert.equal(m.state, 'over'); assert.equal(m.elapsed, 97);
});
test('objetivo que toca: el primer hito sin cumplir', () => {
  const s = base(); s.settings.milestones = [{ name: 'A', amount: 10 }, { name: 'B', amount: 100000000 }, { name: 'C', amount: 200000000 }];
  s.obligations = []; for (const a of s.accounts) if (['bank', 'cash'].includes(a.type)) a.opening = 100000;
  assert.equal(nextGoal(s, goals(s, T)).name, 'B');
});
