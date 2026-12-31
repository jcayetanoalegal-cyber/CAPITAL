// Planificación: presupuesto según calendario, calendario básico, obligaciones y fondos.
import * as store from '../store.js';
import { budgetReport, RULE_LABELS, tripOccurrences } from '../budget.js';
import { cityOn, eventsIn, EVENT_TYPES, eventLabel, overlaps, cityDays, toICS } from '../calendar.js';
import { obligationStatus, fundBalance, unassigned, position, obligationsPending } from '../ledger.js';
import { fmt, toCents, centsToInput, rateToString } from '../money.js';
import { fmtDate, monthStart, monthEnd, addMonths, daysInRange, weekday, diffDays, DOW_NAMES, today as todayISO } from '../dates.js';
import { cities } from '../seed.js';
import { esc, bar, openSheet, closeSheet, toast, formData, confirmSheet, download, $ } from '../ui.js';
import { alerts } from './home.js';
import { alertRow, dueLabel } from './rows.js';
import { catAvatar, entityAvatar, glyph } from '../icons.js';
import * as p27 from './plan2027.js';

const SUBS = [['presupuesto', 'Presupuesto'], ['calendario', 'Calendario'], ['obligaciones', 'Obligaciones'], ['fondos', 'Fondos'], ['viajes', 'Viajes'], ['escenarios', 'Escenarios']];
let month = null;
const catName = (s, id) => s.categories.find((c) => c.id === id)?.name || id;
const SUB_ICON = { presupuesto: 'budget', calendario: 'calendar', obligaciones: 'bill', fondos: 'fund', viajes: 'trip', escenarios: 'scenario' };

export function render(s, ctx) {
  month ||= monthStart(ctx.today);
  const sub = ctx.sub.planificacion || 'presupuesto';
  const body = { presupuesto: budget, calendario: calendar, obligaciones, fondos: funds, viajes: p27.trips, escenarios: p27.scenarios }[sub](s, ctx);
  return `
  <div class="topbar"><h1>Planificación</h1></div>
  <div class="mods" role="group" aria-label="Módulos">${SUBS.map(([k, l]) => `<button data-sub="${k}" aria-pressed="${sub === k}" class="${sub === k ? 'on' : ''}">${glyph(SUB_ICON[k])}<span>${l}</span></button>`).join('')}</div>
  ${sub === 'presupuesto' || sub === 'calendario' ? monthNav() : ''}
  ${body}`;
}

function monthNav() {
  return `<div class="monthbar"><button data-month="-1" aria-label="Mes anterior">‹</button><b>${fmtDate(month, 'month')}</b><button data-month="1" aria-label="Mes siguiente">›</button></div>`;
}

// ---------------- Presupuesto ----------------
function budget(s, ctx) {
  const from = month, to = monthEnd(month);
  const asOf = ctx.today < from ? from : ctx.today > to ? to : ctx.today;
  const r = budgetReport(s, from, to, asOf);
  const days = cityDays(s, from, to);
  const cusco = tripOccurrences(s, 'cusco', from, to).length;
  const lima = tripOccurrences(s, 'lima', from, to).length;
  return `
  <section class="lead compact">
    <div class="lead-label">${r.remaining < 0 ? 'Te pasaste del presupuesto' : 'Te queda para el mes'}</div>
    <div class="lead-num num ${r.remaining < 0 ? 'over' : ''}">${fmt(Math.abs(r.remaining))}</div>
    ${bar(r.spent, r.total)}
    <div class="lead-note">Gastaste ${fmt(r.spent)} de ${fmt(r.total)}</div>
  </section>
  <p class="small muted under">Según tu calendario: ${Object.entries(days).map(([c, n]) => `${esc(c)} ${n} días`).join(' · ')} · ${cusco} visita(s) a ${esc(s.settings.visitCity)} · ${lima} viaje(s) a ${esc(s.settings.homeCity)}${s.settings.cycleStart ? '' : ' · <span class="warn">ciclo de trabajo sin configurar</span>'}</p>
  <div class="section-title">Por categoría <button class="link" data-add-item>+ Partida</button></div>
  <div class="list">
  ${r.categories.filter((c) => c.budget || c.spent).map((c) => `
    <button class="row" data-cat="${c.category}" style="flex-wrap:wrap">
      ${catAvatar(s.categories.find((x) => x.id === c.category) || { id: c.category, name: c.category })}
      <div class="main"><div class="title">${esc(catName(s, c.category))}</div>
        <div class="meta">Gastaste ${fmt(c.spent)} de ${fmt(c.budget)}</div>${c.budgetToDate && asOf < to && c.toDateBalance < 0 && c.remaining >= 0 ? `<div class="meta warn">Vas ${fmt(-c.toDateBalance)} por encima del ritmo</div>` : ''}
        ${bar(c.spent, c.budget)}</div>
      <div class="end"><div class="amount ${c.remaining < 0 ? 'neg' : ''}">${fmt(Math.abs(c.remaining))}</div><div class="meta">${c.remaining < 0 ? 'de más' : 'quedan'}</div></div>
    </button>`).join('')}
  </div>
  <details class="explain"><summary>¿Cómo se calcula?</summary><p>Los excesos de un día se compensan con los excedentes de otros días dentro de la misma categoría del mes. Las reservas a fondos no se cuentan como gasto. El excedente presupuestario no es ahorro: el ahorro efectivo es ingresos − gastos registrados.</p></details>`;
}

