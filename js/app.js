import { VERSION } from './version.js';
import { cargar, guardarMovimiento } from './datos.js';
import { escribirImporte, leerImporte } from './dinero.js';
import { esFecha, hoy, nombreDia, tituloMes } from './fechas.js';
import { icono } from './iconos.js';
import { lineaDelMes } from './linea.js';
import { eventoDePrueba } from './evento.js';

const $ = (id) => document.getElementById(id);
const TANDA = 60;

const estado = { movimientos: [], categorias: new Map(), dia: hoy(), listo: false };

function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/* ---------- Avisos ---------- */

function avisar(id, texto, boton, accion) {
  quitarAviso(id);
  const a = crear('div', 'aviso');
  a.id = id;
  a.setAttribute('role', 'alert');
  a.append(crear('p', '', texto));
  if (boton) {
    const b = crear('button', '', boton);
    b.type = 'button';
    b.onclick = accion;
    a.append(b);
  }
  $('avisos').append(a);
  if (id === 'aviso-datos' || id === 'aviso-evento') scrollTo(0, 0);
}
const quitarAviso = (id) => $(id)?.remove();

let relojHecho;
function hecho(texto) {
  $('hecho').textContent = texto;
  clearTimeout(relojHecho);
  relojHecho = setTimeout(() => { $('hecho').textContent = ''; }, 2500);
}

/* ---------- Inicio ---------- */

const porFecha = (a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.creado - a.creado);

let pintarMas = () => {};
new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) pintarMas(); }, { rootMargin: '800px' })
  .observe($('fin-lista'));

function pintarInicio(nuevo) {
  const dia = (estado.dia = hoy());
  const mes = dia.slice(0, 7);
  const delMes = estado.movimientos.filter((m) => m.fecha.startsWith(mes));
  const suma = { gasto: 0, ingreso: 0 };
  for (const m of delMes) if (m.fecha <= dia) suma[m.tipo] += m.importe;

  $('mes').textContent = tituloMes(dia);
  $('total').textContent = escribirImporte(suma.gasto);
  $('total').classList.toggle('largo', suma.gasto >= 1_000_000_00);
  $('ingresos').textContent = escribirImporte(suma.ingreso);
  $('ingresos').classList.toggle('hay', suma.ingreso > 0);
  $('linea').replaceChildren(lineaDelMes(delMes, dia));
  $('cuantos').textContent = estado.movimientos.length.toLocaleString('es-ES', { useGrouping: true });
  pintarLista(dia, nuevo);
}

function pintarLista(dia, nuevo) {
  const lista = $('lista');
  lista.replaceChildren();
  // Lo futuro va arriba, de más cercano a más lejano; después, de hoy hacia atrás.
  const futuros = estado.movimientos.filter((m) => m.fecha > dia).reverse();
  const orden = [...futuros, ...estado.movimientos.slice(futuros.length)];
  if (!orden.length) {
    lista.append(crear('p', 'vacio', 'Aún no hay movimientos. Añade el primero con el botón +.'));
  }
  let i = 0;
  let fecha = '';
  let mes = dia.slice(0, 7); // El mes actual ya es el título de la pantalla.
  let ul = null;
  pintarMas = () => {
    const hasta = Math.min(i + TANDA, orden.length);
    for (; i < hasta; i++) {
      const m = orden[i];
      if (m.fecha !== fecha) {
        fecha = m.fecha;
        if (fecha.slice(0, 7) !== mes) {
          mes = fecha.slice(0, 7);
          lista.append(crear('h2', 'mes', tituloMes(fecha)));
        }
        const s = crear('section', 'dia');
        s.append(crear('h3', '', fecha > dia ? `Próximo: ${nombreDia(fecha, dia).toLowerCase()}` : nombreDia(fecha, dia)), (ul = crear('ul')));
        lista.append(s);
      }
      ul.append(fila(m, m.id === nuevo));
    }
    // Si el final sigue a la vista, el observador no vuelve a avisar: se continúa aquí.
    if (i < orden.length && !$('inicio').hidden) {
      requestAnimationFrame(() => {
        if ($('fin-lista').getBoundingClientRect().top < innerHeight + 800) pintarMas();
      });
    }
  };
  pintarMas();
}

function fila(m, nueva) {
  const c = estado.categorias.get(m.categoria);
  const li = crear('li', nueva ? 'mov nuevo' : 'mov');
  const que = crear('div', 'que', c?.nombre ?? 'Sin categoría');
  if (m.nota) que.append(crear('small', '', m.nota));
  const ingreso = m.tipo === 'ingreso';
  li.append(icono(c?.icono), que, crear('span', `cuanto ${m.tipo}`, escribirImporte(m.importe, ingreso ? '+' : '−')));
  return li;
}

/* ---------- Navegación ---------- */

