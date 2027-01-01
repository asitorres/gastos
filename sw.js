// Guarda la app entera para usarla sin conexión. Nunca toca los datos (IndexedDB).
// Al publicar cambios hay que subir VERSION aquí y en js/version.js.
const VERSION = '0.8.0';
const CACHE = `gastos-app-${VERSION}`;
const EVENTO = 'gastos-evento';
const ARCHIVOS = [
  './', 'estilos.css', 'manifest.webmanifest',
  'js/app.js', 'js/version.js', 'js/estado.js', 'js/datos.js', 'js/dinero.js', 'js/fechas.js', 'js/ui.js', 'js/iconos.js',
  'js/inicio.js', 'js/linea.js', 'js/lista.js', 'js/historial.js', 'js/hoja.js', 'js/categorias.js', 'js/catalogo.js', 'js/preferencias.js', 'js/copia.js', 'js/evento.js',
  'js/recurrencia.js', 'js/recurrentes.js', 'js/ficha.js', 'js/suscripciones.js', 'js/calendario.js', 'js/analisis.js', 'js/ahorro.js', 'js/metas.js', 'js/servicios.js', 'iconos/servicios.svg',
  'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png',
];
const INICIO = new URL('./', self.registration.scope).href;

self.addEventListener('install', (e) => {
  // 'reload' evita mezclar archivos viejos de la caché del navegador.
  e.waitUntil(guardarTodo());
});

// Todo o nada: así nunca se mezclan versiones.
async function guardarTodo() {
  const cache = await caches.open(CACHE);
  await cache.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })));
}

async function revisar() {
  const cache = await caches.open(CACHE);
  const hay = await Promise.all(ARCHIVOS.map((a) => cache.match(a)));
  if (hay.every(Boolean)) return true;
  try {
    await guardarTodo();
    return true;
  } catch {
    return false;
  }
}

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const n of await caches.keys()) {
      if (n.startsWith('gastos-') && n !== CACHE) await caches.delete(n);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'activar') self.skipWaiting();
  if (e.data === 'revisar') e.waitUntil(revisar().then((bien) => e.ports[0].postMessage(bien)));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(responder(e.request, url));
});

async function responder(peticion, url) {
  if (url.href.startsWith(`${INICIO}evento/`)) {
    const evento = await (await caches.open(EVENTO)).match(url.href);
    return evento || Response.redirect(INICIO);
  }
  const cache = await caches.open(CACHE);
  const abreInicio = peticion.mode === 'navigate' && (url.pathname === new URL(INICIO).pathname || url.pathname.endsWith('/index.html'));
  const guardado = await cache.match(abreInicio ? INICIO : peticion, { ignoreSearch: true });
  if (guardado) return guardado;
  try {
    return await fetch(peticion);
  } catch (fallo) {
    if (peticion.mode === 'navigate') return (await cache.match(INICIO)) || Response.error();
    throw fallo;
  }
}
