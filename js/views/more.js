// Más: configuración, reportes, respaldo/restauración, exportaciones, seguridad, Atajos y hoja de ruta.
import * as store from '../store.js';
import { budgetReport } from '../budget.js';
import { results, obligationsPending } from '../ledger.js';
import { eventsIn, toICS, cityDays } from '../calendar.js';
import { fmt, toCents, centsToInput, toRate, rateToString } from '../money.js';
import { fmtDate, monthStart, monthEnd, addMonths } from '../dates.js';
import { movementsCSV, reportCSV } from '../export.js';
import { esc, openSheet, closeSheet, toast, formData, confirmSheet, download, hbars, $ } from '../ui.js';
import { catAvatar, catTone, glyph } from '../icons.js';
import { cycleSheet } from './planning.js';
import { applyTheme, hashPin } from '../app.js';

const ROW_ICON = { reports: 'chart', setup: 'edit', backup: 'shield', settings: 'sliders', cycle: 'cycle', methods: 'wallet', categories: 'tag', restore: 'restore', csv: 'export', ics: 'calendar', pin: 'lock', wipe: 'trash', install: 'phone', shortcuts: 'bolt', roadmap: 'road' };
const THEMES = [['light', 'Claro', 'sun'], ['dark', 'Oscuro', 'moon'], ['auto', 'Sistema', 'system']];

let repMonth = null;
let repMode = 'month';

export function render(s, ctx) {
  repMonth ||= monthStart(ctx.today);
  const st = s.settings;
  const row = (act, title, meta = '') => `<button class="row chev" data-act="${act}"><span class="avatar menu ${act === 'wipe' ? 'danger' : ''}">${glyph(ROW_ICON[act])}</span><div class="main"><div class="title">${title}</div>${meta ? `<div class="meta">${meta}</div>` : ''}</div></button>`;
  return `
  <div class="topbar"><h1>Más</h1></div>
  <div class="list big-rows">
    ${row('reports', 'Reportes', 'Por mes, año, ciudad y categoría')}
    ${row('setup', 'Completar mis datos', 'Saldos, tarjetas y fechas de pago')}
    ${row('backup', 'Hacer copia de seguridad', s.lastBackupAt ? 'Última: ' + fmtDate(s.lastBackupAt.slice(0, 10)) : '<span class="warn">Aún no has hecho ninguna</span>')}
  </div>
  <div class="section-title">Apariencia</div>
  <div class="seg themes" role="group" aria-label="Apariencia">${THEMES.map(([k, l, i]) => `<button data-theme-pick="${k}" aria-pressed="${st.theme === k}" class="${st.theme === k ? 'on' : ''}">${glyph(i)}<span>${l}</span></button>`).join('')}</div>
  <div class="section-title">Configuración</div>
  <div class="list">
    ${row('settings', 'Parámetros financieros', `Ingreso ${fmt(st.monthlyIncome)} · abono día ${st.payDay} · T.C. ${rateToString(st.fx.valuation)}`)}
    ${row('cycle', `Régimen laboral ${st.regime.work}x${st.regime.rest}`, st.cycleStart ? `Inicio de ciclo ${fmtDate(st.cycleStart)}` : 'Inicio de ciclo pendiente')}
    ${row('methods', 'Medios de pago y proveedores', 'Yape, Plin, casas de cambio…')}
    ${row('categories', 'Categorías', `${s.categories.length} categorías`)}
  </div>
  <div class="section-title">Copias y exportación</div>
  <div class="list">
    ${row('restore', 'Restaurar copia de seguridad')}
    ${row('csv', 'Exportar todos los movimientos (CSV)')}
    ${row('ics', 'Exportar calendario (ICS, 6 meses)')}
  </div>
  <div class="section-title">Seguridad</div>
  <div class="list">
    ${row('pin', 'Bloqueo con PIN', st.pinHash ? 'Activado' : 'Desactivado')}
    ${row('wipe', '<span class="neg">Eliminar todos mis datos</span>')}
  </div>
  <div class="section-title">Ayuda</div>
  <div class="list">
    ${row('install', 'Instalar en la pantalla de inicio')}
    ${row('shortcuts', 'Atajos de Apple y botón de acción')}
  </div>
  <div class="list">${row('roadmap', 'Estado de implementación y próximas fases')}</div>
  <p class="small muted" style="text-align:center;margin-top:24px">CAPITAL · Control financiero. Disciplina. Crecimiento patrimonial.<br>Datos guardados solo en este dispositivo.</p>`;
}

