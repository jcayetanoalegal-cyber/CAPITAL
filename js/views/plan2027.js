// Planificación 2027: viajes (proyectos), financiamientos y simulador de escenarios.
import * as store from '../store.js';
import { activeProjects, projectSummary, personalBudget, ROLES, STATUS } from '../projects.js';
import { financingSummary, financings, yearlyCommitments } from '../financing.js';
import { simulate, preliminary, SCENARIOS, scenarioShort, tripKey, tripVar } from '../scenarios.js';
import { unassigned, position, fundBalance } from '../ledger.js';
import { fmt, toCents, centsToInput } from '../money.js';
import { fmtDate, MONTH_NAMES } from '../dates.js';
import { esc, bar, openSheet, closeSheet, toast, formData, $ } from '../ui.js';

const mlabel = (m) => (m ? `${MONTH_NAMES[Number(m.slice(5, 7)) - 1].slice(0, 3)} ${m.slice(2, 4)}` : 'por definir');
let scen = 'A';
const SC_TONE = { A: 'var(--sc-a)', B: 'var(--sc-b)', C: 'var(--sc-c)', D: 'var(--sc-d)' };

// ---------------- Viajes ----------------
export function trips(s, ctx) {
  const free = unassigned(s);
  const cushion = s.settings.cushion;
  const list = (s.projects || []).filter((p) => !p.archived);
  if (!list.length) return '<div class="card empty">No hay proyectos de viaje. Puedes añadir tus viajes como fondos en Planificación.</div>';
  const tot = list.filter((p) => p.status !== 'cancelado').map((p) => projectSummary(s, p));
  const sumOf = (k) => tot.reduce((t, x) => t + x[k], 0);
  return `
  <section class="lead compact">
    <div class="lead-label">Te falta juntar para tus viajes</div>
    <div class="lead-num num">${fmt(sumOf('toFinance'))}</div>
    ${bar(sumOf('reserved') + sumOf('spent'), sumOf('personal'))}
    <div class="lead-note">Reservado ${fmt(sumOf('reserved'))} de tu aporte de ${fmt(sumOf('personal'))} · costo conjunto ${fmt(sumOf('joint'))}</div>
  </section>
  <details class="explain"><summary>¿Reservar es gastar?</summary><p>Reservar dinero reduce tu dinero libre, no tu patrimonio. El gasto cuenta solo cuando lo pagas (con tarjeta, una sola vez).</p></details>
  ${list.map((p) => {
    const x = projectSummary(s, p);
    const afterFree = free - x.toFinance;
    const impact = cushion != null && afterFree < cushion;
    return `<div class="card t-trip">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><div style="font-weight:700;font-size:var(--t-texto)">${esc(p.name)}</div><div class="small muted">${esc(p.destination)} · ${fmtDate(p.start, 'day')} – ${fmtDate(p.end, 'day')} ${p.datesConfirmed ? '<span class="badge ok">Confirmado</span>' : '<span class="badge pend">Tentativo</span>'}</div></div><span class="badge est">${STATUS[p.status] || p.status}</span></div>
      <div class="chips wrap" style="margin-top:8px">${p.participants.map((pt, i) => `<button class="chip ${pt.included !== false ? 'on' : ''}" data-pj-toggle="${p.id}" data-i="${i}" ${pt.role === 'usuario' ? 'disabled' : ''}>${esc(pt.name || ROLES[pt.role])}</button>`).join('')}</div>
      <div style="display:flex;justify-content:space-between;margin-top:8px;font-size:var(--t-apoyo)"><span>Tu aporte <b class="num">${fmt(x.personal)}</b> <span class="muted">(${p.userSharePct}% de ${fmt(x.joint)})</span></span></div>
      ${bar(x.reserved + x.spent, x.personal)}
      <div class="small" style="display:grid;grid-template-columns:1fr 1fr;gap:4px 16px;margin-top:8px">
        <span class="muted">Reservado</span><span class="num" style="text-align:right">${fmt(x.reserved)}</span>
        <span class="muted">Gastado</span><span class="num" style="text-align:right">${fmt(x.spent)}</span>
        <span class="muted">Pendiente de pago</span><span class="num" style="text-align:right">${fmt(x.pendingPay)}</span>
        <span class="muted">Falta financiar</span><span class="num" style="text-align:right">${fmt(x.toFinance)}</span>
        <span class="muted">Cotizado</span><span class="num" style="text-align:right">${x.quoted == null ? 'Sin cotizar' : fmt(x.quoted)}</span>
        <span class="muted">Desviación</span><span class="num" style="text-align:right">${x.deviation ? fmt(x.deviation) : '—'}</span>
        <span class="muted">Disponer del dinero antes de</span><span style="text-align:right">${fmtDate(x.payDate)}${x.payDateEstimated ? ' <span class="badge est">fecha del viaje</span>' : ''}</span>
      </div>
      ${impact ? `<div class="notice warn" style="margin:8px 0 0"><span class="dot"></span><div>Financiar lo que falta dejaría tu liquidez libre en ${fmt(afterFree)}, por debajo del colchón de ${fmt(cushion)}.${position(s).complete ? '' : ' (Con los saldos confirmados hasta hoy.)'}</div></div>` : ''}
      <div class="btnrow" style="margin-top:8px"><button class="btn sm" data-pj-fund="${p.fundId}">Reservar</button><button class="btn sm" data-pj-edit="${p.id}">Editar</button><button class="btn sm" data-pj-spend="${p.id}">+ Gasto</button></div>
    </div>`;
  }).join('')}
  <p class="small muted">El porcentaje que asumes de cada viaje se cambia en Editar. Los gastos de otras personas no se registran como deuda tuya.</p>`;
}

