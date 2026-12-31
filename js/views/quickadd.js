// Registro rápido de movimientos (gasto, ingreso, transferencia, cambio de moneda) y edición.
import { catTone } from '../icons.js';
import * as store from '../store.js';
import { toCents, centsToInput, toRate, rateToString, effectiveRate, fmt } from '../money.js';
import { today } from '../dates.js';
import { cityOn } from '../calendar.js';
import { cities } from '../seed.js';
import { isLiability, obligationsPending, TX_TYPES } from '../ledger.js';
import { openSheet, closeSheet, esc, toast, confirmSheet, $, $$ } from '../ui.js';
import { parseConsumo } from '../parse.js';

const TYPES = [['expense', 'Gasto'], ['income', 'Ingreso'], ['transfer', 'Transferencia'], ['exchange', 'Cambio']];

/** Medios de pago: cuentas activas + métodos asociados (Yape -> BCP) sin duplicar saldos. */
export function payOptions(s, type) {
  const accs = s.accounts.filter((a) => !a.archived).sort((a, b) => a.order - b.order);
  const out = [];
  for (const a of accs) {
    if (type === 'income' && (a.type === 'credit')) continue;
    out.push({ key: a.id, accountId: a.id, label: a.name, a });
  }
  if (type === 'expense') {
    for (const m of s.settings.paymentMethods || []) {
      const a = accs.find((x) => x.id === m.accountId);
      if (a) out.push({ key: 'm:' + m.id, accountId: a.id, methodId: m.id, label: `${m.name} · ${a.institution}`, a });
    }
  }
  const rank = (k) => { const i = s.recent.accounts.indexOf(k); return i < 0 ? 99 : i; };
  return out.sort((x, y) => rank(x.key) - rank(y.key));
}

export function catOptions(s, kind) {
  const cats = s.categories.filter((c) => c.kind === kind && !c.archived);
  const rank = (id) => { const i = s.recent.categories.indexOf(id); return i < 0 ? 99 : i; };
  return cats.sort((a, b) => rank(a.id) - rank(b.id));
}

