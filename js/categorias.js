// Categorías propias: crear, cambiar nombre e icono, y borrar pasando sus movimientos a otra.
import { anotarCambio, cambio, estado, recargar } from './estado.js';
import { $, avisarError, crear, hayDeshacerPendiente, hecho, plural, preguntar, quitarHecho } from './ui.js';
import { borrarCategoria, guardarCategoria } from './datos.js';
import { ELEGIBLES, icono } from './iconos.js';
import { normalizar } from './historial.js';
import { releer } from './hoja.js';

let actual = null;
let incierto = false; // El último intento pudo llegar a guardarse.

export function pintarCategoriasAjustes() {
  const cuantos = new Map();
  for (const m of estado.movimientos) cuantos.set(m.categoria, (cuantos.get(m.categoria) || 0) + 1);
  for (const tipo of ['gasto', 'ingreso']) {
    $(`cat-${tipo}`).replaceChildren(...[...estado.categorias.values()].filter((c) => c.tipo === tipo).map((c) => {
      const b = crear('button', 'fila');
      b.type = 'button';
      const n = crear('span', 'nombre');
      n.append(icono(c.icono), crear('span', '', c.nombre));
      b.append(n, crear('span', 'valor', plural(cuantos.get(c.id) || 0, 'movimiento', 'movimientos')));
      b.onclick = () => abrir(c);
      return b;
    }));
  }
}

$('iconos').append(...ELEGIBLES.map((nombre, n) => {
  const l = crear('label');
  const i = crear('input');
  i.type = 'radio';
  i.name = 'icono';
  i.value = nombre;
  i.setAttribute('aria-label', `Icono ${n + 1}: ${nombre}`);
  l.append(i, icono(nombre));
  return l;
}));

function abrir(c, tipo) {
  if (!estado.listo || hayDeshacerPendiente()) return;
  quitarHecho();
  $('form-cat').reset();
  actual = c ?? { id: crypto.randomUUID(), tipo, icono: 'puntos' };
  $('titulo-cat').textContent = c ? 'Editar categoría' : `Nueva categoría de ${tipo}`;
  $('nombre-cat').value = c?.nombre ?? '';
  document.querySelector(`#iconos input[value="${CSS.escape(actual.icono)}"]`).checked = true;
  $('error-cat').textContent = '';
  incierto = false;
  const iguales = [...estado.categorias.values()].filter((x) => x.tipo === actual.tipo);
  $('borrar-cat').hidden = !c || iguales.length < 2;
  ocupado(false);
  $('hoja-cat').showModal();
  $(c ? 'titulo-cat' : 'nombre-cat').focus();
}

function ocupado(si) {
  for (const b of ['guardar-cat', 'cancelar-cat', 'borrar-cat']) $(b).disabled = si;
}

function cerrar() {
  if ($('guardar-cat').disabled) return;
  $('hoja-cat').close();
  if (incierto) releer();
}

async function guardar(e) {
  e.preventDefault();
  if ($('guardar-cat').disabled) return;
  const nombre = $('nombre-cat').value.replace(/\s+/g, ' ').trim();
  const repetida = [...estado.categorias.values()].some((c) => c.id !== actual.id && c.tipo === actual.tipo && normalizar(c.nombre) === normalizar(nombre));
  const error = !nombre ? 'Escribe un nombre.' : repetida ? 'Ya hay una categoría con ese nombre.' : '';
  $('error-cat').textContent = error;
  if (error) return $('nombre-cat').focus();

  const orden = actual.orden ?? Math.max(-1, ...[...estado.categorias.values()].map((c) => c.orden)) + 1;
  const categoria = { ...actual, nombre, orden, icono: new FormData($('form-cat')).get('icono') };
  ocupado(true);
  try {
    await guardarCategoria(categoria);
    anotarCambio();
    estado.categorias.set(categoria.id, categoria);
    $('hoja-cat').close();
    cambio();
    hecho('Categoría guardada');
  } catch (fallo) {
    console.error(fallo);
    incierto ||= Boolean(fallo?.incierto);
    $('error-cat').textContent = incierto
      ? 'No se sabe si se ha guardado. Toca Guardar otra vez: no se duplicará.'
      : 'No se ha podido guardar. Inténtalo otra vez.';
  } finally {
    ocupado(false);
  }
}

async function borrar() {
  const c = actual;
  const suyos = estado.movimientos.filter((m) => m.categoria === c.id).length;
  const repetidos = estado.recurrentes.filter((x) => x.categoria === c.id).length;
  const tiene = [suyos && plural(suyos, 'movimiento', 'movimientos'), repetidos && plural(repetidos, 'cobro que se repite', 'cobros que se repiten')].filter(Boolean).join(' y ');
  const otras = [...estado.categorias.values()].filter((x) => x.tipo === c.tipo && x.id !== c.id);
  const elegir = crear('select');
  elegir.setAttribute('aria-label', 'Categoría de destino');
  const vacia = crear('option', '', 'Elige una categoría');
  vacia.value = '';
  elegir.append(vacia, ...otras.map((x) => {
    const o = crear('option', '', x.nombre);
    o.value = x.id;
    return o;
  }));

  const limite = estado.ajustes.get('presupuesto')?.categorias?.[c.id] ? ' Su presupuesto se quita.' : '';
  let destino = otras[0].id;
  if (tiene) {
    const pregunta = preguntar({
      titulo: `Borrar «${c.nombre}»`,
      texto: `Tiene ${tiene}. ¿A qué categoría ${suyos + repetidos === 1 ? 'pasa' : 'pasan'}?${limite}`,
      contenido: elegir,
      botones: [{ texto: 'Pasar y borrar', valor: 'si', principal: true }],
    });
    const seguir = document.querySelector('.cuadro .principal');
    seguir.disabled = true;
    elegir.onchange = () => { seguir.disabled = !elegir.value; };
    if (!(await pregunta)) return;
    destino = elegir.value;
  } else if (!(await preguntar({
    titulo: `Borrar «${c.nombre}»`,
    texto: `No tiene movimientos.${limite}`,
    botones: [{ texto: 'Borrar', valor: 'si', principal: true }],
  }))) return;

  ocupado(true);
  try {
    await borrarCategoria(c.id, destino);
    $('hoja-cat').close();
    await recargar('Categoría borrada');
  } catch (fallo) {
    console.error(fallo);
    $('hoja-cat').close();
    avisarError('No se ha podido borrar la categoría. Comprueba la lista.');
    releer();
  } finally {
    ocupado(false);
  }
}

$('form-cat').onsubmit = guardar;
$('cancelar-cat').onclick = cerrar;
$('borrar-cat').onclick = borrar;
$('hoja-cat').oncancel = (e) => { if (e.target === $('hoja-cat')) { e.preventDefault(); cerrar(); } };
for (const b of document.querySelectorAll('[data-nueva]')) b.onclick = () => abrir(null, b.dataset.nueva);
