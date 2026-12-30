// Gastos de Siri en tiempo real: el Atajo deja cada gasto como un "issue" en un repositorio PRIVADO de GitHub
// (gratis). CAPITAL los recoge al abrirse y cada minuto mientras está abierta, los registra y los cierra.
// El token se guarda solo en este iPhone (localStorage), nunca en los respaldos JSON.
import { parseSiriList } from './siri.js';
import { validateTx } from './ledger.js';
import { parseButton } from './buttons.js';

const KEY = 'capital-siri-cloud';
export const DEFAULT_REPO = 'jcayetanoalegal-cyber/capital-gastos';

export function getCloud() {
  try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c?.token && c?.repo ? c : null; } catch { return null; }
}
export function setCloud(c) {
  try { if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
}

/** Fecha de Lima (dd/mm/aaaa) de un instante ISO. */
export function limaDate(isoInstant) {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(isoInstant));
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

/** Convierte un issue (lo que dictaste está en el título) en una propuesta de gasto. Función pura. */
export function issueToItem(issue, state, today) {
  const [d, m, y] = limaDate(issue.created_at).split('/');
  const b = parseButton(issue.title, state, `${y}-${m}-${d}`);
  const r = b ? { ok: !b.error, tx: b.tx, error: b.error } : parseSiriList(`${limaDate(issue.created_at)} | ${issue.title || ''}`, state, today)[0];
  const key = 'gh-' + issue.id;
  const base = { type: b?.tx?.type || 'expense', key, number: issue.number, said: issue.title || '', dup: state.transactions.some((t) => t.siriKey === key) };
  if (!r || !r.ok) return { ...base, ok: false, error: r?.error || 'No entendí el monto' };
  const tx = { ...r.tx, siriKey: key };
  if (!tx.methodId) delete tx.methodId;
  const errs = validateTx({ ...tx, id: 'x' }, state);
  return errs.length ? { ...base, ok: false, error: errs.join(' '), tx } : { ...base, ok: true, tx };
}

async function gh(cloud, path, opts = {}) {
  const res = await fetch(`https://api.github.com/repos/${cloud.repo}${path}`, {
    ...opts,
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cloud.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!res.ok) { const e = new Error(`GitHub ${res.status}`); e.status = res.status; throw e; }
  return res.status === 204 ? null : res.json();
}

export const closeIssue = (cloud, number) => gh(cloud, `/issues/${number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });

/** Comprueba que el token ve el repositorio (para la pantalla de conexión). */
export async function testCloud(cloud) {
  const repo = await fetch(`https://api.github.com/repos/${cloud.repo}`, { headers: { Authorization: `Bearer ${cloud.token}`, Accept: 'application/vnd.github+json' } });
  if (repo.status === 401) return 'El token no es válido o venció.';
  if (repo.status === 404) return 'No encuentro el repositorio. Revisa el nombre y que el token tenga acceso a él.';
  if (!repo.ok) return `GitHub respondió ${repo.status}. Prueba de nuevo en un rato.`;
  await gh(cloud, '/issues?state=open&per_page=1');
  return null;
}

let running = null;
export let lastReview = []; // gastos que no se pudieron registrar solos (quedan abiertos en GitHub)
export let lastError = null;

/**
 * Trae los gastos pendientes y registra los que se entienden. saveTx = store.saveTx.
 * Devuelve { saved: [tx], review: [item] }.
 */
export function pullSiri(state, today, saveTx) {
  const cloud = getCloud();
  if (!cloud || typeof fetch !== 'function') return Promise.resolve({ saved: [], review: [] });
  if (running) return running;
  running = (async () => {
    const saved = [], review = [];
    try {
      const issues = await gh(cloud, '/issues?state=open&per_page=100&sort=created&direction=asc');
      for (const issue of issues) {
        if (issue.pull_request) continue;
        const it = issueToItem(issue, state, today);
        if (it.dup) { await closeIssue(cloud, issue.number).catch(() => {}); continue; }
        if (!it.ok) { review.push(it); continue; }
        const r = saveTx(it.tx);
        if (r.ok) { saved.push(r.tx); await closeIssue(cloud, issue.number).catch(() => {}); }
        else review.push({ ...it, ok: false, error: r.errors.join(' ') });
      }
      lastError = null;
    } catch (e) {
      lastError = e.status === 401 ? 'El token de GitHub no es válido o venció.' : e.status === 404 ? 'No encuentro el repositorio de gastos.' : 'Sin conexión: se intentará de nuevo.';
    }
    lastReview = review;
    return { saved, review };
  })().finally(() => { running = null; });
  return running;
}
