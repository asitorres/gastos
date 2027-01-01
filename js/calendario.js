// Calendario: los meses seguidos, con cada cobro en su día y los previstos hasta 12 meses. Al tocar un día se abre su lista.
import { estado, sumar } from './estado.js';
import { $, crear, plural } from './ui.js';
import { escribirImporte } from './dinero.js';
import { aFecha, diasDelMes, nombreDia, sumarMeses, tituloMes } from './fechas.js';
import { distintivo } from './iconos.js';
import { previstos } from './recurrencia.js';
import { fila } from './lista.js';
import { abrirHoja } from './hoja.js';

const MESES_FUTUROS = 12;
const TANDA = 12; // Meses pasados que se ven de entrada y los que añade cada toque.
const ALTO_TITULO = 48;
const ALTO_SEMANA = 56;

let pasados = TANDA;
let dia = null;
let porDia = new Map();

const mesDeHoy = () => estado.dia.slice(0, 7);

export function pintarCalendario() {
  const actual = mesDeHoy();
  const viejo = estado.movimientos.at(-1)?.fecha.slice(0, 7) ?? actual;
  const tope = sumarMeses(actual, -pasados);
  const primero = viejo > actual ? actual : viejo < tope ? tope : viejo;
  const ultimo = sumarMeses(actual, MESES_FUTUROS);
  $('meses-antes').hidden = viejo >= tope;

  porDia = new Map();
  const poner = (x) => { if (porDia.has(x.fecha)) porDia.get(x.fecha).push(x); else porDia.set(x.fecha, [x]); };
  for (const m of estado.movimientos) if (m.fecha >= primero) poner(m);
  for (const m of previstos(estado.recurrentes, estado.dia, `${ultimo}-31`)) poner(m);

  const secciones = [];
  for (let mes = primero; mes <= ultimo; mes = sumarMeses(mes, 1)) secciones.push(seccion(mes));
  $('meses').replaceChildren(...secciones);
  if ($('hoja-dia').open) pintarDia();
}

function seccion(mes) {
  const [anio, m] = mes.split('-').map(Number);
  const largo = diasDelMes(anio, m);
  const hueco = (aFecha(`${mes}-01`).getDay() + 6) % 7; // La semana empieza en lunes.
  const s = crear('section', 'mes-calendario');
  s.dataset.mes = mes;
  // Con el alto exacto, los meses que aún no se han dibujado no mueven la página.
  s.style.containIntrinsicHeight = `${ALTO_TITULO + ALTO_SEMANA * Math.ceil((hueco + largo) / 7)}px`;
  const r = crear('div', 'rejilla-mes');
  const todos = [];
  for (let d = 1; d <= largo; d++) {
    const f = `${mes}-${String(d).padStart(2, '0')}`;
    const lista = porDia.get(f) ?? [];
    todos.push(...lista);
    r.append(celda(f, d, lista));
  }
  r.firstChild.style.gridColumnStart = hueco + 1;
  const suma = sumar(todos);
  const h = crear('h2', '', tituloMes(`${mes}-01`));
  const sumas = crear('small', '', `${mes < mesDeHoy() ? 'Gastos' : 'Previsto'} ${escribirImporte(suma.gasto)}`);
  if (suma.ingreso) sumas.append(crear('span', 'hay', escribirImporte(suma.ingreso, '+')));
  h.append(sumas);
  s.append(h, r);
  return s;
}

const resumen = (s) => [s.gasto && `gastos ${escribirImporte(s.gasto)}`, s.ingreso && `ingresos ${escribirImporte(s.ingreso)}`].filter(Boolean).join(', ');

function celda(f, d, lista) {
  const b = crear('button', f === estado.dia ? 'de-hoy' : f > estado.dia ? 'futuro' : '');
  b.type = 'button';
  b.dataset.dia = f;
  const dice = resumen(sumar(lista));
  b.setAttribute('aria-label', `${nombreDia(f, estado.dia)}${dice ? `: ${dice}` : ''}`);
  b.append(crear('span', 'numero', d));
  if (lista.length) {
    // Se ve el cobro que se repite más caro; si no hay, el movimiento más caro. El resto, como número.
    const [x] = [...lista].sort((p, q) => Boolean(q.recurrente) - Boolean(p.recurrente) || q.importe - p.importe);
    const marca = crear('span', `marca ${x.tipo}`);
    marca.append(distintivo({ ...x, nombre: x.nota }, estado.categorias.get(x.categoria)));
    if (lista.length > 1) marca.append(crear('small', '', `+${lista.length - 1}`));
    b.append(marca);
  }
  return b;
}

function pintarDia() {
  const lista = porDia.get(dia) ?? [];
  const s = sumar(lista);
  $('titulo-dia').textContent = nombreDia(dia, estado.dia);
  $('suma-dia').replaceChildren(...(lista.length ? [
    crear('span', '', plural(lista.length, 'movimiento', 'movimientos')),
    crear('strong', '', escribirImporte(Math.abs(s.ingreso - s.gasto), s.ingreso > s.gasto ? '+' : '−')),
  ] : [crear('span', '', 'Sin movimientos.')]));
  $('lista-dia').replaceChildren(...lista.map((x) => fila(x, false, true)));
}

// Se coloca en el mes de hoy.
export function irAHoy() {
  document.querySelector(`[data-mes="${mesDeHoy()}"]`)?.scrollIntoView({ block: 'start' });
}

$('meses').onclick = (e) => {
  const b = e.target.closest('[data-dia]');
  if (!b || !estado.listo) return;
  dia = b.dataset.dia;
  pintarDia();
  $('hoja-dia').showModal();
};
$('ir-hoy').onclick = irAHoy;
$('meses-antes').onclick = () => {
  const falta = document.documentElement.scrollHeight - scrollY;
  pasados += TANDA;
  pintarCalendario();
  scrollTo(0, document.documentElement.scrollHeight - falta);
};
const cerrar = () => $('hoja-dia').close();
$('cerrar-dia').onclick = cerrar;
// Tocar fuera de la hoja la cierra.
$('hoja-dia').addEventListener('click', (e) => {
  if (e.target === $('hoja-dia') && e.clientY < $('hoja-dia').getBoundingClientRect().top) cerrar();
});
$('anadir-dia').onclick = () => {
  cerrar();
  abrirHoja(null, dia);
};
