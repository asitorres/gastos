// Cálculos de las metas de ahorro. Cada meta guarda lo añadido (positivo) y lo retirado (negativo).
import { MAXIMO } from './dinero.js';
import { diasDelMes, diasEntre, esFecha, partes, sumarMeses } from './fechas.js';

export const ahorrado = (meta) => meta.aportes.reduce((a, x) => a + x.importe, 0);

// Lanza un error con el motivo si la meta no se puede guardar.
export function comprobarMeta(m) {
  if (!m?.id || typeof m.id !== 'string') throw new Error('Falta el identificador.');
  if (typeof m.nombre !== 'string' || !m.nombre.trim()) throw new Error('Escribe un nombre.');
  if (!Number.isSafeInteger(m.importe) || m.importe <= 0 || m.importe > MAXIMO) throw new Error('El importe no es válido.');
  if (!esFecha(m.fecha)) throw new Error('La fecha no es válida.');
  if (!Array.isArray(m.aportes)) throw new Error('Faltan los movimientos de la meta.');
  const ids = new Set();
  for (const a of m.aportes) {
    if (!a?.id || typeof a.id !== 'string' || ids.has(a.id)) throw new Error('Hay datos repetidos o sin identificar.');
    ids.add(a.id);
    if (!Number.isSafeInteger(a.importe) || !a.importe || Math.abs(a.importe) > MAXIMO) throw new Error('El importe no es válido.');
    if (!esFecha(a.fecha)) throw new Error('La fecha no es válida.');
  }
  const total = ahorrado(m);
  if (total < 0) throw new Error('No puedes retirar más de lo que hay ahorrado.');
  if (total > MAXIMO) throw new Error('El ahorro es demasiado grande.');
}

// Meses que quedan, contando como entero el que está a medias. Como mínimo, 1.
export function mesesHasta(dia, fecha) {
  const a = partes(dia);
  const b = partes(fecha);
  const sobra = b.dia > a.dia && a.dia < diasDelMes(a.anio, a.mes) ? 1 : 0;
  return Math.max(1, (b.anio - a.anio) * 12 + b.mes - a.mes + sobra);
}

// Cómo va la meta en un día: { total, falta, dias, meses, alMes }. alMes se redondea hacia arriba, al céntimo.
export function plan(meta, dia) {
  const total = ahorrado(meta);
  const falta = Math.max(0, meta.importe - total);
  const dias = diasEntre(dia, meta.fecha);
  const meses = dias < 0 ? 0 : mesesHasta(dia, meta.fecha);
  return { total, falta, dias, meses, alMes: meses ? Math.ceil(falta / meses) : 0 };
}

// Primero las pendientes, de la fecha más cercana a la más lejana; las conseguidas, al final.
export const ordenar = (metas) => [...metas].sort((a, b) => {
  const [x, y] = [a, b].map((m) => (ahorrado(m) >= m.importe ? 1 : 0));
  return x - y || (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.creado - b.creado);
});

// El mismo día del año que viene; el 29 de febrero pasa al 28.
export function dentroDeUnAnio(dia) {
  const mes = sumarMeses(dia.slice(0, 7), 12);
  const [anio, m] = mes.split('-').map(Number);
  return `${mes}-${String(Math.min(partes(dia).dia, diasDelMes(anio, m))).padStart(2, '0')}`;
}