// ---------------- Reportes ----------------
function reportsSheet(s, ctx) {
  const draw = () => {
    const from = repMode === 'month' ? repMonth : repMonth.slice(0, 4) + '-01-01';
    const to = repMode === 'month' ? monthEnd(repMonth) : repMonth.slice(0, 4) + '-12-31';
    const br = budgetReport(s, from, to, ctx.today);
    const r = br.results;
    const cat = (id) => s.categories.find((c) => c.id === id);
    const days = cityDays(s, from, to);
    const groups = { Pareja: ['pareja'], Familia: ['familia'], Viajes: ['pasajes_terrestres', 'pasajes_aereos'], Suscripciones: ['suscripciones'], 'Intereses y comisiones': ['intereses', 'comisiones', 'comisiones_cambio'] };
    const fxOps = s.transactions.filter((t) => t.type === 'exchange' && t.date >= from && t.date <= to);
    const debtPaid = s.transactions.filter((t) => t.type === 'transfer' && t.date >= from && t.date <= to && s.accounts.find((a) => a.id === t.toAccountId)?.type === 'credit');
    return `
      <div class="seg" style="margin-bottom:8px"><button data-mode="month" class="${repMode === 'month' ? 'on' : ''}">Mensual</button><button data-mode="year" class="${repMode === 'year' ? 'on' : ''}">Anual</button></div>
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:16px"><button class="btn sm" data-rm="-1">‹</button><div style="flex:1;text-align:center;font-weight:600;text-transform:capitalize">${repMode === 'month' ? fmtDate(repMonth, 'month') : repMonth.slice(0, 4)}</div><button class="btn sm" data-rm="1">›</button></div>
      <div class="card"><div class="grid2" style="gap:8px">
        <div class="metric"><div class="label">Ingresos</div><div class="value num pos">${fmt(r.income)}</div></div>
        <div class="metric"><div class="label">Gastos</div><div class="value num neg">${fmt(r.expense)}</div></div>
        <div class="metric"><div class="label">Ahorro efectivo</div><div class="value num">${fmt(r.savings)}</div><div class="hint">${r.income ? Math.round((r.savings / r.income) * 100) + '% de ingresos' : ''}</div></div>
        <div class="metric"><div class="label">Excedente presupuestario</div><div class="value num">${fmt(br.remaining)}</div><div class="hint">No equivale a ahorro</div></div>
      </div></div>
      <div class="section-title">Presupuesto vs ejecución</div>
      <div class="card">${hbars(br.categories.filter((c) => c.budget || c.spent).map((c) => ({ label: cat(c.category)?.name || c.category, a: c.spent, b: c.budget, color: catTone(cat(c.category)) })))}</div>
      <div class="section-title">Gastos por ciudad</div>
      <div class="card">${Object.keys(r.byCity).length ? hbars(Object.entries(r.byCity).map(([k, v]) => ({ label: `${k}${days[k] ? ` (${days[k]} días)` : ''}`, a: v }))) : '<div class="empty">Sin gastos.</div>'}</div>
      <div class="section-title">Rubros</div>
      <div class="list">${Object.entries(groups).map(([k, ids]) => `<div class="row"><div class="main"><div class="title">${k}</div></div><div class="end amount">${fmt(ids.reduce((t, id) => t + (r.byCategory[id] || 0), 0))}</div></div>`).join('')}
        <div class="row"><div class="main"><div class="title">Operaciones cambiarias</div><div class="meta">${fxOps.length} operación(es)</div></div><div class="end amount">${fmt(fxOps.reduce((t, x) => t + (x.currency === 'PEN' ? x.amount : 0), 0))}</div></div>
        <div class="row"><div class="main"><div class="title">Pagos a tarjetas (reducción de deuda)</div><div class="meta">No son gasto</div></div><div class="end amount">${fmt(debtPaid.reduce((t, x) => t + (x.currency === 'PEN' ? x.amount : 0), 0))}${debtPaid.some((x) => x.currency === 'USD') ? '<br>' + fmt(debtPaid.filter((x) => x.currency === 'USD').reduce((t, x) => t + x.amount, 0), 'USD') : ''}</div></div>
      </div>
      <div class="btnrow"><button class="btn" data-rcsv>Exportar reporte CSV</button></div>
      <p class="small muted">Importes en PEN equivalentes con el tipo de cambio de cada operación. Evolución patrimonial histórica e inversiones detalladas: fase 3.</p>`;
  };
  const el = openSheet('Reportes', `<div id="rep">${draw()}</div>`);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.mode) repMode = b.dataset.mode;
    else if (b.dataset.rm) repMonth = addMonths(repMonth, Number(b.dataset.rm) * (repMode === 'year' ? 12 : 1));
    else if (b.hasAttribute('data-rcsv')) {
      const from = repMode === 'month' ? repMonth : repMonth.slice(0, 4) + '-01-01';
      const to = repMode === 'month' ? monthEnd(repMonth) : repMonth.slice(0, 4) + '-12-31';
      download(`capital-reporte-${from.slice(0, repMode === 'month' ? 7 : 4)}.csv`, reportCSV(s, budgetReport(s, from, to)), 'text/csv;charset=utf-8');
      return;
    } else return;
    $('#rep', el).innerHTML = draw();
  });
}