function projectSheet(s, p) {
  openSheet(p.name, `
    <form id="pjf">
      <div class="fields2">
        <label class="field"><span>Desde</span><input class="input" type="date" name="start" value="${p.start}"></label>
        <label class="field"><span>Hasta</span><input class="input" type="date" name="end" value="${p.end}"></label>
      </div>
      <label class="check"><input type="checkbox" name="datesConfirmed" ${p.datesConfirmed ? 'checked' : ''}> Fechas confirmadas</label>
      <div class="fields2">
        <label class="field"><span>Presupuesto inicial (conjunto)</span><input class="input" name="budgetInitial" inputmode="decimal" value="${centsToInput(p.budgetInitial)}"></label>
        <label class="field"><span>Presupuesto actualizado</span><input class="input" name="budgetUpdated" inputmode="decimal" value="${centsToInput(p.budgetUpdated)}" placeholder="Igual al inicial"></label>
        ${p.participants.some((x) => x.role === 'abuela') ? `<label class="field" style="grid-column:span 2"><span>Presupuesto con un participante menos (no se reduce solo)</span><input class="input" name="budgetWithoutGrandma" inputmode="decimal" value="${centsToInput(p.budgetWithoutGrandma)}" placeholder="Por cotizar: se usa el presupuesto completo"></label>` : ''}
        <label class="field"><span>% que asumes</span><input class="input" name="userSharePct" inputmode="decimal" value="${p.userSharePct}"></label>
        <label class="field"><span>Pagar antes de</span><input class="input" type="date" name="payBy" value="${p.payBy || ''}"></label>
        <label class="field"><span>Gastos comprometidos</span><input class="input" name="committed" inputmode="decimal" value="${centsToInput(p.committed)}"></label>
        <label class="field"><span>Estado</span><select class="input" name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <div class="section-title">Cotizaciones por categoría</div>
      ${p.lines.map((l, i) => `<div class="fields2"><div class="small" style="align-self:center">${esc(l.name)}${l.budget != null ? `<br><span class="muted">presup. ${fmt(l.budget)}</span>` : ''}</div><input class="input" name="q${i}" inputmode="decimal" value="${centsToInput(l.quoted)}" placeholder="Sin cotizar"></div>`).join('')}
      <label class="field" style="margin-top:8px"><span>Condiciones de cancelación y reembolso</span><input class="input" name="cancellation" value="${esc(p.cancellation || '')}"></label>
      <label class="field"><span>Notas</span><input class="input" name="notes" value="${esc(p.notes || '')}"></label>
      <button class="btn primary block">Guardar</button>
    </form>`, {
    onMount(el) {
      $('#pjf', el).addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        store.commit((st) => {
          const x = st.projects.find((y) => y.id === p.id);
          Object.assign(x, { start: d.start, end: d.end || d.start, datesConfirmed: d.datesConfirmed, budgetInitial: toCents(d.budgetInitial) ?? x.budgetInitial, budgetUpdated: toCents(d.budgetUpdated), budgetWithoutGrandma: d.budgetWithoutGrandma === undefined ? x.budgetWithoutGrandma : toCents(d.budgetWithoutGrandma), userSharePct: Math.min(100, Math.max(0, Number(d.userSharePct) || 0)), payBy: d.payBy || null, committed: toCents(d.committed) || 0, status: d.status, cancellation: d.cancellation, notes: d.notes });
          x.lines.forEach((l, i) => { l.quoted = toCents(d['q' + i]); });
          const ev = st.events.find((y) => y.id === `ev-${tripKey(p)}-2027`);
          if (ev) { ev.date = x.start; ev.endDate = x.end; ev.title = x.name + (x.datesConfirmed ? '' : ' (tentativo)'); }
        });
        closeSheet(); toast('Proyecto actualizado');
      });
    },
  });
}

