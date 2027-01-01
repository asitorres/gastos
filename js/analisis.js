// Análisis, en tarjetas: gasto del periodo, evolución mensual, categorías, balance y peso de las suscripciones.
import { estado } from './estado.js';
import { $, crear } from './ui.js';
import { escribirImporte } from './dinero.js';
import { diasDelMes, nombreMes, partes, sumarMeses } from './fechas.js';
import { lineaDelMes } from './linea.js';
import { previstos } from './recurrencia.js';
import { icono, iconoDe, svg, tenir } from './iconos.js';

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

// Cuánto ha subido o bajado, con su flecha. Gastar menos es mejor; en el balance, tener más.
export function diferencia(cambio, texto, masEsMejor = false) {
  if (!cambio) return [];
  const s = crear('span', `diferencia ${cambio > 0 === masEsMejor ? 'mejor' : 'peor'}`);
  s.append(icono(cambio > 0 ? 'sube' : 'baja'), crear('span', 'oculto', cambio > 0 ? 'Más:' : 'Menos:'), texto);
  return [s];
}
const enPorcentaje = (ahora, antes) => {
  if (!antes) return [];
  const cambio = Math.abs(ahora - antes);
  return diferencia(ahora - antes, cambio >= antes * 10 ? '>999 %' : porcentaje(cambio, antes));
};

// El mismo tramo del periodo anterior: a mitad de mes se compara con la mitad del otro.
export function finAnterior(dia, cuantos) {
  const { anio, mes, dia: d } = partes(dia);
  const previo = sumarMeses(dia.slice(0, 7), -cuantos);
  const largo = diasDelMes(...previo.split('-').map(Number));
  return `${previo}-${String(d === diasDelMes(anio, mes) ? largo : Math.min(d, largo)).padStart(2, '0')}`;
}

let cuantos = 1;
let categoria = ''; // Filtro; vacío, todas.