function itemSheet(s, ctx, item) {
  const it = item || { id: '', name: '', category: 'otros_gastos', amount: 0, rule: 'monthly', city: null };
  const cats = s.categories.filter((c) => c.kind === 'expense');
  openSheet(item ? 'Editar partida' : 'Nueva partida', `
    <form id="bi">
      <label class="field"><span>Nombre</span><input class="input" name="name" value="${esc(it.name)}" required></label>
      <div class="fields2">
        <label class="field"><span>Importe PEN</span><input class="input" name="amount" inputmode="decimal" value="${centsToInput(it.amount)}"></label>
        <label class="field"><span>Categoría</span><select class="input" name="category">${cats.map((c) => `<option value="${c.id}" ${c.id === it.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      </div>
      <label class="field"><span>Regla</span><select class="input" name="rule">${Object.entries(RULE_LABELS).map(([k, v]) => `<option value="${k}" ${k === it.rule ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="fields2">
        <label class="field"><span>Solo en ciudad</span><select class="input" name="city"><option value="">Cualquiera</option>${cities(s).map((c) => `<option ${it.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="field"><span>Cada N días / evento</span><input class="input" name="everyN" inputmode="numeric" value="${it.everyN || ''}" placeholder="21"></label>
      </div>
      <div class="field"><span>Días de la semana (regla diaria)</span><div class="chips wrap">${DOW_NAMES.map((d, i) => `<label class="chip"><input type="checkbox" name="dow${i}" ${(it.dows || []).includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div></div>
      <div class="fields2">
        <label class="field"><span>Tipo de viaje (por viaje)</span><select class="input" name="eventType"><option value="">—</option><option value="cusco" ${it.eventType === 'cusco' ? 'selected' : ''}>${esc(s.settings.visitCity)}</option><option value="lima" ${it.eventType === 'lima' ? 'selected' : ''}>${esc(s.settings.homeCity)} / descanso</option></select></label>
        <label class="field"><span>Día de cobro (mensual)</span><input class="input" name="chargeDay" inputmode="numeric" value="${it.chargeDay || ''}" placeholder="—"></label>
      </div>
      <div class="fields2">
        <label class="field"><span>Previsión en moneda original</span><select class="input" name="fcur"><option value="">Solo PEN</option><option value="USD" ${it.forecast?.currency === 'USD' ? 'selected' : ''}>USD</option></select></label>
        <label class="field"><span>Importe previsto</span><input class="input" name="famount" inputmode="decimal" value="${it.forecast ? centsToInput(it.forecast.amount) : ''}"></label>
      </div>
      ${it.maxReference ? `<p class="small muted">Referencia máxima: ${fmt(it.maxReference)} (no se suma al presupuesto ordinario).</p>` : ''}
      <p class="small muted">Tipo de cambio presupuestario actual: ${rateToString(s.settings.fx.budget)}. El importe PEN es la reserva presupuestaria; el cobro real se registra como gasto con su propio tipo de cambio.</p>
      <div class="err" hidden></div>
      <button class="btn primary block">Guardar</button>
      ${item ? '<button type="button" class="btn danger block" data-del style="margin-top:8px">Eliminar partida</button>' : ''}
    </form>`, {
    onMount(el) {
      const form = $('#bi', el);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(form);
        const amount = toCents(d.amount);
        if (!d.name.trim() || amount == null || amount < 0) { const er = $('.err', form); er.hidden = false; er.textContent = 'Indica nombre e importe válido.'; return; }
        const next = { ...it, id: it.id || store.uid('bi'), name: d.name.trim(), category: d.category, amount, rule: d.rule, city: d.city || null,
          everyN: Number(d.everyN) || undefined, dows: DOW_NAMES.map((_, i) => (d['dow' + i] ? i : null)).filter((x) => x != null),
          eventType: d.eventType || undefined, chargeDay: Number(d.chargeDay) || undefined,
          forecast: d.fcur ? { currency: d.fcur, amount: toCents(d.famount) || 0 } : undefined };
        if (next.rule === 'daily' && !next.dows.length) next.dows = [0, 1, 2, 3, 4, 5, 6];
        store.commit((st) => { const i = st.budgetItems.findIndex((b) => b.id === next.id); if (i >= 0) st.budgetItems[i] = next; else st.budgetItems.push(next); });
        closeSheet(); toast('Partida guardada');
      });
      form.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (await confirmSheet('Eliminar partida', `¿Eliminar "${esc(it.name)}" del presupuesto?`, 'Eliminar', true)) store.commit((st) => { st.budgetItems = st.budgetItems.filter((b) => b.id !== it.id); });
      });
    },
  });
}

function catSheet(s, ctx, catId) {
  const r = budgetReport(s, month, monthEnd(month));
  const c = r.categories.find((x) => x.category === catId) || { items: [] };
  openSheet(catName(s, catId), `
    <div class="list">${c.items.length ? c.items.map((i) => `<button class="row" data-item="${i.id}"><div class="main"><div class="title">${esc(i.name)}</div><div class="meta">${fmt(i.amount)} · ${RULE_LABELS[i.rule]}${i.city ? ' · ' + esc(i.city) : ''}${i.forecast ? ` · previsión ${fmt(i.forecast.amount, i.forecast.currency)}` : ''}</div></div><div class="end amount">${fmt(i.budget)}</div></button>`).join('') : '<div class="empty">Sin partidas: gasto no presupuestado.</div>'}</div>
    <p class="small muted">Importe a la derecha = presupuesto de ${fmtDate(month, 'month')} según los días efectivos del calendario.</p>
    <button class="btn block" data-new-item>+ Añadir partida</button>`, {
    onMount(el) {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-item]');
        if (b) itemSheet(s, ctx, s.budgetItems.find((x) => x.id === b.dataset.item));
        if (e.target.closest('[data-new-item]')) itemSheet(s, ctx, null);
      });
    },
  });
}

