// Inicio: patrimonio, liquidez, disponible, reservado, deuda, obligaciones, periodo, flujo de caja y objetivos.
import { position, results, obligationsPending, fundBalance } from '../ledger.js';
import { budgetReport, cashflow, dailyAllowance, paydayPending } from '../budget.js';
import { overlaps, eventsIn, cityOn } from '../calendar.js';
import { fmt, rateToString } from '../money.js';
import { fmtDate, addDays, diffDays, monthStart, monthEnd } from '../dates.js';
import { esc, bar } from '../ui.js';
import { PERIODS } from '../app.js';
import * as store from '../store.js';
import { UPDATE_ID, plan as updatePlan } from '../update2027.js';
import { activeProjects, projectSummary } from '../projects.js';
import { financings, installmentsInMonth, financingSummary } from '../financing.js';
import { openSheet, closeSheet, toast } from '../ui.js';
import { addMonths } from '../dates.js';
import { txRows, byRecent } from './txlist.js';
import { setupNeeds } from './setup.js';
import { monthCard, monthClick } from './monthcard.js';
import { showCategory } from './movements.js';
import { panoramaCard, openPanorama } from './panorama.js';
import { alertRow, dueRow } from './rows.js';
import { glyph, typeAvatar } from '../icons.js';
import { netWorthChart } from './networth.js';

// Qué secciones plegables dejó abiertas (sobrevive a los redibujos).
const folds = {};

const STAGES = { 1: 'Etapa I · Saneamiento financiero', 2: 'Etapa II · Estabilización', 3: 'Etapa III · Capitalización' };

