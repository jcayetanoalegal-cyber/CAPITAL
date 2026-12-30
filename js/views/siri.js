// "Gastos de Siri": trae la lista que el Atajo de Siri fue anotando en Notas y la registra tras revisarla.
import * as store from '../store.js';
import { parseSiriList } from '../siri.js';
import { toCents, centsToInput, fmt } from '../money.js';
import { fmtDate } from '../dates.js';
import { validateTx } from '../ledger.js';
import { esc, toast, openSheet } from '../ui.js';
import { payOptions } from './quickadd.js';
import { openButtonsGuide } from './buttonsguide.js';
import { getCloud, setCloud, testCloud, pullSiri, closeIssue, lastReview, lastError, DEFAULT_REPO } from '../cloud.js';

export const SIRI_HELP_CLOUD = `
  <p style="margin-top:0">Así cada gasto que le dictes a Siri queda guardado al instante en un buzón privado y gratis de tu GitHub, y CAPITAL lo registra solo. Se hace una sola vez.</p>
  <p><b>Paso 1. Crea la llave (token) en GitHub</b>, en Safari con tu cuenta:</p>
  <ol style="padding-left:16px;margin:0 0 8px">
    <li>Abre <b>github.com/settings/personal-access-tokens/new</b></li>
    <li><b>Token name</b>: escribe <b>CAPITAL Siri</b>. <b>Expiration</b>: elige la opción más larga.</li>
    <li><b>Repository access</b>: toca <b>Only select repositories</b> y elige <b>capital-gastos</b>.</li>
    <li>En <b>Permissions</b> › <b>Repository permissions</b> busca <b>Issues</b> y pon <b>Read and write</b>.</li>
    <li>Baja y toca <b>Generate token</b>. Toca el botón de copiar (el token empieza con <b>github_pat_</b>). Es como una contraseña: no se lo pases a nadie.</li>
  </ol>
  <p><b>Paso 2. Pégalo en CAPITAL</b>: aquí mismo, en "Al instante", pega el token y toca <b>Conectar</b>. Se guarda solo en este iPhone.</p>
  <p><b>Paso 3. Cambia el atajo "Anotar gasto"</b> en la app Atajos (mantén el dedo sobre él › Editar):</p>
  <ol style="padding-left:16px;margin:0 0 8px">
    <li>Borra la acción <b>Añadir a nota</b> (desliza a la izquierda o toca la ×). Deja <b>Dictar texto</b>.</li>
    <li>Busca y agrega <b>Obtener contenido de URL</b>. En URL escribe:<br><b style="word-break:break-all">https://api.github.com/repos/${DEFAULT_REPO}/issues</b></li>
    <li>Toca la flechita de esa acción para ver más opciones. <b>Método</b>: <b>POST</b>.</li>
    <li><b>Encabezados</b> › Añadir nuevo encabezado. Clave: <b>Authorization</b>. Valor: escribe <b>Bearer</b>, un espacio y pega tu token.</li>
    <li><b>Cuerpo de la solicitud</b>: <b>JSON</b> › Añadir nuevo campo › <b>Texto</b>. Clave: <b>title</b>. Valor: toca <b>Texto dictado</b> en la barra sobre el teclado.</li>
    <li>Opcional: agrega <b>Mostrar notificación</b> con "Gasto anotado". Toca <b>OK</b>.</li>
  </ol>
  <p>Pruébalo: "Oye Siri, anotar gasto" › "1 sol prueba". Abre CAPITAL y verás el aviso de registrado (luego puedes borrarlo en Movimientos).</p>
  <p class="muted" style="margin-bottom:0">Siri necesita internet para enviar el gasto. La fecha es la del momento en que lo dices. Si algo no se entiende (por ejemplo, sin monto), queda esperando aquí en "Por revisar" y no se pierde.</p>`;

// Estado de la pantalla (sobrevive a los redibujos que provoca cada guardado).
let items = null; // [{ key, line, ok, dup, error, tx, on }]
let note = '';