// ---------------- Calendario ----------------
function calendar(s, ctx) {
  const from = month, to = monthEnd(month);
  const evs = eventsIn(s, from, to);
  const byDay = {};
  for (const e of evs) for (const d of daysInRange(e.date < from ? from : e.date, (e.endDate || e.date) > to ? to : (e.endDate || e.date))) (byDay[d] ||= []).push(e);
  const lead = (weekday(from) + 6) % 7; // semana empieza lunes
  const warns = overlaps(s, from, to);
  const days = daysInRange(from, to);
  return `
  ${s.settings.cycleStart ? '' : `<div class="notice info"><span class="dot"></span><div>Configura el <b>primer día de un periodo de trabajo</b> de tu régimen para proyectar descansos. Mientras tanto se asume ${esc(s.settings.workCity)}. <button class="link" data-cycle>Configurar</button></div></div>`}
  ${warns.map((w) => `<div class="notice warn"><span class="dot"></span><div>${esc(w)}</div></div>`).join('')}
  <div class="card">
    <div class="cal">${['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => `<div class="dow">${d}</div>`).join('')}
      ${Array.from({ length: lead }, () => '<div class="d out"></div>').join('')}
      ${days.map((d) => { const c = cityOn(s, d); const e = byDay[d] || []; return `<button class="d ${c.city === s.settings.homeCity ? 'home' : c.city === s.settings.visitCity ? 'visit' : ''} ${c.source === 'assumed' ? 'assumed' : ''} ${d === ctx.today ? 'today' : ''}" data-day="${d}" aria-label="${fmtDate(d, 'day')}, ${esc(c.city)}${e.length ? ', ' + e.length + ' evento(s)' : ''}">${Number(d.slice(8))}<span class="dots">${e.slice(0, 3).map((x) => `<i class="k-${esc(x.type)}" style="background:${dotColor(x.type)}"></i>`).join('')}</span></button>`; }).join('')}
    </div>
    <div class="legend"><span><i style="background:var(--surface-2)"></i>${esc(s.settings.workCity)}</span><span><i style="background:var(--cal-home)"></i>${esc(s.settings.homeCity)}</span><span><i style="background:var(--cal-visit)"></i>${esc(s.settings.visitCity)}</span><span><i class="k-due" style="background:var(--exp-fill)"></i>Vencimiento</span><span><i class="k-payday" style="background:var(--pos)"></i>Abono</span></div>
  </div>
  <div class="section-title">Eventos del mes <span><button class="link" data-ics>Exportar</button> <button class="link" data-new-ev>+ Evento</button></span></div>
  <div class="list">${evs.length ? evs.map((e) => `<button class="row" ${e.stored ? `data-ev="${e.id}"` : `data-day="${e.date}"`}><span class="datebox" style="--c:${dotColor(e.type)}" aria-hidden="true"><b>${Number(e.date.slice(8))}</b><small>${DOW_NAMES[weekday(e.date)].slice(0, 3).toLowerCase()}</small></span><div class="main"><div class="title">${esc(e.title || eventLabel(e.type, s.settings))}</div><div class="meta">${fmtDate(e.date, 'day')}${e.endDate && e.endDate !== e.date ? ' → ' + fmtDate(e.endDate, 'day') : ''} · ${esc(eventLabel(e.type, s.settings))}${e.generated ? ' · automático' : ''}${(e.type === 'rest' || e.type === 'lima') ? (s.flights[e.date] || e.flightsBought ? ' · pasajes comprados' : ' · pasajes pendientes') : ''}</div></div>${e.amount ? `<div class="end amount">${fmt(e.amount, e.currency || 'PEN')}</div>` : ''}</button>`).join('') : '<div class="empty">Sin eventos este mes.</div>'}</div>
  <div class="section-title">Evaluador de pasajes a ${esc(s.settings.homeCity)}</div>
  <div class="card"><div class="fields2"><input class="input" data-fprice inputmode="decimal" placeholder="Precio ida y vuelta S/"><div data-fout class="small" style="align-self:center">Umbrales editables en Más › Parámetros.</div></div></div>
  <details class="explain"><summary>Llevar los eventos al Calendario de Apple</summary><p>El archivo .ics se importa en Calendario de Apple con recordatorio 2 días antes de abonos, vencimientos y suscripciones. Las alertas dentro de CAPITAL solo se ven al abrir la app.</p></details>`;
}
function dotColor(t) {
  return { due: 'var(--exp-fill)', payday: 'var(--pos)', cusco: 'var(--save-fill)', lima: 'var(--jade)', rest: 'var(--jade)', haircut: 'var(--trip-fill)', subscription: 'var(--trip-fill)', usd: 'var(--due-fill)', fund: 'var(--save-fill)', extra: 'var(--warn-fill)' }[t] || 'var(--text-3)';
}

