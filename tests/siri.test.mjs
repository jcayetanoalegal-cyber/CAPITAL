import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/seed.js';
import { parseSiriList } from '../js/siri.js';
import { validateTx } from '../js/ledger.js';
const T = '2026-12-17';
const one = (line, s = defaultState()) => parseSiriList(line, s, T)[0];

test('gasto dictado simple con fecha del atajo', () => {
  const r = one('16 dic 2026, 14:35 | 25 soles almuerzo');
  assert.deepEqual([r.tx.date, r.tx.amount, r.tx.currency, r.tx.category, r.tx.description, r.tx.accountId, r.tx.methodId], ['2026-12-16', 2500, 'PEN', 'comidas', 'Almuerzo', 'bcp-pen', 'yape']);
});

test('formatos de monto: con céntimos, lucas, S/, palabras, dólares', () => {
  assert.equal(one('| 12 con 50 menú').tx.amount, 1250);
  assert.equal(one('| taxi 8 lucas').tx.amount, 800);
  assert.equal(one('| S/ 3.50 pan').tx.amount, 350);
  assert.equal(one('| veinticinco soles cena').tx.amount, 2500);
  assert.equal(one('| treinta y cinco soles recarga').tx.amount, 3500);
  const u = one('| 15 dólares Netflix con tarjeta BBVA');
  assert.deepEqual([u.tx.amount, u.tx.currency, u.tx.accountId, u.tx.category], [1500, 'USD', 'bbva-tc', 'suscripciones']);
  assert.ok(u.tx.fxRate);
});

test('medio de pago dicho en voz', () => {
  assert.equal(one('| taxi 8 soles en efectivo').tx.accountId, 'cash-pen');
  assert.equal(one('| 30 soles recarga con tarjeta Interbank').tx.accountId, 'ibk-tc');
  assert.equal(one('| 30 soles recarga con tarjeta Interbank').tx.category, 'telefonia');
});

test('sin monto no inventa nada', () => {
  const r = one('| compré un pan');
  assert.equal(r.ok, false);
});

test('líneas pegadas, título de la nota y duplicados', () => {
  const s = defaultState();
  const text = 'Gastos CAPITAL\n17 dic 2026, 9:00 | 5 soles desayuno17 dic 2026, 13:00 | 20 soles almuerzo\n17/12/2026 20:00 | cena 30';
  const rs = parseSiriList(text, s, T);
  assert.deepEqual(rs.map((r) => r.tx.amount), [500, 2000, 3000]);
  for (const r of rs) assert.deepEqual(validateTx({ ...r.tx, id: 'x' }, s), []);
  s.transactions.push({ ...rs[0].tx, id: 'a' });
  const again = parseSiriList(text, s, T);
  assert.deepEqual(again.map((r) => r.dup), [true, false, false]);
});

test('issue de GitHub -> gasto con fecha de Lima y sin duplicar', async () => {
  const { issueToItem, limaDate } = await import('../js/cloud.js');
  const s = defaultState();
  assert.equal(limaDate('2026-12-18T03:30:00Z'), '17/12/2026'); // 22:30 en Lima
  const it = issueToItem({ id: 99, number: 3, title: '25 soles almuerzo', created_at: '2026-12-18T03:30:00Z' }, s, '2026-12-18');
  assert.deepEqual([it.ok, it.tx.date, it.tx.amount, it.tx.siriKey], [true, '2026-12-17', 2500, 'gh-99']);
  s.transactions.push({ ...it.tx, id: 'a' });
  assert.equal(issueToItem({ id: 99, number: 3, title: '25 soles almuerzo', created_at: '2026-12-18T03:30:00Z' }, s, T).dup, true);
  const bad = issueToItem({ id: 100, number: 4, title: 'compré pan', created_at: '2026-12-17T15:00:00Z' }, s, T);
  assert.equal(bad.ok, false);
  const usd = issueToItem({ id: 101, number: 5, title: '5 dólares chicle', created_at: '2026-12-17T15:00:00Z' }, s, T);
  assert.equal(usd.ok, false); // Yape (BCP soles) no opera en dólares: queda por revisar
});

test('banco dicho en voz, aunque Siri lo escriba mal', () => {
  const to = (t) => { const r = one('| ' + t).tx; return [r.amount, r.accountId, r.methodId]; };
  for (const t of ['20 soles almuerzo con plin', '20 soles almuerzo con Plim', 'almuerzo 20 soles plin interbank']) assert.deepEqual(to(t), [2000, 'ibk-pen', 'plin'], t);
  for (const t of ['20 soles almuerzo con interbank', '20 soles almuerzo con inter bank', '20 soles almuerzo con Inter Banc', '20 soles almuerzo con inter']) assert.deepEqual(to(t), [2000, 'ibk-pen', undefined], t);
  for (const t of ['20 soles taxi con BBVA', '20 soles taxi con be be uve a', '20 soles taxi con B B V A', '20 soles taxi con bebe uve a', '20 soles taxi con plin bbva']) assert.deepEqual(to(t), [2000, 'bbva-pen', undefined], t);
  for (const t of ['20 soles taxi con be ce pe', '20 soles taxi con banco de crédito']) assert.deepEqual(to(t), [2000, 'bcp-pen', undefined], t);
  assert.equal(one('| 20 soles taxi con tarjeta inter bank').tx.accountId, 'ibk-tc');
  assert.equal(one('| 20 soles taxi con tarjeta be be uve a').tx.accountId, 'bbva-tc');
  assert.deepEqual(to('20 soles almuerzo'), [2000, 'bcp-pen', 'yape']);
  assert.deepEqual(to('20 soles almuerzo con llape'), [2000, 'bcp-pen', 'yape']);
  assert.equal(one('| 20 soles almuerzo con inter bank').tx.description, 'Almuerzo');
});

test('no confunde palabras parecidas con bancos', () => {
  for (const t of ['20 soles internet', '20 soles ropa de bebe a mi sobrina', '20 soles gaseosa inter de milán']) assert.equal(one('| ' + t).tx.accountId, 'bcp-pen', t);
});

test('Plin llega a los datos que ya existen, una sola vez', async () => {
  const { migrate } = await import('../js/store.js');
  const s = defaultState();
  s.settings.paymentMethods = [{ id: 'yape', name: 'Yape', accountId: 'bcp-pen' }];
  migrate(s);
  assert.deepEqual(s.settings.paymentMethods.map((m) => [m.name, m.accountId]), [['Yape', 'bcp-pen'], ['Plin', 'ibk-pen']]);
  migrate(s); assert.equal(s.settings.paymentMethods.length, 2);
  s.settings.paymentMethods.pop(); migrate(s); assert.equal(s.settings.paymentMethods.length, 1);
});

test('"un sol" mal oído se registra; una frase sin monto claro queda por revisar', () => {
  for (const t of ['un sol en comidas', 'comidas un sol', 'Comidas con sol', 'comidas um sol']) { const r = one('| ' + t); assert.deepEqual([r.tx?.amount, r.tx?.category], [100, 'comidas'], t); }
  assert.equal(one('| 20 soles almuerzo con sol').tx.amount, 2000);
  for (const t of ['Camila sol', 'girasol', 'almuerzo con Sole']) assert.equal(one('| ' + t).ok, false, t);
});