export function alerts(s, today) {
  const out = [];
  const p = position(s, today);
  if (p.pending.length) out.push({ level: 'warn', html: `<b>Faltan saldos de ${p.pending.length} cuenta(s)</b> (${p.pending.map((a) => esc(a.name)).join(', ')}). El patrimonio y la liquidez solo incluyen lo confirmado. <a href="#/setup" data-setup>Completar ahora</a>` });
  if (p.partial.length) out.push({ level: 'info', html: `Tarjetas sin consumos no facturados ni cuotas declarados: ${p.partial.map((a) => esc(a.name)).join(', ')}. La deuda mostrada puede ser mayor.` });
  if (!s.settings.cycleStart) out.push({ level: 'info', html: `Régimen de trabajo sin fecha de inicio: el presupuesto asume que estás en ${esc(s.settings.workCity)} todos los días. <a href="#/mas">Configurar ciclo</a>` });
  const undated = obligationsPending(s).filter((o) => !o.dueDate);
  if (undated.length) out.push({ level: 'warn', due: true, html: `<b>${undated.length} obligación(es) sin fecha de vencimiento</b> (${undated.map((o) => esc(o.title.split(' · ')[0].replace('Pago exigible ', ''))).join(', ')}). Regístrala para recibir avisos. <a href="#/planificacion" data-sub="obligaciones">Completar</a>` });
  for (const o of obligationsPending(s)) {
    if (!o.dueDate) continue;
    const days = diffDays(today, o.dueDate);
    const who = esc(o.title.split(' · ')[0].replace('Pago exigible ', ''));
    const amt = `${fmt(o.pending.PEN)}${o.pending.USD ? ' + ' + fmt(o.pending.USD, 'USD') : ''}`;
    if (days < 0) out.push({ level: 'crit', due: true, html: `<b>${who}: pago vencido</b><br>${amt} · venció el ${fmtDate(o.dueDate, 'day')}. Evita intereses y mora.` });
    else if (days <= 7) out.push({ level: 'crit', due: true, html: `<b>${who} vence ${days === 0 ? 'hoy' : days === 1 ? 'mañana' : `en ${days} días`}</b><br>${amt}` });
    else if (days <= 15) out.push({ level: 'warn', due: true, html: `<b>${who} vence en ${days} días</b><br>${amt}` });
  }
  // Necesidad de dólares para obligaciones en USD
  const usdNeed = obligationsPending(s).reduce((t, o) => t + o.pending.USD, 0);
  if (usdNeed > 0 && p.byCurrency.USD < usdNeed) out.push({ level: 'warn', html: `Necesitas ${fmt(usdNeed, 'USD')} para obligaciones en dólares; tus cuentas USD confirmadas suman ${fmt(p.byCurrency.USD, 'USD')}. Programa la compra de dólares.` });
  // Liquidez vs obligaciones
  if (p.complete && p.freeAfterObligations < 0) out.push({ level: 'crit', html: `<b>Falta de liquidez:</b> tras reservas y obligaciones pendientes quedan ${fmt(p.freeAfterObligations)}.` });
  if (s.settings.cushion != null && p.complete && p.available < s.settings.cushion) out.push({ level: 'warn', html: `Tu liquidez libre (${fmt(p.available)}) está por debajo del colchón mínimo de ${fmt(s.settings.cushion)}. Es un aviso: tú decides.` });
  // Presupuesto del mes
  const br = budgetReport(s, monthStart(today), monthEnd(today), today);
  const over = br.categories.filter((c) => c.budget > 0 && c.spent > c.budget);
  if (over.length) out.push({ level: 'crit', html: `<b>Te pasaste del presupuesto</b><br>${over.map((c) => `${esc(s.categories.find((x) => x.id === c.category)?.name || c.category)} ${fmt(c.spent - c.budget)}`).join(' · ')}` });
  for (const c of br.categories) {
    const cat = s.categories.find((x) => x.id === c.category);
    if (c.budget > 0 && c.spent <= c.budget && c.spent > c.budget * 0.85) out.push({ level: 'warn', html: `Presupuesto de <b>${esc(cat?.name || c.category)}</b> casi agotado (${Math.round((c.spent / c.budget) * 100)}%).` });
  }
  for (const w of overlaps(s, today, addDays(today, 90))) out.push({ level: 'warn', html: esc(w) });
  // Viajes a casa: pasajes sin comprar dentro de 60 días
  for (const e of eventsIn(s, today, addDays(today, 60))) {
    if ((e.type === 'lima' || e.type === 'rest') && e.date >= today && !e.flightsBought && !s.flights?.[e.date]) {
      const days = diffDays(today, e.date);
      const lvl = days <= 14 ? 'crit' : days <= 30 ? 'warn' : 'info';
      out.push({ level: lvl, html: `Viaje a ${esc(s.settings.homeCity)} en ${days} días (${fmtDate(e.date)}): pasajes no registrados como comprados.` });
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
  const finEnd = finSums.map((x) => x.lastMonth).filter(Boolean).sort().pop() ? fmtDate(finSums.map((x) => x.lastMonth).filter(Boolean).sort().pop() + '-01', 'month') : '—';
  const trips = activeProjects(s).map((x) => projectSummary(s, x));
  const flows = [30, 60, 90].map((h) => cashflow(s, t, h));
  const city = cityOn(s, t);
  const goal = s.settings.netWorthGoal;
  const goalPct = goal?.amount ? Math.max(0, p.netWorth) / goal.amount : 0;
  const funds = s.funds.filter((f) => !f.archived && f.target);
  const pendBadge = '<span class="badge pend">Parcial</span>';

  const more = (key, title, value, body) => `<details class="fold t-${key}" data-fold="${key}" ${folds[key] ? 'open' : ''}><summary><span>${title}</span><b class="num">${value}</b></summary><div class="fold-body">${body}</div></details>`;
  const goalRow = (name, now, target, note = '') => `<div class="goal"><div class="goal-h"><b>${esc(name)}</b><span class="num">${fmt(now, 'PEN', { compact: true })} <span class="muted">de ${fmt(target, 'PEN', { compact: true })}</span></span></div>${bar(Math.max(0, Math.min(now, target)), target)}${note ? `<div class="small muted">${note}</div>` : ''}</div>`;
  const needs = setupNeeds(s, t);
  // Una sola lista de pendientes: primero lo que se hace con un toque, luego los avisos por urgencia.
  const tasks = [
    pay ? `<button class="row chev" data-payday><span class="sig warn"></span><div class="main"><div class="title wrap">¿Ya recibiste tu sueldo?</div><div class="meta">Abono del ${fmtDate(pay.date, 'day')} · ${fmt(pay.amount)}</div></div></button>` : '',
    !s.updates?.[UPDATE_ID] ? '<button class="row chev" data-update><span class="sig info"></span><div class="main"><div class="title wrap">Actualización de datos disponible</div><div class="meta">Revisa antes de aplicar</div></div></button>' : '',
    ...al.filter((a) => a.level === 'crit').map(alertRow),
    needs.total ? `<button class="row chev" data-setup><span class="sig info"></span><div class="main"><div class="title wrap">Completa tus datos (${needs.total})</div><div class="meta">${needs.labels.join(' · ')}</div></div></button>` : '',
    ...al.filter((a) => a.level !== 'crit').map(alertRow),
  ].filter(Boolean);
  const over = da.available < 0;
  const urgent = al.filter((a) => a.level === 'crit').length;
  const nw = netWorthChart(s, t, { H: 56 });

  return `
  <div class="topbar slim"><div class="brandmark">CAPITAL</div><div class="sub">${fmtDate(t, 'day')} · ${esc(city.city)}${city.source === 'assumed' ? ' (supuesto)' : ''}</div></div>

  <section class="lead">
    <div class="lead-label">${over ? 'Te pasaste en comidas y transporte' : 'Hoy puedes gastar'}</div>
    <div class="lead-num num ${over ? 'over' : ''}">${fmt(Math.abs(da.available))}</div>
    <div class="lead-note">${over ? 'Según tu presupuesto del mes hasta hoy' : 'En comidas y transporte'}${da.todaySpent ? ` · hoy llevas ${fmt(da.todaySpent)}` : ''}</div>
    <div class="lead-actions"><button class="solid" data-quick="expense">${glyph('expense')}Registrar gasto</button><button data-quick="income">${glyph('income')}Ingreso</button></div>
  </section>
  <div class="quiet"><button data-quick-paste>${glyph('mail')}Pegar correo</button><button data-go="siri">${glyph('mic')}Siri y botones</button></div>

  ${panoramaCard(s, t)}

  ${tasks.length ? `<div class="section-title">Necesita tu atención${urgent ? `<span class="badge crit">${urgent} urgente${urgent > 1 ? 's' : ''}</span>` : ''}</div>
  <div class="list">${tasks.slice(0, 3).join('')}
    ${tasks.length > 3 ? `<details class="more-rows" data-fold="tasks" ${folds.tasks ? 'open' : ''}><summary>${tasks.length - 3} aviso${tasks.length > 4 ? 's' : ''} más</summary>${tasks.slice(3).join('')}</details>` : ''}</div>` : ''}

  ${monthCard(s, t)}

  <div class="section-title">Próximos pagos <a class="link" href="#/planificacion" data-sub="obligaciones">Ver todos</a></div>
  <div class="list">
    ${obs.length ? obs.slice(0, 3).map((o) => dueRow(o, t, 'data-pay-ob')).join('') : '<div class="empty">No tienes pagos pendientes registrados.</div>'}
    ${fins.length ? `<a class="row" href="#/planificacion" data-sub="obligaciones">${typeAvatar('payment')}<div class="main"><div class="title">Cuotas ${esc(s.accounts.find((a) => a.id === fins[0].accountId)?.institution || 'de tarjeta')}</div><div class="meta">Desde ${fmtDate(nextM + '-01', 'month')} · terminas en ${esc(finEnd)}</div></div><div class="end"><div class="amount due">${fmt(nextInst)}</div><div class="meta">al mes</div></div></a>` : ''}
  </div>

  <div class="section-title">Últimos movimientos <a class="link" href="#/movimientos" data-go="movimientos">Ver todos</a></div>
  <div class="list">${s.transactions.length ? txRows(s, [...s.transactions].sort(byRecent).slice(0, 3)) : '<div class="empty">Aún no registras movimientos. Toca Registrar gasto para empezar.</div>'}</div>

  <div class="section-title">Tu dinero <a class="link" href="#/patrimonio" data-go="patrimonio">Ver cuentas</a></div>
  <div class="card kv">
    <div class="kv-main"><span>Libre después de tus pagos ${p.complete ? '' : '<span class="badge pend">Faltan saldos</span>'}</span><b class="num ${p.freeAfterObligations < 0 ? 'neg' : ''}" data-anim="p.free" data-v="${p.freeAfterObligations}">${fmt(p.freeAfterObligations)}</b></div>
    <div><span>En tus cuentas y efectivo</span><b class="num" data-anim="p.liquidity" data-v="${p.liquidity}">${fmt(p.liquidity)}</b></div>
    <div><span>Reservado en fondos</span><b class="num save" data-anim="p.reserved" data-v="${p.reserved}">${fmt(p.reserved)}</b></div>
    <div><span>Disponible sin lo reservado</span><b class="num" data-anim="p.available" data-v="${p.available}">${fmt(p.available)}</b></div>
    ${p.protectedAssets ? `<div><span>CTS protegida</span><b class="num" data-anim="p.prot" data-v="${p.protectedAssets}">${fmt(p.protectedAssets)}</b></div>` : ''}
    <div><span>Deuda total conocida</span><b class="num" data-anim="p.debt" data-v="${p.debt}">${fmt(p.debt)}</b></div>
    <div class="kv-total"><span>Patrimonio neto ${p.complete ? '' : pendBadge}</span><b class="num" data-anim="nw" data-v="${p.netWorth}">${fmt(p.netWorth)}</b></div>
  </div>

  ${nw ? `<button class="card nw-card" data-go="patrimonio" aria-label="Ver patrimonio"><span class="mm-label">Evolución de tu patrimonio neto${p.complete ? '' : ' (parcial)'}</span>${nw}</button>` : ''}

  <div class="section-title">Mirar más lejos</div>
  <div class="folds">
  ${more('goals', 'Objetivos', `${Math.round(goalPct * 100)}%`, `
    ${goalRow(`Patrimonio a ${fmtDate(goal.date, 'month')}`, Math.max(0, p.netWorth), goal.amount, `Provisional, según tu capacidad real. ${esc(STAGES[s.settings.stage])}.`)}
    ${(s.settings.milestones || []).map((m, i) => { const last = i === s.settings.milestones.length - 1; const base = last ? Math.max(0, p.netWorth) : Math.max(0, p.freeAfterObligations); return goalRow(m.name, base, m.amount, `${base >= m.amount ? '<span class="pos">Alcanzado</span> · ' : ''}${last ? 'Patrimonio neto' : 'Libre después de tus pagos, sin CTS'}`); }).join('')}
    ${funds.map((f) => goalRow(f.name, fundBalance(s, f.id), f.target)).join('')}`)}
  ${more('flow', 'Dinero en 90 días', fmt(flows[2].final, 'PEN', { compact: true }), `
    ${flows.map((f) => `<div class="flow"><div><b>En ${f.horizon} días</b><div class="small muted">+${fmt(f.income)} abonos · −${fmt(f.spend)} presupuesto · −${fmt(f.obligations)} obligaciones${f.installments ? ' · −' + fmt(f.installments) + ' cuotas' : ''}${f.projects ? ' · −' + fmt(f.projects) + ' viajes' : ''}</div></div><b class="num ${f.final < 0 ? 'neg' : ''}">${fmt(f.final)}</b></div>`).join('')}
    <p class="small muted">Es una estimación. ${p.complete ? 'Parte de tu liquidez confirmada.' : '<b class="warn">Parte solo de los saldos confirmados</b>; registra todos tus saldos para una proyección fiable.'}${flows[0].undatedObligations ? ' Las obligaciones sin fecha se asumen dentro de 30 días.' : ''} USD de obligaciones al tipo presupuestario.</p>`)}
  ${trips.length ? more('trips', 'Viajes 2027', `faltan ${fmt(trips.reduce((a, x) => a + x.toFinance, 0), 'PEN', { compact: true })}`, `
    ${trips.map((x) => goalRow(x.p.name, x.reserved + x.spent, x.personal, `${fmtDate(x.p.start, 'day')}${x.p.datesConfirmed ? '' : ' · tentativo'} · reservado ${fmt(x.reserved)} · falta ${fmt(x.toFinance)}`)).join('')}
    <a class="link" href="#/planificacion" data-sub="viajes">Ver viajes</a>`) : ''}
  ${more('period', 'Resumen por periodo', esc(per.label), `
    <select class="input" data-period aria-label="Periodo de análisis">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}" ${k === per.key ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
    <div class="kv" style="margin-top:8px"><div><span>Ingresos</span><b class="num inc">${fmt(r.income)}</b></div><div><span>Gastos</span><b class="num exp">${fmt(r.expense)}</b></div><div><span>Ahorro efectivo</span><b class="num ${r.savings < 0 ? 'neg' : ''}">${fmt(r.savings)}</b></div><div><span>Presupuesto disponible</span><b class="num ${br.remaining < 0 ? 'neg' : ''}">${fmt(br.remaining)}</b></div></div>
    <p class="small muted">Del ${fmtDate(per.from)} al ${fmtDate(per.to)}. Ahorro efectivo = ingresos − gastos registrados.</p>`)}
  </div>
  `;
}

export function bind(root, s, ctx) {
  root.querySelector('[data-period]')?.addEventListener('change', (e) => ctx.setPeriod(e.target.value));
  for (const d of root.querySelectorAll('[data-fold]')) d.addEventListener('toggle', () => { folds[d.dataset.fold] = d.open; });
  root.addEventListener('click', (e) => {
    const sub = e.target.closest('[data-sub]');
    if (sub) { e.preventDefault(); ctx.go('planificacion', sub.dataset.sub); return; }
    if (e.target.closest('[data-update]')) { updateSheet(s, ctx); return; }
    if (e.target.closest('[data-setup]')) { e.preventDefault(); ctx.go('setup'); return; }
    const pano = e.target.closest('[data-pano]');
    if (pano) { openPanorama(ctx, pano.dataset.pano); return; }
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); ctx.go(go.dataset.go); return; }
    const tx = e.target.closest('[data-tx]');
    if (tx) { ctx.quickAdd({ id: tx.dataset.tx }); return; }
    const quick = e.target.closest('[data-quick]');
    if (quick) { ctx.quickPanel(quick.dataset.quick); return; }
    if (monthClick(e, (cat, month) => { showCategory(cat, month); ctx.go('movimientos'); window.scrollTo(0, 0); }, ctx.render)) return;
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
  openSheet('Actualización de datos', `
    <p class="small" style="color:var(--text-2)">Solo completa datos vacíos y añade lo nuevo. No cambia lo que ya registraste, no marca nada como pagado y no registra ingresos futuros.</p>
    <div class="list">${items.map((x) => `<div class="row" style="min-height:0;padding:8px 16px"><div class="main small" style="white-space:normal">${x.ok ? '✓' : '•'} ${esc(x.text)}</div></div>`).join('')}</div>
    <button class="btn primary block" data-apply>Aplicar actualización</button>`, {
    onMount(el) {
      el.querySelector('[data-apply]').addEventListener('click', () => {
        store.applyDataUpdate();
        closeSheet(); toast('Actualización aplicada');
      });
    },
  });
}
