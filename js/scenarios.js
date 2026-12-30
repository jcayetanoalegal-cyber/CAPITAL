// Simulador de escenarios A–D. Trabaja sobre una proyección: nunca modifica los registros reales.
// Supuestos explícitos: la remuneración de un mes se cobra al mes siguiente; las cuotas de
// financiamiento salen del flujo mes a mes (no todo el capital); reservar no es gastar.
import { addMonths, monthStart, monthEnd, addDays } from './dates.js';
import { position, obligationsPending } from './ledger.js';
import { toPen, fmt } from './money.js';
import { budgetReport } from './budget.js';
import { financings, remaining } from './financing.js';
import { activeProjects, personalBudget, projectSummary } from './projects.js';
import { defaultScenarioVars } from './update2027.js';

export const SCENARIOS = {
  A: { name: 'A · Pesimista', color: '#D92D20' },
  B: { name: 'B · Intermedio', color: '#B26A00' },
  C: { name: 'C · Favorable', color: '#148A4B' },
  D: { name: 'D · Crecimiento', color: '#2563EB' },
};

const ym = (iso) => (iso || '').slice(0, 7);
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

/** Descripción corta de cada escenario con los datos del propio usuario. */
export function scenarioShort(state, key, v) {
  const e = state.settings.employment || {};
  if (key === 'A') return `Cese ${dm(e.end)}, ${v.unemployedA} meses sin ingresos`.replace(' ,', ',');
  if (key === 'B') return `Cese ${dm(e.end)}, ${v.unemployedB} meses sin empleo`.replace(' ,', ',');
  if (key === 'C') return e.renewalEnd ? `Renovación hasta ${dm(e.renewalEnd)}/${e.renewalEnd.slice(0, 4)}` : 'Continúa el empleo actual';
  return `${v.titulacion?.on ? 'Titulación y ' : ''}${fmt(v.growthSalary || 0).replace(/\.00$/, '')} (hipotético)`;
}

/** Clave de un viaje en las variables del simulador ("pj-abc" -> "abc") y su valor vigente. */
export const tripKey = (p) => p.id.replace(/^pj-/, '');
export const tripVar = (v, p) => v[tripKey(p)] || { on: true, month: ym(p.payBy || p.start) };

/**
 * Simula 12 meses partiendo de la liquidez confirmada de hoy.
 * Devuelve el punto de partida, la serie mensual y los indicadores clave.
 */
