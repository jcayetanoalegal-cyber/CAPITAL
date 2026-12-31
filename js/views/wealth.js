// Patrimonio: cuentas, tarjetas, inversiones y préstamos; saldos de apertura, conciliación y evolución.
import * as store from '../store.js';
import { position, balances, cardSummary, currenciesOf, ACCOUNT_TYPES, results, cardIsPartial, hasMovements } from '../ledger.js';
import { fmt, toCents, centsToInput, rateToString, toPen } from '../money.js';
import { fmtDate, monthStart, monthEnd, addMonths, MONTH_NAMES } from '../dates.js';
import { esc, bar, openSheet, closeSheet, toast, formData, confirmSheet, columns, $ } from '../ui.js';
import { txRows, byRecent } from './txlist.js';
import { entityAvatar } from '../icons.js';
import { netWorthChart, bindNetWorth } from './networth.js';

const GROUPS = [['bank', 'Cuentas bancarias'], ['cash', 'Efectivo'], ['investment', 'Inversiones'], ['protected', 'Activos protegidos'], ['credit', 'Tarjetas de crédito'], ['loan', 'Préstamos']];
const LIABILITY = ['credit', 'loan'];

export function render(s, ctx) {
  const p = position(s, ctx.today);
  const bal = balances(s, ctx.today);
  const series = [];
  for (let i = 5; i >= 0; i--) {
    const m = addMonths(monthStart(ctx.today), -i);
    const r = results(s, m, monthEnd(m));
    series.push({ label: MONTH_NAMES[Number(m.slice(5, 7)) - 1].slice(0, 3), income: r.income, expense: r.expense });
  }
  const accs = s.accounts.filter((a) => !a.archived).sort((a, b) => a.order - b.order);
  const archived = s.accounts.filter((a) => a.archived);
  return `
  <div class="topbar"><h1>Patrimonio</h1><button class="btn sm" data-new-acc>+ Cuenta</button></div>
  <section class="lead">
    <div class="lead-label">Patrimonio neto${p.complete ? '' : ' (parcial)'}</div>
    <div class="lead-num num">${fmt(p.netWorth)}</div>
    ${netWorthChart(s, ctx.today)}
    <div class="lead-split"><div><span>Tienes</span><b class="num">${fmt(p.netWorth + p.debt)}</b></div><div><span>Debes</span><b class="num">${fmt(p.debt)}</b></div></div>
  </section>
  <p class="small muted under">En cuentas y efectivo ${fmt(p.liquidity)}${p.investments ? ` · inversiones ${fmt(p.investments)}` : ''}${p.protectedAssets ? ` · CTS ${fmt(p.protectedAssets)}` : ''} · en dólares ${fmt(p.byCurrency.USD, 'USD')} a ${rateToString(p.rate)} (editable en Más, no es cotización vigente).</p>
  ${p.pending.length ? `<div class="notice warn"><span class="dot"></span><div><b>Saldos pendientes:</b> toca cada cuenta marcada como "Pendiente" e introduce su saldo al ${fmtDate(s.settings.openingDate)}. No se asumen ceros.</div></div>` : ''}
  ${[['asset', 'Lo que tienes', 'Activos', p.netWorth + p.debt], ['debt', 'Lo que debes', 'Pasivos', p.debt]].map(([side, label, tag, total]) => {
    const groups = GROUPS.filter(([type]) => LIABILITY.includes(type) === (side === 'debt')).map(([type, name]) => {
      const list = accs.filter((a) => a.type === type);
      return list.length ? `<div class="section-title minor">${name}${groupTotal(type, list, bal, s)}</div><div class="list side-${side}">${list.map((a) => accountRow(s, a, bal)).join('')}</div>` : '';
    }).join('');
    return groups && `<div class="side-head ${side}"><div><small>${tag}</small><b>${label}</b></div><b class="num">${fmt(total)}</b></div>${groups}`;
  }).join('')}
  ${archived.length ? `<div class="section-title">Archivadas</div><div class="list">${archived.map((a) => accountRow(s, a, bal)).join('')}</div>` : ''}
  <div class="section-title">Ingresos y gastos · 6 meses</div>
  <div class="card">${columns(series)}<div class="legend"><span><i style="background:var(--inc-fill)"></i>Ingresos</span><span><i style="background:var(--exp-fill)"></i>Gastos</span></div></div>
  <div class="section-title">Proveedores de cambio</div>
  <div class="card small">${s.settings.fxProviders.map(esc).join(' · ')} <span class="muted">— se registran en las operaciones de cambio; no tienen saldo propio.</span></div>
  <details class="explain"><summary>Inversiones y próximas funciones</summary><p>Inversiones: ya puedes crear cuentas de tipo "Inversión" con valoración manual (comprar = transferir a la cuenta; dividendos e intereses = ingresos). Rentabilidad, distribución de activos y el módulo empresarial llegarán en la fase 3.</p></details>`;
}