// ---------------- Financiamientos ----------------
export function financingBlock(s) {
  const fs = financings(s);
  if (!fs.length) return '';
  const y = yearlyCommitments(s);
  const sums = fs.map((f) => financingSummary(s, f));
  const total = sums.reduce((t, x) => t + x.pending, 0);
  return `<div class="section-title">Financiamientos en cuotas</div>
  <div class="list">${sums.map((x) => `<button class="row" data-fin="${x.fin.id}"><div class="main"><div class="title">${esc(x.fin.name)}</div><div class="meta">${x.pendingCount} cuotas de ${fmt(x.installment)} · libre en ${mlabel(x.lastMonth)}${x.fin.estimated ? ' · estimado' : ''}</div></div><div class="end amount">${fmt(x.pending)}</div></button>`).join('')}
    <div class="row"><div class="main"><div class="title">Total pendiente (cuotas futuras)</div><div class="meta">${Object.entries(y).map(([k, v]) => `${k}: ${fmt(v)}`).join(' · ')}</div></div><div class="end amount">${fmt(total)}</div></div></div>
  <details class="explain"><summary>¿Cómo se cuentan las cuotas?</summary><p>Las cuotas ya facturadas están dentro del pago exigible y no se cuentan otra vez. Pagar una cuota reduce tu efectivo y tu deuda, no es gasto. Para un pago anticipado, registra una transferencia a la tarjeta y elige el financiamiento.</p></details>`;
}

function financingSheet(s, id) {
  const x = financingSummary(s, s.financings.find((f) => f.id === id));
  openSheet(x.fin.name, `
    <div class="card small"><div class="grid2" style="gap:8px">
      <div class="metric"><div class="label">Capital original</div><div class="value num">${fmt(x.fin.principal)}</div></div>
      <div class="metric"><div class="label">Pendiente</div><div class="value num neg">${fmt(x.pending)}</div></div>
      <div class="metric"><div class="label">Cuotas pagadas</div><div class="value num">${x.paidCount} de ${x.fin.n}</div></div>
      <div class="metric"><div class="label">Pago anticipado</div><div class="value num">${fmt(x.prepaid)}</div></div></div>
      <p class="muted" style="margin:8px 0 0">Cuota ${fmt(x.installment)}; la última se ajusta para cuadrar el capital exacto. Concíliala con tu estado de cuenta.</p></div>
    <div class="list">${x.schedule.map((q) => { const r = x.remaining.find((z) => z.k === q.k); const paid = q.month <= x.fin.billedThrough; return `<div class="row" style="min-height:40px;padding:8px 16px"><div class="main"><div class="title" style="font-size:var(--t-apoyo)">Cuota ${q.k} · ${mlabel(q.month)}</div></div><div class="end small">${paid ? '<span class="badge ok">Facturada</span>' : r ? `<span class="num">${fmt(r.amount)}</span>` : '<span class="badge ok">Prepagada</span>'}</div></div>`; }).join('')}</div>`);
}

