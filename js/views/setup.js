// "Completar mis datos": una sola pantalla para dejar la app lista con datos reales de hoy.
// Los saldos se piden tal como están HOY en el banco; la app descuenta los movimientos ya registrados
// para no contarlos dos veces. Nada se inventa: lo que se deja vacío sigue "Pendiente".
import * as store from '../store.js';
import { balances, position, obligationsPending, validateTx, cardIsPartial } from '../ledger.js';
import { toCents, centsToInput, fmt } from '../money.js';
import { fmtDate } from '../dates.js';
import { esc, toast, formData, $ } from '../ui.js';
import { UPDATE_ID } from '../update2027.js';

const editable = (a) => !a.archived && ['bank', 'cash', 'investment', 'protected'].includes(a.type);
const cardsOf = (s) => s.accounts.filter((a) => !a.archived && a.type === 'credit');
const cardMissing = (a) => !a.card?.dueDay || cardIsPartial(a);

/** Qué falta por completar (para el aviso de Inicio). */
export function setupNeeds(s, today) {
  const labels = [];
  let total = 0;
  const add = (n, l) => { if (n) { total += n; labels.push(l); } };
  add(s.updates?.[UPDATE_ID] ? 0 : 1, 'actualización 2027');
  const pend = position(s, today).pending.length;
  add(pend, `${pend} saldo(s)`);
  const cards = cardsOf(s).filter(cardMissing).length;
  add(cards, `${cards} tarjeta(s)`);
  const ob = obligationsPending(s).filter((o) => !o.dueDate).length;
  add(ob, `${ob} vencimiento(s)`);
  const v = s.scenarioVars;
  add(v && (v.personalMonthly == null || (v.titulacion?.on && !v.titulacion.month)) ? 1 : 0, 'datos del simulador');
  return { total, labels };
}

const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Aplica lo ingresado. Función pura sobre el estado (se usa dentro de store.commit y en pruebas).
 * input = { balances: {accId: cents}, cts: {kind, amount, date, included}, cards: {id: {...}}, dueDates: {obId: date}, personalMonthly, titMonth }
 */
export function applySetup(state, input, today) {
  const log = [], errors = [];
  const push = (tx) => {
    const t = { id: uid('tx'), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...tx };
    const e = validateTx(t, state);
    if (e.length) { errors.push(...e); return false; }
    state.transactions.push(t); return true;
  };

  // 1. Movimiento de CTS (antes de los saldos, para que los saldos de hoy ya lo consideren)
  const c = input.cts;
  const cts = state.accounts.find((a) => a.type === 'protected' && !a.archived);
  if (c && c.amount > 0 && cts) {
    const dest = c.toAccountId || 'bbva-pen';
    const ok = c.kind === 'deposit'
      ? push({ type: 'income', date: c.date || today, amount: c.amount, currency: cts.currency, accountId: cts.id, category: 'otros_ingresos', description: 'Depósito de CTS del empleador' })
      : push({ type: 'transfer', date: c.date || today, amount: c.amount, currency: cts.currency, accountId: cts.id, toAccountId: dest, description: 'Retiro de CTS' });
    if (ok) {
      // Si el saldo de CTS anotado ya reflejaba este movimiento, se corrige la apertura para no restarlo dos veces.
      if (c.included && cts.opening != null) cts.opening += c.kind === 'deposit' ? -c.amount : c.amount;
      log.push(c.kind === 'deposit' ? `Depósito de CTS ${fmt(c.amount)} registrado.` : `Retiro de CTS ${fmt(c.amount)} a ${state.accounts.find((a) => a.id === dest)?.name} registrado como transferencia.`);
    }
  }

  // 2. Saldos de hoy
  const bal = balances(state, today);
  for (const [id, real] of Object.entries(input.balances || {})) {
    if (real == null) continue;
    const a = state.accounts.find((x) => x.id === id);
    if (!a || !editable(a)) continue;
    const b = bal[a.id + ':' + a.currency];
    if (b.value == null) {
      a.opening = real - b.movements; // apertura = saldo de hoy − movimientos ya registrados hasta hoy
      log.push(`${a.name}: saldo de hoy ${fmt(real, a.currency)}.`);
    } else if (real !== b.value) {
      if (push({ type: 'adjust', date: today, amount: real - b.value, currency: a.currency, accountId: a.id, description: 'Ajuste de conciliación' })) log.push(`${a.name}: ajuste de conciliación ${fmt(real - b.value, a.currency)}.`);
    }
  }

  // 3. Tarjetas
  for (const [id, d] of Object.entries(input.cards || {})) {
    const a = state.accounts.find((x) => x.id === id);
    if (!a) continue;
    a.card ||= {};
    for (const k of ['unbilled', 'installments']) {
      a.card[k] ||= { PEN: null, USD: null };
      for (const cur of ['PEN', 'USD']) if (d[k]?.[cur] != null && a.card[k][cur] == null) a.card[k][cur] = d[k][cur];
    }
    if (d.dueDay && !a.card.dueDay) a.card.dueDay = d.dueDay;
    log.push(`${a.name}: datos de tarjeta completados.`);
  }

  // 4. Vencimientos de obligaciones
  for (const [id, date] of Object.entries(input.dueDates || {})) {
    const o = state.obligations.find((x) => x.id === id);
    if (o && date && !o.dueDate) { o.dueDate = date; log.push(`${o.title}: vence el ${fmtDate(date)}.`); }
  }

  // 5. Simulador
  const v = state.scenarioVars;
  if (v) {
    if (input.personalMonthly != null) { v.personalMonthly = input.personalMonthly; log.push('Gastos personales sin empleo guardados.'); }
    if (input.titMonth) { v.titulacion = { ...v.titulacion, month: input.titMonth }; log.push('Mes de pago de la titulación guardado.'); }
  }
  return { log, errors };
}