// ---------------- Configuración ----------------
function settingsSheet(s) {
  const st = s.settings;
  openSheet('Parámetros financieros', `
    <form id="sf">
      <div class="fields2">
        <label class="field"><span>Fecha de inicio</span><input class="input" type="date" name="startDate" value="${st.startDate}"></label>
        <label class="field"><span>Fecha de saldos de apertura</span><input class="input" type="date" name="openingDate" value="${st.openingDate}"></label>
        <label class="field"><span>Ingreso neto mensual</span><input class="input" name="monthlyIncome" inputmode="decimal" value="${centsToInput(st.monthlyIncome)}"></label>
        <label class="field"><span>Día de abono</span><input class="input" name="payDay" inputmode="numeric" value="${st.payDay}"></label>
        <label class="field"><span>Ingreso anual proyectado</span><input class="input" name="annualIncome" inputmode="decimal" value="${centsToInput(st.annualIncome)}"></label>
        <label class="field"><span>Ahorros iniciales declarados</span><input class="input" name="declaredSavings" inputmode="decimal" value="${centsToInput(st.declaredSavings)}"></label>
      </div>
      <label class="field"><span>Cuenta receptora</span><select class="input" name="incomeAccountId">${s.accounts.filter((a) => a.type === 'bank').map((a) => `<option value="${a.id}" ${a.id === st.incomeAccountId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Último abono registrado como antecedente</span><input class="input" type="date" name="lastPayDate" value="${st.lastPayDate || ''}"></label>
      <div class="section-title" style="margin-top:8px">Tipos de cambio (PEN por USD)</div>
      <div class="fields2">
        <label class="field"><span>Presupuestario</span><input class="input" name="fxBudget" inputmode="decimal" value="${rateToString(st.fx.budget)}"></label>
        <label class="field"><span>Valoración</span><input class="input" name="fxValuation" inputmode="decimal" value="${rateToString(st.fx.valuation)}"></label>
      </div>
      <p class="small muted" style="margin-top:0">Ilustrativos, no cotizaciones vigentes. El tipo efectivo de cada operación se guarda en el movimiento.</p>
      <div class="section-title">Ciudades</div>
      <div class="fields2">
        <label class="field"><span>Residencia laboral</span><input class="input" name="workCity" value="${esc(st.workCity)}" readonly></label>
        <label class="field"><span>Hogar familiar</span><input class="input" name="homeCity" value="${esc(st.homeCity)}" readonly></label>
      </div>
      <div class="section-title">Estrategia</div>
      <label class="field"><span>Etapa actual</span><select class="input" name="stage"><option value="1" ${st.stage === 1 ? 'selected' : ''}>I · Saneamiento financiero</option><option value="2" ${st.stage === 2 ? 'selected' : ''}>II · Estabilización</option><option value="3" ${st.stage === 3 ? 'selected' : ''}>III · Capitalización</option></select></label>
      <div class="fields2">
        <label class="field"><span>Objetivo patrimonial PEN</span><input class="input" name="goalAmount" inputmode="decimal" value="${centsToInput(st.netWorthGoal.amount)}"></label>
        <label class="field"><span>Fecha objetivo</span><input class="input" type="date" name="goalDate" value="${st.netWorthGoal.date}"></label>
      </div>
      <div class="section-title">Umbrales de pasajes aéreos (PEN)</div>
      <div class="fields2">${st.flightThresholds.map((v, i) => `<label class="field"><span>${['Dentro del presupuesto hasta', 'Aceptable hasta', 'Costoso hasta'][i]}</span><input class="input" name="ft${i}" inputmode="decimal" value="${centsToInput(v)}"></label>`).join('')}</div>
      <div class="err" hidden></div>
      <button class="btn primary block">Guardar</button>
    </form>`, {
    onMount(el) {
      $('#sf', el).addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const fxb = toRate(d.fxBudget), fxv = toRate(d.fxValuation);
        const inc = toCents(d.monthlyIncome);
        const pd = Number(d.payDay);
        if (!fxb || !fxv || inc == null || !(pd >= 1 && pd <= 31)) { const er = $('.err', el); er.hidden = false; er.textContent = 'Revisa ingreso, día de abono y tipos de cambio.'; return; }
        store.commit((x) => {
          Object.assign(x.settings, {
            startDate: d.startDate, openingDate: d.openingDate, monthlyIncome: inc, payDay: pd, annualIncome: toCents(d.annualIncome), declaredSavings: toCents(d.declaredSavings),
            incomeAccountId: d.incomeAccountId, lastPayDate: d.lastPayDate || null, stage: Number(d.stage),
            netWorthGoal: { amount: toCents(d.goalAmount) || 0, date: d.goalDate },
            flightThresholds: [0, 1, 2].map((i) => toCents(d['ft' + i]) || st.flightThresholds[i]),
          });
          x.settings.fx = { budget: fxb, valuation: fxv, updatedAt: new Date().toISOString() };
        });
        closeSheet(); toast('Parámetros guardados');
      });
    },
  });
}

function methodsSheet(s) {
  const st = s.settings;
  openSheet('Medios de pago y proveedores', `
    <p class="small muted">Un medio de pago (como Yape) se asocia a una cuenta: el gasto descuenta el saldo de esa cuenta, sin duplicar saldos.</p>
    <div class="list">${st.paymentMethods.map((m) => `<div class="row"><div class="main"><div class="title">${esc(m.name)}</div><div class="meta">${esc(s.accounts.find((a) => a.id === m.accountId)?.name || '')}</div></div><button class="link neg" data-delm="${m.id}">Quitar</button></div>`).join('')}</div>
    <form id="mf" class="fields2"><input class="input" name="name" placeholder="Nombre (p.ej. Plin)"><select class="input" name="accountId">${s.accounts.filter((a) => a.type === 'bank').map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select><button class="btn" style="grid-column:span 2">Añadir medio de pago</button></form>
    <div class="section-title">Casas de cambio</div>
    <div class="list">${st.fxProviders.map((p, i) => `<div class="row"><div class="main"><div class="title">${esc(p)}</div></div><button class="link neg" data-delp="${i}">Quitar</button></div>`).join('')}</div>
    <form id="pf" class="fields2"><input class="input" name="name" placeholder="Proveedor"><button class="btn">Añadir</button></form>`, {
    onMount(el) {
      $('#mf', el).addEventListener('submit', (e) => { e.preventDefault(); const d = formData(e.target); if (!d.name.trim()) return; store.commit((x) => x.settings.paymentMethods.push({ id: store.uid('pm'), name: d.name.trim(), accountId: d.accountId })); closeSheet(); });
      $('#pf', el).addEventListener('submit', (e) => { e.preventDefault(); const d = formData(e.target); if (!d.name.trim()) return; store.commit((x) => x.settings.fxProviders.push(d.name.trim())); closeSheet(); });
      el.addEventListener('click', (e) => {
        const m = e.target.closest('[data-delm]'); const p = e.target.closest('[data-delp]');
        if (m) { store.commit((x) => { x.settings.paymentMethods = x.settings.paymentMethods.filter((y) => y.id !== m.dataset.delm); }); closeSheet(); }
        if (p) { store.commit((x) => { x.settings.fxProviders.splice(Number(p.dataset.delp), 1); }); closeSheet(); }
      });
    },
  });
}

function categoriesSheet(s) {
  openSheet('Categorías', `
    <div class="list">${s.categories.map((c) => `<div class="row">${catAvatar(c)}<div class="main"><div class="title">${esc(c.name)}</div><div class="meta">${c.kind === 'income' ? 'Ingreso' : 'Gasto'}</div></div></div>`).join('')}</div>
    <form id="cf"><div class="fields2"><input class="input" name="name" placeholder="Nueva categoría" required><select class="input" name="kind"><option value="expense">Gasto</option><option value="income">Ingreso</option></select></div><button class="btn block" style="margin-top:8px">Añadir categoría</button></form>`, {
    onMount(el) {
      $('#cf', el).addEventListener('submit', (e) => { e.preventDefault(); const d = formData(e.target); if (!d.name.trim()) return; store.commit((x) => x.categories.push({ id: store.uid('cat'), name: d.name.trim(), kind: d.kind, color: '#64748B' })); closeSheet(); toast('Categoría añadida'); });
    },
  });
}

/** Guarda y aplica la apariencia elegida (misma preferencia de siempre: settings.theme). */
function pickTheme(theme) { store.commit((x) => { x.settings.theme = theme; }); applyTheme(theme); }

// ---------------- Datos ----------------
function restoreSheet() {
  openSheet('Restaurar copia', `
    <p class="small" style="color:var(--text-2)">Selecciona un archivo JSON exportado desde CAPITAL. <b>Reemplazará todos los datos actuales</b> de este dispositivo.</p>
    <input class="input" type="file" accept="application/json,.json" data-file>
    <p class="small muted">O pega el texto del respaldo:</p>
    <textarea class="input" rows="4" data-paste placeholder='{"app":"CAPITAL",…}' style="font:12px ui-monospace,monospace"></textarea>
    <button class="btn block" style="margin-top:8px" data-paste-go>Restaurar desde texto</button>
    <div class="err" hidden></div>`, {
    onMount(el) {
      el.querySelector('[data-paste-go]').addEventListener('click', async () => {
        try {
          const st = store.parseBackup(el.querySelector('[data-paste]').value);
          if (!(await confirmSheet('Confirmar restauración', `El respaldo contiene ${st.transactions.length} movimientos y ${st.accounts.length} cuentas. Se reemplazarán los datos actuales.`, 'Restaurar', true))) return;
          await store.restore(st); applyTheme(st.settings.theme); toast('Datos restaurados');
        } catch (err) { const er = $('.err', el); er.hidden = false; er.textContent = err.message || 'Texto inválido'; }
      });
      el.querySelector('[data-file]').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const st = store.parseBackup(await file.text());
          if (!(await confirmSheet('Confirmar restauración', `El respaldo contiene ${st.transactions.length} movimientos y ${st.accounts.length} cuentas. Se reemplazarán los datos actuales.`, 'Restaurar', true))) return;
          await store.restore(st);
          applyTheme(st.settings.theme);
          toast('Datos restaurados');
        } catch (err) {
          const er = $('.err', el); er.hidden = false; er.textContent = err.message || 'Archivo inválido';
        }
      });
    },
  });
}

function pinSheet(s) {
  openSheet('Bloqueo con PIN', `
    <p class="small muted">Impide que alguien con tu teléfono desbloqueado abra CAPITAL. Es un bloqueo local de la app: no cifra los datos ni sustituye a Face ID. Si olvidas el PIN, solo podrás recuperar los datos con una copia de seguridad.</p>
    <form id="pinf"><label class="field"><span>${s.settings.pinHash ? 'Nuevo PIN (vacío para desactivar)' : 'Nuevo PIN (4 a 8 dígitos)'}</span><input class="input pin" name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></label>
    <button class="btn primary block">Guardar</button></form>`, {
    onMount(el) {
      $('#pinf', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const pin = formData(e.target).pin.trim();
        if (pin && !/^\d{4,8}$/.test(pin)) return toast('El PIN debe tener de 4 a 8 dígitos');
        const h = pin ? await hashPin(pin) : null;
        store.commit((x) => { x.settings.pinHash = h; });
        closeSheet(); toast(pin ? 'PIN activado' : 'PIN desactivado');
      });
    },
  });
}

function infoSheet(title, html) { openSheet(title, `<div class="card small" style="line-height:1.55">${html}</div>`); }

const INSTALL = `<ol style="padding-left:16px;margin:0">
  <li>Abre la dirección de CAPITAL en <b>Safari</b> (no desde otra app).</li>
  <li>Toca <b>Compartir</b> (cuadrado con flecha).</li>
  <li>Elige <b>Añadir a pantalla de inicio</b> y confirma.</li>
  <li>Abre CAPITAL siempre desde ese icono: funciona a pantalla completa y sin conexión.</li></ol>
  <p><b>Importante:</b> los datos de la app instalada se guardan en el iPhone y son distintos de los de Safari. Exporta una copia JSON con regularidad (por ejemplo, a Archivos/iCloud Drive). En Windows, abre la dirección en Edge o Chrome y usa "Instalar aplicación".</p>
  <p class="muted">La instalación requiere que CAPITAL esté publicada en una dirección HTTPS propia (ver guía de despliegue). La vista previa dentro de Claude no se puede instalar como app.</p>`;

function shortcutsHTML() {
  return `<p><b>Dictar gastos a Siri</b></p>
  <p>Di "Oye Siri, anotar gasto" y el gasto. Con la guía <b>Siri y botones</b> (Inicio › <b>Siri y botones</b>) el gasto se registra solo, sin copiar nada.</p>
  <p><b>Registrar un consumo desde el correo del banco</b></p>
  <ol style="padding-left:16px;margin:0"><li>En Mail, abre el correo de consumo, mantén el dedo sobre el texto › <b>Seleccionar todo</b> › <b>Copiar</b>.</li>
  <li>Abre CAPITAL desde su icono y toca <b>Pegar correo</b> (en Inicio o en el botón +).</li>
  <li>Revisa importe, tarjeta y categoría y toca <b>Registrar</b>.</li></ol>
  <p>CAPITAL reconoce importes en soles y dólares, el comercio, la fecha, la tarjeta o cuenta (Interbank, BBVA, Falabella, BCP, Yape) y sugiere una categoría. Nunca registra nada sin tu confirmación ni se conecta a tu banco.</p>
  <p class="muted">Importante en iPhone: un Atajo que abre un enlace lo abre en Safari, y Safari guarda datos separados de la app instalada. Por eso el método recomendado es copiar y pegar dentro de la app. Las notificaciones con la app cerrada no están implementadas en esta fase: usa la exportación .ics para recibir avisos en Calendario de Apple.</p>`;
}

const ROADMAP = `<p><b>Fase 1 — implementado y verificado</b></p>
  <ul style="padding-left:16px;margin:0 0 8px"><li>Dashboard con valores confirmados, estimaciones y datos pendientes.</li><li>Cuentas, efectivo, tarjetas bimoneda (línea, deuda facturada, no facturada, cuotas), préstamos e inversiones con valoración manual.</li><li>Libro mayor: gastos, ingresos, transferencias, pagos de tarjeta, cambios de moneda con comisión, ajustes de conciliación.</li><li>Presupuesto por días efectivos del calendario (ciudad y día de la semana), visitas y descansos.</li><li>Calendario básico por régimen de trabajo con excepciones, superposiciones y exportación ICS.</li><li>Obligaciones con pagos parciales en PEN y USD.</li><li>Fondos sin doble asignación; reservar, liberar, reasignar, usar.</li><li>Alertas internas (se ven al abrir la app).</li><li>IndexedDB, respaldo JSON, CSV, PIN, modo claro/oscuro, PWA sin conexión.</li></ul>
  <p><b>Fase 2 — pendiente</b>: calendario avanzado, proyecciones detalladas, alertas de vuelos 60/45/30/21/14/7 días con evaluador de precios, notificaciones push, sincronización entre iPhone y Windows (requiere un servicio en la nube con autenticación; se te pedirá autorización antes).</p>
  <p><b>Fase 3 — pendiente</b>: inversiones avanzadas (rentabilidad realizada/no realizada, distribución), módulo empresarial, reportes especializados y evolución patrimonial histórica.</p>`;

export function bind(root, s, ctx) {
  root.addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-theme-pick]');
    if (pick) { pickTheme(pick.dataset.themePick); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'setup') ctx.go('setup');
    if (act === 'reports') reportsSheet(s, ctx);
    else if (act === 'settings') settingsSheet(s);
    else if (act === 'cycle') cycleSheet(s);
    else if (act === 'methods') methodsSheet(s);
    else if (act === 'categories') categoriesSheet(s);
    else if (act === 'backup') {
      const json = store.exportJSON();
      download(`capital-respaldo-${ctx.today}.json`, json);
      store.commit((x) => { x.lastBackupAt = new Date().toISOString(); });
      openSheet('Copia de seguridad', `<p class="small" style="color:var(--text-2)">Se inició la descarga de <b>capital-respaldo-${ctx.today}.json</b>. En iPhone, guárdala en Archivos o iCloud Drive. Si tu navegador bloqueó la descarga, copia el texto y guárdalo en una nota o archivo:</p>
        <textarea class="input" readonly rows="6" style="font:12px ui-monospace,monospace" data-json>${esc(json)}</textarea>
        <button class="btn primary block" style="margin-top:8px" data-copy>Copiar al portapapeles</button>`, {
        onMount(el) {
          el.querySelector('[data-copy]').addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(json); toast('Copiado'); } catch { const t = el.querySelector('[data-json]'); t.select(); toast('Selecciona y copia el texto'); }
          });
        },
      });
    } else if (act === 'restore') restoreSheet();
    else if (act === 'csv') download(`capital-movimientos-${ctx.today}.csv`, movementsCSV(s), 'text/csv;charset=utf-8');
    else if (act === 'ics') download('capital-calendario.ics', toICS(eventsIn(s, ctx.today, addMonths(ctx.today, 6))), 'text/calendar');
    else if (act === 'pin') pinSheet(s);
    else if (act === 'wipe') {
      if (await confirmSheet('Eliminar todos los datos', 'Se borrarán movimientos, cuentas y configuración de este dispositivo y se restaurará la configuración inicial. Exporta antes una copia si la necesitas.', 'Eliminar todo', true)) {
        await store.resetAll(); toast('Datos eliminados');
      }
    } else if (act === 'install') infoSheet('Instalar en iPhone', INSTALL);
    else if (act === 'shortcuts') infoSheet('Atajos de Apple', shortcutsHTML());
    else if (act === 'roadmap') infoSheet('Estado de CAPITAL', ROADMAP);
  });
}