function daySheet(s, ctx, day) {
  const c = cityOn(s, day);
  const evs = eventsIn(s, day, day);
  const rest = evs.find((e) => e.type === 'rest' || e.type === 'lima');
  openSheet(fmtDate(day, 'long'), `
    <div class="card"><div class="small muted">Ubicación del día</div><div style="font-weight:600;font-size:var(--t-seccion)">${esc(c.city)} <span class="badge ${c.source === 'assumed' ? 'pend' : 'est'}">${{ manual: 'Excepción manual', trip: 'Por viaje', cycle: c.phase === 'work' ? `Trabajo ${s.settings.regime.work}x${s.settings.regime.rest}` : `Descanso ${s.settings.regime.work}x${s.settings.regime.rest}`, assumed: 'Supuesto' }[c.source]}</span></div>
      <label class="field" style="margin-top:8px"><span>Excepción manual</span><select class="input" data-override><option value="">Sin excepción (automático)</option>${cities(s).map((x) => `<option ${s.dayOverrides[day] === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
    </div>
    ${rest ? `<label class="check"><input type="checkbox" data-flight="${rest.date}" ${s.flights[rest.date] || rest.flightsBought ? 'checked' : ''}> Pasajes aéreos de este viaje comprados</label>` : ''}
    <div class="list">${evs.length ? evs.map((e) => `<button class="row" ${e.stored ? `data-ev="${e.id}"` : ''}><div class="main"><div class="title">${esc(e.title || eventLabel(e.type, s.settings))}</div><div class="meta">${esc(eventLabel(e.type, s.settings))}${e.generated ? ' · automático' : ''}</div></div>${e.amount ? `<div class="end amount">${fmt(e.amount, e.currency || 'PEN')}</div>` : ''}</button>`).join('') : '<div class="empty">Sin eventos.</div>'}</div>
    <button class="btn block" data-new-ev>+ Evento este día</button>`, {
    onMount(el) {
      el.querySelector('[data-override]').addEventListener('change', (e) => {
        store.commit((st) => { if (e.target.value) st.dayOverrides[day] = e.target.value; else delete st.dayOverrides[day]; });
        toast('Ubicación actualizada'); closeSheet();
      });
      el.querySelector('[data-flight]')?.addEventListener('change', (e) => {
        store.commit((st) => { if (e.target.checked) st.flights[e.target.dataset.flight] = { bought: true }; else delete st.flights[e.target.dataset.flight]; });
      });
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ev]');
        if (b) eventSheet(s, ctx, s.events.find((x) => x.id === b.dataset.ev));
        if (e.target.closest('[data-new-ev]')) eventSheet(s, ctx, null, day);
      });
    },
  });
}

function eventSheet(s, ctx, ev, date) {
  const e = ev || { type: 'cusco', title: '', date: date || ctx.today, endDate: '', amount: null, currency: 'PEN', note: '' };
  openSheet(ev ? 'Editar evento' : 'Nuevo evento', `
    <form id="evf">
      <label class="field"><span>Tipo</span><select class="input" name="type">${Object.entries(EVENT_TYPES).filter(([k]) => !['payday', 'rest'].includes(k)).map(([k]) => `<option value="${k}" ${e.type === k ? 'selected' : ''}>${esc(eventLabel(k, s.settings))}</option>`).join('')}</select></label>
      <label class="field"><span>Título</span><input class="input" name="title" value="${esc(e.title)}" placeholder="Opcional"></label>
      <div class="fields2">
        <label class="field"><span>Desde</span><input class="input" type="date" name="date" value="${e.date}" required></label>
        <label class="field"><span>Hasta (opcional)</span><input class="input" type="date" name="endDate" value="${e.endDate || ''}"></label>
      </div>
      <div class="fields2">
        <label class="field"><span>Importe previsto</span><input class="input" name="amount" inputmode="decimal" value="${e.amount != null ? centsToInput(e.amount) : ''}"></label>
        <label class="field"><span>Moneda</span><select class="input" name="currency"><option ${e.currency === 'PEN' ? 'selected' : ''}>PEN</option><option ${e.currency === 'USD' ? 'selected' : ''}>USD</option></select></label>
      </div>
      <label class="check"><input type="checkbox" name="flightsBought" ${e.flightsBought ? 'checked' : ''}> Pasajes comprados (viajes a ${esc(s.settings.homeCity)})</label>
      <label class="field"><span>Nota</span><input class="input" name="note" value="${esc(e.note || '')}"></label>
      <p class="small muted">Las visitas a ${esc(s.settings.visitCity)} y los viajes a ${esc(s.settings.homeCity)} cambian la ubicación de esos días: se descuentan los gastos diarios de ${esc(s.settings.workCity)} y se suma el presupuesto por viaje. Los gastos fijos se mantienen.</p>
      <div class="err" hidden></div>
      <button class="btn primary block">Guardar</button>
      ${ev ? '<button type="button" class="btn danger block" data-del style="margin-top:8px">Eliminar evento</button>' : ''}
    </form>`, {
    onMount(el) {
      const form = $('#evf', el);
      form.addEventListener('submit', (x) => {
        x.preventDefault();
        const d = formData(form);
        if (!d.date || (d.endDate && d.endDate < d.date)) { const er = $('.err', form); er.hidden = false; er.textContent = 'Revisa las fechas.'; return; }
        const next = { ...e, id: e.id || store.uid('ev'), type: d.type, title: d.title.trim(), date: d.date, endDate: d.endDate || undefined, amount: toCents(d.amount), currency: d.currency, note: d.note, flightsBought: d.flightsBought };
        store.commit((st) => { const i = st.events.findIndex((z) => z.id === next.id); if (i >= 0) st.events[i] = next; else st.events.push(next); });
        closeSheet(); toast('Evento guardado');
        const w = overlaps(store.get(), next.date, next.endDate || next.date);
        if (w.length) setTimeout(() => toast('Atención: ' + w[0]), 2400);
      });
      form.querySelector('[data-del]')?.addEventListener('click', () => { store.commit((st) => { st.events = st.events.filter((z) => z.id !== e.id); }); closeSheet(); toast('Evento eliminado'); });
    },
  });
}

export function cycleSheet(s) {
  openSheet('Régimen laboral', `
    <form id="cy">
      <label class="field"><span>Primer día de un periodo de trabajo</span><input class="input" type="date" name="cycleStart" value="${s.settings.cycleStart || ''}"></label>
      <div class="fields2">
        <label class="field"><span>Días de trabajo</span><input class="input" name="work" inputmode="numeric" value="${s.settings.regime.work}"></label>
        <label class="field"><span>Días de descanso</span><input class="input" name="rest" inputmode="numeric" value="${s.settings.regime.rest}"></label>
      </div>
      <p class="small muted">Los días de trabajo se ubican en ${esc(s.settings.workCity)} y los de descanso en ${esc(s.settings.homeCity)}. Puedes marcar excepciones día por día en el calendario.</p>
      <button class="btn primary block">Guardar</button>
    </form>`, {
    onMount(el) {
      $('#cy', el).addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const work = Number(d.work), rest = Number(d.rest);
        if (!(work > 0 && rest > 0)) return toast('Revisa los días del régimen');
        store.commit((st) => { st.settings.cycleStart = d.cycleStart || null; st.settings.regime = { work, rest }; });
        closeSheet(); toast('Régimen actualizado');
      });
    },
  });
}

// ---------------- Obligaciones ----------------
function obligaciones(s, ctx) {
  const list = s.obligations.filter((o) => !o.archived);
  // Los vencimientos ya se ven en la lista: aquí solo van los demás avisos.
  const al = alerts(s, ctx.today).filter((a) => a.level !== 'info' && !a.due);
  const open = obligationsPending(s);
  const usd = open.reduce((a, o) => a + o.pending.USD, 0);
  const next = open.map((o) => o.dueDate).filter(Boolean).sort()[0];
  return `
  <section class="lead compact">
    <div class="lead-label">Por pagar</div>
    <div class="lead-num num">${fmt(open.reduce((a, o) => a + o.pending.PEN, 0))}</div>
    ${usd ? `<div class="lead-num second num">+ ${fmt(usd, 'USD')}</div>` : ''}
    <div class="lead-note">${open.length ? `${open.length} pago(s)${next ? ` · el próximo: ${dueLabel(next, ctx.today).text.toLowerCase()}` : ''}` : 'No tienes pagos pendientes'}</div>
  </section>
  <div class="section-title">Pagos <button class="link" data-new-ob>+ Obligación</button></div>
  <div class="list">${list.map((o) => { const st = obligationStatus(s, o); const acc = s.accounts.find((a) => a.id === o.accountId); return `
    <button class="row" data-ob="${o.id}">
      ${entityAvatar(acc || { name: o.title, type: 'credit' })}<div class="main"><div class="title">${esc(o.title)}</div><div class="meta">${st.done ? esc(acc?.name || '') : (() => { const d = dueLabel(o.dueDate, ctx.today); return `<span class="${d.level === 'crit' ? 'neg strong' : d.level === 'warn' ? 'warn' : ''}">${d.text}</span>`; })()}${o.minimum?.PEN != null ? ' · mínimo ' + fmt(o.minimum.PEN) : ''}</div></div>
      <div class="end">${st.done ? '<span class="badge ok">Pagada</span>' : `<div class="amount due">${fmt(st.pending.PEN)}</div>${st.pending.USD ? `<div class="amount due">${fmt(st.pending.USD, 'USD')}</div>` : ''}`}</div>
    </button>`; }).join('') || '<div class="empty">Sin obligaciones.</div>'}</div>
  ${al.length ? `<div class="section-title">Otros avisos</div><div class="list">${al.map(alertRow).join('')}</div>` : ''}
  ${p27.financingBlock(s)}
  <details class="explain"><summary>¿Qué cuenta como obligación?</summary><p>Las obligaciones iniciales son saldos de apertura de las tarjetas: no generan gastos. Al pagarlas se registra una transferencia que reduce tu efectivo y tu deuda, sin volver a contar el gasto. No representan necesariamente toda la deuda: registra cuotas futuras y consumos no facturados en cada tarjeta (Patrimonio).</p></details>`;
}

function obligationSheet(s, ctx, ob) {
  const o = ob || { id: '', accountId: s.accounts.find((a) => a.type === 'credit')?.id, title: '', dueDate: '', amount: { PEN: 0, USD: 0 }, minimum: { PEN: null, USD: null }, kind: 'card', note: '' };
  const st = ob ? obligationStatus(s, ob) : null;
  const liab = s.accounts.filter((a) => a.type === 'credit' || a.type === 'loan');
  openSheet(ob ? o.title : 'Nueva obligación', `
    ${st ? `<div class="card"><div class="fields2"><div class="metric"><div class="label">Pagado</div><div class="value num pos">${fmt(st.paid.PEN)}${st.paid.USD ? '<br>' + fmt(st.paid.USD, 'USD') : ''}</div></div><div class="metric"><div class="label">Pendiente</div><div class="value num due">${fmt(st.pending.PEN)}${st.pending.USD ? '<br>' + fmt(st.pending.USD, 'USD') : ''}</div></div></div>
      ${st.done ? '' : `<div class="btnrow" style="margin-top:16px">${st.pending.PEN ? '<button type="button" class="btn primary" data-pay="PEN">Pagar en soles</button>' : ''}${st.pending.USD ? '<button type="button" class="btn primary" data-pay="USD">Pagar en dólares</button>' : ''}</div>`}</div>` : ''}
    <form id="obf">
      <label class="field"><span>Título</span><input class="input" name="title" value="${esc(o.title)}" required></label>
      <label class="field"><span>Tarjeta / préstamo</span><select class="input" name="accountId">${liab.map((a) => `<option value="${a.id}" ${a.id === o.accountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Fecha de vencimiento</span><input class="input" type="date" name="dueDate" value="${o.dueDate || ''}"></label>
      <div class="fields2">
        <label class="field"><span>Pago exigible PEN</span><input class="input" name="aPEN" inputmode="decimal" value="${centsToInput(o.amount.PEN)}"></label>
        <label class="field"><span>Pago exigible USD</span><input class="input" name="aUSD" inputmode="decimal" value="${centsToInput(o.amount.USD)}"></label>
        <label class="field"><span>Pago mínimo PEN</span><input class="input" name="mPEN" inputmode="decimal" value="${centsToInput(o.minimum?.PEN)}" placeholder="Pendiente"></label>
        <label class="field"><span>Pago mínimo USD</span><input class="input" name="mUSD" inputmode="decimal" value="${centsToInput(o.minimum?.USD)}" placeholder="Pendiente"></label>
      </div>
      <label class="field"><span>Nota</span><input class="input" name="note" value="${esc(o.note || '')}"></label>
      <p class="small muted">Una obligación nueva no crea deuda por sí misma: la deuda está en la tarjeta (compras o saldo de apertura). La obligación indica cuánto y cuándo pagar.</p>
      <button class="btn primary block">Guardar</button>
      ${ob ? '<button type="button" class="btn danger block" data-arch style="margin-top:8px">Archivar</button>' : ''}
    </form>`, {
    onMount(el) {
      el.addEventListener('click', (e) => {
        const p = e.target.closest('[data-pay]');
        if (!p) return;
        const cur = p.dataset.pay;
        const fromAcc = s.accounts.find((a) => a.institution === s.accounts.find((x) => x.id === o.accountId)?.institution && a.type === 'bank' && a.currency === cur) || s.accounts.find((a) => a.type === 'bank' && a.currency === cur);
        closeSheet(true);
        ctx.quickAdd({ type: 'transfer', currency: cur, accountId: fromAcc?.id, toAccountId: o.accountId, obligationId: o.id, amount: centsToInput(st.pending[cur]) });
      });
      $('#obf', el).addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const next = { ...o, id: o.id || store.uid('ob'), title: d.title.trim() || 'Obligación', accountId: d.accountId, dueDate: d.dueDate || null, amount: { PEN: toCents(d.aPEN) || 0, USD: toCents(d.aUSD) || 0 }, minimum: { PEN: toCents(d.mPEN), USD: toCents(d.mUSD) }, note: d.note };
        store.commit((stt) => { const i = stt.obligations.findIndex((z) => z.id === next.id); if (i >= 0) stt.obligations[i] = next; else stt.obligations.push(next); });
        closeSheet(); toast('Obligación guardada');
      });
      el.querySelector('[data-arch]')?.addEventListener('click', () => { store.commit((stt) => { stt.obligations.find((z) => z.id === o.id).archived = true; }); closeSheet(); });
    },
  });
}

// ---------------- Fondos ----------------
function funds(s, ctx) {
  const free = unassigned(s);
  const p = position(s);
  return `
  <section class="lead compact">
    <div class="lead-label">Tienes reservado</div>
    <div class="lead-num num">${fmt(p.reserved)}</div>
    <div class="lead-note">${fmt(free)} sin asignar</div>
  </section>
  <details class="explain"><summary>¿Qué es un fondo?</summary><p>Los fondos son asignaciones internas de tu liquidez, no dinero adicional. No puedes reservar más de lo que tienes confirmado${p.complete ? '' : ' (<span class="warn">faltan saldos por registrar</span>)'}.</p></details>
  <div class="section-title">Fondos <button class="link" data-new-fund>+ Fondo</button></div>
  <div class="list">${s.funds.filter((f) => !f.archived).map((f) => { const b = fundBalance(s, f.id); const proj = projection(f, b, ctx.today); return `
    <button class="row" data-fund="${f.id}" style="flex-wrap:wrap">
      <div class="main"><div class="title">${esc(f.name)}</div>
        <div class="meta">${f.target ? `Meta ${fmt(f.target)}${f.targetDate ? ' · ' + fmtDate(f.targetDate) : ''}` : 'Sin meta'}${f.monthly ? ` · aporte programado ${fmt(f.monthly)}/mes` : ''}</div>
        ${f.target ? `<div class="goal" style="padding:0">${bar(b, f.target)}</div>` : ''}${proj ? `<div class="small muted" style="margin-top:4px">${proj}</div>` : ''}</div>
      <div class="end"><div class="amount">${fmt(b)}</div></div>
    </button>`; }).join('')}</div>
  <p class="small muted">En la Etapa I no se imponen aportes automáticos: los aportes programados son una guía y se ejecutan con "Reservar" cuando hay liquidez real.</p>`;
}

function projection(f, bal, today) {
  if (!f.target) return '';
  if (bal >= f.target) return '<span class="pos">Meta alcanzada</span>';
  if (!f.monthly) return 'Define un aporte programado para proyectar el cumplimiento.';
  const months = Math.ceil((f.target - bal) / f.monthly);
  const eta = addMonths(today, months);
  const late = f.targetDate && eta > f.targetDate;
  return `Proyección: ${fmtDate(eta, 'month')}${late ? ' <span class="warn">(después de la fecha objetivo)</span>' : ''}`;
}

function fundSheet(s, ctx, fund) {
  const f = fund || { id: '', name: '', kind: 'otro', target: null, targetDate: '', monthly: null, note: '' };
  const bal = fund ? fundBalance(s, f.id) : 0;
  const hist = s.fundMoves.filter((m) => m.fundId === f.id).sort((a, b) => b.date.localeCompare(a.date));
  const others = s.funds.filter((x) => x.id !== f.id && !x.archived);
  const KIND = { assign: 'Reserva', release: 'Liberación', use: 'Uso', 'reassign-in': 'Reasignación recibida', 'reassign-out': 'Reasignación enviada' };
  openSheet(fund ? f.name : 'Nuevo fondo', `
    ${fund ? `
    <div class="card"><div class="small muted">Saldo reservado</div><div class="num" style="font-size:var(--t-titulo);font-weight:700">${fmt(bal)}</div>
      <label class="field" style="margin-top:8px"><span>Importe PEN</span><input class="input" data-amt inputmode="decimal" placeholder="0.00"></label>
      <div class="btnrow"><button class="btn primary" data-op="assign">Reservar</button><button class="btn" data-op="release">Liberar</button></div>
      <div class="fields2" style="margin-top:8px"><select class="input" data-to>${others.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select><button class="btn" data-op="reassign">Reasignar</button></div>
      <div class="err" hidden></div>
      <p class="small muted">Para utilizar el fondo, registra el gasto y elige este fondo en "Usar dinero reservado".</p>
    </div>` : ''}
    <form id="fdf">
      <label class="field"><span>Nombre</span><input class="input" name="name" value="${esc(f.name)}" required></label>
      <div class="fields2">
        <label class="field"><span>Meta PEN</span><input class="input" name="target" inputmode="decimal" value="${centsToInput(f.target)}" placeholder="Sin meta"></label>
        <label class="field"><span>Fecha objetivo</span><input class="input" type="date" name="targetDate" value="${f.targetDate || ''}"></label>
      </div>
      <label class="field"><span>Aporte programado mensual PEN</span><input class="input" name="monthly" inputmode="decimal" value="${centsToInput(f.monthly)}" placeholder="Opcional"></label>
      <button class="btn block">${fund ? 'Guardar cambios' : 'Crear fondo'}</button>
      ${fund ? `<button type="button" class="btn danger block" data-arch style="margin-top:8px" ${bal ? 'disabled title="Libera el saldo antes de archivar"' : ''}>Archivar fondo</button>` : ''}
    </form>
    ${fund ? `<div class="section-title">Historial</div><div class="list">${hist.map((m) => `<div class="row"><div class="main"><div class="title">${KIND[m.kind] || m.kind}</div><div class="meta">${fmtDate(m.date)}${m.note ? ' · ' + esc(m.note) : ''}</div></div><div class="end amount ${m.amount < 0 ? '' : 'save'}">${m.amount > 0 ? '+' : ''}${fmt(m.amount)}</div></div>`).join('') || '<div class="empty">Sin movimientos.</div>'}</div>` : ''}`, {
    onMount(el) {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-op]');
        if (!b) return;
        const amt = toCents($('[data-amt]', el).value);
        const op = b.dataset.op;
        const r = op === 'reassign' ? store.fundReassign(f.id, $('[data-to]', el).value, amt, todayISO()) : store.fundMove(f.id, op, amt, todayISO());
        if (!r.ok) { const er = $('.err', el); er.hidden = false; er.textContent = r.errors.join(' '); return; }
        closeSheet(); toast('Fondo actualizado');
      });
      $('#fdf', el).addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const next = { ...f, id: f.id || store.uid('fd'), name: d.name.trim() || 'Fondo', target: toCents(d.target), targetDate: d.targetDate || null, monthly: toCents(d.monthly) };
        store.commit((st) => { const i = st.funds.findIndex((z) => z.id === next.id); if (i >= 0) st.funds[i] = next; else st.funds.push(next); });
        closeSheet(); toast('Fondo guardado');
      });
      el.querySelector('[data-arch]')?.addEventListener('click', () => { store.commit((st) => { st.funds.find((z) => z.id === f.id).archived = true; }); closeSheet(); });
    },
  });
}