export function pintarAnalisis() {
  const { dia, movimientos } = estado;
  const completo = analizar(movimientos, dia, cuantos);
  if (!estado.categorias.has(categoria)) categoria = '';
  pintarFiltro(completo.categorias.map((c) => c.id));

  const suyos = categoria ? movimientos.filter((m) => m.categoria === categoria) : movimientos;
  const a = categoria ? analizar(suyos, dia, cuantos) : completo;
  const corte = finAnterior(dia, cuantos);
  // Solo se compara si ya había datos al empezar el periodo anterior.
  const inicioAnterior = sumarMeses(a.meses[0].mes, -cuantos);
  const hayAntes = movimientos.length > 0 && movimientos.at(-1).fecha.slice(0, 7) <= inicioAnterior;
  const antes = hayAntes ? analizar(suyos, corte, cuantos) : null;

  const mes = nombreMes(dia);
  const desde = a.meses[0].mes;
  $('titulo-gasto').textContent = cuantos === 1 ? `Gasto de ${mes}` : `Gasto de ${cuantos} meses`;
  ponerTotal('gasto-analisis', a.gasto);
  $('cambio-gasto').replaceChildren(...(antes ? enPorcentaje(a.gasto, antes.gasto) : []));
  $('rango-analisis').textContent = cuantos === 1
    ? `Hasta hoy.${antes ? ` En ${nombreMes(corte)}, hasta el día ${partes(corte).dia}: ${escribirImporte(antes.gasto)}` : ''}`
    : `De ${conAnio(desde)} a hoy. Media: ${escribirImporte(Math.round(a.gasto / cuantos))} al mes`;
  const finDeMes = `${dia.slice(0, 7)}-${diasDelMes(partes(dia).anio, partes(dia).mes)}`;
  $('linea').hidden = cuantos > 1;
  $('linea').replaceChildren(...(cuantos > 1 ? [] : [lineaDelMes([
    ...suyos.filter((m) => m.fecha.startsWith(dia.slice(0, 7))),
    ...previstos(estado.recurrentes, dia, finDeMes).filter((m) => !categoria || m.categoria === categoria),
  ], dia)]));

  // Con un solo mes no habría evolución: se ven los 6 últimos.
  const { meses } = cuantos === 1 ? analizar(suyos, dia, 6) : a;
  $('evolucion').replaceChildren(columnas(meses));
  document.querySelector('#analisis .leyenda').hidden = Boolean(categoria);
  $('cifras').hidden = Boolean(categoria);
  $('tabla-meses').parentElement.classList.toggle('apretada', meses.some((m) => Math.max(m.gasto, m.ingreso) >= 10_000_00));
  $('tabla-meses').replaceChildren(...[...meses].reverse().map((m) => {
    const tr = crear('tr');
    const th = crear('th', '', corto(m.mes));
    th.scope = 'row';
    tr.append(th, crear('td', '', escribirImporte(m.gasto)), crear('td', m.ingreso ? 'hay' : '', escribirImporte(m.ingreso)), crear('td', '', escribirImporte(m.ingreso - m.gasto)));
    return tr;
  }));

  for (const t of ['bloque-categorias', 'bloque-balance', 'bloque-peso']) $(t).hidden = Boolean(categoria);
  if (categoria) return;

  $('sin-gastos').hidden = a.gasto > 0;
  $('nota-categorias').hidden = !antes || !a.gasto;
  const deAntes = new Map(antes?.categorias.map((c) => [c.id, c.importe]));
  $('por-categoria').replaceChildren(...a.categorias.map(({ id, importe }) => {
    const c = estado.categorias.get(id);
    const li = crear('li', 'medida');
    const d = crear('div', 'linea-medida');
    d.append(iconoDe(c), crear('span', 'que', c?.nombre ?? 'Sin categoría'), ...enPorcentaje(importe, deAntes.get(id)), crear('span', 'cuanto', escribirImporte(importe)));
    const b = barra((importe * 100) / a.gasto);
    tenir(b, c);
    li.append(d, b);
    return li;
  }));

  const mayor = Math.max(a.ingreso, a.gasto, 1);
  ponerTotal('balance-analisis', a.ingreso - a.gasto);
  $('ingresos-frente').replaceChildren(
    ...[['Ingresos', a.ingreso, 'ingreso'], ['Gastos', a.gasto, '']].flatMap(([t, v, c]) => {
      const d = crear('div', 'linea-medida');
      d.append(crear('span', 'que', t), crear('span', `cuanto ${v ? c : ''}`, escribirImporte(v)));
      return [d, barra((v * 100) / mayor, c)];
    }));

  $('bloque-peso').hidden = !a.gasto;
  $('peso').textContent = porcentaje(a.suscripciones, a.gasto);
  $('barra-peso').replaceChildren(barra(a.gasto ? (a.suscripciones * 100) / a.gasto : 0));
  $('nota-peso').textContent = `${escribirImporte(a.suscripciones)} de ${escribirImporte(a.gasto)} gastados`;
}

function ponerTotal(id, v) {
  $(id).textContent = escribirImporte(v);
  $(id).classList.toggle('largo', Math.abs(v) >= 100_000_00);
}

// Solo las categorías con gasto en el periodo, de mayor a menor, y la elegida.
function pintarFiltro(ids) {
  const caja = $('filtro-analisis');
  const lista = ['', ...ids, ...(categoria && !ids.includes(categoria) ? [categoria] : [])];
  const clave = lista.map((id) => `${id}:${estado.categorias.get(id)?.nombre}:${estado.categorias.get(id)?.icono}:${estado.categorias.get(id)?.color}`).join('|');
  caja.hidden = lista.length < 3;
  if (caja.dataset.clave !== clave) {
    const x = caja.scrollLeft;
    caja.dataset.clave = clave;
    caja.replaceChildren(...lista.map((id) => {
      const c = estado.categorias.get(id);
      const l = crear('label');
      const i = crear('input');
      i.type = 'radio';
      i.name = 'categoria-analisis';
      i.value = id;
      l.append(i, ...(id ? [iconoDe(c)] : []), crear('span', '', id ? c?.nombre ?? 'Sin categoría' : 'Todas'));
      return l;
    }));
    caja.scrollLeft = x;
  }
  for (const i of caja.querySelectorAll('input')) i.checked = i.value === categoria;
}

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

// Al abrir la app, el periodo elegido en Ajustes.
export function ponerPeriodo(valor) {
  cuantos = Number(valor);
  document.querySelector(`[name=periodo][value="${valor}"]`).checked = true;
}

for (const r of document.querySelectorAll('[name=periodo]')) {
  r.onchange = () => {
    cuantos = Number(r.value);
    pintarAnalisis();
  };
}
$('filtro-analisis').onchange = (e) => {
  categoria = e.target.value;
  pintarAnalisis();
};
