// Hoja para añadir, editar y borrar un movimiento.
import { cambio, estado, ponerMovimiento, quitarMovimiento } from './estado.js';
import { $, avisarDeshacer, crear, hayDeshacerPendiente, hecho, quitarHecho } from './ui.js';
import { borrarMovimiento, guardarMovimiento } from './datos.js';
import { escribirImporte, leerImporte } from './dinero.js';
import { esFecha, hoy } from './fechas.js';
import { icono, iconoDe, rotulo } from './iconos.js';

let original = null; // El movimiento que se edita, o null si es nuevo.
let borrador = null;
let fechaPuesta = ''; // La fecha que puso la app; si sigue igual, el usuario no la ha elegido.
let incierto = false; // El último intento pudo llegar a guardarse.

export function pintarCategorias() {
  const elegida = new FormData($('formulario')).get('categoria');
  const grupos = [['gasto', 'Gasto'], ['ingreso', 'Ingreso']].map(([tipo, titulo]) => {
    const f = crear('fieldset');
    const r = crear('div', 'rejilla');
    f.append(crear('legend', '', titulo), r);
    for (const c of estado.categorias.values()) {
      // Una oculta solo se ve si es la del movimiento que se edita.
      if (c.tipo !== tipo || (c.oculta && c.id !== elegida && c.id !== original?.categoria)) continue;
      const l = crear('label');
      const i = crear('input');
      i.type = 'radio';
      i.name = 'categoria';
      i.value = c.id;
      i.checked = c.id === elegida;
      i.setAttribute('aria-label', `${titulo}: ${c.nombre}`);
      l.append(i, iconoDe(c), rotulo(c.nombre));
      r.append(l);
    }
    const mas = crear('button');
    mas.type = 'button';
    mas.dataset.mas = tipo;
    mas.setAttribute('aria-label', `Más categorías de ${tipo}`);
    mas.append(icono('mas'), crear('span', '', 'Más'));
    mas.onclick = () => document.dispatchEvent(new CustomEvent('mas-categorias', { detail: { tipo, elegir: ponerCategoria } }));
    r.append(mas);
    return f;
  });
  $('categorias').replaceChildren(...grupos);
}

// La elegida en el catálogo queda puesta en el movimiento.
function ponerCategoria(id) {
  const i = document.querySelector(`#categorias input[value="${CSS.escape(id)}"]`);
  if (!i) return;
  i.checked = true;
  i.focus({ preventScroll: true });
  i.parentElement.scrollIntoView({ block: 'nearest' });
  $('error').textContent = '';
}

export function abrirHoja(m = null, fecha = null) {
  if (!estado.listo || $('hoja').open || hayDeshacerPendiente()) return;
  quitarHecho();
  $('formulario').reset();
  original = m;
  // El id nace con la hoja: reintentar un guardado nunca duplica el movimiento.
  borrador = m ? { ...m } : { id: crypto.randomUUID(), creado: Date.now(), cuenta: 'personal' };
  incierto = false;
  pintarCategorias();
  fechaPuesta = m || fecha ? '' : hoy();
  $('titulo-hoja').textContent = m ? 'Editar movimiento' : 'Nuevo movimiento';
  $('borrar').hidden = !m;
  $('fecha').value = m ? m.fecha : fecha ?? fechaPuesta;
  if (m) {
    $('importe').value = escribirImporte(m.importe).replace(/\s*€/, '');
    $('nota').value = m.nota ?? '';
    const r = document.querySelector(`#categorias input[value="${CSS.escape(m.categoria)}"]`);
    if (r) r.checked = true;
  }
  $('error').textContent = '';
  $('lectura').textContent = '';
  ocupado(false);
  $('hoja').showModal();
  $('hoja').querySelector('.cuerpo').scrollTop = 0;
  // Al añadir, el teclado se abre dentro del mismo toque. Al editar no, para ver la hoja entera.
  $(m ? 'titulo-hoja' : 'importe').focus();
}

function leerFormulario() {
  const { centimos, error } = leerImporte($('importe').value);
  if (!centimos) return { error: error || 'Escribe el importe.', campo: 'importe' };
  const categoria = estado.categorias.get(new FormData($('formulario')).get('categoria'));
  if (!categoria) return { error: 'Elige una categoría.' };
  const fecha = $('fecha').value;
  if (!esFecha(fecha)) return { error: 'Elige una fecha válida.', campo: 'fecha' };
  return {
    movimiento: {
      ...borrador,
      tipo: categoria.tipo,
      categoria: categoria.id,
      importe: centimos,
      fecha,
      nota: $('nota').value.trim(),
    },
  };
}