/** Subtotal del grupo en soles (si algún saldo falta, no se muestra para no engañar). */
function groupTotal(type, list, bal, s) {
  if (list.length < 2) return '';
  const rate = s.settings.fx.valuation;
  let total = 0;
  for (const a of list) {
    if (type === 'credit') { const c = cardSummary(s, a, bal); total += c.debtPEN + toPen(c.debtUSD, 'USD', rate); continue; }
    const v = bal[a.id + ':' + a.currency]?.value;
    if (v == null) return '';
    total += toPen(type === 'loan' ? -v : v, a.currency, rate);
  }
  return `<span class="num sub-total">${fmt(total)}</span>`;
}

function accountRow(s, a, bal) {
  if (a.type === 'credit') {
    const c = cardSummary(s, a, bal);
    return `<button class="row" data-acc="${a.id}" style="flex-wrap:wrap">
      ${entityAvatar(a)}
      <div class="main"><div class="title">${esc(a.name)}</div><div class="meta">Disponible ${fmt(c.available)}${c.partial ? ' · <span class="warn">deuda parcial</span>' : ''}</div>${bar(c.used, a.limit)}</div>
      <div class="end"><div class="amount">${fmt(c.debtPEN)}</div>${c.debtUSD ? `<div class="amount">${fmt(c.debtUSD, 'USD')}</div>` : ''}</div></button>`;
  }
  const b = bal[a.id + ':' + a.currency];
  const method = (s.settings.paymentMethods || []).filter((m) => m.accountId === a.id).map((m) => m.name);
  return `<button class="row" data-acc="${a.id}">
    ${entityAvatar(a)}
    <div class="main"><div class="title">${esc(a.name)}</div><div class="meta">${a.currency}${method.length ? ' · ' + method.join(', ') : ''}${b.opening == null && b.movements ? ` · movimientos ${fmt(b.movements, a.currency)}` : ''}</div></div>
    <div class="end">${b.value == null ? '<span class="badge pend">Pendiente</span>' : `<div class="amount ${a.type !== 'loan' && b.value < 0 ? 'neg' : ''}">${fmt(a.type === 'loan' ? -b.value : b.value, a.currency)}</div>`}</div></button>`;
}

function cardFields(a) {
  const c = a.card || {};
  const pair = (key, label) => `<div class="fields2">${['PEN', 'USD'].map((cur) => `<label class="field"><span>${label} ${cur}</span><input class="input" name="${key}_${cur}" inputmode="decimal" value="${centsToInput(c[key]?.[cur])}" placeholder="Pendiente"></label>`).join('')}</div>`;
  return `
    <div class="fields2">
      <label class="field"><span>Línea total PEN</span><input class="input" name="limit" inputmode="decimal" value="${centsToInput(a.limit)}"></label>
      <label class="field"><span>TEA (%)</span><input class="input" name="tea" inputmode="decimal" value="${esc(c.tea || '')}" placeholder="Pendiente"></label>
      <label class="field"><span>Día de cierre</span><input class="input" name="closingDay" inputmode="numeric" value="${c.closingDay || ''}" placeholder="Pendiente"></label>
      <label class="field"><span>Día de vencimiento</span><input class="input" name="dueDay" inputmode="numeric" value="${c.dueDay || ''}" placeholder="Pendiente"></label>
    </div>
    <p class="small muted" style="margin-top:0">Saldos de apertura al ${'inicio'} (no son gastos):</p>
    ${pair('billed', 'Deuda facturada')}
    ${pair('unbilled', 'No facturado')}
    ${pair('installments', 'Cuotas futuras')}
    ${pair('interest', 'Intereses (inform.)')}
    ${pair('fees', 'Comisiones (inform.)')}`;
}

