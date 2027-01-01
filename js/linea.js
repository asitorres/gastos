// La línea del mes: del día 1 al último, con los movimientos en su día y una marca en hoy.
import { svg } from './iconos.js';
import { diasDelMes, nombreMes, partes } from './fechas.js';
import { escribirImporte } from './dinero.js';

const ANCHO = 360;
const BASE = 62;
const MARGEN = 12;

export function lineaDelMes(movimientos, hoy) {
  const { anio, mes, dia: diaHoy } = partes(hoy);
  const ultimo = diasDelMes(anio, mes);
  const x = (d) => MARGEN + ((d - 1) * (ANCHO - 2 * MARGEN)) / (ultimo - 1);

  const dias = new Map();
  for (const m of movimientos) {
    const d = partes(m.fecha).dia;
    const suma = dias.get(d) || { gasto: 0, ingreso: 0, repetido: {} };
    suma[m.tipo] += m.importe;
    if (m.recurrente) suma.repetido[m.tipo] = true;
    dias.set(d, suma);
  }
  const mayor = Math.max(1, ...[...dias.values()].flatMap((s) => [s.gasto, s.ingreso]));
  // Raíz cuadrada: un café se ve aunque ese mes esté el alquiler.
  const alto = (v) => 7 + 41 * Math.sqrt(v / mayor);

  const s = svg('svg', { viewBox: `0 0 ${ANCHO} 86`, class: 'linea', role: 'img' });
  const con = [...dias].sort((a, b) => a[0] - b[0]).map(([d, v]) =>
    `día ${d}: ${[v.gasto && `gasto ${escribirImporte(v.gasto)}`, v.ingreso && `ingreso ${escribirImporte(v.ingreso)}`].filter(Boolean).join(' e ')}`);
  s.setAttribute('aria-label', `Línea de ${nombreMes(hoy)}. Hoy es día ${diaHoy}. ${con.join('; ') || 'Sin movimientos'}.`);

  s.append(svg('line', { x1: x(1), x2: x(ultimo), y1: BASE, y2: BASE, class: 'eje' }));
  for (let d = 1; d <= ultimo; d++) {
    s.append(svg('line', { x1: x(d), x2: x(d), y1: BASE, y2: BASE + 4, class: 'eje' }));
  }
  s.append(svg('line', { x1: x(diaHoy), x2: x(diaHoy), y1: 4, y2: BASE + 6, class: 'hoy' }));
  // El punto sobresale de la barra más alta: hoy se ve aunque tenga movimientos.
  s.append(svg('circle', { cx: x(diaHoy), cy: 5, r: 4, class: 'punto-hoy' }));

  for (const [d, suma] of dias) {
    const dosTipos = suma.gasto && suma.ingreso;
    const separar = suma.repetido.gasto && suma.repetido.ingreso ? 5 : 2.5;
    for (const tipo of ['gasto', 'ingreso']) {
      if (!suma[tipo]) continue;
      const cx = x(d) + (dosTipos ? (tipo === 'gasto' ? -separar : separar) : 0);
      const arriba = BASE - alto(suma[tipo]);
      const g = svg('g', { class: `barra ${tipo}${d > diaHoy ? ' futuro' : ''}` });
      g.append(svg('line', { x1: cx, x2: cx, y1: BASE, y2: arriba }));
      // Un círculo distingue los cobros que se repiten.
      if (suma.repetido[tipo]) g.append(svg('circle', { cx, cy: arriba, r: 4 }));
      s.append(g);
    }
  }

  for (const d of [1, 10, 20, ultimo]) {
    if (Math.abs(d - diaHoy) > 2) s.append(rotulo(x(d), d, 'numero'));
  }
  s.append(rotulo(Math.min(Math.max(x(diaHoy), 20), ANCHO - 20), `Hoy ${diaHoy}`, 'numero de-hoy'));
  return s;
}

function rotulo(x, texto, clase) {
  const t = svg('text', { x, y: 82, class: clase, 'text-anchor': 'middle' });
  t.textContent = texto;
  return t;
}