function ir(pantalla) {
  for (const p of document.querySelectorAll('.pantalla')) p.hidden = p.id !== pantalla;
  for (const b of document.querySelectorAll('nav [data-ir]')) {
    if (b.dataset.ir === pantalla) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
  if (pantalla === 'ajustes') pintarProteccion();
}

/* ---------- Añadir ---------- */

let borrador = null;
let fechaPuesta = ''; // La fecha que puso la app; si sigue igual, el usuario no la ha elegido.
let incierto = false; // El último intento pudo llegar a guardarse.

function pintarCategorias() {
  const grupos = [['gasto', 'Gasto'], ['ingreso', 'Ingreso']].map(([tipo, titulo]) => {
    const f = crear('fieldset');
    const r = crear('div', 'rejilla');
    f.append(crear('legend', '', titulo), r);
    for (const c of estado.categorias.values()) {
      if (c.tipo !== tipo) continue;
      const l = crear('label');
      const i = crear('input');
      i.type = 'radio';
      i.name = 'categoria';
      i.value = c.id;
      i.setAttribute('aria-label', `${titulo}: ${c.nombre}`);
      l.append(i, icono(c.icono), crear('span', '', c.nombre));
      r.append(l);
    }
    return f;
  });
  $('categorias').replaceChildren(...grupos);
}

function abrirHoja() {
  if (!estado.listo) return;
  $('formulario').reset();
  // El id nace con la hoja: reintentar un guardado nunca duplica el movimiento.
  borrador = { id: crypto.randomUUID(), creado: Date.now() };
  fechaPuesta = $('fecha').value = hoy();
  incierto = false;
  $('error').textContent = '';
  $('lectura').textContent = '';
  $('guardar').disabled = false;
  ajustarHoja();
  $('hoja').showModal();
  $('hoja').querySelector('.cuerpo').scrollTop = 0;
  // Dentro del mismo toque: así iOS abre el teclado.
  $('importe').focus();
}

// El teclado de iOS tapa la página sin encogerla: la hoja ocupa solo lo que queda a la vista.
function ajustarHoja() {
  const v = window.visualViewport;
  if (!v || v.scale > 1.01) return;
  const h = $('hoja');
  h.style.setProperty('--hoja-alto', `${v.height}px`);
  h.style.setProperty('--hoja-y', `${v.offsetTop}px`);
  h.classList.toggle('con-teclado', document.documentElement.clientHeight - v.height > 120);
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
      cuenta: 'personal',
      categoria: categoria.id,
      importe: centimos,
      fecha,
      nota: $('nota').value.trim(),
    },
  };
}

// Mientras se guarda no se puede cerrar la hoja ni repetir.
function ocupado(si) {
  $('guardar').disabled = si;
  $('cancelar').disabled = si;
}