export function openQuickAdd(ctx, preset = {}) {
  const s = store.get();
  const editing = preset.id ? s.transactions.find((t) => t.id === preset.id) : null;
  const d = s.settings.defaults;
  const st = {
    type: editing?.type || preset.type || 'expense',
    amount: editing ? centsToInput(editing.amount) : preset.amount || '',
    currency: editing?.currency || preset.currency || d.currency,
    payKey: editing ? (editing.methodId ? 'm:' + editing.methodId : editing.accountId) : (preset.methodId ? 'm:' + preset.methodId : preset.accountId) || (s.recent.accounts[0] || (d.methodId ? 'm:' + d.methodId : d.accountId)),
    toAccountId: editing?.toAccountId || preset.toAccountId || '',
    category: editing?.category || preset.category || null,
    date: editing?.date || preset.date || today(),
    location: editing?.location ?? null,
    description: editing?.description || preset.description || '',
    toAmount: editing?.toAmount != null ? centsToInput(editing.toAmount) : '',
    toCurrency: editing?.toCurrency || 'USD',
    fee: editing?.fee?.amount ? centsToInput(editing.fee.amount) : '',
    provider: editing?.provider || '',
    obligationId: editing?.obligationId || preset.obligationId || '',
    fundId: editing?.fundId || '',
    projectId: editing?.projectId || preset.projectId || '',
    financingId: editing?.financingId || '',
    fxRate: editing?.fxRate ? rateToString(editing.fxRate) : rateToString(s.settings.fx.valuation),
  };
  let parsedNote = '';
  function applyParsed(text) {
    const r = parseConsumo(text, s, today());
    if (!r) { parsedNote = 'No encontré un importe en ese texto. Revisa que hayas copiado el correo de consumo.'; return false; }
    Object.assign(st, { type: r.type, amount: centsToInput(r.amount), currency: r.currency, date: r.date, description: r.description || st.description, toAccountId: r.toAccountId || '' });
    if (r.accountId) st.payKey = r.methodId ? 'm:' + r.methodId : r.accountId;
    if (r.category) st.category = r.category;
    st.location = cityOn(s, st.date).city;
    parsedNote = `Leído del correo: ${fmt(r.amount, r.currency)}${r.description ? ' en ' + esc(r.description) : ''}. Revisa cuenta y categoría y confirma.`;
    return true;
  }
  if (preset.text) applyParsed(preset.text);
  if (st.location == null) st.location = cityOn(s, st.date).city;

  const sheet = openSheet(editing ? 'Editar movimiento' : 'Nuevo movimiento', '<form id="qa" novalidate></form>');
  const form = $('#qa', sheet);

  function draw() {
    const pays = payOptions(s, st.type);
    if (!pays.find((p) => p.key === st.payKey)) st.payKey = pays[0]?.key;
    const pay = pays.find((p) => p.key === st.payKey);
    if (pay && !isLiability(pay.a) && pay.a.type !== 'investment') st.currency = pay.a.currency;
    const kind = st.type === 'income' ? 'income' : 'expense';
    const cats = catOptions(s, kind);
    const front = (arr, pred) => { const i = arr.findIndex(pred); if (i > 0) arr.unshift(arr.splice(i, 1)[0]); };
    front(pays, (p) => p.key === st.payKey); front(cats, (c) => c.id === st.category);
    if ((st.type === 'expense' || st.type === 'income') && !cats.find((c) => c.id === st.category)) st.category = kind === 'expense' ? (s.recent.categories.find((id) => cats.some((c) => c.id === id)) || d.category) : 'remuneracion';
    if (st.type === 'exchange') st.toCurrency = st.currency === 'PEN' ? 'USD' : 'PEN';
    const toOptions = s.accounts.filter((a) => !a.archived && a.id !== pay?.accountId && (st.type === 'transfer' ? (isLiability(a) || a.type === 'investment' || a.currency === st.currency) : (a.type !== 'credit' ? a.currency === st.toCurrency : true)));
    const obligations = obligationsPending(s).filter((o) => o.accountId === st.toAccountId || o.id === st.obligationId);
    const funds = s.funds.filter((f) => !f.archived);
    const multiCur = pay && (isLiability(pay.a) || pay.a.type === 'investment');
    const rateEff = st.type === 'exchange' ? effectiveRate(st.currency === 'PEN' ? toCents(st.amount) : toCents(st.toAmount), st.currency === 'USD' ? toCents(st.amount) : toCents(st.toAmount)) : null;

    form.innerHTML = `
      ${editing ? '' : `<button type="button" class="btn block" data-paste style="margin-bottom:8px">Pegar correo de consumo</button>
      <div data-paste-box hidden><textarea class="input" rows="4" data-paste-text placeholder="Pega aquí el texto del correo o la notificación"></textarea><button type="button" class="btn primary block" data-paste-go style="margin:8px 0 8px">Leer</button></div>`}
      ${parsedNote ? `<div class="notice ${parsedNote.startsWith('No ') ? 'warn' : 'info'}"><span class="dot"></span><div>${parsedNote}</div></div>` : ''}
      <div class="seg" role="tablist" style="margin-bottom:16px">${TYPES.map(([k, l]) => `<button type="button" data-type="${k}" class="${st.type === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${st.type === 'income' && !editing && s.accounts.some((a) => a.type === 'protected' && !a.archived) ? `<div class="notice info"><span class="dot"></span><div>¿Es dinero que sacaste de tu <b>CTS</b>? Eso no es ingreso: es mover tu propio dinero. <button type="button" class="link" data-cts style="padding:0;min-height:0">Registrarlo como retiro de CTS</button></div></div>` : ''}
      <div class="amount-wrap">
        <input class="amount-input" name="amount" inputmode="decimal" placeholder="0.00" value="${esc(st.amount)}" aria-label="Importe" autocomplete="off">
        <div class="seg" style="max-width:180px;margin:0 auto">${['PEN', 'USD'].map((c) => `<button type="button" data-cur="${c}" class="${st.currency === c ? 'on' : ''}" ${!multiCur && pay && pay.a.currency !== c ? 'disabled style="opacity:.35"' : ''}>${c === 'PEN' ? 'S/ PEN' : 'US$ USD'}</button>`).join('')}</div>
      </div>
      ${st.type === 'expense' || st.type === 'income' ? `
        <div class="field"><span>Categoría</span><div class="chips">${cats.map((c) => `<button type="button" class="chip ${st.category === c.id ? 'on' : ''}" data-cat="${c.id}"><span class="sw" style="background:${esc(catTone(c))}"></span>${esc(c.name)}</button>`).join('')}</div></div>` : ''}
      <div class="field"><span>${st.type === 'expense' ? 'Pagado con' : st.type === 'income' ? 'Abonado en' : 'Desde'}</span><div class="chips">${pays.map((p) => `<button type="button" class="chip ${st.payKey === p.key ? 'on' : ''}" data-pay="${esc(p.key)}">${esc(p.label)}</button>`).join('')}</div></div>
      ${st.type === 'transfer' || st.type === 'exchange' ? `
        <label class="field"><span>Hacia</span><select class="input" name="toAccountId"><option value="">Selecciona…</option>${toOptions.map((a) => `<option value="${a.id}" ${st.toAccountId === a.id ? 'selected' : ''}>${esc(a.name)}${a.type === 'credit' ? ' (pago de tarjeta)' : ''}</option>`).join('')}</select></label>` : ''}
      ${st.type === 'exchange' ? `
        <div class="fields2">
          <label class="field"><span>Recibes (${st.toCurrency})</span><input class="input" name="toAmount" inputmode="decimal" value="${esc(st.toAmount)}" placeholder="0.00"></label>
          <label class="field"><span>Comisión (${st.currency}, opcional)</span><input class="input" name="fee" inputmode="decimal" value="${esc(st.fee)}" placeholder="0.00"></label>
        </div>
        <label class="field"><span>Proveedor</span><select class="input" name="provider"><option value="">Banco / otro</option>${s.settings.fxProviders.map((p) => `<option ${st.provider === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
        <p class="small muted" style="margin-top:0">Tipo de cambio efectivo: <b class="num" data-rate>${rateEff ? rateToString(rateEff) : '—'}</b>. No es gasto: cambia la composición de tus activos.</p>` : ''}
      ${st.type === 'transfer' && obligations.length ? `
        <label class="field"><span>Aplicar a obligación</span><select class="input" name="obligationId"><option value="">Ninguna</option>${obligations.map((o) => `<option value="${o.id}" ${st.obligationId === o.id ? 'selected' : ''}>${esc(o.title)} · pend. ${fmt(o.pending.PEN)}${o.pending.USD ? ' + ' + fmt(o.pending.USD, 'USD') : ''}</option>`).join('')}</select></label>` : ''}
      ${st.currency === 'USD' && (st.type === 'expense' || st.type === 'income') ? `
        <label class="field"><span>Tipo de cambio aplicado (PEN por USD)</span><input class="input" name="fxRate" inputmode="decimal" value="${esc(st.fxRate)}"></label>` : ''}
      <div class="fields2">
        <label class="field"><span>Fecha</span><input class="input" type="date" name="date" value="${st.date}"></label>
        <label class="field"><span>Ubicación</span><select class="input" name="location">${cities(s, st.location).map((c) => `<option ${st.location === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      </div>
      ${st.type === 'expense' ? `
        <label class="field"><span>Usar dinero reservado de un fondo (opcional)</span><select class="input" name="fundId"><option value="">No, gasto ordinario</option>${funds.map((f) => `<option value="${f.id}" ${st.fundId === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>` : ''}
      ${st.type === 'expense' && (s.projects || []).some((p) => !p.archived) ? `
        <label class="field"><span>Proyecto de viaje (opcional)</span><select class="input" name="projectId"><option value="">Ninguno</option>${s.projects.filter((p) => !p.archived).map((p) => `<option value="${p.id}" ${st.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
      ${st.type === 'transfer' && (s.financings || []).some((f) => f.accountId === st.toAccountId) ? `
        <label class="field"><span>Pago anticipado de un financiamiento (opcional)</span><select class="input" name="financingId"><option value="">No, pago normal</option>${s.financings.filter((f) => f.accountId === st.toAccountId).map((f) => `<option value="${f.id}" ${st.financingId === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span>Descripción (opcional)</span><input class="input" name="description" value="${esc(st.description)}" placeholder="${st.type === 'expense' ? 'Ej. almuerzo' : ''}" autocomplete="off"></label>
      <div class="err" id="qa-err" hidden></div>
      <button class="btn primary block" type="submit">${editing ? 'Guardar cambios' : 'Registrar ' + TX_TYPES[st.type].toLowerCase()}</button>
      ${editing ? `<button class="btn danger block" type="button" data-del style="margin-top:8px">Eliminar movimiento</button>` : ''}
    `;
  }

  function sync() {
    for (const el of form.elements) if (el.name && el.name in st) st[el.name] = el.value;
  }

  form.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.hasAttribute('data-paste')) {
      sync();
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch { text = ''; }
      if (text && applyParsed(text)) { draw(); return; }
      const box = form.querySelector('[data-paste-box]'); box.hidden = false; form.querySelector('[data-paste-text]').focus();
      return;
    }
    if (t.hasAttribute('data-paste-go')) { sync(); applyParsed(form.querySelector('[data-paste-text]').value); draw(); return; }
    if (t.hasAttribute('data-cts')) {
      sync();
      const cts = s.accounts.find((a) => a.type === 'protected' && !a.archived);
      const dest = st.payKey && !st.payKey.startsWith('m:') ? st.payKey : 'bbva-pen';
      st.type = 'transfer'; st.payKey = cts.id; st.currency = cts.currency; st.toAccountId = dest; st.category = null;
      st.description ||= 'Retiro de CTS';
      draw(); return;
    }
    if (t.dataset.type) { sync(); st.type = t.dataset.type; st.toAccountId = ''; draw(); }
    else if (t.dataset.cur) { sync(); st.currency = t.dataset.cur; draw(); }
    else if (t.dataset.cat) { sync(); st.category = t.dataset.cat; draw(); }
    else if (t.dataset.pay) { sync(); st.payKey = t.dataset.pay; draw(); }
    else if (t.hasAttribute('data-del')) {
      if (await confirmSheet('Eliminar movimiento', 'Se eliminará el movimiento y los consumos de fondos vinculados. Esta acción no se puede deshacer salvo restaurando un respaldo.', 'Eliminar', true)) {
        store.deleteTx(editing.id);
        toast('Movimiento eliminado');
      }
    }
  });
  form.addEventListener('change', (e) => {
    sync();
    if (e.target.name === 'date') st.location = cityOn(s, st.date).city;
    if (['date', 'toAccountId'].includes(e.target.name)) draw();
  });
  // Actualiza el tipo de cambio efectivo sin redibujar (evita perder toques mientras se escribe).
  form.addEventListener('input', (e) => {
    if (st.type !== 'exchange' || !['amount', 'toAmount'].includes(e.target.name)) return;
    sync();
    const pen = toCents(st.currency === 'PEN' ? st.amount : st.toAmount);
    const usd = toCents(st.currency === 'USD' ? st.amount : st.toAmount);
    const r = effectiveRate(pen, usd);
    const el = form.querySelector('[data-rate]');
    if (el) el.textContent = r ? rateToString(r) : '—';
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    sync();
    const pays = payOptions(s, st.type);
    const pay = pays.find((p) => p.key === st.payKey);
    const tx = {
      id: editing?.id, createdAt: editing?.createdAt, type: st.type, date: st.date, amount: toCents(st.amount), currency: st.currency,
      accountId: pay?.accountId, methodId: pay?.methodId || undefined, location: st.location, description: st.description.trim(),
    };
    if (st.type === 'expense' || st.type === 'income') {
      tx.category = st.category;
      if (st.currency === 'USD') tx.fxRate = toRate(st.fxRate) || s.settings.fx.valuation;
    }
    if (st.type === 'expense' && st.fundId) tx.fundId = st.fundId;
    if (st.type === 'expense' && st.projectId) tx.projectId = st.projectId;
    if (st.type === 'transfer' && st.financingId) tx.financingId = st.financingId;
    if (st.type === 'transfer') { tx.toAccountId = st.toAccountId; if (st.obligationId) tx.obligationId = st.obligationId; }
    if (st.type === 'exchange') {
      tx.toAccountId = st.toAccountId; tx.toCurrency = st.toCurrency; tx.toAmount = toCents(st.toAmount); tx.provider = st.provider || undefined;
      const fee = toCents(st.fee);
      if (fee) tx.fee = { amount: fee, currency: st.currency, accountId: tx.accountId };
      const pen = tx.currency === 'PEN' ? tx.amount : tx.toAmount;
      const usd = tx.currency === 'USD' ? tx.amount : tx.toAmount;
      tx.fxRate = effectiveRate(pen, usd) || undefined;
      const to = s.accounts.find((a) => a.id === tx.toAccountId);
      if (to?.type === 'credit' && st.obligationId) tx.obligationId = st.obligationId;
    }
    const r = store.saveTx(tx);
    if (!r.ok) {
      const el = $('#qa-err', form);
      el.hidden = false; el.innerHTML = r.errors.map(esc).join('<br>');
      return;
    }
    closeSheet();
    toast(editing ? 'Movimiento actualizado' : `${TX_TYPES[tx.type]} registrado`);
  });

  draw();
  if (!editing && !st.amount) setTimeout(() => $('[name=amount]', form)?.focus(), 320);
}
