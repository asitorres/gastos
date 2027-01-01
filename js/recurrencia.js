// Cálculo de cobros que se repiten. Sin pantalla ni datos: solo fechas e importes.
import { MAXIMO } from './dinero.js';
import { diasDelMes, diasEntre, esFecha, partes, sumarDias } from './fechas.js';

export const AVISOS = [1, 2, 3, 5, 7, 14];
const MESES = { mes: 1, anio: 12 };

const dos = (n) => String(n).padStart(2, '0');
const indiceMes = (fecha) => { const { anio, mes } = partes(fecha); return anio * 12 + mes - 1; };

// Cobro número k. Se calcula siempre desde el primero: así el día 31 pasa al 28 en febrero y vuelve al 31 en marzo.
function cobro(r, k) {
  if (r.unidad === 'semana') return sumarDias(r.inicio, 7 * r.cada * k);
  const i = indiceMes(r.inicio) + MESES[r.unidad] * r.cada * k;
  const anio = Math.floor(i / 12);
  const mes = (i % 12) + 1;
  return `${anio}-${dos(mes)}-${dos(Math.min(r.dia, diasDelMes(anio, mes)))}`;
}

// Un número de cobro que seguro que no es posterior a la fecha.
function antesDe(r, fecha) {
  if (fecha <= r.inicio) return 0;
  const k = r.unidad === 'semana'
    ? Math.floor(diasEntre(r.inicio, fecha) / (7 * r.cada))
    : Math.floor((indiceMes(fecha) - indiceMes(r.inicio)) / (MESES[r.unidad] * r.cada)) - 1;
  return Math.max(0, k);
}

// Fechas de cobro entre dos días, los dos incluidos. Respeta la fecha de fin.
export function fechasEntre(r, desde, hasta) {
  const limite = r.fin && r.fin < hasta ? r.fin : hasta;
  const fechas = [];
  for (let k = antesDe(r, desde); ; k++) {
    const f = cobro(r, k);
    if (f > limite) return fechas;
    if (f >= desde) fechas.push(f);
  }
}

// Primer cobro desde una fecha (incluida), o null si ya terminó.
export function proximoCobro(r, desde) {
  for (let k = antesDe(r, desde); ; k++) {
    const f = cobro(r, k);
    if (r.fin && f > r.fin) return null;
    if (f >= desde) return f;
  }
}

// Desde qué día faltan cobros por apuntar.
export const desdePendiente = (r) => (r.generadoHasta ? sumarDias(r.generadoHasta, 1) : r.inicio);

export function movimientoDe(r, fecha, creado = 0) {
  return {
    id: `${r.id}:${fecha}`, // Siempre el mismo para el mismo cobro: no se puede duplicar.
    tipo: r.tipo, cuenta: r.cuenta, categoria: r.categoria, importe: r.importe, fecha, nota: r.nombre, creado,
    recurrente: r.id, servicio: r.servicio ?? null, color: r.color ?? null,
  };
}

// Cobros que aún no han llegado. No están guardados: se calculan.
export function previstos(recurrentes, desde, hasta) {
  const lista = [];
  for (const r of recurrentes) {
    if (r.estado !== 'activa') continue;
    const inicio = desdePendiente(r);
    for (const f of fechasEntre(r, inicio > desde ? inicio : desde, hasta)) lista.push({ ...movimientoDe(r, f), previsto: true });
  }
  return lista.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : b.importe - a.importe));
}

export function costeAnual(r) {
  const veces = { semana: 52, mes: 12, anio: 1 }[r.unidad];
  return Math.round((r.importe * veces) / r.cada);
}
export const costeMensual = (r) => Math.round(costeAnual(r) / 12);

export function textoPeriodo({ cada, unidad }) {
  if (cada === 1) return { semana: 'Semanal', mes: 'Mensual', anio: 'Anual' }[unidad];
  return `Cada ${cada} ${{ semana: 'semanas', mes: 'meses', anio: 'años' }[unidad]}`;
}

// Próximo cobro sin contar los ya apuntados.
export function siguienteCobro(r, hoy) {
  const desde = desdePendiente(r);
  return proximoCobro(r, desde > hoy ? desde : hoy);
}

// Resume lo que sale en el evento de Calendario. Si cambia, hay que corregirlo.
export function firmaEvento(r) {
  const fase = r.unidad === 'semana'
    ? diasEntre('2001-01-01', r.inicio) % (7 * r.cada)
    : indiceMes(r.inicio) % (MESES[r.unidad] * r.cada);
  return [r.nombre, r.importe, r.cada, r.unidad, r.unidad === 'semana' ? '' : r.dia, fase, r.fin ?? '', r.aviso ?? ''].join('|');
}

// Qué falta por hacer en Calendario: 'anadir', 'borrar', 'corregir', 'confirmar' o null.
// La app no puede ver Calendario: tras abrirlo, queda en 'confirmar' hasta que lo digas tú.
export function eventoPendiente(r, hoy) {
  const avisa = r.estado === 'activa' && r.aviso;
  if (!r.evento) return avisa && siguienteCobro(r, hoy) ? 'anadir' : null;
  if (!avisa) return 'borrar';
  if (r.evento !== firmaEvento(r)) return siguienteCobro(r, hoy) ? 'corregir' : 'borrar';
  return r.porConfirmar ? 'confirmar' : null;
}

export function comprobarRecurrente(r) {
  const mal = (t) => { throw new Error(t); };
  if (!r.id || typeof r.id !== 'string') mal('Falta el identificador.');
  if (typeof r.nombre !== 'string' || !r.nombre.trim()) mal('Falta el nombre.');
  if (r.tipo !== 'gasto' && r.tipo !== 'ingreso') mal('Falta el tipo.');
  if (!Number.isSafeInteger(r.importe) || r.importe <= 0 || r.importe > MAXIMO) mal('El importe no es válido.');
  if (!['semana', 'mes', 'anio'].includes(r.unidad) || !Number.isInteger(r.cada) || r.cada < 1 || r.cada > 99) mal('La periodicidad no es válida.');
  if (!esFecha(r.inicio)) mal('La fecha del próximo cobro no es válida.');
  const { anio, mes, dia } = partes(r.inicio);
  if (!Number.isInteger(r.dia) || r.dia > 31 || r.dia < dia || (r.dia > dia && dia !== diasDelMes(anio, mes))) mal('El día de cobro no es válido.');
  if (r.fin != null && (!esFecha(r.fin) || r.fin < r.inicio)) mal('La fecha de fin es anterior al próximo cobro.');
  if (!['activa', 'pausada', 'cancelada'].includes(r.estado)) mal('El estado no es válido.');
  if (r.generadoHasta != null && !esFecha(r.generadoHasta)) mal('La fecha del último cobro no es válida.');
  // Sin este límite, una copia manipulada podría no terminar nunca de calcularse.
  for (const f of [r.inicio, r.fin, r.generadoHasta]) if (f != null && (f < '1970-01-01' || f > '2199-12-31')) mal('La fecha está fuera de rango.');
  if (r.evento != null && typeof r.evento !== 'string') mal('El evento no es válido.');
  if (r.aviso != null && !AVISOS.includes(r.aviso)) mal('El aviso no es válido.');
}
