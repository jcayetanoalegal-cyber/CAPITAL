// Proyectos de viaje (u otros objetivos con presupuesto propio).
// Reservar dinero (fondo) no es gasto; el gasto real se registra como movimiento con projectId.
import { txPen } from './ledger.js';
import { fundBalance } from './ledger.js';
import { sum, mulFrac } from './money.js';

export const ROLES = { usuario: 'Yo', madre: 'Madre', abuela: 'Abuela', pareja: 'Enamorada', otro: 'Otro familiar' };
export const STATUS = { planificacion: 'Planificación', cotizado: 'Cotizado', reservado: 'Reservado', pagado: 'Pagado', realizado: 'Realizado', cancelado: 'Cancelado' };

/** Política de reparto por defecto (porcentaje asumido por el usuario para cada rol). */
export const DEFAULT_POLICY = { usuario: 100, madre: 100, abuela: 100, pareja: 50, otro: 0 };

/** Presupuesto vigente del proyecto según escenario (p.ej. sin abuela usa su propio presupuesto, sin reducir 1/3). */
export function currentBudget(p) {
  const without = p.participants.some((x) => x.role === 'abuela' && x.included === false);
  if (without && p.budgetWithoutGrandma != null) return p.budgetWithoutGrandma;
  return p.budgetUpdated ?? p.budgetInitial;
}

/** Aporte personal = presupuesto conjunto × porcentaje asumido por el usuario. */
export function personalBudget(p) {
  return mulFrac(currentBudget(p), Math.round(Number(p.userSharePct ?? 100) * 100), 10000);
}

export function projectSummary(state, p) {
  const personal = personalBudget(p);
  const spentJoint = sum(state.transactions.filter((t) => t.projectId === p.id && t.type === 'expense').map((t) => txPen(t, state)));
  const reserved = p.fundId ? fundBalance(state, p.fundId) : 0;
  const committed = p.committed || 0;
  const quoted = p.quoted ?? (p.lines.some((l) => l.quoted != null) ? sum(p.lines.map((l) => l.quoted || 0)) : null);
  const pendingPay = Math.max(0, personal - spentJoint);
  const toFinance = Math.max(0, personal - spentJoint - reserved);
  return {
    p, personal, joint: currentBudget(p), spent: spentJoint, reserved, committed, quoted,
    pendingPay, toFinance,
    deviation: currentBudget(p) - p.budgetInitial,
    funded: personal ? Math.min(1, (spentJoint + reserved) / personal) : 0,
    payDate: p.payBy || p.start,
    payDateEstimated: !p.payBy,
  };
}

export const activeProjects = (state) => (state.projects || []).filter((p) => !p.archived && p.status !== 'cancelado');