export const SIRI_HELP = `
  <p style="margin-top:0"><b>Una sola vez: crea el atajo "Anotar gasto"</b> (unos 3 minutos)</p>
  <ol style="padding-left:16px;margin:0 0 8px">
    <li>Abre <b>Notas</b> y crea una nota nueva. En la primera línea escribe <b>Gastos CAPITAL</b>.</li>
    <li>Abre la app <b>Atajos</b> (icono de cuadrados de colores) › toca <b>+</b> arriba a la derecha.</li>
    <li>Arriba toca el nombre y escribe <b>Anotar gasto</b>. Esa es la frase que le dirás a Siri.</li>
    <li>Toca <b>Buscar acciones</b>, escribe <b>dictar</b> y elige <b>Dictar texto</b>.</li>
    <li>Busca otra vez, escribe <b>nota</b> y elige <b>Añadir a nota</b>. Toca la palabra azul <b>Nota</b> y elige tu nota <b>Gastos CAPITAL</b>.</li>
    <li>En el texto que se va a añadir: borra lo que haya, toca <b>Fecha actual</b> en la barra de sugerencias sobre el teclado, escribe un espacio, una barra vertical <b>|</b> y otro espacio, y luego toca <b>Texto dictado</b>. Debe quedar: <b>Fecha actual | Texto dictado</b>.</li>
    <li>Opcional: busca <b>mostrar notificación</b> y escribe "Gasto anotado", para que Siri te confirme.</li>
    <li>Toca <b>OK</b> o <b>Listo</b>. Ya está.</li>
  </ol>
  <p><b>Cada vez que gastes</b>: di <b>"Oye Siri, anotar gasto"</b> y luego, por ejemplo: <i>"25 soles almuerzo"</i>, <i>"taxi 8 soles en efectivo"</i>, <i>"12 con 50 menú con yape"</i>, <i>"35 soles recarga con tarjeta Interbank"</i>, <i>"15 dólares Netflix con tarjeta BBVA"</i>.</p>
  <p>Si no dices cómo pagaste, CAPITAL usa tu medio de pago habitual (Yape). <b>Plin</b> va a Interbank Soles. "Con Interbank" usa la cuenta y "con tarjeta Interbank", la tarjeta de crédito. La categoría se adivina por la palabra (almuerzo → Comidas, taxi → Transporte…) y puedes cambiarla antes de registrar.</p>
  <p><b>Al final del día</b>: abre la nota <b>Gastos CAPITAL</b>, mantén el dedo sobre el texto › <b>Seleccionar todo</b> › <b>Copiar</b>. Abre CAPITAL › Inicio › <b>Gastos de Siri</b> › <b>Traer gastos copiados</b>. Revisa y toca <b>Registrar</b>.</p>
  <p class="muted" style="margin-bottom:0">CAPITAL recuerda lo que ya registró: si vuelves a pegar la nota entera, no se duplica nada. Puedes vaciar la nota cuando quieras (deja la primera línea). ¿Por qué no va directo? En iPhone, Siri no puede escribir dentro de una app instalada desde Safari; la nota es el puente gratuito.</p>`;

function load(text, s, today) {
  note = text;
  items = parseSiriList(text, s, today).map((r) => ({ ...r, on: r.ok && !r.dup }));
}

function itemErrors(it, s) {
  if (!it.ok) return [it.error];
  return validateTx({ ...it.tx, id: 'x' }, s);
}