export function evaluateFlight(s, price) {
  const [t1, t2, t3] = s.settings.flightThresholds;
  const budget = s.budgetItems.find((b) => b.id === 'lm-pasajes')?.amount ?? t1;
  const label = price <= t1 ? ['Dentro del presupuesto', 'pos'] : price <= t2 ? ['Aceptable con sobrecosto', 'warn'] : price <= t3 ? ['Costoso', 'neg'] : ['Sobrecosto elevado', 'neg'];
  const diff = price - budget;
  return `<b class="${label[1]}">${label[0]}</b><br>${diff > 0 ? `${fmt(diff)} sobre el presupuesto: reduce tu ahorro en ese importe` : `${fmt(-diff)} por debajo del presupuesto`}. No es una predicción del mercado.`;
}

export function bind(root, s, ctx) {
  p27.bind(root, s, ctx);
  const fp = root.querySelector('[data-fprice]');
  fp?.addEventListener('input', () => { const v = toCents(fp.value); root.querySelector('[data-fout]').innerHTML = v ? evaluateFlight(s, v) : 'Umbrales editables en Más › Parámetros.'; });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sub) { ctx.sub.planificacion = b.dataset.sub; ctx.render(); }
    else if (b.dataset.month) { month = addMonths(month, Number(b.dataset.month)); ctx.render(); }
    else if (b.dataset.cat) catSheet(s, ctx, b.dataset.cat);
    else if (b.hasAttribute('data-add-item')) itemSheet(s, ctx, null);
    else if (b.dataset.day) daySheet(s, ctx, b.dataset.day);
    else if (b.dataset.ev) eventSheet(s, ctx, s.events.find((x) => x.id === b.dataset.ev));
    else if (b.hasAttribute('data-new-ev')) eventSheet(s, ctx, null);
    else if (b.hasAttribute('data-cycle')) cycleSheet(s);
    else if (b.hasAttribute('data-ics')) download(`capital-${month.slice(0, 7)}.ics`, toICS(eventsIn(s, month, monthEnd(addMonths(month, 2)))), 'text/calendar');
    else if (b.dataset.ob) obligationSheet(s, ctx, s.obligations.find((x) => x.id === b.dataset.ob));
    else if (b.hasAttribute('data-new-ob')) obligationSheet(s, ctx, null);
    else if (b.dataset.fund) fundSheet(s, ctx, s.funds.find((x) => x.id === b.dataset.fund));
    else if (b.hasAttribute('data-new-fund')) fundSheet(s, ctx, null);
    else if (b.dataset.pjFund) fundSheet(s, ctx, s.funds.find((x) => x.id === b.dataset.pjFund));
  });
}
