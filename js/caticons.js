// Ícono de cada categoría (barras de Inicio, registro rápido y lista de movimientos).
import { esc } from './ui.js';

const ICON = {
  comidas: '🍽️', transporte: '🚕', vivienda: '🏠', telefonia: '📱', suscripciones: '🎬', lavanderia: '🧺', cuidado: '💈', limpieza: '🧼',
  pareja: '❤️', pasajes_terrestres: '🚌', familia: '👨‍👩‍👦', pasajes_aereos: '✈️', salud: '💊', compras: '🛍️', extraordinarios: '🚨',
  intereses: '📈', comisiones: '🏦', comisiones_cambio: '💱', otros_gastos: '📦',
  remuneracion: '💼', intereses_ganados: '🌱', dividendos: '🪙', otros_ingresos: '💵',
};

/** Emoji de la categoría o, si la creaste tú, su inicial. */
export const catIcon = (c) => ICON[c?.id] || esc((c?.name || '?').trim().slice(0, 1).toUpperCase());