export function simulate(state, key, today, varsIn) {
  const v = { ...defaultScenarioVars(), ...(state.scenarioVars || {}), ...(varsIn || {}) };
  const rate = state.settings.fx.budget;
  const pos = position(state, today);
  const warnings = [];
  if (!pos.complete) warnings.push('Faltan saldos de cuentas: la liquidez de partida solo incluye lo confirmado.');
  if (v.titulacion?.on && !v.titulacion.month) warnings.push('Titulación sin mes de pago: elige el mes en Variables para que se descuente.');
  if (v.personalMonthly == null) warnings.push('Gastos personales durante el desempleo sin definir: la autonomía puede estar sobreestimada.');

  const cese = key !== 'C';
  const renewalEnd = ym(state.settings.employment?.renewalEnd); // '' = sin fecha de término
  const firstMonth = addMonths(monthStart(today), 1).slice(0, 7);

  // ---- Punto de partida (fin de este mes) ----
  let liquidity = pos.liquidity;
  const startItems = [];
  const pendObl = obligationsPending(state).reduce((t, o) => t + o.pending.PEN + toPen(o.pending.USD, 'USD', rate), 0);
  liquidity -= pendObl; startItems.push(['Obligaciones pendientes de pago', -pendObl]);
  const decEnd = monthEnd(today);
  const decBudget = today < decEnd ? budgetReport(state, addDays(today, 1), decEnd).total : 0;
  liquidity -= decBudget; startItems.push(['Gastos presupuestados restantes del mes', -decBudget]);
  if (v.grati?.amount && v.grati.date && v.grati.date > today && ym(v.grati.date) <= ym(decEnd)) { liquidity += v.grati.amount; startItems.push(['Gratificación de diciembre (estimada)', v.grati.amount]); }
  let netWorth = pos.netWorth - decBudget + (startItems.find((x) => x[0].startsWith('Gratificación'))?.[1] || 0);
  let protectedAssets = pos.protectedAssets;
  const startLiquidity = liquidity;

  // Cuándo hay empleo (meses trabajados) y a qué sueldo
  const worked = (m) => {
    if (key === 'C') return !renewalEnd || m <= renewalEnd ? state.settings.monthlyIncome : 0;
    if (key === 'A') return m >= addMonths(firstMonth + '-01', v.unemployedA).slice(0, 7) ? v.newSalary : 0;
    if (key === 'B') return m >= addMonths(firstMonth + '-01', v.unemployedB).slice(0, 7) ? v.newSalary : 0;
    if (key === 'D') return v.growthStart && m >= v.growthStart ? v.growthSalary : m >= addMonths(firstMonth + '-01', v.unemployedB).slice(0, 7) ? v.newSalary : 0;
    return 0;
  };
  const working = (m) => worked(m) > 0;

  // Gastos de un mes según situación
  const unemployedCost = (v.fixedUnemployed.internet || 0) + (v.fixedUnemployed.phone || 0) + (v.fixedUnemployed.subscriptions || 0) + (v.personalMonthly || 0);
  const workCost = (m) => budgetReport(state, m + '-01', monthEnd(m + '-01')).total;

  const months = [];
  let negativeMonth = null;
  const reached = {};
  for (let i = 0; i < v.horizon; i++) {
    const m = addMonths(firstMonth + '-01', i).slice(0, 7);
    const prev = addMonths(m + '-01', -1).slice(0, 7);
    const lines = [];
    // Ingresos: sueldo del mes anterior se cobra el día 10 de este mes
    let income = 0;
    if (m === ym(v.decSalary.date)) { income += v.decSalary.amount; lines.push(['Remuneración de diciembre', v.decSalary.amount]); }
    else if (worked(prev)) { income += worked(prev); lines.push([`Remuneración de ${prev}`, worked(prev)]); }
    if (cese) {
      const liqMonth = v.liquidation.date ? ym(v.liquidation.date) : firstMonth;
      if (m === liqMonth) { const l = v.liquidation.vacaciones + v.liquidation.ctsTrunca; income += l; lines.push(['Liquidación estimada (vacaciones + CTS trunca)', l]); }
    } else if (renewalEnd && prev === renewalEnd && v.renewalLiquidation) { income += v.renewalLiquidation; lines.push([`Liquidación al ${dm(state.settings.employment.renewalEnd)} (estimada)`, v.renewalLiquidation]); }

    // Gastos ordinarios
    const ordinary = working(m) ? workCost(m) : unemployedCost;
    lines.push([working(m) ? 'Gastos ordinarios (presupuesto)' : 'Gastos mínimos sin empleo', -ordinary]);
    // Proyectos y titulación
    let projects = 0;
    for (const p of activeProjects(state)) {
      const flag = tripVar(v, p);
      if (!flag?.on) continue;
      if (m === (flag.month || ym(p.payBy || p.start))) { const amt = projectSummary(state, p).pendingPay; projects += amt; lines.push([p.name, -amt]); }
    }
    if (v.titulacion?.on && v.titulacion.month === m) { projects += v.titulacion.amount; lines.push(['Titulación y colegiatura', -v.titulacion.amount]); }
    // Cuotas de financiamiento (salida de caja, no gasto)
    let installments = 0;
    for (const fin of financings(state)) installments += remaining(state, fin).filter((q) => q.month === m).reduce((t, q) => t + q.amount, 0);
    if (installments) lines.push(['Cuotas de financiamientos', -installments]);

    liquidity += income - ordinary - projects - installments;
    netWorth += income - ordinary - projects; // pagar cuotas no cambia el patrimonio
    if (liquidity < 0 && v.useCTS && protectedAssets > 0) { const use = Math.min(protectedAssets, -liquidity); protectedAssets -= use; liquidity += use; lines.push(['Uso excepcional de CTS', use]); }
    const debt = financings(state).reduce((t, fin) => t + remaining(state, fin).filter((q) => q.month > m).reduce((a, q) => a + q.amount, 0), 0);
    if (liquidity < 0 && !negativeMonth) negativeMonth = m;
    for (const ms of state.settings.milestones || []) if (!reached[ms.name] && liquidity >= ms.amount) reached[ms.name] = m;
    months.push({ month: m, income, ordinary, projects, installments, liquidity, netWorth, debt, protectedAssets, working: working(m), lines });
  }
  // Autonomía: meses que la liquidez cubre los gastos mínimos + cuotas si no hubiera ningún ingreso nuevo
  // (solo cobros ya devengados: remuneración de diciembre y, si hay cese, liquidación). No usa la CTS.
  let pool = startLiquidity + v.decSalary.amount + (cese ? v.liquidation.vacaciones + v.liquidation.ctsTrunca : 0);
  let autonomy = 0;
  for (let i = 0; i < 120 && pool > 0; i++) {
    const m = addMonths(firstMonth + '-01', i).slice(0, 7);
    let inst = 0;
    for (const fin of financings(state)) inst += remaining(state, fin).filter((q) => q.month === m).reduce((t, q) => t + q.amount, 0);
    const need = unemployedCost + inst;
    if (need <= 0) { autonomy = null; break; }
    if (pool >= need) { pool -= need; autonomy += 1; } else { autonomy += pool / need; pool = 0; }
  }
  const cushion = state.settings.cushion;
  const belowCushion = cushion != null ? months.find((x) => x.liquidity < cushion)?.month || null : null;
  return { key, vars: v, start: { liquidity: startLiquidity, items: startItems, complete: pos.complete }, months, negativeMonth, belowCushion, reached, autonomy, warnings };
}

/** Resumen preliminar (sin saldos ni gastos, solo los conceptos listados). */
export function preliminary(state, v = { ...defaultScenarioVars(), ...(state.scenarioVars || {}) }) {
  const income = v.grati.amount + v.decSalary.amount + v.liquidation.vacaciones + v.liquidation.ctsTrunca;
  const trips = activeProjects(state).reduce((t, p) => t + personalBudget(p), 0);
  const titulacion = v.titulacion.on ? v.titulacion.amount : 0;
  const liquidity = income - trips - titulacion;
  const cts = state.accounts.find((a) => a.id === 'cts')?.opening || 0;
  const debt = financings(state).reduce((t, fin) => t + remaining(state, fin).reduce((a, q) => a + q.amount, 0), 0);
  return { income, trips, titulacion, liquidity, cts, assets: liquidity + cts, debt, netWorth: liquidity + cts - debt };
}
