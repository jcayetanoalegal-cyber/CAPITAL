// Punto de entrada: carga datos, enruta las 5 secciones y gestiona tema, bloqueo y PWA.
import * as store from './store.js';
import { today, monthStart, monthEnd, addMonths, addDays, fmtDate } from './dates.js';
import { ICONS, $, esc, toast, animateNumbers } from './ui.js';
import { openQuickAdd } from './views/quickadd.js';
import { openQuickPanel } from './views/quickpanel.js';
import * as home from './views/home.js';
import * as movements from './views/movements.js';
import * as planning from './views/planning.js';
import * as wealth from './views/wealth.js';
import * as more from './views/more.js';
import * as setup from './views/setup.js';
import * as siri from './views/siri.js';
import { pullSiri, getCloud } from './cloud.js';
import { fmt } from './money.js';

const VIEWS = {
  inicio: { label: 'Inicio', icon: 'home', mod: home },
  movimientos: { label: 'Movimientos', icon: 'list', mod: movements },
  planificacion: { label: 'Planificación', icon: 'plan', mod: planning },
  patrimonio: { label: 'Patrimonio', icon: 'wealth', mod: wealth },
  mas: { label: 'Más', icon: 'more', mod: more },
};

// Pantallas sin pestaña propia (se resaltan con la pestaña "padre").
const HIDDEN = { setup: { mod: setup, parent: 'inicio' }, siri: { mod: siri, parent: 'inicio' } };

export const PERIODS = {
  month: { label: 'Este mes', range: (t) => [monthStart(t), monthEnd(t)] },
  prev: { label: 'Mes anterior', range: (t) => { const m = addMonths(monthStart(t), -1); return [m, monthEnd(m)]; } },
  d30: { label: 'Últimos 30 días', range: (t) => [addDays(t, -29), t] },
  year: { label: 'Este año', range: (t) => [t.slice(0, 4) + '-01-01', t.slice(0, 4) + '-12-31'] },
};

const ctx = {
  periodKey: 'month',
  sub: {},
  get today() { return today(); },
  get period() {
    const p = PERIODS[ctx.periodKey];
    const [from, to] = p.range(ctx.today);
    return { from, to, label: p.label, key: ctx.periodKey };
  },
  setPeriod(k) { ctx.periodKey = k; try { localStorage.setItem('capital-period', k); } catch {} render(); },
  go(view, sub) { if (sub) ctx.sub[view] = sub; location.hash = '#/' + view; if (currentView() === view) render(); },
  render: () => render(),
  quickAdd: (preset) => openQuickAdd(ctx, preset),
  quickPanel: (type) => openQuickPanel(ctx, type),
};

function currentView() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  return VIEWS[h] || HIDDEN[h] ? h : 'inicio';
}

function shell() {
  document.body.innerHTML = `
    <main class="app" id="view" tabindex="-1"></main>
    <nav class="tabbar" aria-label="Secciones"><div class="brandmark rail-only">CAPITAL</div><div class="inner">
      ${Object.entries(VIEWS).map(([k, v]) => `<button class="tab" data-tab="${k}" aria-label="${v.label}">${ICONS[v.icon]}<span>${v.label}</span></button>`).join('')}
    </div><button class="fab" id="fab" aria-label="Registrar movimiento">${ICONS.plus}<span class="rail-only">Registrar</span></button></nav>`;
  $('.tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) { location.hash = '#/' + b.dataset.tab; window.scrollTo(0, 0); }
  });
  $('#fab').addEventListener('click', () => ctx.quickPanel());
}

