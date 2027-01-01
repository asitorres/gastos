// Calendario mensual: cada cobro en su día, con los previstos hasta 12 meses.
import { estado, sumar } from './estado.js';
import { $, crear } from './ui.js';
import { escribirImporte } from './dinero.js';
import { diasDelMes, nombreDia, sumarMeses, tituloMes, aFecha } from './fechas.js';
import { icono, insignia } from './iconos.js';
import { previstos } from './recurrencia.js';
import { fila } from './lista.js';
import { abrirHoja } from './hoja.js';

const MESES_FUTUROS = 12;

let mes = null;
let dia = null;

const mesDeHoy = () => estado.dia.slice(0, 7);

export function pintarCalendario({ nuevo } = {}) {
  mes ??= mesDeHoy();
  if (!dia?.startsWith(mes)) dia = mes === mesDeHoy() ? estado.dia : `${mes}-01`;
  const [anio, m] = mes.split('-').map(Number);
  const largo = diasDelMes(anio, m);
  const primero = `${mes}-01`;
  const ultimo = `${mes}-${largo}`;
  const reales = estado.movimientos.filter((x) => x.fecha.startsWith(mes));
  const todos = [...reales, ...previstos(estado.recurrentes, primero > estado.dia ? primero : estado.dia, ultimo)];

  $('titulo-calendario').textContent = tituloMes(primero);
  pintarSumas(reales, todos);

  const porDia = new Map();
  for (const x of todos) {
    if (!porDia.has(x.fecha)) porDia.set(x.fecha, []);
    porDia.get(x.fecha).push(x);
  }
  const celdas = [];
  for (let d = 1; d <= largo; d++) {
    const f = `${mes}-${String(d).padStart(2, '0')}`;
    celdas.push(celda(f, d, porDia.get(f) ?? []));
  }
  // La semana empieza en lunes.
  celdas[0].style.gridColumnStart = ((aFecha(primero).getDay() + 6) % 7) + 1;
  $('rejilla-mes').replaceChildren(...celdas);

  const delDia = porDia.get(dia) ?? [];
  $('titulo-dia').textContent = nombreDia(dia, estado.dia);
  $('lista-dia').replaceChildren(...delDia.map((x) => fila(x, x.id === nuevo, true)));
  if (!delDia.length) $('lista-dia').append(crear('li', 'vacio', 'Sin movimientos.'));

  const viejo = estado.movimientos.at(-1)?.fecha.slice(0, 7) ?? mesDeHoy();
  $('mes-anterior').disabled = mes <= (viejo < mesDeHoy() ? viejo : mesDeHoy());
  $('mes-siguiente').disabled = mes >= sumarMeses(mesDeHoy(), MESES_FUTUROS);
  $('mes-hoy').style.visibility = mes === mesDeHoy() && dia === estado.dia ? 'hidden' : '';
}

function pintarSumas(reales, todos) {
  const s = sumar(todos);
  const pares = [];
  if (mes < mesDeHoy()) pares.push(['Gastos', s.gasto]);
  else if (mes > mesDeHoy()) pares.push(['Gasto previsto', s.gasto]);
  else pares.push(['Gastado hasta hoy', sumar(reales.filter((x) => x.fecha <= estado.dia)).gasto], ['Previsto a fin de mes', s.gasto]);
  if (s.ingreso && pares.length < 2) pares.push([mes > mesDeHoy() ? 'Ingreso previsto' : 'Ingresos', s.ingreso, 'hay']);
  $('sumas-calendario').replaceChildren(...pares.map(([t, v, clase]) => {
    const d = crear('div');
    d.append(crear('dt', '', t), crear('dd', clase, escribirImporte(v)));
    return d;
  }));
}

function celda(f, d, lista) {
  const b = crear('button', f === estado.dia ? 'de-hoy' : '');
  b.type = 'button';
  b.setAttribute('aria-pressed', String(f === dia));
  const s = sumar(lista);
  const dice = [s.gasto && `gastos ${escribirImporte(s.gasto)}`, s.ingreso && `ingresos ${escribirImporte(s.ingreso)}`].filter(Boolean).join(', ');
  b.setAttribute('aria-label', `${nombreDia(f, estado.dia)}${dice ? `: ${dice}` : ''}`);
  b.append(crear('span', 'numero', d));
  if (lista.length) {
    // Se ve el cobro que se repite más caro; si no hay, el movimiento más caro. El resto, como número.
    const [x] = [...lista].sort((p, q) => Boolean(q.recurrente) - Boolean(p.recurrente) || q.importe - p.importe);
    const marca = crear('span', `marca ${x.tipo}${x.previsto || x.fecha > estado.dia ? ' futuro' : ''}`);
    marca.append(x.servicio || x.color ? insignia({ ...x, nombre: x.nota }) : icono(estado.categorias.get(x.categoria)?.icono));
    if (lista.length > 1) marca.append(crear('small', '', `+${lista.length - 1}`));
    b.append(marca);
  }
  b.onclick = () => {
    dia = f;
    pintarCalendario();
    $('rejilla-mes').querySelector('[aria-pressed=true]').focus({ preventScroll: true });
  };
  return b;
}

const mover = (n) => () => {
  mes = sumarMeses(mes, n);
  pintarCalendario();
};
$('mes-anterior').onclick = mover(-1);
$('mes-siguiente').onclick = mover(1);
$('mes-hoy').onclick = () => {
  mes = mesDeHoy();
  dia = estado.dia;
  pintarCalendario();
};
$('anadir-dia').onclick = () => abrirHoja(null, dia);
