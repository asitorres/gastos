// Inicio: total del mes, comparación, línea del mes, próximos y últimos movimientos.
import { anotarCambio, estado, sumar } from './estado.js';
import { $, avisarError, plural } from './ui.js';
import { ponerAjuste } from './datos.js';
import { pintarResumenPresupuesto } from './presupuesto.js';
import { crearLista } from './lista.js';
import { previstos } from './recurrencia.js';
import { lineaDelMes } from './linea.js';
import { escribirImporte } from './dinero.js';
import { diasDelMes, mesAnterior, nombreMes, partes, sumarDias, tituloMes } from './fechas.js';

const PROXIMOS = 5;
const ULTIMOS = 5;
const VENTANA = 30; // Días de cobros previstos que se ven en Inicio; el resto, en Calendario.

// Compara con el mes anterior hasta el mismo día: así un mes a medias no parece más barato.
// El último día del mes se compara con el mes anterior entero.
export function comparar(movimientos, dia, vista) {
  const { anio, mes, dia: d } = partes(dia);
  const actual = dia.slice(0, 7);
  const previo = mesAnterior(actual);
  const [pa, pm] = previo.split('-').map(Number);
  const largo = diasDelMes(pa, pm);
  const corte = d === diasDelMes(anio, mes) ? largo : Math.min(d, largo);
  const hasta = `${previo}-${String(corte).padStart(2, '0')}`;
  const valor = (s) => (vista === 'balance' ? s.ingreso - s.gasto : s.gasto);

  const deAntes = movimientos.filter((m) => m.fecha.startsWith(previo));
  const ahora = valor(sumar(movimientos.filter((m) => m.fecha.startsWith(actual) && m.fecha <= dia)));
  const antes = valor(sumar(deAntes.filter((m) => m.fecha <= hasta)));
  const entero = corte === largo;
  return { ahora, antes, diferencia: ahora - antes, corte, entero, hasta, hayDatos: deAntes.length > 0 };
}

function textoComparacion(c) {
  const mes = nombreMes(c.hasta);
  if (!c.hayDatos) return `Sin movimientos en ${mes} para comparar`;
  const cuando = c.entero ? `que en ${mes}` : `que en ${mes} hasta el día ${c.corte}`;
  if (c.diferencia === 0) return `Lo mismo ${cuando}`;
  return `${escribirImporte(Math.abs(c.diferencia))} ${c.diferencia > 0 ? 'más' : 'menos'} ${cuando}`;
}

const proximos = crearLista($('proximos'), { cuantoFalta: true });
const ultimos = crearLista($('ultimos'));
let todos = false;

export function pintarInicio({ nuevo } = {}) {
  const { dia, movimientos } = estado;
  const vista = estado.ajustes.get('vista') === 'balance' ? 'balance' : 'gastos';
  const delMes = movimientos.filter((m) => m.fecha.startsWith(dia.slice(0, 7)));
  const { anio, mes } = partes(dia);
  const finDeMes = `${dia.slice(0, 7)}-${diasDelMes(anio, mes)}`;
  const limite = sumarDias(dia, VENTANA);
  const porLlegar = previstos(estado.recurrentes, dia, limite > finDeMes ? limite : finDeMes);
  const suma = sumar(delMes.filter((m) => m.fecha <= dia));
  const c = comparar(movimientos, dia, vista);

  $('mes').textContent = tituloMes(dia);
  document.querySelector(`[name=vista][value=${vista}]`).checked = true;
  $('rotulo-total').textContent = vista === 'balance' ? 'Ingresos menos gastos, hasta hoy' : 'Gastado este mes, hasta hoy';
  $('total').textContent = escribirImporte(c.ahora);
  $('total').classList.toggle('largo', Math.abs(c.ahora) >= 1_000_000_00);
  $('comparacion').textContent = textoComparacion(c);
  $('suma-gastos').hidden = vista === 'gastos'; // Ya es la cifra grande.
  $('gastos').textContent = escribirImporte(suma.gasto);
  $('ingresos').textContent = escribirImporte(suma.ingreso);
  $('ingresos').classList.toggle('hay', suma.ingreso > 0);
  $('linea').replaceChildren(lineaDelMes([...delMes, ...porLlegar.filter((m) => m.fecha <= finDeMes)], dia));

  const apuntados = movimientos.filter((m) => m.fecha > dia).reverse();
  const pasados = movimientos.slice(apuntados.length, apuntados.length + ULTIMOS);
  const futuros = [...apuntados, ...porLlegar].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const pendiente = sumar(futuros.filter((m) => m.fecha <= finDeMes));
  $('titulo-pendiente').textContent = `Por pagar en ${nombreMes(dia)}`;
  $('pendiente').textContent = escribirImporte(pendiente.gasto);
  $('titulo-por-cobrar').textContent = `Por cobrar en ${nombreMes(dia)}`;
  $('por-cobrar').textContent = escribirImporte(pendiente.ingreso);
  $('por-cobrar').parentElement.hidden = !pendiente.ingreso;
  pintarResumenPresupuesto();
  $('bloque-proximos').hidden = !futuros.length;
  $('ver-proximos').hidden = futuros.length <= PROXIMOS;
  $('ver-proximos').textContent = todos ? 'Ver menos' : `Ver los ${plural(futuros.length, 'próximo', 'próximos')}`;
  $('bloque-ultimos').hidden = !pasados.length;
  $('vacio').hidden = movimientos.length > 0 || futuros.length > 0;
  proximos.pintar(todos ? futuros : futuros.slice(0, PROXIMOS), { resaltar: nuevo });
  ultimos.pintar(pasados, { resaltar: nuevo });
}

$('ver-proximos').onclick = () => {
  todos = !todos;
  pintarInicio();
  if (!todos) $('bloque-proximos').scrollIntoView();
};

for (const r of document.querySelectorAll('[name=vista]')) {
  r.onchange = async () => {
    estado.ajustes.set('vista', r.value);
    pintarInicio();
    try {
      await ponerAjuste('vista', r.value);
      anotarCambio();
      estado.ajustes.set('vista', r.value);
    } catch {
      avisarError('No se ha podido guardar qué total prefieres ver.');
    }
  };
}
