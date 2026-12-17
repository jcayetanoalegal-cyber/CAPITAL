// Inicio: patrimonio, liquidez, disponible, reservado, deuda, obligaciones, periodo, flujo de caja y objetivos.
import { position, results, obligationsPending, fundBalance } from '../ledger.js';
import { budgetReport, cashflow, dailyAllowance, paydayPending } from '../budget.js';
import { overlaps, eventsIn, cityOn } from '../calendar.js';
import { fmt, rateToString } from '../money.js';
import { fmtDate, addDays, diffDays, monthStart, monthEnd } from '../dates.js';
import { money, esc, bar } from '../ui.js';
import { PERIODS } from '../app.js';
import * as store from '../store.js';
import { UPDATE_ID, plan as updatePlan } from '../update2027.js';
import { activeProjects, projectSummary } from '../projects.js';
import { financings, installmentsInMonth, financingSummary } from '../financing.js';
import { openSheet, closeSheet, toast } from '../ui.js';
import { addMonths } from '../dates.js';
import { txRows, byRecent } from './txlist.js';
import { setupNeeds } from './setup.js';

const STAGES = { 1: 'Etapa I · Saneamiento financiero', 2: 'Etapa II · Estabilización', 3: 'Etapa III · Capitalización' };

export function alerts(s, today) {
  const out = [];
  const p = position(s, today);
  if (p.pending.length) out.push({ level: 'warn', html: `<b>Faltan saldos de ${p.pending.length} cuenta(s)</b> (${p.pending.map((a) => esc(a.name)).join(', ')}). El patrimonio y la liquidez solo incluyen lo confirmado. <a href="#/setup" data-setup>Completar ahora</a>` });
  if (p.partial.length) out.push({ level: 'info', html: `Tarjetas sin consumos no facturados ni cuotas declarados: ${p.partial.map((a) => esc(a.name)).join(', ')}. La deuda mostrada puede ser mayor.` });
  if (!s.settings.cycleStart) out.push({ level: 'info', html: `Régimen 45x9 sin fecha de inicio: el presupuesto asume que estás en ${esc(s.settings.workCity)} todos los días. <a href="#/mas">Configurar ciclo</a>` });
  const undated = obligationsPending(s).filter((o) => !o.dueDate);
  if (undated.length) out.push({ level: 'warn', html: `<b>${undated.length} obligación(es) sin fecha de vencimiento</b> (${undated.map((o) => esc(o.title.split(' · ')[0].replace('Pago exigible ', ''))).join(', ')}). Regístrala para recibir avisos. <a href="#/planificacion" data-sub="obligaciones">Completar</a>` });
  for (const o of obligationsPending(s)) {
    if (!o.dueDate) continue;
    const days = diffDays(today, o.dueDate);
    if (days < 0) out.push({ level: 'crit', html: `<b>Vencida:</b> ${esc(o.title)} (${fmtDate(o.dueDate)}). Evita intereses y mora.` });
    else if (days <= 7) out.push({ level: 'crit', html: `<b>Vence en ${days} día(s):</b> ${esc(o.title)} · ${fmt(o.pending.PEN)}${o.pending.USD ? ' + ' + fmt(o.pending.USD, 'USD') : ''}` });
    else if (days <= 15) out.push({ level: 'warn', html: `Vence el ${fmtDate(o.dueDate)}: ${esc(o.title)}` });
  }
  // Necesidad de dólares para obligaciones en USD
  const usdNeed = obligationsPending(s).reduce((t, o) => t + o.pending.USD, 0);
  if (usdNeed > 0 && p.byCurrency.USD < usdNeed) out.push({ level: 'warn', html: `Necesitas ${fmt(usdNeed, 'USD')} para obligaciones en dólares; tus cuentas USD confirmadas suman ${fmt(p.byCurrency.USD, 'USD')}. Programa la compra de dólares.` });
  // Liquidez vs obligaciones
  if (p.complete && p.freeAfterObligations < 0) out.push({ level: 'crit', html: `<b>Falta de liquidez:</b> tras reservas y obligaciones pendientes quedan ${fmt(p.freeAfterObligations)}.` });
  if (s.settings.cushion != null && p.complete && p.available < s.settings.cushion) out.push({ level: 'warn', html: `Tu liquidez libre (${fmt(p.available)}) está por debajo del colchón mínimo de ${fmt(s.settings.cushion)}. Es un aviso: tú decides.` });
  // Presupuesto del mes
  const br = budgetReport(s, monthStart(today), monthEnd(today), today);
  for (const c of br.categories) {
    const cat = s.categories.find((x) => x.id === c.category);
    if (c.budget > 0 && c.spent > c.budget) out.push({ level: 'crit', html: `Presupuesto excedido en <b>${esc(cat?.name || c.category)}</b>: ${fmt(c.spent)} de ${fmt(c.budget)}.` });
    else if (c.budget > 0 && c.spent > c.budget * 0.85) out.push({ level: 'warn', html: `Presupuesto de <b>${esc(cat?.name || c.category)}</b> casi agotado (${Math.round((c.spent / c.budget) * 100)}%).` });
  }
  for (const w of overlaps(s, today, addDays(today, 90))) out.push({ level: 'warn', html: esc(w) });
  // Viajes a Lima: pasajes sin comprar dentro de 60 días
  for (const e of eventsIn(s, today, addDays(today, 60))) {
    if ((e.type === 'lima' || e.type === 'rest') && e.date >= today && !e.flightsBought && !s.flights?.[e.date]) {
      const days = diffDays(today, e.date);
      const lvl = days <= 14 ? 'crit' : days <= 30 ? 'warn' : 'info';
      out.push({ level: lvl, html: `Viaje a Lima en ${days} días (${fmtDate(e.date)}): pasajes no registrados como comprados.` });
    }
  }
  const rank = { crit: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}


export function render(s, ctx) {
  const t = ctx.today;
  const per = ctx.period;
  const p = position(s, t);
  const r = results(s, per.from, per.to);
  const br = budgetReport(s, per.from, per.to, t);
  const obs = obligationsPending(s);
  const al = alerts(s, t);
  const da = dailyAllowance(s, t);
  const pay = paydayPending(s, t);
  const fins = financings(s);
  const nextM = addMonths(monthStart(t), 1).slice(0, 7);
  const nextInst = installmentsInMonth(s, nextM);
  const finSums = fins.map((f) => financingSummary(s, f));
  const finPending = finSums.reduce((a, x) => a + x.pending, 0);
  const finEnd = finSums.map((x) => x.lastMonth).filter(Boolean).sort().pop() ? fmtDate(finSums.map((x) => x.lastMonth).filter(Boolean).sort().pop() + '-01', 'month') : '—';
  const trips = activeProjects(s).map((x) => projectSummary(s, x));
  const flows = [30, 60, 90].map((h) => cashflow(s, t, h));
  const city = cityOn(s, t);
  const goal = s.settings.netWorthGoal;
  const goalPct = goal?.amount ? Math.max(0, p.netWorth) / goal.amount : 0;
  const funds = s.funds.filter((f) => !f.archived && f.target);
  const est = '<span class="badge est">Estimación</span>';
  const pendBadge = p.complete ? '<span class="badge ok">Confirmado</span>' : '<span class="badge pend">Parcial</span>';

  return `
  <div class="topbar"><div><div class="brandmark">CAPITAL</div><div class="sub">${fmtDate(t, 'day')} · ${esc(city.city)}${city.source === 'assumed' ? ' (supuesto)' : ''}</div></div>
    <select class="input" style="width:auto;min-height:36px;padding:6px 30px 6px 10px;font-size:14px" data-period aria-label="Periodo de análisis">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}" ${k === per.key ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
  </div>

  <div class="card hero">
    <div class="label">Patrimonio neto ${pendBadge}</div>
    <div class="big num" data-anim="nw" data-v="${p.netWorth}">${fmt(p.netWorth)}</div>
    <div class="small muted">Activos confirmados ${fmt(p.liquidity + p.investments)} − deuda conocida ${fmt(p.debt)} · USD a ${rateToString(p.rate)} (valoración editable, no es cotización vigente)</div>
  </div>

  ${!s.updates?.[UPDATE_ID] ? `<div class="card today-card" style="border:1.5px solid var(--brand)"><div><div style="font-weight:650">Actualización de datos disponible</div><div class="small muted">Financiamientos Interbank, CTS, viajes 2027, escenarios A–D y objetivos. Revisa antes de aplicar.</div></div><button class="btn primary sm" data-update>Revisar</button></div>` : ''}
  ${pay ? `<div class="card today-card"><div><div class="small muted">Abono del ${fmtDate(pay.date)}</div><div style="font-weight:650">¿Ya recibiste tu remuneración?</div></div><button class="btn primary sm" data-payday>Registrar ${fmt(pay.amount, 'PEN', { compact: true })}</button></div>` : ''}
  <div class="card today-card">
    <div><div class="small muted">Hoy puedes gastar en comidas y transporte</div>
      <div class="big2 num ${da.available < 0 ? 'neg' : 'pos'}" data-anim="da" data-v="${da.available}">${fmt(da.available)}</div>
      <div class="small muted">Presupuesto de hoy ${fmt(da.todayBudget)} ${da.carry >= 0 ? '+ margen' : '− exceso'} acumulado del mes ${fmt(Math.abs(da.carry))}${da.todaySpent ? ` · hoy llevas ${fmt(da.todaySpent)}` : ''}</div></div>
    <div style="display:grid;gap:6px;flex:none"><button class="btn sm" data-quick>+ Gasto</button><button class="btn sm" data-quick-paste>Pegar correo</button><button class="btn sm" data-go="siri">Gastos de Siri</button></div>
  </div>

  ${(() => { const n = setupNeeds(s, t); return n.total ? `<div class="card today-card" style="border:1.5px solid var(--brand)"><div><div style="font-weight:650">Completa tus datos (${n.total})</div><div class="small muted">${n.labels.join(' · ')}. Todo en una sola pantalla.</div></div><button class="btn primary sm" data-setup>Completar</button></div>` : ''; })()}
  <div class="section-title">Últimos movimientos <a class="link" href="#/movimientos" data-go="movimientos">Ver todos</a></div>
  <div class="list">${s.transactions.length ? txRows(s, [...s.transactions].sort(byRecent).slice(0, 5)) : '<div class="empty">Aún no registras movimientos. Usa + Gasto o Pegar correo.</div>'}</div>

  ${al.slice(0, 4).map((a) => `<div class="notice ${a.level}"><span class="dot"></span><div>${a.html}</div></div>`).join('')}
  ${al.length > 4 ? `<p class="small muted" style="margin:-4px 4px 12px">+${al.length - 4} aviso(s) más en <a href="#/planificacion" data-sub="obligaciones">Planificación › Obligaciones</a>.</p>` : ''}

  <div class="grid2">
    <div class="card metric"><div class="label">Liquidez total</div><div class="value num" data-anim="p.liquidity" data-v="${p.liquidity}">${fmt(p.liquidity)}</div><div class="hint">${fmt(p.byCurrency.PEN)} + ${fmt(p.byCurrency.USD, 'USD')}</div></div>
    <div class="card metric"><div class="label">Disponible para gastar</div><div class="value num ${p.available < 0 ? 'neg' : ''}" data-anim="p.available" data-v="${p.available}">${fmt(p.available)}</div><div class="hint">Liquidez − reservado</div></div>
    <div class="card metric"><div class="label">Dinero reservado</div><div class="value num" data-anim="p.reserved" data-v="${p.reserved}">${fmt(p.reserved)}</div><div class="hint">En fondos (no suma activos)</div></div>
    <div class="card metric"><div class="label">Deuda total conocida</div><div class="value num neg" data-anim="p.debt" data-v="${p.debt}">${fmt(p.debt)}</div><div class="hint">${p.partial.length ? 'Faltan datos de tarjetas' : 'Tarjetas y préstamos'}</div></div>
    ${p.protectedAssets ? `<div class="card metric"><div class="label">CTS protegida</div><div class="value num" data-anim="p.prot" data-v="${p.protectedAssets}">${fmt(p.protectedAssets)}</div><div class="hint">Activo, fuera de la liquidez</div></div>` : ''}
    <div class="card metric"><div class="label">Libre tras compromisos</div><div class="value num ${p.freeAfterObligations < 0 ? 'neg' : ''}" data-anim="p.free" data-v="${p.freeAfterObligations}">${fmt(p.freeAfterObligations)}</div><div class="hint">Disponible − obligaciones</div></div>
  </div>

  <div class="section-title">${esc(per.label)} <span class="muted" style="text-transform:none">${fmtDate(per.from)} – ${fmtDate(per.to)}</span></div>
  <div class="grid2">
    <div class="card metric"><div class="label">Ingresos</div><div class="value num pos" data-anim="r.income" data-v="${r.income}">${fmt(r.income)}</div></div>
    <div class="card metric"><div class="label">Gastos</div><div class="value num neg" data-anim="r.expense" data-v="${r.expense}">${fmt(r.expense)}</div></div>
    <div class="card metric"><div class="label">Ahorro efectivo</div><div class="value num ${r.savings < 0 ? 'neg' : 'pos'}" data-anim="r.savings" data-v="${r.savings}">${fmt(r.savings)}</div><div class="hint">Ingresos − gastos registrados</div></div>
    <div class="card metric"><div class="label">Presupuesto disponible</div><div class="value num ${br.remaining < 0 ? 'neg' : ''}" data-anim="br.remaining" data-v="${br.remaining}">${fmt(br.remaining)}</div><div class="hint">de ${fmt(br.total)} · excedente ≠ ahorro</div></div>
  </div>

  <div class="section-title">Obligaciones próximas <a class="link" href="#/planificacion" data-sub="obligaciones">Ver</a></div>
  <div class="list">
    ${obs.length ? obs.slice(0, 4).map((o) => `<button class="row" data-pay-ob="${o.id}"><div class="main"><div class="title">${esc(o.title)}</div><div class="meta">${o.dueDate ? 'Vence ' + fmtDate(o.dueDate) : 'Fecha de vencimiento pendiente'}</div></div><div class="end"><div class="amount neg">${fmt(o.pending.PEN)}</div>${o.pending.USD ? `<div class="amount neg small">${fmt(o.pending.USD, 'USD')}</div>` : ''}</div></button>`).join('') : '<div class="empty">Sin obligaciones pendientes registradas.</div>'}
  </div>

  ${fins.length ? `<a class="card" style="display:flex;justify-content:space-between;gap:12px;color:inherit;font-weight:400" href="#/planificacion" data-sub="obligaciones"><div><div class="small muted">Cuotas Interbank · ${fmtDate(nextM + '-01', 'month')}</div><div style="font-weight:650" class="num">${fmt(nextInst)} / mes</div><div class="small muted">Pendiente ${fmt(finPending)} · libre en ${esc(finEnd)}</div></div><span class="chev" style="align-self:center"></span></a>` : ''}

  ${trips.length ? `<div class="section-title">Viajes 2027 <a class="link" href="#/planificacion" data-sub="viajes">Ver</a></div>
  ${trips.map((x) => `<a class="card" href="#/planificacion" data-sub="viajes" style="display:block;color:inherit;font-weight:400"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(x.p.name)}</b><span class="small muted">${fmtDate(x.p.start, 'day')}${x.p.datesConfirmed ? '' : ' · tentativo'}</span></div>${bar(x.reserved + x.spent, x.personal)}<div class="small muted" style="margin-top:6px">Tu parte ${fmt(x.personal)} · reservado ${fmt(x.reserved)} · falta ${fmt(x.toFinance)}</div></a>`).join('')}` : ''}

  <div class="section-title">Flujo de caja proyectado ${est}</div>
  <div class="card">
    ${flows.map((f) => `<div class="row" style="padding:8px 0;min-height:0"><div class="main"><div class="title">${f.horizon} días <span class="muted small">hasta ${fmtDate(f.end)}</span></div><div class="meta">+${fmt(f.income)} abonos · −${fmt(f.spend)} presupuesto · −${fmt(f.obligations)} obligaciones${f.installments ? ' · −' + fmt(f.installments) + ' cuotas' : ''}${f.projects ? ' · −' + fmt(f.projects) + ' viajes' : ''}</div></div><div class="end"><div class="amount ${f.final < 0 ? 'neg' : 'pos'}">${fmt(f.final)}</div></div></div>`).join('')}
    <p class="small muted" style="margin:8px 0 0">${p.complete ? 'Parte de tu liquidez confirmada.' : '<b class="warn">Parte solo de los saldos confirmados</b>; registra todos tus saldos para una proyección fiable.'}${flows[0].undatedObligations ? ' Las obligaciones sin fecha se asumen dentro de 30 días.' : ''} USD de obligaciones al tipo presupuestario.</p>
  </div>

  <div class="section-title">Objetivos</div>
  ${(s.settings.milestones || []).map((m, i) => { const last = i === s.settings.milestones.length - 1; const base = last ? Math.max(0, p.netWorth) : Math.max(0, p.freeAfterObligations); return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(m.name)}</b><span class="num small">${fmt(base)} / ${fmt(m.amount, 'PEN', { compact: true })}</span></div>${bar(Math.min(base, m.amount), m.amount)}<div class="small muted" style="margin-top:4px">${base >= m.amount ? '<span class="pos">Alcanzado</span> · ' : ''}${last ? 'Patrimonio neto' : 'Libre tras reservas y obligaciones (sin CTS)'}</div></div>`; }).join('')}
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:baseline"><b>Patrimonio ${fmt(goal.amount, 'PEN', { compact: true })}</b><span class="small muted">${fmtDate(goal.date, 'month')}</span></div>
    ${bar(Math.max(0, p.netWorth), goal.amount)}
    <div class="small muted" style="margin-top:6px">${Math.round(goalPct * 100)}% · objetivo provisional sujeto a tu capacidad real. ${esc(STAGES[s.settings.stage])}.</div>
  </div>
  ${funds.map((f) => { const b = fundBalance(s, f.id); return `<div class="card"><div style="display:flex;justify-content:space-between"><b>${esc(f.name)}</b><span class="num small">${fmt(b)} / ${fmt(f.target)}</span></div>${bar(b, f.target)}</div>`; }).join('')}
  `;
}

export function bind(root, s, ctx) {
  root.querySelector('[data-period]')?.addEventListener('change', (e) => ctx.setPeriod(e.target.value));
  root.addEventListener('click', (e) => {
    const sub = e.target.closest('[data-sub]');
    if (sub) { e.preventDefault(); ctx.go('planificacion', sub.dataset.sub); return; }
    if (e.target.closest('[data-update]')) { updateSheet(s, ctx); return; }
    if (e.target.closest('[data-setup]')) { e.preventDefault(); ctx.go('setup'); return; }
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); ctx.go(go.dataset.go); return; }
    const tx = e.target.closest('[data-tx]');
    if (tx) { ctx.quickAdd({ id: tx.dataset.tx }); return; }
    if (e.target.closest('[data-quick]')) { ctx.quickAdd({ type: 'expense' }); return; }
    if (e.target.closest('[data-quick-paste]')) {
      (async () => { let text = ''; try { text = await navigator.clipboard.readText(); } catch {} ctx.quickAdd(text ? { text } : {}); if (!text) setTimeout(() => document.querySelector('[data-paste]')?.click(), 350); })();
      return;
    }
    if (e.target.closest('[data-payday]')) {
      const pay = paydayPending(s, ctx.today);
      ctx.quickAdd({ type: 'income', category: 'remuneracion', amount: (pay.amount / 100).toFixed(2), accountId: pay.accountId, date: pay.date, description: 'Remuneración' });
      return;
    }
    const ob = e.target.closest('[data-pay-ob]');
    if (ob) {
      const o = s.obligations.find((x) => x.id === ob.dataset.payOb);
      const pend = obligationsPending(s).find((x) => x.id === o.id);
      ctx.quickAdd({ type: 'transfer', toAccountId: o.accountId, obligationId: o.id, amount: pend ? (pend.pending.PEN / 100).toFixed(2) : '', accountId: s.settings.incomeAccountId });
    }
  });
}

function updateSheet(s, ctx) {
  const items = updatePlan(s);
  const novRecorded = s.transactions.some((t) => t.type === 'income' && t.category === 'remuneracion' && t.date >= '2026-12-01' && t.date <= '2026-12-31');
  openSheet('Actualización de datos', `
    <p class="small" style="color:var(--text-2)">Solo completa datos vacíos y añade lo nuevo. No cambia lo que ya registraste, no marca nada como pagado y no registra ingresos futuros.</p>
    <div class="list">${items.map((x) => `<div class="row" style="min-height:0;padding:10px 16px"><div class="main small" style="white-space:normal">${x.ok ? '✓' : '•'} ${esc(x.text)}</div></div>`).join('')}</div>
    ${novRecorded ? '' : `<label class="check"><input type="checkbox" data-nov checked> Registrar también la remuneración de noviembre recibida el 04/12/2026: S/7,199.63 en ${esc(s.accounts.find((a) => a.id === s.settings.incomeAccountId)?.name || 'Interbank Soles')}</label>`}
    <button class="btn primary block" data-apply>Aplicar actualización</button>`, {
    onMount(el) {
      el.querySelector('[data-apply]').addEventListener('click', () => {
        store.applyDataUpdate();
        if (el.querySelector('[data-nov]')?.checked) store.saveTx({ type: 'income', date: '2026-12-04', amount: 719963, currency: 'PEN', accountId: s.settings.incomeAccountId, category: 'remuneracion', description: 'Remuneración de noviembre (recibida antes de fecha)', location: 'Juliaca' });
        closeSheet(); toast('Actualización aplicada');
      });
    },
  });
}