// Mientras se guarda no se puede cerrar la hoja ni repetir.
function ocupado(si) {
  for (const b of ['guardar', 'cancelar', 'borrar']) $(b).disabled = si;
}

function cerrar() {
  if ($('guardar').disabled) return;
  $('hoja').close();
  if (incierto) releer();
}

// No se puede añadir nada hasta saber qué quedó guardado.
export async function releer() {
  estado.listo = false;
  document.dispatchEvent(new Event('releer'));
}

async function escribir(tarea, verbo) {
  ocupado(true);
  try {
    await tarea();
    return true;
  } catch (fallo) {
    console.error(fallo);
    incierto ||= Boolean(fallo?.incierto);
    $('error').textContent = incierto
      ? `No se sabe si se ha ${verbo === 'guardar' ? 'guardado. Toca Guardar' : 'borrado. Toca Borrar'} otra vez: no se duplicará.`
      : fallo?.name === 'QuotaExceededError' ? 'No se ha guardado: el iPhone no tiene espacio libre.'
      : `No se ha podido ${verbo}. Inténtalo otra vez.`;
    return false;
  } finally {
    ocupado(false);
  }
}

async function guardar(e) {
  e.preventDefault();
  if ($('guardar').disabled) return;
  const { movimiento, error, campo } = leerFormulario();
  $('error').textContent = error || '';
  if (error) {
    if (campo === 'importe') $('lectura').textContent = ''; // El aviso sale una sola vez.
    if (campo) $(campo).focus();
    return;
  }
  const antes = original;
  if (!(await escribir(() => guardarMovimiento(movimiento), 'guardar'))) return;
  ponerMovimiento(movimiento);
  $('hoja').close();
  cambio({ nuevo: movimiento.id, conservar: true });
  const que = movimiento.tipo === 'gasto' ? 'Gasto' : 'Ingreso';
  hecho(`${que} ${antes ? 'cambiado' : 'guardado'}: ${escribirImporte(movimiento.importe)}`,
    () => (antes ? reponer(antes) : retirar(movimiento.id)));
}

async function borrar() {
  const antes = original;
  if (!antes || $('borrar').disabled) return;
  if (!(await escribir(() => borrarMovimiento(antes.id), 'borrar'))) return;
  quitarMovimiento(antes.id);
  $('hoja').close();
  cambio({ conservar: true });
  hecho(`${antes.tipo === 'gasto' ? 'Gasto' : 'Ingreso'} borrado: ${escribirImporte(antes.importe)}`, () => reponer(antes));
}

/* Deshacer */

export async function deshacer(tarea, enMemoria, nuevo) {
  if (!estado.listo) {
    // Lo que se quiere recuperar solo está aquí: el aviso se mantiene.
    avisarDeshacer('Tus datos aún no están listos. Reinténtalo.', () => deshacer(tarea, enMemoria, nuevo));
    return;
  }
  estado.listo = false; // Nada puede cambiar hasta que termine.
  try {
    await tarea();
    estado.listo = true;
    enMemoria();
    cambio({ nuevo, conservar: true });
    hecho('Deshecho');
  } catch (fallo) {
    console.error(fallo);
    estado.listo = true;
    avisarDeshacer('No se ha podido deshacer.', () => deshacer(tarea, enMemoria, nuevo));
    if (fallo?.incierto) releer();
  }
}
const reponer = (m) => deshacer(() => guardarMovimiento(m), () => ponerMovimiento(m), m.id);
const retirar = (id) => deshacer(() => borrarMovimiento(id), () => quitarMovimiento(id));

/* Eventos */

$('cancelar').onclick = cerrar;
$('hoja').oncancel = (e) => { e.preventDefault(); cerrar(); };
$('formulario').onsubmit = guardar;
$('borrar').onclick = borrar;
$('importe').oninput = () => {
  const { centimos, error } = leerImporte($('importe').value);
  const leido = centimos ? escribirImporte(centimos) : error;
  // Solo ayuda si difiere de lo escrito.
  $('lectura').textContent = leido === `${$('importe').value.trim()}\u00a0€` ? '' : leido;
  $('error').textContent = '';
};
$('categorias').onchange = () => { $('error').textContent = ''; };

// Al volver otro día con la hoja abierta, cambia la fecha si no la eligió el usuario.
export function ponerFechaDeHoy() {
  if ($('hoja').open && fechaPuesta && $('fecha').value === fechaPuesta) fechaPuesta = $('fecha').value = hoy();
}