function cerrarHoja() {
  if ($('guardar').disabled) return;
  $('hoja').close();
  if (incierto) {
    estado.listo = false; // No se puede añadir hasta saber qué quedó guardado.
    iniciar();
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
  ocupado(true);
  try {
    await guardarMovimiento(movimiento);
  } catch (fallo) {
    console.error(fallo);
    incierto ||= Boolean(fallo?.incierto);
    $('error').textContent = incierto
      ? 'No se sabe si se ha guardado. Toca Guardar otra vez: no se duplicará.'
      : fallo?.name === 'QuotaExceededError' ? 'No se ha guardado: el iPhone no tiene espacio libre.'
      : 'No se ha podido guardar. Toca Guardar para volver a intentarlo.';
    return;
  } finally {
    ocupado(false);
  }
  estado.movimientos = estado.movimientos.filter((m) => m.id !== movimiento.id);
  estado.movimientos.push(movimiento);
  estado.movimientos.sort(porFecha);
  $('hoja').close();
  ir('inicio');
  pintarInicio(movimiento.id);
  hecho(`${movimiento.tipo === 'gasto' ? 'Gasto' : 'Ingreso'} guardado: ${escribirImporte(movimiento.importe)}`);
}

/* ---------- Prueba de Calendario ---------- */

async function probarEvento(forma) {
  quitarAviso('aviso-evento');
  const texto = eventoDePrueba(hoy());
  const nombre = 'prueba-gastos.ics';
  try {
    if (forma === 'compartir') {
      const archivo = new File([texto], nombre, { type: 'text/calendar' });
      if (!navigator.canShare?.({ files: [archivo] })) throw new Error('Este dispositivo no permite compartir el evento.');
      await navigator.share({ files: [archivo] });
    } else if (forma === 'abrir') {
      // iOS reconoce mejor un evento con dirección propia. La sirve el service worker, sin salir del iPhone.
      if (!navigator.serviceWorker?.controller) throw new Error('El uso sin conexión aún se está preparando. Cierra la app, ábrela y repite.');
      const url = new URL(`evento/${Date.now()}.ics`, document.baseURI).href;
      await caches.delete('gastos-evento');
      const cache = await caches.open('gastos-evento');
      await cache.put(url, new Response(texto, {
        headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `inline; filename="${nombre}"` },
      }));
      location.assign(url);
    } else {
      const url = URL.createObjectURL(new Blob([texto], { type: 'text/calendar;charset=utf-8' }));
      const a = crear('a');
      a.href = url;
      a.download = nombre;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  } catch (e) {
    if (e?.name !== 'AbortError') avisar('aviso-evento', `No se ha podido crear el evento. ${e?.message ?? ''}`, 'Cerrar', () => quitarAviso('aviso-evento'));
  }
}

/* ---------- Almacenamiento y actualizaciones ---------- */

async function pintarProteccion() {
  let si = false;
  try {
    si = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false;
  } catch { /* se muestra como no protegido */ }
  $('protegidos').textContent = si ? 'Sí' : 'No garantizado';
  $('nota-protegidos').hidden = si;
}

// La caché es común a todo asitorres.github.io y otra app o iOS pueden vaciarla.
// El service worker comprueba que su copia esté completa y, si no, la repone.
const revisarCopia = (worker) => new Promise((bien) => {
  const canal = new MessageChannel();
  setTimeout(() => bien(false), 15_000);
  canal.port1.onmessage = (e) => bien(e.data);
  worker.postMessage('revisar', [canal.port2]);
});

async function prepararSinConexion() {
  const sw = navigator.serviceWorker;
  if (!sw) {
    $('sin-conexion').textContent = 'No disponible';
    return;
  }
  let recargar = false;
  sw.addEventListener('controllerchange', () => { if (recargar) location.reload(); });
  const ofrecer = (reg) => {
    if (!reg.waiting || !sw.controller) return;
    avisar('aviso-version', 'Hay una versión nueva. Tus datos no cambian.', 'Actualizar', () => {
      recargar = true;
      reg.waiting?.postMessage('activar');
    });
  };
  try {
    const reg = await sw.register('sw.js', { updateViaCache: 'none' });
    ofrecer(reg);
    const vigilar = () => {
      const n = reg.installing;
      n?.addEventListener('statechange', () => { if (n.state === 'installed') ofrecer(reg); });
    };
    vigilar();
    reg.addEventListener('updatefound', vigilar);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    await sw.ready;
    $('sin-conexion').textContent = (await revisarCopia(reg.active)) ? 'Listo' : 'Necesita conexión';
  } catch (e) {
    console.error(e);
    // Sin red, el registro anterior sigue sirviendo.
    $('sin-conexion').textContent = sw.controller ? 'Listo' : 'No se ha podido preparar';
  }
}

/* ---------- Arranque ---------- */

async function iniciar() {
  try {
    const { movimientos, categorias } = await cargar();
    estado.movimientos = movimientos.sort(porFecha);
    estado.categorias = new Map(categorias.map((c) => [c.id, c]));
    estado.listo = true;
    quitarAviso('aviso-datos');
    pintarCategorias();
    pintarInicio();
    document.documentElement.dataset.listo = '';
  } catch (e) {
    console.error(e);
    avisar('aviso-datos', 'No se han podido abrir tus datos. No se guardará nada hasta que se abran.', 'Reintentar', iniciar);
  }
}

document.querySelector('[data-ir=inicio]').prepend(icono('inicio'));
document.querySelector('[data-ir=ajustes]').prepend(icono('ajustes'));
$('anadir').append(icono('mas'));
$('version').textContent = VERSION;

for (const b of document.querySelectorAll('[data-ir]')) b.onclick = () => ir(b.dataset.ir);
for (const b of document.querySelectorAll('[data-evento]')) b.onclick = () => probarEvento(b.dataset.evento);
$('anadir').onclick = abrirHoja;
$('cancelar').onclick = cerrarHoja;
$('hoja').oncancel = (e) => { e.preventDefault(); cerrarHoja(); };
$('formulario').onsubmit = guardar;
$('importe').oninput = () => {
  const { centimos, error } = leerImporte($('importe').value);
  const leido = centimos ? escribirImporte(centimos) : error;
  // Solo ayuda si difiere de lo escrito.
  $('lectura').textContent = leido === `${$('importe').value.trim()}\u00a0€` ? '' : leido;
  $('error').textContent = '';
};
$('categorias').onchange = () => { $('error').textContent = ''; };
visualViewport?.addEventListener('resize', ajustarHoja);
visualViewport?.addEventListener('scroll', ajustarHoja);
// Al volver a la app otro día, cambia la fecha de hoy.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !estado.listo || estado.dia === hoy()) return;
  pintarInicio();
  if ($('hoja').open && $('fecha').value === fechaPuesta) fechaPuesta = $('fecha').value = hoy();
});

// En Safari sin instalar, los datos quedarían separados de los de la app instalada.
if (navigator.standalone === false) {
  avisar('aviso-instalar', 'Instálala antes de empezar: Compartir > Añadir a pantalla de inicio. Lo apuntado en Safari no pasa a la app.');
}

iniciar();
prepararSinConexion();
navigator.storage?.persist?.().catch(() => {});