export function render(s, ctx) {
  const t = ctx.today;
  if (!s.updates?.[UPDATE_ID]) return `<div class="topbar"><h1>Completar mis datos</h1></div><div class="card empty">Preparando…</div>`;
  const bal = balances(s, t);
  const accs = s.accounts.filter(editable).sort((a, b) => a.order - b.order);
  const cts = accs.find((a) => a.type === 'protected');
  const ctsTx = s.transactions.some((x) => cts && (x.accountId === cts.id || x.toAccountId === cts.id));
  const cards = cardsOf(s);
  const obs = obligationsPending(s).filter((o) => !o.dueDate);
  const v = s.scenarioVars || {};
  const num = (name, val, ph = 'Pendiente', extra = '') => `<input class="input" name="${name}" inputmode="decimal" value="${centsToInput(val)}" data-init="${centsToInput(val)}" placeholder="${ph}" ${extra}>`;
  const banks = s.accounts.filter((a) => !a.archived && a.type === 'bank' && a.currency === 'PEN');

  return `
  <div class="topbar"><div><a href="#/inicio" class="link small">‹ Inicio</a><h1>Completar mis datos</h1></div></div>
  <p class="small" style="color:var(--text-2);margin-top:0">Escribe lo que ves hoy en la app de cada banco. Lo que no sepas, déjalo vacío: queda como <b>Pendiente</b> y nada se inventa. Al final toca <b>Guardar todo</b>.</p>
  <form id="setup" novalidate>

  ${cts ? `<div class="section-title">1. Tu CTS</div>
  <div class="card">
    <p class="small" style="margin-top:0">¿Te llegó dinero de CTS a tu banco? Dime qué fue y cuánto. ${ctsTx ? '<span class="muted">Ya tienes movimientos de CTS registrados: solo agrega uno nuevo si falta.</span>' : ''}</p>
    <label class="check"><input type="radio" name="ctsKind" value="withdraw" checked> Lo saqué de mi CTS a mi cuenta de ahorros</label>
    <label class="check"><input type="radio" name="ctsKind" value="deposit"> Fue el depósito de CTS de mi empleador (queda en la CTS)</label>
    <div class="fields2" style="margin-top:8px">
      <label class="field"><span>Monto (S/)</span><input class="input" name="ctsAmount" inputmode="decimal" placeholder="Ej. 500"></label>
      <label class="field"><span>Fecha</span><input class="input" type="date" name="ctsDate" value="${t}"></label>
    </div>
    <label class="field"><span>Llegó a</span><select class="input" name="ctsTo">${banks.map((a) => `<option value="${a.id}" ${a.id === 'bbva-pen' ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="ctsIncluded"> <span>Los ${fmt(cts.opening)} de CTS que tenía anotados ya consideraban este movimiento</span></label>
    <p class="small muted" style="margin-bottom:0">Un retiro de CTS no es ingreso: es tu dinero pasando de la CTS a tu cuenta. Sube tu liquidez y tu patrimonio no cambia.</p>
  </div>` : ''}

  <div class="section-title">${cts ? '2' : '1'}. Saldos de hoy</div>
  <div class="card">
    <p class="small muted" style="margin-top:0">Saldo disponible que ves hoy, ${fmtDate(t)}. Si ya registraste movimientos, la app los descuenta para no contarlos dos veces.</p>
    ${accs.map((a) => { const b = bal[a.id + ':' + a.currency]; return `<label class="field"><span>${esc(a.name)} (${a.currency})${b.value == null ? ' <span class="badge pend">Pendiente</span>' : ''}</span>${num('bal_' + a.id, b.value, b.value == null ? 'Saldo de hoy' : '')}</label>`; }).join('')}
  </div>

  ${cards.length ? `<div class="section-title">${cts ? '3' : '2'}. Tarjetas de crédito</div>
  ${cards.map((a) => { const c = a.card || {}; const miss = (k, cur) => c[k]?.[cur] == null; return `<div class="card">
    <b>${esc(a.name)}</b>${cardMissing(a) ? '' : ' <span class="badge ok">Completa</span>'}
    <div class="fields2" style="margin-top:8px">
      <label class="field"><span>Día de pago</span><input class="input" name="due_${a.id}" inputmode="numeric" value="${c.dueDay || ''}" placeholder="Ej. 5" ${c.dueDay ? 'disabled' : ''}></label>
      <span></span>
      ${miss('unbilled', 'PEN') ? `<label class="field"><span>Consumos no facturados S/</span>${num(`unb_PEN_${a.id}`, null, 'Ej. 0')}</label>` : ''}
      ${miss('unbilled', 'USD') ? `<label class="field"><span>Consumos no facturados US$</span>${num(`unb_USD_${a.id}`, null, 'Ej. 0')}</label>` : ''}
      ${miss('installments', 'PEN') ? `<label class="field"><span>Cuotas por facturar S/</span>${num(`ins_PEN_${a.id}`, null, 'Ej. 0')}</label>` : ''}
      ${miss('installments', 'USD') ? `<label class="field"><span>Cuotas por facturar US$</span>${num(`ins_USD_${a.id}`, null, 'Ej. 0')}</label>` : ''}
    </div>
    <p class="small muted" style="margin:0">Lo ves en la app del banco: "consumos del periodo" o "no facturado" y "cuotas pendientes". Si no tienes, pon 0.</p>
  </div>`; }).join('')}` : ''}

  ${obs.length ? `<div class="section-title">Fechas de pago pendientes</div>
  <div class="card">${obs.map((o) => `<label class="field"><span>${esc(o.title)} · ${fmt(o.pending.PEN)}${o.pending.USD ? ' + ' + fmt(o.pending.USD, 'USD') : ''}</span><input class="input" type="date" name="ob_${o.id}"></label>`).join('')}</div>` : ''}

  ${s.scenarioVars ? `<div class="section-title">Para el simulador 2027</div>
  <div class="card">
    <label class="field"><span>¿Cuánto gastarías al mes si no tuvieras trabajo? (S/, sin contar internet, celular ni suscripciones)</span>${num('personal', v.personalMonthly, 'Ej. 1500')}</label>
    <label class="field"><span>¿En qué mes pagarías la titulación${v.titulacion?.amount ? ` (${fmt(v.titulacion.amount)})` : ''}?</span><input class="input" type="month" name="titM" value="${v.titulacion?.month || ''}"></label>
  </div>` : ''}

  <div class="err" hidden></div>
  <button class="btn primary block" type="submit" style="margin:8px 0 24px">Guardar todo</button>
  </form>`;
}

export function bind(root, s, ctx) {
  if (!s.updates?.[UPDATE_ID]) {
    // La actualización 2027 es necesaria para CTS, viajes y simulador. No registra ingresos.
    setTimeout(() => { store.applyDataUpdate(); toast('Actualización 2027 aplicada'); }, 0);
    return;
  }
  const form = $('#setup', root);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = formData(form);
    const changed = (name) => { const el = form.elements[name]; return el && el.value.trim() !== (el.dataset.init || ''); };
    const input = { balances: {}, cards: {}, dueDates: {} };
    for (const a of s.accounts.filter(editable)) if (changed('bal_' + a.id)) input.balances[a.id] = toCents(d['bal_' + a.id]);
    const amt = toCents(d.ctsAmount);
    if (amt) input.cts = { kind: d.ctsKind, amount: Math.abs(amt), date: d.ctsDate, toAccountId: d.ctsTo, included: d.ctsIncluded };
    for (const a of cardsOf(s)) {
      const x = { dueDay: Number(d['due_' + a.id]) || null, unbilled: {}, installments: {} };
      for (const cur of ['PEN', 'USD']) { x.unbilled[cur] = toCents(d[`unb_${cur}_${a.id}`]); x.installments[cur] = toCents(d[`ins_${cur}_${a.id}`]); }
      if (x.dueDay || Object.values(x.unbilled).some((y) => y != null) || Object.values(x.installments).some((y) => y != null)) input.cards[a.id] = x;
    }
    for (const o of obligationsPending(s)) if (d['ob_' + o.id]) input.dueDates[o.id] = d['ob_' + o.id];
    if (changed('personal')) input.personalMonthly = toCents(d.personal);
    if (d.titM) input.titMonth = d.titM;
    if (Object.values(input.balances).some((x) => x != null && x < 0)) { const er = $('.err', form); er.hidden = false; er.textContent = 'Un saldo no puede ser negativo.'; return; }
    let res;
    // Se prueba sobre una copia: si algo falla no se guarda nada a medias.
    const copy = JSON.parse(JSON.stringify(store.get()));
    res = applySetup(copy, input, ctx.today);
    if (res.errors.length) { const er = $('.err', form); er.hidden = false; er.textContent = res.errors[0]; return; }
    if (!res.log.length) { toast('No hay cambios para guardar'); return; }
    store.commit((st) => { applySetup(st, input, ctx.today); });
    toast(`Listo: ${res.log.length} dato(s) guardado(s)`);
    ctx.go('inicio');
  });
}
