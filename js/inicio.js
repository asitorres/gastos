// Inicio: total del mes, comparación, próximos y últimos movimientos.
import { anotarCambio, estado, sumar } from './estado.js';
import { $, avisarError, plural } from './ui.js';
import { ponerAjuste } from './datos.js';
import { preferencia } from './preferencias.js';
import { filaSuelta } from './lista.js';
import { previstos } from './recurrencia.js';
import { diferencia } from './analisis.js';
import { escribirImporte } from './dinero.js';
import { diasDelMes, mesAnterior, nombreMes, partes, sumarDias } from './fechas.js';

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
  return `${c.diferencia === 0 ? 'Lo mismo' : c.diferencia > 0 ? 'Más' : 'Menos'} ${cuando}`;
}

const VISTAS = { gastos: 'Gasto de', balance: 'Balance de', pagar: 'Por pagar en' };
let todos = false;

export function pintarInicio({ nuevo } = {}) {
  const { dia, movimientos } = estado;
  const PROXIMOS = Number(preferencia('inicio-proximos')); // 0, no se muestran.
  const ULTIMOS = Number(preferencia('inicio-ultimos'));
  const vista = VISTAS[estado.ajustes.get('vista')] ? estado.ajustes.get('vista') : 'gastos';
  const { anio, mes } = partes(dia);
  const finDeMes = `${dia.slice(0, 7)}-${diasDelMes(anio, mes)}`;
  const limite = sumarDias(dia, VENTANA);
  const porLlegar = previstos(estado.recurrentes, dia, limite > finDeMes ? limite : finDeMes);
  const apuntados = movimientos.filter((m) => m.fecha > dia).reverse();
  const pasados = movimientos.slice(apuntados.length, apuntados.length + ULTIMOS);
  const futuros = [...apuntados, ...porLlegar].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const pendiente = sumar(futuros.filter((m) => m.fecha <= finDeMes));

  const c = comparar(movimientos, dia, vista);
  const total = vista === 'pagar' ? pendiente.gasto : c.ahora;
  $('vista').value = vista;
  $('rotulo-total').textContent = `${VISTAS[vista]} ${nombreMes(dia)}`;
  $('total').textContent = escribirImporte(total);
  $('total').classList.toggle('largo', Math.abs(total) >= 100_000_00);
  $('comparacion').textContent = vista === 'pagar' ? `Hasta el ${diasDelMes(anio, mes)} de ${nombreMes(dia)}` : textoComparacion(c);
  $('diferencia').replaceChildren(...(vista === 'pagar' || !c.hayDatos ? [] : diferencia(c.diferencia, escribirImporte(Math.abs(c.diferencia)), vista === 'balance')));

  $('titulo-pendiente').textContent = `Por pagar en ${nombreMes(dia)}:`;
  $('pendiente').textContent = escribirImporte(pendiente.gasto);
  $('por-cobrar').textContent = escribirImporte(pendiente.ingreso);
  $('bloque-por-cobrar').hidden = !pendiente.ingreso;
  $('bloque-proximos').hidden = !futuros.length || !PROXIMOS;
  $('ver-proximos').hidden = futuros.length <= PROXIMOS;
  $('ver-proximos').textContent = todos ? 'Ver menos' : `Ver los ${plural(futuros.length, 'próximo', 'próximos')}`;
  $('bloque-ultimos').hidden = !pasados.length;
  $('vacio').hidden = movimientos.length > 0 || futuros.length > 0;
  const filas = (lista) => lista.map((m) => filaSuelta(m, m.id === nuevo));
  $('proximos').replaceChildren(...filas(todos ? futuros : futuros.slice(0, PROXIMOS)));
  $('ultimos').replaceChildren(...filas(pasados));
}

$('ver-proximos').onclick = () => {
  todos = !todos;
  pintarInicio();
  if (!todos) $('bloque-proximos').scrollIntoView();
};

$('vista').onchange = async () => {
  const valor = $('vista').value;
  estado.ajustes.set('vista', valor);
  pintarInicio();
  try {
    await ponerAjuste('vista', valor);
    anotarCambio();
    estado.ajustes.set('vista', valor);
  } catch {
    avisarError('No se ha podido guardar qué total prefieres ver.');
  }
};