function accountSheet(s, ctx, acc) {
  const isNew = !acc;
  const a = acc || { id: '', institution: '', name: '', type: 'bank', currency: 'PEN', opening: null, archived: false, order: s.accounts.length, note: '' };
  const bal = balances(s);
  const c = a.type === 'credit' && !isNew ? cardSummary(s, a, bal) : null;
  const b = !isNew && a.type !== 'credit' ? bal[a.id + ':' + a.currency] : null;
  openSheet(isNew ? 'Nueva cuenta' : a.name, `
    ${c ? `<div class="card"><div class="grid2" style="gap:8px">
      <div class="metric"><div class="label">Línea total</div><div class="value num">${fmt(a.limit)}</div></div>
      <div class="metric"><div class="label">Línea utilizada</div><div class="value num">${fmt(c.used)}</div></div>
      <div class="metric"><div class="label">Línea disponible</div><div class="value num ${c.available < 0 ? 'neg' : ''}">${fmt(c.available)}</div></div>
      <div class="metric"><div class="label">Deuda total conocida</div><div class="value num neg">${fmt(c.debtPEN)}<br>${fmt(c.debtUSD, 'USD')}</div></div></div>
      ${bar(c.used, a.limit)}<p class="small muted" style="margin:8px 0 0">USD convertidos a ${rateToString(s.settings.fx.valuation)} para la línea utilizada (estimación). ${c.partial ? '<span class="warn">Faltan consumos no facturados o cuotas: la deuda real puede ser mayor.</span>' : ''}</p></div>` : ''}
    ${b ? `<div class="card"><div class="small muted">Saldo actual</div><div class="num" style="font-size:var(--t-dato);font-weight:700">${b.value == null ? '<span class="badge pend">Pendiente</span>' : fmt(a.type === 'loan' ? -b.value : b.value, a.currency)}</div>
      <div class="small muted">Apertura ${b.opening == null ? 'pendiente' : fmt(Math.abs(b.opening), a.currency)} · movimientos ${fmt(b.movements, a.currency)}</div>
      ${b.value != null && a.type !== 'loan' ? `<div class="fields2" style="margin-top:8px"><input class="input" data-real inputmode="decimal" placeholder="Saldo real según banco"><button class="btn" data-reconcile>Conciliar</button></div><p class="small muted">Si el saldo real difiere, se registra un ajuste de conciliación (no es gasto ni ingreso).</p>` : ''}</div>` : ''}
    ${a.type === 'protected' && !isNew ? `<button class="btn primary block" data-withdraw style="margin-bottom:16px">Registrar retiro al banco</button><p class="small muted" style="margin:-8px 4px 16px">Si sacaste CTS a tu cuenta (por ejemplo a BBVA), regístralo como transferencia desde aquí: sube tu liquidez y baja la CTS, sin contar como ingreso ni cambiar tu patrimonio.</p>` : ''}
    ${!isNew ? (() => { const txs = s.transactions.filter((t) => t.accountId === a.id || t.toAccountId === a.id || t.fee?.accountId === a.id).sort(byRecent); return `<div class="section-title" style="margin-top:4px">Movimientos de esta cuenta <span class="muted" style="text-transform:none">${txs.length}</span></div><div class="list">${txs.length ? txRows(s, txs.slice(0, 30), { accountId: a.id }) : '<div class="empty">Sin movimientos registrados.</div>'}</div>${txs.length > 30 ? '<button type="button" class="btn block" data-all-tx style="margin-bottom:16px">Ver todos en Movimientos</button>' : ''}`; })() : ''}
    <div class="section-title">Datos de la cuenta</div>
    <form id="acf">
      <div class="fields2">
        <label class="field"><span>Entidad</span><input class="input" name="institution" value="${esc(a.institution)}" required></label>
        <label class="field"><span>Nombre</span><input class="input" name="name" value="${esc(a.name)}" required></label>
      </div>
      ${isNew ? `<div class="fields2">
        <label class="field"><span>Tipo</span><select class="input" name="type">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="field"><span>Moneda</span><select class="input" name="currency"><option>PEN</option><option>USD</option></select></label></div>` : ''}
      ${a.type === 'credit' && !isNew ? cardFields(a) : `
        <label class="field"><span>${a.type === 'loan' ? 'Saldo pendiente del préstamo' : 'Saldo de apertura'} al ${fmtDate(s.settings.openingDate)} (${a.currency})</span><input class="input" name="opening" inputmode="decimal" value="${centsToInput(a.opening != null ? Math.abs(a.opening) : null)}" placeholder="Pendiente — déjalo vacío si no lo sabes"></label>`}
      <label class="field"><span>Nota</span><input class="input" name="note" value="${esc(a.note || '')}"></label>
      <div class="err" hidden></div>
      <button class="btn primary block">Guardar</button>
      ${!isNew ? `<div class="btnrow" style="margin-top:8px"><button type="button" class="btn" data-move="-1">Subir</button><button type="button" class="btn" data-move="1">Bajar</button><button type="button" class="btn ${a.archived ? '' : 'danger'}" data-arch>${a.archived ? 'Reactivar' : 'Archivar'}</button></div>` : ''}
      ${!isNew && !hasMovements(s, a.id) ? '<button type="button" class="btn danger block" data-del style="margin-top:8px">Eliminar cuenta</button>' : ''}
    </form>`, {
    onMount(el) {
      const form = $('#acf', el);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(form);
        const next = JSON.parse(JSON.stringify(a));
        next.institution = d.institution.trim() || 'Otra';
        next.name = d.name.trim() || next.institution;
        next.note = d.note;
        if (isNew) {
          next.id = store.uid('acc'); next.type = d.type; next.currency = d.currency;
          if (next.type === 'credit') { next.limit = null; next.card = { billed: { PEN: 0, USD: 0 }, unbilled: { PEN: null, USD: null }, installments: { PEN: null, USD: null }, interest: { PEN: null, USD: null }, fees: { PEN: null, USD: null } }; }
        }
        if (next.type === 'credit' && !isNew) {
          next.limit = toCents(d.limit);
          next.card.tea = d.tea || null; next.card.closingDay = Number(d.closingDay) || null; next.card.dueDay = Number(d.dueDay) || null;
          for (const k of ['billed', 'unbilled', 'installments', 'interest', 'fees']) for (const cur of ['PEN', 'USD']) next.card[k][cur] = toCents(d[`${k}_${cur}`]);
          next.card.billed.PEN ??= 0; next.card.billed.USD ??= 0;
        } else if (next.type !== 'credit') {
          next.opening = toCents(d.opening);
          if (next.opening != null && next.opening < 0 && next.type !== 'loan') { const er = $('.err', form); er.hidden = false; er.textContent = 'Un saldo bancario negativo indica sobregiro: regístralo como préstamo.'; return; }
        }
        store.commit((st) => { const i = st.accounts.findIndex((x) => x.id === next.id); if (i >= 0) st.accounts[i] = next; else st.accounts.push(next); });
        closeSheet(); toast('Cuenta guardada');
      });
      el.querySelector('[data-withdraw]')?.addEventListener('click', () => { closeSheet(true); ctx.quickAdd({ type: 'transfer', accountId: a.id, toAccountId: 'bbva-pen', description: 'Retiro de CTS' }); });
      el.querySelector('[data-all-tx]')?.addEventListener('click', () => { closeSheet(true); ctx.go('movimientos'); });
      el.querySelectorAll('[data-tx]').forEach((r) => r.addEventListener('click', () => { closeSheet(true); ctx.quickAdd({ id: r.dataset.tx }); }));
      el.querySelector('[data-reconcile]')?.addEventListener('click', () => {
        const real = toCents($('[data-real]', el).value);
        if (real == null) return toast('Indica el saldo real');
        const diff = real - b.value;
        if (diff === 0) { toast('Saldo conciliado: sin diferencias'); return closeSheet(); }
        const r = store.saveTx({ type: 'adjust', date: ctx.today, amount: diff, currency: a.currency, accountId: a.id, description: 'Ajuste de conciliación' });
        if (!r.ok) return toast(r.errors[0]);
        closeSheet(); toast(`Ajuste registrado: ${fmt(diff, a.currency)}`);
      });
      el.querySelectorAll('[data-move]').forEach((btn) => btn.addEventListener('click', () => {
        store.commit((st) => {
          const list = st.accounts.slice().sort((x, y) => x.order - y.order);
          const i = list.findIndex((x) => x.id === a.id), j = i + Number(btn.dataset.move);
          if (j < 0 || j >= list.length) return;
          [list[i], list[j]] = [list[j], list[i]];
          list.forEach((x, k) => { st.accounts.find((y) => y.id === x.id).order = k; });
        });
      }));
      el.querySelector('[data-arch]')?.addEventListener('click', () => { store.commit((st) => { st.accounts.find((x) => x.id === a.id).archived = !a.archived; }); closeSheet(); });
      el.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (await confirmSheet('Eliminar cuenta', `¿Eliminar "${esc(a.name)}"? No tiene movimientos.`, 'Eliminar', true)) store.commit((st) => { st.accounts = st.accounts.filter((x) => x.id !== a.id); st.obligations = st.obligations.filter((o) => o.accountId !== a.id); });
      });
    },
  });
}

export function bind(root, s, ctx) {
  bindNetWorth(root);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.acc) accountSheet(s, ctx, s.accounts.find((a) => a.id === b.dataset.acc));
    else if (b.hasAttribute('data-new-acc')) accountSheet(s, ctx, null);
  });
}
