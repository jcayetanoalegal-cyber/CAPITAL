// Estructura para viajes, cuotas, CTS y simulador, SIN datos personales: este archivo es público.
// Solo completa lo que falte y nunca sobrescribe un dato del usuario (idempotente).
import { DEFAULT_POLICY } from './projects.js';

// Identificador estable: los dispositivos que ya la aplicaron no la repiten.
export const UPDATE_ID = '2026-12-escenarios-2027';

/** Variables vacías del simulador; cada quien escribe las suyas en la app. */
export function defaultScenarioVars() {
  return {
    grati: { amount: 0, date: null, status: 'estimado' },
    decSalary: { amount: 0, date: null },
    liquidation: { vacaciones: 0, ctsTrunca: 0, date: null },
    renewalLiquidation: null, // C: liquidación al terminar la renovación
    newSalary: 0, // B: remuneración neta al reincorporarse
    growthSalary: 0, // D: hipotética
    growthStart: null, // D: mes de incorporación
    unemployedA: 6, unemployedB: 3,
    fixedUnemployed: { internet: 0, phone: 0, subscriptions: 0 },
    personalMonthly: null, // por definir (no se asume cero)
    titulacion: { on: false, amount: 0, month: null },
    useCTS: false,
    horizon: 12,
  };
}

/** Lista de cambios que se aplicarán (para mostrar antes de confirmar). */
export function plan(state) {
  return apply(JSON.parse(JSON.stringify(state)), { dryRun: true }).log;
}

export function apply(state, opts = {}) {
  const log = [];
  const done = (t) => log.push({ ok: true, text: t });
  state.updates ||= {};
  if (state.updates[UPDATE_ID] && !opts.force) return { state, log: [{ ok: false, text: 'La actualización ya estaba aplicada.' }] };
  const s = state.settings;
  s.travelPolicy ||= { ...DEFAULT_POLICY };
  if (!s.milestones) {
    s.milestones = [
      { name: 'Primer colchón financiero', amount: 100000 },
      { name: 'Segundo objetivo', amount: 500000 },
      { name: 'Acumulación patrimonial', amount: 1000000 },
    ];
    done('Objetivos de ejemplo.');
  }
  state.financings ||= [];
  state.projects ||= [];
  if (!state.accounts.some((a) => a.id === 'cts')) {
    state.accounts.push({ id: 'cts', institution: 'CTS', name: 'CTS acumulada', type: 'protected', currency: 'PEN', opening: null, archived: false, order: state.accounts.length, note: 'Activo protegido: no forma parte de la liquidez ordinaria.' });
    done('Cuenta de CTS como activo protegido, con saldo por completar.');
  }
  if (!state.scenarioVars) { state.scenarioVars = defaultScenarioVars(); done('Simulador de escenarios, con variables por completar.'); }
  if (!opts.dryRun) state.updates[UPDATE_ID] = new Date().toISOString();
  return { state, log };
}