// ---------------- Escenarios ----------------
function lineChart(series, { H = 190 } = {}) {
  const W = 340, padL = 44, padB = 20, padT = 10;
  const all = series.flatMap((x) => x.values);
  const max = Math.max(0, ...all), min = Math.min(0, ...all);
  const n = series[0].values.length;
  const X = (i) => padL + (i * (W - padL - 8)) / Math.max(1, n - 1);
  const Y = (v) => padT + ((max - v) * (H - padT - padB)) / Math.max(1, max - min);
  const ticks = [max, (max + min) / 2, min];
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Liquidez proyectada por escenario">
    ${ticks.map((t) => `<line class="axis" x1="${padL}" x2="${W}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${padL - 4}" y="${Y(t) + 4}" text-anchor="end">${Math.round(t / 100000)}k</text>`).join('')}
    <line x1="${padL}" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--text-3)" stroke-dasharray="3 3"/>
    ${series.map((x) => `<polyline fill="none" stroke="${x.color}" stroke-width="${x.strong ? 3 : 1.5}" opacity="${x.strong ? 1 : 0.55}" points="${x.values.map((v, i) => `${X(i)},${Y(v)}`).join(' ')}"/>`).join('')}
    ${series[0].labels.map((l, i) => (i % 2 === 0 ? `<text x="${X(i)}" y="${H - 4}" text-anchor="middle">${l}</text>` : '')).join('')}
  </svg></div>`;
}

export function scenarios(s, ctx) {
  if (!s.scenarioVars) return '<div class="card empty">Aplica la actualización desde Inicio para usar el simulador.</div>';
  const today = ctx.today;
  const res = Object.fromEntries(Object.keys(SCENARIOS).map((k) => [k, simulate(s, k, today)]));
  const r = res[scen];
  const v = r.vars;
  const last = r.months[r.months.length - 1];
  const minLiq = Math.min(...r.months.map((m) => m.liquidity));
  const pre = preliminary(s);
  const pct = (x) => (x == null ? '' : x.toFixed(1));
  return `
  <div class="seg" style="margin-bottom:8px">${Object.keys(SCENARIOS).map((k) => `<button data-scen="${k}" class="${scen === k ? 'on' : ''}">${k}</button>`).join('')}</div>
  <div class="card">
    <div style="font-weight:700;font-size:var(--t-texto)">${SCENARIOS[scen].name}</div><div class="small muted">${esc(scenarioShort(s, scen, v))}</div>
    <div class="mm-sum" style="margin-top:16px"><div class="mm-label">Dinero disponible en ${mlabel(last.month)}</div><div class="mm-num num ${last.liquidity < 0 ? 'neg' : ''}" data-anim="sc-l-${scen}" data-v="${last.liquidity}">${fmt(last.liquidity)}</div></div>
    <div class="grid2" style="gap:16px 8px;margin-top:16px">
      <div class="metric"><div class="label">Punto más bajo</div><div class="value num ${minLiq < 0 ? 'neg' : ''}">${fmt(minLiq)}</div></div>
      <div class="metric"><div class="label">Patrimonio financiero</div><div class="value num ${last.netWorth < 0 ? 'neg' : ''}">${fmt(last.netWorth)}</div><div class="hint">incluye CTS, resta deuda</div></div>
      <div class="metric"><div class="label">Deuda en cuotas</div><div class="value num">${fmt(last.debt)}</div></div>
      <div class="metric"><div class="label">Autonomía sin ingresos</div><div class="value num">${r.autonomy == null ? '—' : pct(r.autonomy) + ' meses'}</div><div class="hint">gastos mínimos + cuotas</div></div>
      <div class="metric"><div class="label">Bajo el colchón</div><div class="value num ${r.belowCushion ? 'warn' : 'pos'}">${r.belowCushion ? mlabel(r.belowCushion) : 'Nunca'}</div></div>
    </div>
    ${r.negativeMonth ? `<div class="notice crit" style="margin:8px 0 0"><span class="dot"></span><div>La liquidez se vuelve negativa en <b>${mlabel(r.negativeMonth)}</b>. Evalúa aplazar un viaje o la titulación, o reducir suscripciones.</div></div>` : ''}
  </div>
  ${r.warnings.map((w) => `<div class="notice warn"><span class="dot"></span><div>${esc(w)}</div></div>`).join('')}
  <div class="notice info"><span class="dot"></span><div>Simulación <b>hipotética</b>: no modifica tus registros. Parte de tu liquidez confirmada de hoy, resta obligaciones y gastos pendientes del mes, y cobra cada sueldo al mes siguiente.</div></div>
  <div class="section-title">Liquidez proyectada · 4 escenarios</div>
  <div class="card">${lineChart(Object.entries(res).map(([k, x]) => ({ color: SC_TONE[k], strong: k === scen, values: x.months.map((m) => m.liquidity), labels: x.months.map((m) => mlabel(m.month).slice(0, 3)) })))}
    <div class="legend">${Object.entries(SCENARIOS).map(([k, x]) => `<span><i style="background:${SC_TONE[k]}"></i>${k}: ${fmt(res[k].months[res[k].months.length - 1].liquidity, 'PEN', { compact: true })}</span>`).join('')}</div></div>
  <div class="section-title">Mes a mes (${scen})</div>
  <div class="card flush" style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:var(--t-apoyo)" class="num">
    <thead><tr style="color:var(--text-3);text-align:right"><th style="text-align:left;padding:8px">Mes</th><th style="padding:8px 4px">Ingresos</th><th style="padding:8px 4px">Gastos</th><th style="padding:8px 4px">Cuotas</th><th style="padding:8px">Liquidez</th></tr></thead>
    <tbody>${r.months.map((m) => `<tr style="border-top:1px solid var(--line);text-align:right"><td style="text-align:left;padding:8px 8px">${mlabel(m.month)}${m.working ? '' : ' <span class="muted">·</span>'}</td><td style="padding:8px 4px" class="inc">${m.income ? fmt(m.income, 'PEN', { compact: true }) : '—'}</td><td style="padding:8px 4px">${fmt(m.ordinary + m.projects, 'PEN', { compact: true })}</td><td style="padding:8px 4px">${m.installments ? fmt(m.installments, 'PEN', { compact: true }) : '—'}</td><td style="padding:8px 8px" class="${m.liquidity < 0 ? 'neg' : ''}"><b>${fmt(m.liquidity, 'PEN', { compact: true })}</b></td></tr>`).join('')}</tbody></table></div>
  <p class="small muted">"·" = mes sin empleo. Gastos incluye viajes y titulación en el mes elegido. Punto de partida: ${r.start.items.map(([l, a]) => `${esc(l)} ${fmt(a)}`).join(' · ')} → ${fmt(r.start.liquidity)}.</p>
  <div class="section-title">Variables</div>
  <form class="card" id="scv">
    ${activeProjects(s).map((p) => { const x = tripVar(v, p); return `<label class="check"><input type="checkbox" name="trip_${esc(p.id)}" ${x.on ? 'checked' : ''}> <span style="flex:1">${esc(p.name)}, pago en</span> <input class="input" name="tripM_${esc(p.id)}" type="month" value="${x.month || ''}" style="width:176px;flex:none;padding:8px"></label>`; }).join('')}
    <label class="check"><input type="checkbox" name="tit" ${v.titulacion.on ? 'checked' : ''}> <span style="flex:1">Titulación y colegiatura, pago en</span> <input class="input" name="titM" type="month" value="${v.titulacion.month || ''}" style="width:176px;flex:none;padding:8px"></label>
    <label class="check"><input type="checkbox" name="useCTS" ${v.useCTS ? 'checked' : ''}> Permitir uso excepcional de la CTS si la liquidez se agota</label>
    <div class="fields2" style="margin-top:8px">
      <label class="field"><span>Gastos personales sin empleo / mes</span><input class="input" name="personal" inputmode="decimal" value="${centsToInput(v.personalMonthly)}" placeholder="Por definir"></label>
      <label class="field"><span>Suscripciones / mes</span><input class="input" name="subs" inputmode="decimal" value="${centsToInput(v.fixedUnemployed.subscriptions)}"></label>
      <label class="field"><span>Sueldo al reincorporarte (A, B)</span><input class="input" name="newSalary" inputmode="decimal" value="${centsToInput(v.newSalary)}"></label>
      <label class="field"><span>D: sueldo objetivo desde</span><input class="input" name="growthStart" type="month" value="${v.growthStart || ''}"></label>
      <label class="field"><span>Gratificación (fecha de cobro)</span><input class="input" name="gratiDate" type="date" value="${v.grati.date || ''}"></label>
      <label class="field"><span>Liquidación (fecha de cobro)</span><input class="input" name="liqDate" type="date" value="${v.liquidation.date || ''}"></label>
      <label class="field"><span>C: liquidación al terminar la renovación</span><input class="input" name="renLiq" inputmode="decimal" value="${centsToInput(v.renewalLiquidation)}" placeholder="Pendiente de cálculo"></label>
      <label class="field"><span>Colchón mínimo</span><input class="input" name="cushion" inputmode="decimal" value="${centsToInput(s.settings.cushion)}"></label>
    </div>
    <button class="btn primary block">Recalcular</button>
  </form>
  <div class="section-title">Resumen preliminar</div>
  <div class="card small">
    <div style="display:grid;grid-template-columns:1fr auto;gap:4px 16px">
      ${[['Ingresos pendientes', pre.income], ['Viajes (tu parte)', -pre.trips], ['Titulación', -pre.titulacion], ['Liquidez restante', pre.liquidity], ['CTS protegida', pre.cts], ['Pasivos en cuotas', -pre.debt]].map(([l, x]) => `<span>${l}</span><span class="num" style="text-align:right">${fmt(x)}</span>`).join('')}
      <span><b>Patrimonio neto</b></span><span class="num" style="text-align:right"><b>${fmt(pre.netWorth)}</b></span></div>
    <p class="muted" style="margin:8px 0 0">No incluye tus saldos bancarios, gastos del mes ni descuentos de la liquidación.</p>
  </div>`;
}

export function bind(root, s, ctx) {
  root.querySelector('#scv')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = formData(e.target);
    store.commit((st) => {
      const v = st.scenarioVars;
      for (const p of activeProjects(st)) v[tripKey(p)] = { on: d['trip_' + p.id], month: d['tripM_' + p.id] || null };
      v.titulacion = { ...v.titulacion, on: d.tit, month: d.titM || null };
      v.useCTS = d.useCTS;
      v.personalMonthly = toCents(d.personal);
      v.fixedUnemployed = { ...v.fixedUnemployed, subscriptions: toCents(d.subs) ?? v.fixedUnemployed.subscriptions };
      v.newSalary = toCents(d.newSalary) ?? v.newSalary;
      v.growthStart = d.growthStart || v.growthStart;
      v.grati = { ...v.grati, date: d.gratiDate || null };
      v.liquidation = { ...v.liquidation, date: d.liqDate || null };
      v.renewalLiquidation = toCents(d.renLiq);
      const c = toCents(d.cushion); if (c != null) st.settings.cushion = c;
    });
    toast('Escenarios recalculados');
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.scen) { scen = b.dataset.scen; ctx.render(); }
    else if (b.dataset.pjToggle) {
      store.commit((st) => { const pt = st.projects.find((p) => p.id === b.dataset.pjToggle).participants[Number(b.dataset.i)]; pt.included = pt.included === false; });
    } else if (b.dataset.pjEdit) projectSheet(s, s.projects.find((p) => p.id === b.dataset.pjEdit));
    else if (b.dataset.pjSpend) ctx.quickAdd({ type: 'expense', projectId: b.dataset.pjSpend, category: 'pasajes_aereos' });
    else if (b.dataset.fin) financingSheet(s, b.dataset.fin);
  });
}
