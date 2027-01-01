// Ficha de una suscripción o de un cobro fijo: datos, interruptor, aviso de Calendario y pagos ya hechos.
import { estado } from './estado.js';
import { $, crear, hayDeshacerPendiente, plural } from './ui.js';
import { escribirImporte } from './dinero.js';
import { distintivo } from './iconos.js';
import { costeAnual, eventoPendiente, siguienteCobro, textoPeriodo } from './recurrencia.js';
import { cuandoLlega, fechaCorta, nombreDia } from './fechas.js';
import { abrirEvento, abrirRecurrente, borrarRecurrente, cambiarEstado, darDeBaja, EXPLICA, eventoHecho } from './recurrentes.js';

const PAGOS = 12;
let actual = null;
let todos = false;
let ocupada = false;

const buscar = () => estado.recurrentes.find((r) => r.id === actual);

export function elegirFicha(id) {
  actual = id;
  todos = false;
}

export function pintarFicha() {
  const r = buscar();
  $('ficha-perdida').hidden = Boolean(r);
  $('detalle-ficha').hidden = !r;
  $('editar-ficha').hidden = !r;
  $('titulo-ficha').textContent = r && !r.suscripcion ? (r.tipo === 'ingreso' ? 'Ingreso fijo' : 'Gasto fijo') : 'Suscripción';
  if (!r) return;
  const categoria = estado.categorias.get(r.categoria);
  const proximo = r.estado === 'activa' ? siguienteCobro(r, estado.dia) : null;
  const pagos = estado.movimientos.filter((m) => m.recurrente === r.id && m.fecha <= estado.dia);

  $('insignia-ficha').replaceChildren(distintivo(r, categoria));
  $('nombre-ficha').textContent = r.nombre;
  $('cuando-ficha').textContent = r.estado === 'pausada' ? 'En pausa' : r.estado === 'cancelada' ? 'De baja' : proximo ? cuandoLlega(proximo, estado.dia) : 'Terminada';
  $('importe-ficha').textContent = escribirImporte(r.importe, r.tipo === 'ingreso' ? '+' : '−');
  $('periodo-ficha').textContent = textoPeriodo(r);
  $('proximo-ficha').textContent = proximo ? `${r.tipo === 'ingreso' ? 'Próximo ingreso' : 'Próximo pago'}: ${nombreDia(proximo, estado.dia).toLowerCase()}` : '';
  const datos = [
    ['Categoría', categoria?.nombre ?? 'Sin categoría'],
    ['Al año', escribirImporte(costeAnual(r))],
    r.fin && ['Termina', nombreDia(r.fin, estado.dia)],
    r.suscripcion && ['Aviso en Calendario', r.aviso ? `${plural(r.aviso, 'día', 'días')} antes` : 'Sin aviso'],
  ].filter(Boolean);
  $('datos-ficha').replaceChildren(...datos.map(([t, v]) => {
    const d = crear('div', 'campo');
    d.append(crear('dt', '', t), crear('dd', '', v));
    return d;
  }));
  $('activa-ficha').checked = r.estado === 'activa';
  $('baja-rec').hidden = r.estado === 'cancelada';

  const pendiente = eventoPendiente(r, estado.dia);
  const conAviso = r.estado === 'activa' && r.aviso && proximo;
  $('bloque-evento').hidden = !pendiente && !conAviso;
  $('abrir-evento').hidden = !conAviso;
  $('evento-hecho').hidden = pendiente !== 'borrar' && pendiente !== 'confirmar';
  $('evento-hecho').textContent = pendiente === 'borrar' ? 'Ya lo he borrado' : 'Ya está añadido';
  $('texto-evento').textContent = pendiente ? EXPLICA[pendiente](r) : 'El aviso está en Calendario. Si lo abres otra vez, borra antes el anterior.';

  $('bloque-pagos').hidden = !pagos.length;
  $('suma-pagos').textContent = `${plural(pagos.length, 'pago', 'pagos')}, ${escribirImporte(pagos.reduce((s, m) => s + m.importe, 0))} en total`;
  $('pagos').replaceChildren(...pagos.slice(0, todos ? undefined : PAGOS).map((m, i) => {
    const li = crear('li');
    const b = crear('button', 'mov');
    b.type = 'button';
    b.dataset.id = m.id;
    const que = crear('span', 'que', m.fecha === estado.dia ? 'Hoy' : fechaCorta(m.fecha, estado.dia));
    que.append(crear('small', '', `Pago ${pagos.length - i}`));
    b.append(que, crear('span', `cuanto ${m.tipo}`, escribirImporte(m.importe, m.tipo === 'ingreso' ? '+' : '−')));
    li.append(b);
    return li;
  }));
  $('ver-pagos').hidden = todos || pagos.length <= PAGOS;
  $('ver-pagos').textContent = `Ver los ${pagos.length} pagos`;
}

// De una en una: un doble toque no repite la acción. Si falla, la ficha vuelve a lo guardado.
const accion = (f) => async () => {
  const r = buscar();
  if (!r || ocupada) return;
  if (!estado.listo || hayDeshacerPendiente()) return pintarFicha();
  ocupada = true;
  try {
    await f(r);
  } finally {
    ocupada = false;
    pintarFicha();
  }
};

$('editar-ficha').onclick = () => { if (!ocupada && buscar()) abrirRecurrente(buscar()); };
$('activa-ficha').onchange = accion((r) => cambiarEstado(r, r.estado === 'activa' ? 'pausada' : 'activa'));
$('baja-rec').onclick = accion(darDeBaja);
$('borrar-rec').onclick = accion(async (r) => { if (await borrarRecurrente(r)) history.back(); });
$('abrir-evento').onclick = accion((r) => abrirEvento(r.id));
$('evento-hecho').onclick = accion((r) => eventoHecho(r.id));
$('ver-pagos').onclick = () => {
  todos = true;
  pintarFicha();
};