let lastView = null;
function render() {
  const v = currentView();
  // Nodo nuevo en cada render: así los eventos de la vista anterior no se acumulan.
  const old = $('#view');
  const root = old.cloneNode(false);
  old.replaceWith(root);
  const st = store.get();
  const mod = (VIEWS[v] || HIDDEN[v]).mod;
  const tab = HIDDEN[v]?.parent || v;
  document.body.dataset.view = v;
  root.innerHTML = mod.render(st, ctx);
  animateNumbers(root);
  if (lastView !== v) { root.classList.remove('fade-in'); void root.offsetWidth; root.classList.add('fade-in'); lastView = v; }
  mod.bind?.(root, st, ctx);
  for (const b of document.querySelectorAll('.tab')) {
    b.classList.toggle('on', b.dataset.tab === tab);
    b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
  }
}

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme; else delete root.dataset.theme;
  const dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0E1215' : '#F5F3EB');
}

/** Atajos de Apple / enlaces: #/add?type=expense&amount=12.50&category=comidas&account=bcp-pen&desc=Almuerzo */
function handleDeepLink() {
  const m = location.hash.match(/^#\/add\??(.*)$/);
  if (!m) return false;
  const p = new URLSearchParams(m[1]);
  history.replaceState(null, '', '#/inicio');
  render();
  ctx.quickAdd({
    type: p.get('type') || 'expense', amount: p.get('amount') || '', currency: p.get('currency') || undefined,
    category: p.get('category') || undefined, accountId: p.get('account') || undefined, description: p.get('desc') || '', text: p.get('text') || undefined,
  });
  return true;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const hashPin = (pin) => sha256('capital:' + pin);

function lockScreen() {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<form class="box"><div class="brandmark">CAPITAL</div><h2 style="margin:12px 0 4px">Introduce tu PIN</h2><p class="muted small">Bloqueo local de esta app.</p>
      <input class="input pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" aria-label="PIN" autofocus>
      <p class="err" hidden>PIN incorrecto</p><button class="btn primary block" style="margin-top:12px">Desbloquear</button></form>`;
    document.body.append(el);
    const form = el.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = el.querySelector('input').value;
      if ((await hashPin(v)) === store.get().settings.pinHash) { el.remove(); resolve(); }
      else { el.querySelector('.err').hidden = false; el.querySelector('input').value = ''; }
    });
    setTimeout(() => el.querySelector('input').focus(), 50);
  });
}

async function boot() {
  const st = await store.load();
  try { const p = localStorage.getItem('capital-period'); if (PERIODS[p]) ctx.periodKey = p; } catch {}
  applyTheme(st.settings.theme);
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(store.get().settings.theme));
  shell();
  if (st.settings.pinHash) await lockScreen();
  store.subscribe((s, err) => {
    if (err) { toast('Error al guardar: exporta un respaldo'); return; }
    render();
  });
  window.addEventListener('hashchange', () => { if (!handleDeepLink()) render(); });
  if (!handleDeepLink()) render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* p.ej. en vista previa sin SW */ });
  }
  // Bloqueo al volver a primer plano tras 5 minutos
  let hiddenAt = 0;
  // Gastos dictados a Siri: se recogen al abrir, al volver a la app y cada 45 s mientras está a la vista.
  const pull = async () => {
    if (document.hidden || !getCloud()) return;
    const { saved, review } = await pullSiri(store.get(), today(), store.saveTx);
    if (saved.length) toast(saved.length === 1 ? `Registrado: ${saved[0].description || store.get().categories.find((c) => c.id === saved[0].category)?.name || ''} ${fmt(saved[0].amount, saved[0].currency)}` : `${saved.length} movimientos registrados`);
    else if (review.length && currentView() !== 'siri') toast(`${review.length} por revisar en Siri y botones`);
    if (currentView() === 'siri') render();
  };
  pull();
  setInterval(pull, 45000);
  document.addEventListener('visibilitychange', async () => {
    if (!document.hidden) pull();
    if (document.hidden) { hiddenAt = Date.now(); store.flush(); }
    else if (store.get().settings.pinHash && Date.now() - hiddenAt > 5 * 60 * 1000 && !$('.lock')) await lockScreen();
  });
}

window.CAPITAL = { store, ctx, fmtDate, esc };
boot();
