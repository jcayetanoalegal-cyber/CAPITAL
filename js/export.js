// Exportaciones CSV (separador ';' y BOM para que Excel en Windows respete acentos y decimales).
import { TX_TYPES, txPen } from './ledger.js';
import { centsToInput, rateToString } from './money.js';

const cell = (v) => {
  const s = String(v ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCSV = (rows) => '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');

export function movementsCSV(s, txs = s.transactions) {
  const acc = (id) => s.accounts.find((a) => a.id === id)?.name || '';
  const cat = (id) => s.categories.find((c) => c.id === id)?.name || '';
  const fund = (id) => s.funds.find((f) => f.id === id)?.name || '';
  const ob = (id) => s.obligations.find((o) => o.id === id)?.title || '';
  const rows = [['Fecha', 'Tipo', 'Descripción', 'Categoría', 'Cuenta origen', 'Cuenta destino', 'Importe', 'Moneda', 'Importe recibido', 'Moneda recibida', 'Comisión', 'Moneda comisión', 'Tipo de cambio', 'Equivalente PEN (gasto/ingreso)', 'Ubicación', 'Proveedor', 'Fondo usado', 'Obligación', 'ID']];
  for (const t of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    const eq = t.type === 'expense' || t.type === 'income' ? centsToInput(txPen(t, s)) : '';
    rows.push([t.date, TX_TYPES[t.type], t.description || '', cat(t.category), acc(t.accountId), acc(t.toAccountId), centsToInput(t.amount), t.currency, t.toAmount != null ? centsToInput(t.toAmount) : '', t.toCurrency || '', t.fee?.amount ? centsToInput(t.fee.amount) : '', t.fee?.currency || '', t.fxRate ? rateToString(t.fxRate) : '', eq, t.location || '', t.provider || '', fund(t.fundId), ob(t.obligationId), t.id]);
  }
  return toCSV(rows);
}

export function reportCSV(s, report) {
  const cat = (id) => s.categories.find((c) => c.id === id)?.name || id;
  const rows = [['Periodo', `${report.from} a ${report.to}`], [], ['Categoría', 'Presupuesto PEN', 'Ejecutado PEN', 'Diferencia PEN']];
  for (const c of report.categories) rows.push([cat(c.category), centsToInput(c.budget), centsToInput(c.spent), centsToInput(c.budget - c.spent)]);
  rows.push(['TOTAL', centsToInput(report.total), centsToInput(report.spent), centsToInput(report.remaining)]);
  rows.push([], ['Ingresos', centsToInput(report.income)], ['Gastos', centsToInput(report.expense)], ['Ahorro efectivo', centsToInput(report.income - report.expense)]);
  rows.push([], ['Ciudad', 'Gasto PEN']);
  for (const [k, v] of Object.entries(report.results.byCity)) rows.push([k, centsToInput(v)]);
  return toCSV(rows);
}
