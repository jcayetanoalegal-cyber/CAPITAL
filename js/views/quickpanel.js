// Panel rápido: monto en un teclado grande y un toque en la categoría. Eso es todo.
import * as store from '../store.js';
import { toCents, fmt } from '../money.js';
import { today } from '../dates.js';
import { cityOn } from '../calendar.js';
import { openSheet, closeSheet, esc, toast, toastUndo } from '../ui.js';
import { payOptions, catOptions } from './quickadd.js';
import { catIcon, catTone } from '../icons.js';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];
const VISIBLE = 7;

/** Siguiente texto del monto al pulsar una tecla (máximo 2 decimales y 7 enteros). Función pura. */
export function pressKey(text, k) {
  if (k === 'del') return text.slice(0, -1);
  if (k === '.') return text.includes('.') ? text : (text || '0') + '.';
  if (/^\d$/.test(k)) {
    const [int, dec] = text.split('.');
    if (dec != null) return dec.length >= 2 ? text : text + k;
    if (int.length >= 7) return text;
    return text === '0' ? k : text + k;
  }
  return text;
}

export function openQuickPanel(ctx, type = 'expense') {
  const s = store.get();
  const st = { type, amount: '', payKey: null, currency: 'PEN', all: false };

  // El medio habitual va primero para que siempre se vea cuál está elegido.
  let first = null;
  const pays = () => payOptions(s, st.type).filter((p) => !['protected', 'investment', 'loan'].includes(p.a.type)).sort((a, b) => (b.key === first) - (a.key === first));
  function choosePay() {
    const d = s.settings.defaults;
    const list = pays();
    const want = st.type === 'income' ? s.settings.incomeAccountId : (d.methodId ? 'm:' + d.methodId : d.accountId);
    setPay((list.find((p) => p.key === want) || list[0])?.key);
    first = st.payKey;
  }
  function setPay(key) {
    st.payKey = key;
    st.currency = pays().find((p) => p.key === key)?.a.currency || 'PEN';
  }
  choosePay();

  document.querySelector('.toast-undo')?.remove();
  const el = openSheet('Registrar', '<div class="qp"></div>');
  el.classList.add('qp-sheet');
  const root = el.querySelector('.qp');

  function draw() {
    const list = pays();
    const pay = list.find((p) => p.key === st.payKey);
    const cats = catOptions(s, st.type === 'income' ? 'income' : 'expense');
    const more = cats.length > VISIBLE + 1;
    const shown = more && !st.all ? cats.slice(0, VISIBLE) : cats;
    const canUsd = pay?.a.type === 'credit';
    const sym = st.currency === 'USD' ? 'US$' : 'S/';
    root.innerHTML = `
      <div class="qp-type" role="group" aria-label="Tipo">${[['expense', 'Gasto'], ['income', 'Ingreso']].map(([k, l]) => `<button type="button" data-type="${k}" aria-pressed="${st.type === k}" class="${st.type === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="qp-amount ${st.type} ${st.amount ? '' : 'zero'}">
        ${canUsd ? `<button type="button" class="qp-sym can" data-cur aria-label="Cambiar moneda">${sym} ⇄</button>` : `<span class="qp-sym">${sym}</span>`}
        <output class="num" aria-label="Monto">${esc(st.amount || '0')}</output>
      </div>
      <div class="chips qp-pay" aria-label="${st.type === 'income' ? 'Abonado en' : 'Pagado con'}">${list.map((p) => `<button type="button" class="chip ${p.key === st.payKey ? 'on' : ''}" aria-pressed="${p.key === st.payKey}" data-pay="${esc(p.key)}">${esc(p.label)}</button>`).join('')}</div>
      <div class="qp-hint">${st.amount ? 'Toca la categoría y queda registrado' : 'Escribe el monto'}</div>
      <div class="qp-cats ${st.all ? 'all' : ''}">
        ${shown.map((c) => `<button type="button" class="qp-cat" data-cat="${esc(c.id)}" style="--c:${esc(catTone(c))}"><span class="ic">${catIcon(c)}</span><span class="nm">${esc(c.name)}</span></button>`).join('')}
        ${more ? `<button type="button" class="qp-cat" data-all style="--c:#89939A"><span class="ic">${st.all ? '123' : '•••'}</span><span class="nm">${st.all ? 'Teclado' : 'Más'}</span></button>` : ''}
      </div>
      ${st.all ? '' : `<div class="qp-keys">${KEYS.map((k) => `<button type="button" data-k="${k}" aria-label="${k === 'del' ? 'Borrar' : k === '.' ? 'Punto decimal' : k}">${k === 'del' ? '⌫' : k}</button>`).join('')}</div>`}
      <button type="button" class="link qp-full" data-full>Más detalles: fecha, nota, transferencia…</button>`;
  }

  function save(category) {
    const amount = toCents(st.amount);
    if (!amount) {
      const a = root.querySelector('.qp-amount');
      a.classList.remove('shake'); void a.offsetWidth; a.classList.add('shake');
      toast('Primero escribe el monto');
      return;
    }
    const pay = pays().find((p) => p.key === st.payKey);
    const date = today();
    const r = store.saveTx({
      type: st.type, date, amount, currency: st.currency, category, accountId: pay?.accountId, methodId: pay?.methodId,
      location: cityOn(s, date).city, description: '', ...(st.currency === 'USD' ? { fxRate: s.settings.fx.valuation } : {}),
    });
    if (!r.ok) { toast(r.errors.join(' ')); return; }
    const cat = s.categories.find((c) => c.id === category);
    closeSheet();
    toastUndo(`${fmt(amount, st.currency)} en ${cat.name}`, () => { store.deleteTx(r.tx.id); toast('Deshecho'); });
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.k) {
      st.amount = pressKey(st.amount, b.dataset.k);
      // Solo cambia el monto: así las teclas responden al instante y no se pierden toques.
      const a = root.querySelector('.qp-amount');
      a.classList.toggle('zero', !st.amount);
      a.querySelector('output').textContent = st.amount || '0';
      root.querySelector('.qp-hint').textContent = st.amount ? 'Toca la categoría y queda registrado' : 'Escribe el monto';
      return;
    }
    if (b.dataset.cat) { save(b.dataset.cat); return; }
    if (b.hasAttribute('data-full')) {
      const pay = pays().find((p) => p.key === st.payKey);
      ctx.quickAdd({ type: st.type, amount: st.amount, currency: st.currency, accountId: pay?.accountId, methodId: pay?.methodId });
      return;
    }
    if (b.dataset.type) { if (st.type === b.dataset.type) return; st.type = b.dataset.type; st.all = false; choosePay(); }
    else if (b.dataset.pay) setPay(b.dataset.pay);
    else if (b.hasAttribute('data-cur')) st.currency = st.currency === 'PEN' ? 'USD' : 'PEN';
    else if (b.hasAttribute('data-all')) st.all = !st.all;
    const x = root.querySelector('.qp-pay')?.scrollLeft || 0;
    draw();
    root.querySelector('.qp-pay').scrollLeft = x;
  });
  draw();
}
