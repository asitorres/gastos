import { VERSION } from './version.js';
import { alCambiar, cambio, estado, recargar } from './estado.js';
import { $, avisar, hayDeshacerPendiente, numero, quitarAviso } from './ui.js';
import { hoy } from './fechas.js';
import { icono } from './iconos.js';
import { pintarInicio } from './inicio.js';
import { pintarHistorial } from './historial.js';
import { abrirHoja, pintarCategorias, ponerFechaDeHoy } from './hoja.js';
import { pintarCategoriasAjustes } from './categorias.js';
import { pintarCalendario } from './calendario.js';
import { entrarCatalogo, pintarCatalogo, pintarSuscripciones } from './suscripciones.js';
import { abrirRecurrente, despuesDeCrear, pintarCategoriasRecurrente } from './recurrentes.js';
import { pintarCopia } from './copia.js';
import { pintarAnalisis } from './analisis.js';
import { elegirMeta, pintarMeta, pintarMetas, ponerAporteDeHoy } from './metas.js';

/* ---------- Pantallas ---------- */

const pintores = {
  inicio: pintarInicio,
  historial: pintarHistorial,
  calendario: pintarCalendario,
  suscripciones: pintarSuscripciones,
  catalogo: pintarCatalogo,
  analisis: pintarAnalisis,
  metas: pintarMetas,
  meta: pintarMeta,
  ajustes: () => { $('cuantos').textContent = numero(estado.movimientos.length); },
  'ajustes-categorias': pintarCategoriasAjustes,
};
const ENCIMA = ['ajustes', 'ajustes-categorias', 'catalogo', 'analisis', 'metas', 'meta'];
const PESTANA = { catalogo: 'suscripciones', analisis: 'inicio', metas: 'inicio', meta: 'inicio' };
let pantalla = 'inicio';

// Solo se pinta la pantalla que se ve; las demás, al entrar.
alCambiar((detalle) => {
  pintarCategorias();
  pintarCategoriasRecurrente();
  pintarCopia();
  pintores[pantalla](detalle);
});

function ir(destino) {
  pantalla = destino;
  for (const p of document.querySelectorAll('.pantalla')) p.hidden = p.id !== destino;
  for (const b of document.querySelectorAll('[data-ir]')) {
    if (b.dataset.ir === destino) b.setAttribute('aria-current', 'page');
    else if (b.dataset.ir === PESTANA[destino]) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  }
  if (estado.listo) (destino === 'catalogo' ? entrarCatalogo : pintores[destino])();
  scrollTo(0, 0);
  if (destino === 'ajustes') pintarProteccion();
}

// El teclado de iOS tapa la página sin encogerla: las hojas ocupan solo lo que queda a la vista.
function ajustarHojas() {
  const v = window.visualViewport;
  if (!v || v.scale > 1.01) return;
  const raiz = document.documentElement;
  raiz.style.setProperty('--hoja-alto', `${v.height}px`);
  raiz.style.setProperty('--hoja-y', `${v.offsetTop}px`);
  raiz.classList.toggle('con-teclado', raiz.clientHeight - v.height > 120);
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
    avisar('aviso-version', 'Hay una versión nueva. Tus datos no cambian.', [['Actualizar', () => {
      if (hayDeshacerPendiente()) return; // Recargar perdería lo que se quiere recuperar.
      recargar = true;
      reg.waiting?.postMessage('activar');
    }]]);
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
    await recargar();
    quitarAviso('aviso-datos');
    document.documentElement.dataset.listo = '';
  } catch (e) {
    console.error(e);
    estado.listo = false;
    avisar('aviso-datos', 'No se han podido abrir tus datos. No se guardará nada hasta que se abran.', [['Reintentar', iniciar]]);
  }
}

for (const e of document.querySelectorAll('[data-icono]')) e.prepend(icono(e.dataset.icono));
$('version').textContent = VERSION;

// Estas pantallas se abren encima: se vuelve con el gesto de iOS o con su botón.
function abrirEncima(destino) {
  history.pushState({ pantalla: destino, encima: (history.state?.encima ?? 0) + 1 }, '');
  ir(destino);
}
$('lista-metas').onclick = (e) => {
  const b = e.target.closest('[data-meta]');
  if (!b) return;
  elegirMeta(b.dataset.meta);
  abrirEncima('meta');
};
for (const b of document.querySelectorAll('[data-ir]')) {
  b.onclick = () => {
    const destino = b.dataset.ir;
    if (b.classList.contains('volver')) return history.back();
    if (destino === pantalla) return scrollTo(0, 0);
    const encima = history.state?.encima ?? 0;
    if (ENCIMA.includes(destino)) {
      abrirEncima(destino);
    } else if (encima) {
      // Quita las pantallas de encima: el gesto de volver no debe repetirlas.
      alVolver = destino;
      history.go(-encima);
    } else {
      history.replaceState({ pantalla: destino, encima: 0 }, '');
      ir(destino);
    }
  };
}
let alVolver = null;
history.replaceState({ pantalla, encima: 0 }, '');
addEventListener('popstate', (e) => {
  if (!alVolver && document.querySelector('dialog[open]')) {
    // Con una hoja abierta no se cambia la pantalla de debajo.
    history.pushState({ pantalla, encima: (e.state?.encima ?? 0) + 1 }, '');
    return;
  }
  if (alVolver) history.replaceState({ pantalla: alVolver, encima: 0 }, '');
  ir(alVolver ?? e.state?.pantalla ?? 'inicio');
  alVolver = null;
});
$('anadir').onclick = () => abrirHoja();
document.addEventListener('click', (e) => {
  const b = e.target.closest('.mov');
  if (!b) return;
  const m = estado.movimientos.find((x) => x.id === b.dataset.id);
  const r = estado.recurrentes.find((x) => x.id === b.dataset.recurrente);
  if (m) abrirHoja(m);
  else if (r) abrirRecurrente(r);
});
document.addEventListener('releer', iniciar);
document.addEventListener('repintar', () => cambio());
// Al añadir desde el catálogo, se vuelve a la lista.
despuesDeCrear(() => { if (pantalla === 'catalogo') { alVolver = 'suscripciones'; history.back(); } });
ajustarHojas();
visualViewport?.addEventListener('resize', ajustarHojas);
visualViewport?.addEventListener('scroll', ajustarHojas);
// Al volver a la app otro día, cambia la fecha de hoy y se apuntan los cobros que han llegado.
function pasarDeDia() {
  if (document.hidden || !estado.listo || estado.alDia === hoy()) return;
  cambio();
  ponerFechaDeHoy();
  ponerAporteDeHoy();
  recargar().catch(iniciar);
}
document.addEventListener('visibilitychange', pasarDeDia);
// Y si está abierta a medianoche.
setInterval(pasarDeDia, 30_000);

// En Safari sin instalar, los datos quedarían separados de los de la app instalada.
if (navigator.standalone === false) {
  avisar('aviso-instalar', 'Instálala antes de empezar: Compartir > Añadir a pantalla de inicio. Lo apuntado en Safari no pasa a la app.');
}

iniciar();
prepararSinConexion();
navigator.storage?.persist?.().catch(() => {});
