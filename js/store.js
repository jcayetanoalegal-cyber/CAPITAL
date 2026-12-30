// Persistencia local (IndexedDB, con respaldo en localStorage) y operaciones de escritura.
// Toda escritura pasa por commit(): valida, guarda y notifica a la interfaz.

import { defaultState, SCHEMA_VERSION } from './seed.js';
import { validateTx, validateFundMove, txPen } from './ledger.js';
import { apply as applyUpdate2027 } from './update2027.js';

/** Estado de una instalación nueva: plantilla vacía, sin datos personales. */
export const initialState = () => applyUpdate2027(defaultState()).state;

const DB = 'capital';
const STORE = 'kv';
const KEY = 'state';
let db = null;
let state = null;
const listeners = new Set();

export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) return reject(new Error('IndexedDB no disponible'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet(key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const r = tx.objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function idbPut(key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function load() {
  try { db = await openDB(); } catch { db = null; }
  let raw = null;
  try { raw = db ? await idbGet(KEY) : null; } catch { raw = null; }
  if (!raw) {
    try { const s = localStorage.getItem('capital-state'); raw = s ? JSON.parse(s) : null; } catch { raw = null; }
  }
  state = raw ? migrate(raw) : initialState();
  if (!raw) await persist();
  try { navigator.storage?.persist?.(); } catch { /* opcional */ }
  return state;
}

export function migrate(s) {
  const base = defaultState();
  // Completa claves nuevas sin sobrescribir datos del usuario.
  for (const k of Object.keys(base)) if (s[k] === undefined) s[k] = base[k];
  for (const k of Object.keys(base.settings)) if (s.settings[k] === undefined) s.settings[k] = base.settings[k];
  // Plin sale de Interbank Soles (una sola vez: si luego lo quitas en Más, no vuelve a aparecer).
  if (!s.updates.plin) {
    const pm = (s.settings.paymentMethods ||= []);
    if (!pm.some((m) => m.name.trim().toLowerCase() === 'plin') && s.accounts?.some((a) => a.id === 'ibk-pen' && !a.archived)) pm.push({ id: 'plin', name: 'Plin', accountId: 'ibk-pen' });
    s.updates.plin = true;
  }
  s.schema = SCHEMA_VERSION;
  return s;
}

async function persist() {
  const json = JSON.parse(JSON.stringify(state));
  let ok = false;
  if (db) { try { await idbPut(KEY, json); ok = true; } catch { ok = false; } }
  try { localStorage.setItem('capital-state', JSON.stringify(json)); ok = true; } catch { /* cuota */ }
  if (!ok) throw new Error('No se pudo guardar. Exporta un respaldo.');
}

export const get = () => state;
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

let saveChain = Promise.resolve();
export function commit(mutator) {
  mutator(state);
  state.updatedAt = new Date().toISOString();
  saveChain = saveChain.then(persist).catch((e) => { console.error(e); for (const fn of listeners) fn(state, e); });
  for (const fn of listeners) fn(state);
  return saveChain;
}
export const flush = () => saveChain;

// ---------------- Movimientos ----------------

function remember(s, tx) {
  const push = (arr, v) => { if (!v) return; const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); arr.unshift(v); arr.length = Math.min(arr.length, 8); };
  push(s.recent.accounts, tx.methodId ? 'm:' + tx.methodId : tx.accountId);
  if (tx.category) push(s.recent.categories, tx.category);
}

/** Crea o actualiza un movimiento. Si usa un fondo, registra/actualiza el consumo vinculado. */
export function saveTx(input) {
  const tx = { ...input };
  tx.id ||= uid('tx');
  tx.createdAt ||= new Date().toISOString();
  tx.updatedAt = new Date().toISOString();
  const errs = validateTx(tx, state);
  if (tx.fundId) {
    const amount = txPen(tx, state);
    const prev = state.fundMoves.find((m) => m.txId === tx.id);
    errs.push(...validateFundMove(state, tx.fundId, 'use', amount, prev?.id));
  }
  if (errs.length) return { ok: false, errors: errs };
  commit((s) => {
    const i = s.transactions.findIndex((t) => t.id === tx.id);
    if (i >= 0) s.transactions[i] = tx; else s.transactions.push(tx);
    s.fundMoves = s.fundMoves.filter((m) => m.txId !== tx.id);
    if (tx.fundId) s.fundMoves.push({ id: uid('fm'), fundId: tx.fundId, date: tx.date, amount: -txPen(tx, s), kind: 'use', txId: tx.id, note: tx.description || 'Uso del fondo' });
    remember(s, tx);
  });
  return { ok: true, tx };
}

/** Elimina un movimiento y todo lo vinculado (consumo de fondo). */
export function deleteTx(id) {
  commit((s) => {
    s.transactions = s.transactions.filter((t) => t.id !== id);
    s.fundMoves = s.fundMoves.filter((m) => m.txId !== id);
  });
}

// ---------------- Fondos ----------------

export function fundMove(fundId, kind, amount, date, note = '') {
  const errs = validateFundMove(state, fundId, kind, amount);
  if (errs.length) return { ok: false, errors: errs };
  commit((s) => s.fundMoves.push({ id: uid('fm'), fundId, kind, date, amount: kind === 'assign' ? amount : -amount, note }));
  return { ok: true };
}

/** Reasigna dinero de un fondo a otro (operación explícita, no crea dinero nuevo). */
export function fundReassign(fromId, toId, amount, date, note = '') {
  const errs = validateFundMove(state, fromId, 'release', amount);
  if (fromId === toId) errs.push('Elige fondos distintos.');
  if (errs.length) return { ok: false, errors: errs };
  commit((s) => {
    s.fundMoves.push({ id: uid('fm'), fundId: fromId, kind: 'reassign-out', date, amount: -amount, note });
    s.fundMoves.push({ id: uid('fm'), fundId: toId, kind: 'reassign-in', date, amount, note });
  });
  return { ok: true };
}

// ---------------- Respaldo ----------------

export function exportJSON() {
  return JSON.stringify({ app: 'CAPITAL', exportedAt: new Date().toISOString(), schema: SCHEMA_VERSION, state }, null, 2);
}

export function parseBackup(text) {
  const data = JSON.parse(text);
  const s = data?.app === 'CAPITAL' ? data.state : data;
  if (!s || !Array.isArray(s.accounts) || !Array.isArray(s.transactions) || !s.settings) throw new Error('El archivo no es un respaldo válido de CAPITAL.');
  return migrate(s);
}

export async function restore(newState) {
  state = newState;
  await persist();
  for (const fn of listeners) fn(state);
}

export async function resetAll() {
  state = initialState();
  await persist();
  for (const fn of listeners) fn(state);
}

/** Solo para pruebas: inicializa el estado en memoria. */
export function _setState(s) { state = s; }

/** Aplica la actualización de estructura sobre los datos existentes (solo completa, no sobrescribe). */
export function applyDataUpdate() {
  let log = [];
  commit((s) => { log = applyUpdate2027(s).log; });
  return log;
}
