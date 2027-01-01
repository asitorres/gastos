// Categorías propias: crear, cambiar nombre, icono, color y orden, ocultar, y borrar pasando sus movimientos a otra.
import { anotarCambio, cambio, estado, recargar } from './estado.js';
import { $, avisarError, crear, hayDeshacerPendiente, hecho, plural, preguntar, quitarHecho } from './ui.js';
import { borrarCategoria, guardarCategoria, guardarCategorias } from './datos.js';
import { COLORES, ELEGIBLES, icono, iconoDe } from './iconos.js';
import { normalizar } from './historial.js';
import { ordenNuevo, ponerCategorias } from './catalogo.js';
import { releer } from './hoja.js';

let actual = null;
let ordenando = false;
let moviendo = false;
let incierto = false; // El último intento pudo llegar a guardarse.

export function pintarCategoriasAjustes() {
  const cuantos = new Map();
  for (const m of estado.movimientos) cuantos.set(m.categoria, (cuantos.get(m.categoria) || 0) + 1);
  for (const tipo of ['gasto', 'ingreso']) {
    $(`cat-${tipo}`).replaceChildren(...[...estado.categorias.values()].filter((c) => c.tipo === tipo).map((c, puesto, suyas) => {
      if (ordenando) return filaOrden(c, puesto, suyas);
      const b = crear('button', 'fila');
      b.type = 'button';
      const n = crear('span', 'nombre');
      n.append(iconoDe(c), crear('span', '', c.nombre));
      if (c.oculta) b.classList.add('oculta');
      b.append(n, crear('span', 'valor', c.oculta ? 'Oculta' : plural(cuantos.get(c.id) || 0, 'movimiento', 'movimientos')));
      b.onclick = () => abrir(c);
      return b;
    }));
  }
}

function filaOrden(c, n, suyas) {
  const f = crear('div', 'fila');
  const nombre = crear('span', 'nombre');
  nombre.append(iconoDe(c), crear('span', '', c.nombre));
  const flechas = crear('span', 'flechas');
  for (const [paso, dibujo, texto] of [[-1, 'sube', 'Subir'], [1, 'baja', 'Bajar']]) {
    const b = crear('button');
    b.type = 'button';
    b.dataset.mover = `${c.id} ${paso}`;
    b.setAttribute('aria-label', `${texto} ${c.nombre}`);
    b.disabled = !suyas[n + paso];
    b.append(icono(dibujo));
    b.onclick = () => mover(suyas, n, paso);
    flechas.append(b);
  }
  f.append(nombre, flechas);
  return f;
}

// Renumera todas las de su tipo: así dos con el mismo orden también se separan.
async function mover(suyas, n, paso) {
  if (moviendo || !estado.listo) return;
  moviendo = true;
  const lista = [...suyas];
  const [c] = lista.splice(n, 1);
  lista.splice(n + paso, 0, c);
  const nuevas = lista.map((x, orden) => ({ ...x, orden }));
  try {
    await guardarCategorias(nuevas);
    anotarCambio();
    ponerCategorias(...nuevas);
    cambio();
    const boton = (p) => document.querySelector(`[data-mover="${CSS.escape(`${c.id} ${p}`)}"]`);
    (boton(paso).disabled ? boton(-paso) : boton(paso)).focus();
  } catch (fallo) {
    console.error(fallo);
    avisarError('No se ha podido cambiar el orden.');
    releer();
  } finally {
    moviendo = false;
  }
}

$('ordenar').onclick = () => {
  ordenando = !ordenando;
  $('ordenar').textContent = ordenando ? 'Terminar de ordenar' : 'Ordenar';
  $('ordenar').setAttribute('aria-pressed', ordenando);
  pintarCategoriasAjustes();
};

$('colores-cat').append(...['', ...COLORES].map((c, n) => {
  const l = crear('label');
  const i = crear('input');
  i.type = 'radio';
  i.name = 'color-cat';
  i.value = c;
  i.setAttribute('aria-label', c ? `Color ${n}` : 'Sin color');
  const m = crear('span', `muestra${c ? '' : ' sin-color'}`);
  if (c) m.style.background = c;
  l.append(i, m);
  return l;
}));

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
  const color = COLORES.includes(actual.color) ? actual.color : '';
  for (const i of document.querySelectorAll('[name=color-cat]')) i.checked = i.value === color;
  $('visible-cat').checked = !actual.oculta;
  $('error-cat').textContent = '';
  incierto = false;
  // Siempre queda una a la vista de cada tipo: sin ella no se podría apuntar nada.
  const quedan = [...estado.categorias.values()].some((x) => x.tipo === actual.tipo && x.id !== actual.id && !x.oculta);
  $('borrar-cat').hidden = !c || !quedan;
  $('campo-visible').hidden = !c || !quedan;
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

  const campos = new FormData($('form-cat'));
  const categoria = { ...actual, nombre, orden: actual.orden ?? ordenNuevo(actual.tipo), icono: campos.get('icono') };
  delete categoria.color;
  delete categoria.oculta;
  if (campos.get('color-cat')) categoria.color = campos.get('color-cat');
  if (!$('visible-cat').checked) categoria.oculta = true;
  ocupado(true);
  try {
    await guardarCategoria(categoria);
    anotarCambio();
    ponerCategorias(categoria);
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

  let destino = otras[0].id;
  if (tiene) {
    const pregunta = preguntar({
      titulo: `Borrar «${c.nombre}»`,
      texto: `Tiene ${tiene}. ¿A qué categoría ${suyos + repetidos === 1 ? 'pasa' : 'pasan'}?`,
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
    texto: 'No tiene movimientos.',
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