function rowHTML(it, i, s) {
  if (!it.ok) {
    return `<div class="card" style="opacity:.75"><div class="small"><b>${esc(it.error)}</b>: “${esc(it.line)}”</div><div class="small muted">Regístralo a mano con + si hace falta.</div></div>`;
  }
  const t = it.tx;
  const pays = payOptions(s, 'expense');
  const payKey = t.methodId ? 'm:' + t.methodId : t.accountId;
  const cats = s.categories.filter((c) => c.kind === 'expense' && !c.archived);
  const errs = it.on ? itemErrors(it, s) : [];
  return `<div class="card" data-i="${i}" style="${it.dup ? 'opacity:.6' : ''}">
    <label class="check" style="padding-top:0"><input type="checkbox" data-on ${it.on ? 'checked' : ''}>
      <span style="flex:1"><b>${fmt(t.amount, t.currency)}</b> · ${esc(t.description)} <span class="small muted">· ${fmtDate(t.date)}</span>${it.dup ? ' <span class="small muted">(ya registrado)</span>' : ''}</span></label>
    ${it.on ? `<div class="fields2">
      <label class="field"><span>Monto (${t.currency === 'USD' ? 'US$' : 'S/'})</span><input class="input" data-f="amount" inputmode="decimal" value="${centsToInput(t.amount)}"></label>
      <label class="field"><span>Fecha</span><input class="input" type="date" data-f="date" value="${t.date}"></label>
      <label class="field"><span>Descripción</span><input class="input" data-f="description" value="${esc(t.description)}"></label>
      <label class="field"><span>Categoría</span><select class="input" data-f="category">${cats.map((c) => `<option value="${c.id}" ${c.id === t.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field" style="grid-column:span 2"><span>Pagado con</span><select class="input" data-f="pay">${pays.map((p) => `<option value="${esc(p.key)}" ${p.key === payKey ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>
    </div>
    ${errs.length ? `<div class="notice warn" style="margin:8px 0 0"><span class="dot"></span><div>${errs.map(esc).join('<br>')}</div></div>` : ''}` : ''}
    <div class="small muted" style="margin-top:8px">Dijiste: “${esc(it.line.split('|').pop().trim())}”</div>
  </div>`;
}

let cloudMsg = '';

function cloudHTML() {
  const c = getCloud();
  if (!c) {
    return `<div class="card">
      <div style="font-weight:600">Al instante</div>
      <p class="small" style="margin:4px 0 8px">Para que lo que dictas a Siri o registras desde el Centro de Control entre solo, sin copiar nada. Primero sigue la guía (botón de abajo) y luego pega aquí tu token.</p>
      <label class="field"><span>Token de GitHub</span><input class="input" data-token type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></label>
      <label class="field"><span>Repositorio</span><input class="input" data-repo autocapitalize="off" spellcheck="false" value="${esc(DEFAULT_REPO)}"></label>
      ${cloudMsg ? `<div class="notice warn" style="margin:8px 0 0"><span class="dot"></span><div>${esc(cloudMsg)}</div></div>` : ''}
      <button class="btn primary block" data-connect style="margin-top:8px">Conectar</button>
      <button class="btn block" data-help-cloud style="margin-top:8px">Guía: crear y pegar la llave</button>
    </div>`;
  }
  return `<div class="card">
    <div style="font-weight:600">Al instante: conectado</div>
    <p class="small" style="margin:4px 0 8px">Lo que envías con Siri o con los botones se registra solo al abrir CAPITAL (y cada minuto mientras está abierta).${lastError ? ` <b>${esc(lastError)}</b>` : ''}</p>
    ${lastReview.length ? `<div class="section-title" style="margin-top:4px">Por revisar (${lastReview.length})</div>
      ${lastReview.map((it) => `<div class="row" style="padding:8px 0"><div class="main"><div class="title">“${esc(it.said)}”</div><div class="meta">${esc(it.error)}</div></div>
        <div class="end" style="display:grid;gap:4px"><button class="btn sm" data-fix="${it.number}">Corregir</button><button class="btn sm" data-drop="${it.number}">Descartar</button></div></div>`).join('')}` : ''}
    ${cloudMsg ? `<div class="notice info" style="margin:8px 0"><span class="dot"></span><div>${esc(cloudMsg)}</div></div>` : ''}
    <div class="grid2" style="gap:8px"><button class="btn" data-pull>Revisar ahora</button><button class="btn" data-help-cloud>Ver guía</button></div>
    <button class="link small" data-disconnect style="margin-top:8px">Desconectar este iPhone</button>
  </div>`;
}

export function render(s) {
  const count = items ? items.filter((x) => x.on).length : 0;
  return `
  <div class="topbar"><div><a href="#/inicio" class="link small">‹ Inicio</a><h1>Siri y botones</h1></div></div>
  ${cloudHTML()}
  <div class="card today-card"><div><div style="font-weight:600">Botones del Centro de Control</div><div class="small muted">Registra sin abrir CAPITAL: monto, categoría y listo.</div></div><button class="btn primary sm" data-buttons>Ver pasos</button></div>
  <div class="section-title">Desde la nota (sin conexión)</div>
  <p class="small" style="color:var(--text-2);margin-top:0">Copia el texto de tu nota <b>Gastos CAPITAL</b> y toca el botón. Revisa cada gasto y regístralos todos juntos.</p>
  <button class="btn primary block" data-clip>Traer gastos copiados</button>
  <details style="margin:8px 0"><summary class="small link">O pégalos aquí a mano</summary>
    <textarea class="input" rows="4" data-text placeholder="17 dic 2026, 14:35 | 25 soles almuerzo" style="margin-top:8px">${esc(note)}</textarea>
    <button class="btn block" data-read style="margin-top:8px">Leer</button>
  </details>
  ${items === null ? '' : items.length === 0 ? '<div class="card empty">No encontré gastos en ese texto. ¿Copiaste la nota Gastos CAPITAL?</div>' : `
    <div class="section-title">${items.filter((x) => x.ok && !x.dup).length} gasto(s) nuevo(s)${items.some((x) => x.dup) ? ` · ${items.filter((x) => x.dup).length} ya registrado(s)` : ''}</div>
    ${items.map((it, i) => rowHTML(it, i, s)).join('')}
    <button class="btn primary block" data-save ${count ? '' : 'disabled'} style="margin:16px 0">Registrar ${count} gasto(s)</button>`}
  <button class="btn block" data-help style="margin:16px 0 24px">Guía: Siri con la nota</button>`;
}

export function bind(root, s, ctx) {
  const sync = (card) => {
    const it = items[Number(card.dataset.i)];
    if (!it?.on) return;
    const v = (f) => card.querySelector(`[data-f="${f}"]`)?.value;
    if (v('amount') != null) it.tx.amount = toCents(v('amount'));
    if (v('date')) it.tx.date = v('date');
    if (v('description') != null) it.tx.description = v('description').trim();
    if (v('category')) it.tx.category = v('category');
    const pay = payOptions(s, 'expense').find((p) => p.key === v('pay'));
    if (pay) { it.tx.accountId = pay.accountId; it.tx.methodId = pay.methodId; }
  };
  root.addEventListener('change', (e) => {
    const card = e.target.closest('[data-i]');
    if (!card) return;
    if (e.target.hasAttribute('data-on')) { sync(card); items[Number(card.dataset.i)].on = e.target.checked; ctx.render(); return; }
    sync(card);
    if (['pay', 'amount'].includes(e.target.dataset.f)) ctx.render();
  });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-buttons]')) { openButtonsGuide(); return; }
    if (e.target.closest('[data-help-cloud]')) { openSheet('Siri al instante', `<div class="card small" style="line-height:1.55">${SIRI_HELP_CLOUD}</div>`); return; }
    if (e.target.closest('[data-connect]')) {
      const token = root.querySelector('[data-token]').value.trim();
      const repo = root.querySelector('[data-repo]').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
      if (!token) { cloudMsg = 'Pega el token primero.'; ctx.render(); return; }
      cloudMsg = 'Probando…'; ctx.render();
      let err;
      try { err = await testCloud({ token, repo }); } catch { err = 'No hay conexión con GitHub. Prueba de nuevo.'; }
      if (err) { cloudMsg = err; ctx.render(); return; }
      setCloud({ token, repo });
      cloudMsg = 'Conectado. Ahora cambia el atajo (Ver guía, paso 3).';
      const r = await pullSiri(store.get(), ctx.today, store.saveTx);
      if (r.saved.length) toast(`Siri: ${r.saved.length} gasto(s) registrado(s)`);
      ctx.render(); return;
    }
    if (e.target.closest('[data-pull]')) {
      const r = await pullSiri(store.get(), ctx.today, store.saveTx);
      cloudMsg = lastError || (r.saved.length ? `${r.saved.length} gasto(s) registrado(s).` : 'No hay gastos nuevos.');
      ctx.render(); return;
    }
    if (e.target.closest('[data-disconnect]')) { setCloud(null); cloudMsg = ''; ctx.render(); return; }
    const drop = e.target.closest('[data-drop]') || e.target.closest('[data-fix]');
    if (drop) {
      const num = Number(drop.dataset.drop || drop.dataset.fix);
      const it = lastReview.find((x) => x.number === num);
      try { await closeIssue(getCloud(), num); } catch { toast('No pude conectar con GitHub'); return; }
      lastReview.splice(lastReview.indexOf(it), 1);
      if (drop.dataset.fix) ctx.quickAdd({ type: it?.type || 'expense', description: it?.said || '', ...(it?.tx ? { amount: centsToInput(it.tx.amount), date: it.tx.date } : {}) });
      ctx.render(); return;
    }
    if (e.target.closest('[data-help]')) { openSheet('Registrar gastos con Siri', `<div class="card small" style="line-height:1.55">${SIRI_HELP}</div>`); return; }
    if (e.target.closest('[data-clip]')) {
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch { /* sin permiso: se usa el cuadro de texto */ }
      if (!text) { toast('No pude leer lo copiado. Pégalo en el cuadro.'); const d = root.querySelector('details'); d.open = true; root.querySelector('[data-text]').focus(); return; }
      load(text, store.get(), ctx.today); ctx.render(); return;
    }
    if (e.target.closest('[data-read]')) { load(root.querySelector('[data-text]').value, store.get(), ctx.today); ctx.render(); return; }
    if (e.target.closest('[data-save]')) {
      for (const card of root.querySelectorAll('[data-i]')) sync(card);
      const todo = items.filter((x) => x.on);
      const bad = todo.find((x) => itemErrors(x, store.get()).length);
      if (bad) { toast('Revisa los gastos marcados en amarillo'); ctx.render(); return; }
      let n = 0, total = 0;
      for (const it of todo) {
        const tx = { ...it.tx };
        if (!tx.methodId) delete tx.methodId;
        const r = store.saveTx(tx);
        if (r.ok) { n++; it.on = false; it.dup = true; if (tx.currency === 'PEN') total += tx.amount; }
      }
      toast(`${n} gasto(s) registrado(s)${total ? ' · ' + fmt(total) : ''}`);
      ctx.render();
    }
  });
}

/** Para pruebas. */
export function _reset() { items = null; note = ''; }
