// Análisis: ingresos y gastos, categorías, evolución mensual y peso de las suscripciones.
import { estado } from './estado.js';
import { $, crear } from './ui.js';
import { escribirImporte } from './dinero.js';
import { nombreMes, sumarMeses } from './fechas.js';
import { icono, svg } from './iconos.js';

// Los gastos fijos que no son suscripciones no llevan ni servicio ni color.
const esSuscripcion = (m) => Boolean(m.recurrente && (m.servicio || m.color));

// El mes de hoy y los anteriores, hasta hoy.
export function analizar(movimientos, dia, cuantos) {
  const actual = dia.slice(0, 7);
  const meses = Array.from({ length: cuantos }, (_, n) => ({ mes: sumarMeses(actual, n - cuantos + 1), gasto: 0, ingreso: 0 }));
  const porMes = new Map(meses.map((m) => [m.mes, m]));
  const categorias = new Map();
  let gasto = 0;
  let ingreso = 0;
  let suscripciones = 0;
  for (const m of movimientos) {
    const suyo = m.fecha <= dia && porMes.get(m.fecha.slice(0, 7));
    if (!suyo) continue;
    suyo[m.tipo] += m.importe;
    if (m.tipo === 'ingreso') {
      ingreso += m.importe;
      continue;
    }
    gasto += m.importe;
    categorias.set(m.categoria, (categorias.get(m.categoria) || 0) + m.importe);
    if (esSuscripcion(m)) suscripciones += m.importe;
  }
  return {
    gasto, ingreso, suscripciones, meses,
    categorias: [...categorias].map(([id, importe]) => ({ id, importe })).sort((a, b) => b.importe - a.importe),
  };
}

export function porcentaje(parte, total) {
  if (!parte || !total) return '0 %';
  const p = (parte * 100) / total;
  if (p < 1) return '<1 %';
  return `${p > 99 && p < 100 ? 99 : Math.round(p)} %`;
}

export function barra(porcentaje, c = '') {
  const b = crear('div', `progreso ${c}`);
  b.setAttribute('aria-hidden', 'true');
  const i = crear('i');
  i.style.width = `${Math.min(100, Math.max(0, porcentaje))}%`;
  b.append(i);
  return b;
}

let cuantos = 1;

export function pintarAnalisis() {
  const a = analizar(estado.movimientos, estado.dia, cuantos);
  const balance = a.ingreso - a.gasto;
  const mayor = Math.max(a.ingreso, a.gasto, 1);
  const desde = a.meses[0].mes;
  $('rango-analisis').textContent = cuantos === 1 ? `${mayuscula(nombreMes(estado.dia))}, hasta hoy` : `De ${conAnio(desde)} a ${conAnio(a.meses.at(-1).mes)}, hasta hoy`;
  $('balance-analisis').textContent = escribirImporte(balance);
  $('balance-analisis').classList.toggle('largo', Math.abs(balance) >= 100_000_00);
  $('ingresos-frente').replaceChildren(
    ...[['Ingresos', a.ingreso, 'ingreso'], ['Gastos', a.gasto, '']].flatMap(([t, v, c]) => {
      const d = crear('div', 'linea-medida');
      d.append(crear('span', 'que', t), crear('span', `cuanto ${v ? c : ''}`, escribirImporte(v)));
      return [d, barra((v * 100) / mayor, c)];
    }));

  $('sin-gastos').hidden = a.gasto > 0;
  $('por-categoria').replaceChildren(...a.categorias.map(({ id, importe }) => {
    const c = estado.categorias.get(id);
    const li = crear('li', 'medida');
    const d = crear('div', 'linea-medida');
    d.append(icono(c?.icono), crear('span', 'que', c?.nombre ?? 'Sin categoría'), crear('span', 'parte', porcentaje(importe, a.gasto)), crear('span', 'cuanto', escribirImporte(importe)));
    li.append(d, barra((importe * 100) / a.gasto));
    return li;
  }));

  $('bloque-peso').hidden = !a.gasto;
  $('peso').textContent = porcentaje(a.suscripciones, a.gasto);
  $('barra-peso').replaceChildren(barra(a.gasto ? (a.suscripciones * 100) / a.gasto : 0));
  $('nota-peso').textContent = `${escribirImporte(a.suscripciones)} de ${escribirImporte(a.gasto)} gastados`;

  $('bloque-evolucion').hidden = cuantos === 1;
  if (cuantos > 1) {
    $('evolucion').replaceChildren(columnas(a.meses));
    $('tabla-meses').parentElement.classList.toggle('apretada', a.meses.some((m) => Math.max(m.gasto, m.ingreso) >= 100_000_00));
    $('tabla-meses').replaceChildren(...[...a.meses].reverse().map((m) => {
      const tr = crear('tr');
      const th = crear('th', '', corto(m.mes));
      th.scope = 'row';
      tr.append(th, crear('td', '', escribirImporte(m.gasto)), crear('td', m.ingreso ? 'hay' : '', escribirImporte(m.ingreso)), crear('td', '', escribirImporte(m.ingreso - m.gasto)));
      return tr;
    }));
  }
}

const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const conAnio = (mes) => `${nombreMes(`${mes}-01`)} de ${mes.slice(0, 4)}`;
const corto = (mes) => `${nombreMes(`${mes}-01`).slice(0, 3)} ${mes.slice(2, 4)}`;

// Dos columnas por mes: gasto en blanco e ingreso en verde. Las cifras van en la tabla.
function columnas(meses) {
  const ANCHO = 360;
  const BASE = 120;
  const paso = ANCHO / meses.length;
  const mayor = Math.max(1, ...meses.flatMap((m) => [m.gasto, m.ingreso]));
  const ancho = Math.min(22, paso * 0.34);
  const s = svg('svg', { viewBox: `0 0 ${ANCHO} 142`, class: 'columnas', role: 'img', 'aria-label': 'Gastos e ingresos de cada mes. Las cifras están en la tabla siguiente.' });
  s.append(svg('line', { x1: 0, x2: ANCHO, y1: BASE, y2: BASE, class: 'eje' }));
  meses.forEach((m, n) => {
    const centro = paso * (n + 0.5);
    for (const [tipo, x] of [['gasto', centro - ancho - 1], ['ingreso', centro + 1]]) {
      if (!m[tipo]) continue;
      const alto = Math.max(2, (112 * m[tipo]) / mayor);
      s.append(svg('rect', { x, y: BASE - alto, width: ancho, height: alto, rx: Math.min(2, alto / 2), class: tipo }));
    }
    const t = svg('text', { x: centro, y: 137, class: `numero${n === meses.length - 1 ? ' de-hoy' : ''}`, 'text-anchor': 'middle' });
    t.textContent = nombreMes(`${m.mes}-01`).slice(0, meses.length > 6 ? 1 : 3).toUpperCase();
    s.append(t);
  });
  return s;
}

for (const r of document.querySelectorAll('[name=periodo]')) {
  r.onchange = () => {
    cuantos = Number(r.value);
    pintarAnalisis();
  };
}
