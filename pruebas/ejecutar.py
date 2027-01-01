#!/usr/bin/env python3
"""Pruebas de la app en Chrome, sin instalar nada. Uso: python3 pruebas/ejecutar.py
Guarda la salida y las capturas en revision/ (fuera del repositorio)."""
import base64, concurrent.futures, functools, http.server, json, os, pathlib, select, shutil, subprocess, sys, threading, time

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SALIDA = RAIZ / 'revision'
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
os.environ['TZ'] = 'Europe/Madrid'
resultados = []


def decir(t):
    print(t, flush=True)


def prueba(nombre, bien, detalle=''):
    resultados.append(bool(bien))
    decir(f"{'BIEN ' if bien else 'FALLO'} {nombre}{f' ({detalle})' if detalle != '' else ''}")


class Servidor(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.webmanifest': 'application/manifest+json'}
    roto = None
    carpeta = None  # Para servir una versión anterior
    version_sw = None  # Para simular la publicación de una versión nueva

    def translate_path(self, ruta):
        if not ruta.startswith('/gastos/'):
            return str(RAIZ / 'no-existe')
        if Servidor.carpeta:
            self.directory = Servidor.carpeta
        return super().translate_path(ruta[len('/gastos'):])

    def do_GET(self):
        ruta = self.path.split('?')[0]
        if ruta == Servidor.roto:
            return self.send_error(503)
        if Servidor.version_sw and ruta in ('/gastos/sw.js', '/gastos/js/version.js'):
            t = (RAIZ / ruta[len('/gastos/'):]).read_text().replace(VERSION, Servidor.version_sw).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Content-Length', str(len(t)))
            self.end_headers()
            self.wfile.write(t)
            return
        super().do_GET()

    def log_message(self, *a):
        pass


def servir(puerto=0):
    s = http.server.ThreadingHTTPServer(('127.0.0.1', puerto), functools.partial(Servidor, directory=str(RAIZ)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s


class Chrome:
    def __init__(self, perfil):
        self.perfil = perfil
        shutil.rmtree(perfil, ignore_errors=True)
        a, self.w = os.pipe()
        self.r, b = os.pipe()

        def preparar():
            x, y = os.dup(a), os.dup(b)
            os.dup2(x, 3)
            os.dup2(y, 4)
        self.p = subprocess.Popen(
            [CHROME, '--headless=new', '--remote-debugging-pipe', f'--user-data-dir={perfil}', '--no-first-run',
             '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
             '--disable-sync', '--use-mock-keychain', '--lang=es-ES', '--hide-scrollbars', 'about:blank'],
            preexec_fn=preparar, close_fds=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.close(a)
        os.close(b)
        self.n, self.buf, self.eventos, self.sesion = 0, b'', [], None
        destino = self.cdp('Target.createTarget', url='about:blank')['targetId']
        self.sesion = self.cdp('Target.attachToTarget', targetId=destino, flatten=True)['sessionId']
        for d in ('Page', 'Runtime', 'Network', 'Log'):
            self.cdp(f'{d}.enable')
        self.cdp('Emulation.setDeviceMetricsOverride', width=393, height=852, deviceScaleFactor=2, mobile=True)
        self.cdp('Emulation.setTouchEmulationEnabled', enabled=True)

    def leer(self, espera):
        while b'\0' not in self.buf:
            if not select.select([self.r], [], [], espera)[0]:
                return None
            trozo = os.read(self.r, 1 << 20)
            if not trozo:
                raise RuntimeError('Chrome se ha cerrado')
            self.buf += trozo
        linea, self.buf = self.buf.split(b'\0', 1)
        return json.loads(linea)

    def cdp(self, metodo, **params):
        self.n += 1
        n = self.n
        msg = {'id': n, 'method': metodo, 'params': params}
        if self.sesion:
            msg['sessionId'] = self.sesion
        os.write(self.w, json.dumps(msg).encode() + b'\0')
        while True:
            m = self.leer(30)
            if m is None:
                raise TimeoutError(metodo)
            if m.get('id') == n:
                if 'error' in m:
                    raise RuntimeError(f"{metodo}: {m['error']}")
                return m['result']
            self.eventos.append(m)

    def js(self, codigo):
        r = self.cdp('Runtime.evaluate', expression=codigo, awaitPromise=True, returnByValue=True, userGesture=True)
        if 'exceptionDetails' in r:
            raise RuntimeError(r['exceptionDetails'].get('exception', {}).get('description', str(r)))
        return r['result'].get('value')

    def esperar(self, codigo, que, segundos=10):
        fin = time.time() + segundos
        while time.time() < fin:
            try:
                if self.js(f"!!({codigo})"):
                    return True
            except RuntimeError:
                pass
            time.sleep(0.03)
        raise TimeoutError(f'No llega: {que}')

    def abrir(self, url):
        self.cdp('Page.navigate', url=url)

    def app(self, url):
        self.abrir(url)
        self.esperar("document.documentElement.dataset.listo !== undefined", 'la app')

    def tocar(self, selector):
        p = self.js(f"""(() => {{ const e = document.querySelector({json.dumps(selector)});
            e.scrollIntoView({{block: 'center'}}); const r = e.getBoundingClientRect();
            const x = r.x + r.width / 2, y = r.y + r.height / 2, t = document.elementFromPoint(x, y);
            return [x, y, !!t && (e === t || e.contains(t) || t.contains(e))]; }})()""")
        if not p[2]:
            raise RuntimeError(f'{selector} está tapado')
        for tipo, puntos in (('touchStart', [{'x': p[0], 'y': p[1]}]), ('touchEnd', [])):
            self.cdp('Input.dispatchTouchEvent', type=tipo, touchPoints=puntos)
        time.sleep(0.12)

    def escribir(self, t):
        self.cdp('Input.insertText', text=t)

    def captura(self, nombre):
        time.sleep(0.35)
        d = self.cdp('Page.captureScreenshot', format='png')['data']
        (SALIDA / f'{nombre}.png').write_bytes(base64.b64decode(d))

    def cerrar(self):
        self.sesion = None
        try:
            self.cdp('Browser.close')
        except Exception:
            pass
        try:
            self.p.wait(10)
        except subprocess.TimeoutExpired:
            self.p.kill()
        shutil.rmtree(self.perfil, ignore_errors=True)


VERSION = (RAIZ / 'js/version.js').read_text().split("VERSION = '")[1].split("'")[0]
LEER = """(async () => { const d = await new Promise((b, m) => { const p = indexedDB.open('gastos'); p.onsuccess = () => b(p.result); p.onerror = m; });
  const r = await new Promise((b) => { const q = d.transaction('movimientos').objectStore('movimientos').getAll(); q.onsuccess = () => b(q.result); });
  d.close(); return r; })()"""
SEMBRAR = """(async (n, muestra) => {
  const d = await new Promise((b) => { const p = indexedDB.open('gastos'); p.onsuccess = () => b(p.result); });
  const tx = d.transaction('movimientos', 'readwrite'), s = tx.objectStore('movimientos'); s.clear();
  const g = ['comida','restaurantes','transporte','casa','salud','ocio','compras','otros-gastos'];
  const t = (x) => `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  const meter = (i, f, tipo, categoria, importe, nota = '') => s.put({ id: 'p' + i, creado: h.getTime() + i, tipo, cuenta: 'personal', categoria, importe, fecha: f, nota });
  const h = new Date(); h.setHours(0, 1, 0, 0);
  if (muestra) muestra.forEach(([dia, tipo, c, imp, nota], i) => meter(i, t(new Date(h.getFullYear(), h.getMonth(), dia, 12)), tipo, c, imp, nota));
  else for (let i = 0; i < n; i++) { const f = new Date(h); f.setDate(f.getDate() - Math.floor(i / 4)); const ing = i % 40 === 7;
    meter(i, t(f), ing ? 'ingreso' : 'gasto', ing ? 'nomina' : g[i % 8], ing ? 185000 : 100 + (i * 7919) % 9000, i % 3 ? '' : 'Nota inventada ' + i); }
  await new Promise((b, m) => { tx.oncomplete = b; tx.onerror = m; }); d.close(); })"""
MUESTRA = [[1, 'gasto', 'casa', 72000, 'Alquiler'], [2, 'gasto', 'comida', 4385, 'Compra semanal'], [3, 'ingreso', 'nomina', 184250, ''],
           [5, 'gasto', 'restaurantes', 2460, 'Cena'], [8, 'gasto', 'transporte', 2180, 'Abono'], [9, 'gasto', 'comida', 5112, ''],
           [11, 'gasto', 'ocio', 1290, 'Cine'], [12, 'gasto', 'salud', 845, 'Farmacia'], [14, 'gasto', 'compras', 3999, 'Una nota bastante larga que no cabe entera en una sola línea'],
           [14, 'ingreso', 'devolucion', 1999, ''], [15, 'gasto', 'restaurantes', 150, 'Café'], [22, 'gasto', 'casa', 6140, 'Luz']]


def fijar_fecha(c, texto):
    """Cambia la fecha que ve la página (para probar cambios de día y hacer capturas a mitad de mes)."""
    codigo = f"""(() => {{ const R = Date; const salto = new R({json.dumps(texto)}).getTime() - R.now();
      window.Date = class extends R {{ constructor(...a) {{ a.length ? super(...a) : super(R.now() + salto); }} static now() {{ return R.now() + salto; }} }}; }})()"""
    return c.cdp('Page.addScriptToEvaluateOnNewDocument', source=codigo)['identifier']


def medir(c, nombre, dentro):
    chicos = c.js(f"""[...document.querySelectorAll({json.dumps(dentro)})].flatMap((d) => [...d.querySelectorAll('button, input, label, select')])
        .filter((e) => e.offsetParent && e.type !== 'radio' && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map((e) => e.id || e.textContent)""")
    prueba(f'Zonas táctiles de 44 px: {nombre}', not chicos, chicos or '')
    ancho = c.js('document.documentElement.scrollWidth - innerWidth')
    prueba(f'Sin desplazamiento lateral: {nombre}', ancho <= 0)


def parte_uso(c, base, srv):
    decir('--- Cálculos, fechas y eventos')
    c.abrir(base + 'pruebas/unidades.html')
    c.esperar('window.resultado', 'las pruebas de cálculo')
    for r in c.js('window.resultado'):
        prueba(r['nombre'], r['bien'], r['detalle'])

    decir('--- Archivos')
    sw = (RAIZ / 'sw.js').read_text()
    prueba('La versión coincide en sw.js', f"const VERSION = '{VERSION}'" in sw)
    archivos = [RAIZ / n for n in ('index.html', 'estilos.css', 'manifest.webmanifest', 'sw.js')] + sorted((RAIZ / 'js').glob('*.js'))
    peso = sum(f.stat().st_size for f in archivos)
    prueba('Menos de 200 KB sin iconos', peso < 200_000, f'{peso / 1000:.1f} KB')
    falta = [f.name for f in archivos if f.parent.name == 'js' and f"js/{f.name}'" not in sw]
    prueba('El service worker guarda todos los módulos', not falta, falta or '')
    for n, t in ((180, 180), (192, 192), (512, 512)):
        b = (RAIZ / f'iconos/icono-{n}.png').read_bytes()
        prueba(f'Icono de {n} px', int.from_bytes(b[16:20], 'big') == t and int.from_bytes(b[20:24], 'big') == t)

    decir('--- Primer uso')
    c.app(base)
    prueba('Arranca vacía', c.js("!document.getElementById('vacio').hidden"))
    c.captura('1-inicio-vacio')
    c.esperar("document.getElementById('sin-conexion').textContent === 'Listo'", 'el service worker')
    c.esperar('!!navigator.serviceWorker.controller', 'el control del service worker')
    man = c.cdp('Page.getAppManifest')
    prueba('Manifest sin errores', not man.get('errors'), man.get('errors') or '')
    inst = c.cdp('Page.getInstallabilityErrors')['installabilityErrors']
    prueba('Instalable', not [e for e in inst if e['errorId'] != 'in-incognito'], [e['errorId'] for e in inst] or '')

    decir('--- Añadir')
    c.tocar('#anadir')
    prueba('El importe tiene el foco', c.js("document.activeElement.id === 'importe'"))
    c.tocar('#guardar')
    prueba('Sin importe, avisa y no guarda', 'importe' in c.js("document.getElementById('error').textContent") and not c.js(LEER))
    c.escribir('1.200')
    prueba('Muestra cómo se lee', c.js("document.getElementById('lectura').textContent") == '1.200,00\u00a0€')
    c.tocar('#guardar')
    prueba('Sin categoría, avisa y no guarda', 'categoría' in c.js("document.getElementById('error').textContent") and not c.js(LEER))
    c.tocar('#hoja input[value=casa]')
    c.captura('2-anadir')
    c.tocar('#guardar')
    c.esperar("!document.getElementById('hoja').open", 'el cierre de la hoja')
    d = c.js(LEER)
    hoy = time.strftime('%Y-%m-%d')
    prueba('Gasto en 3 toques: +, categoría y Guardar', len(d) == 1)
    prueba('Guarda tipo, cuenta, categoría, fecha y céntimos',
           [d[0][k] for k in ('tipo', 'cuenta', 'categoria', 'fecha', 'importe')] == ['gasto', 'personal', 'casa', hoy, 120000])
    c.tocar('#anadir')
    prueba('La hoja se abre limpia', c.js("document.getElementById('importe').value === '' && !document.querySelector('[name=categoria]:checked')"))
    c.escribir('1,20')
    c.tocar('input[value=nomina]')
    c.js("document.getElementById('nota').value = '<img src=x onerror=window.roto=1>'")
    c.tocar('#guardar')
    c.esperar("!document.getElementById('hoja').open", 'el cierre de la hoja')
    prueba('Ingreso de 1,20', sorted(m['importe'] for m in c.js(LEER)) == [120, 120000])
    prueba('El total no mezcla ingresos', c.js("document.getElementById('total').textContent") == '1.200,00\u00a0€')
    prueba('La nota no ejecuta código', not c.js('window.roto') and c.js("document.querySelectorAll('#lista img').length") == 0)
    c.app(base)
    prueba('Sigue todo al recargar', c.js("document.querySelectorAll('.pantalla:not([hidden]) .mov').length") == 2)

    decir('--- Doble toque y fallos al guardar')
    c.tocar('#anadir')
    c.escribir('3')
    c.tocar('input[value=ocio]')
    c.js("(() => { const f = document.getElementById('formulario'); f.requestSubmit(); f.requestSubmit(); })()")
    c.esperar("!document.getElementById('hoja').open", 'el cierre de la hoja')
    prueba('Tocar dos veces Guardar no duplica', len(c.js(LEER)) == 3)
    c.js("window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('x', 'QuotaExceededError'); }")
    c.tocar('#anadir')
    c.escribir('4')
    c.tocar('input[value=ocio]')
    c.tocar('#guardar')
    c.esperar("document.getElementById('error').textContent.includes('No se ha guardado')", 'el aviso de espacio')
    prueba('Sin espacio, avisa y conserva lo escrito', c.js("document.getElementById('hoja').open && document.getElementById('importe').value") == '4')
    c.captura('3-error-al-guardar')
    c.js("IDBObjectStore.prototype.put = window.put")
    c.tocar('#guardar')
    c.esperar("!document.getElementById('hoja').open", 'el reintento')
    prueba('El reintento guarda una sola vez', len(c.js(LEER)) == 4)
    ab = c.cdp('Page.addScriptToEvaluateOnNewDocument', source="indexedDB.constructor.prototype.open = function () { throw new Error('x'); }")['identifier']
    c.abrir(base)
    c.esperar("document.getElementById('aviso-datos')", 'el aviso de datos')
    c.tocar('#anadir')
    prueba('Si no se abren los datos, avisa y no deja añadir', not c.js("document.getElementById('hoja').open"))
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=ab)

    decir('--- Evento de calendario (para la fase 3)')
    c.app(base)
    prueba('Ya no hay prueba de Calendario en Ajustes', not c.js("!!document.querySelector('[data-evento]')"))
    c.js("""import('./js/evento.js').then((m) => m.abrirEnCalendario(m.eventoMensual({ uid: 'u', titulo: 'Prueba', fecha: '2027-01-15', diasAntes: 1 }), 'prueba.ics'))""")
    time.sleep(1)
    claves = c.js("caches.open('gastos-evento').then((x) => x.keys()).then((k) => k.map((r) => r.url))")
    r = c.js(f"fetch({json.dumps(claves[0])}).then(async (r) => [r.status, r.headers.get('content-type'), await r.text()])")
    prueba('El evento se sirve como text/calendar', r[0] == 200 and r[1].startswith('text/calendar') and 'BEGIN:VEVENT' in r[2], r[1])
    c.app(base + 'evento/no-existe.ics')
    prueba('Un evento que ya no está vuelve a Inicio', c.js('location.href') == base)


def parte_diseno(c, base, srv):
    decir('--- Capturas con datos inventados')
    f = fijar_fecha(c, '2027-01-15T18:00:00')
    c.app(base)
    c.js(f'{SEMBRAR}(0, {json.dumps(MUESTRA)})')
    c.app(base)
    prueba('Lo futuro no suma en el total', c.js("document.getElementById('total').textContent") == '924,21\u00a0€',
           c.js("document.getElementById('total').textContent"))
    prueba('Lo futuro va en Próximos', c.js("document.querySelector('#proximos h3').textContent") == 'Viernes, 22 de enero')
    prueba('Lo futuro no sale en Últimos', 'Luz' not in c.js("document.getElementById('ultimos').textContent"))
    prueba('Hoy marcado en la línea', c.js("document.querySelector('.de-hoy').textContent") == 'Hoy 15')
    c.captura('5-inicio')
    c.js('scrollTo(0, 9999)')
    c.captura('6-inicio-final')
    c.tocar('nav [data-ir=historial]')
    prueba('El historial no incluye lo futuro', c.js("document.querySelectorAll('#lista .mov').length") == 11)
    c.captura('10-historial')
    c.js("(() => { const b = document.getElementById('buscar'); b.value = 'zzz'; b.dispatchEvent(new Event('input')); })()")
    c.captura('12-historial-sin-resultados')
    c.js("(() => { const b = document.getElementById('buscar'); b.value = 'comida'; b.dispatchEvent(new Event('input')); })()")
    rellenar(c, 'filtro-tipo', 'gasto', 'change')
    rellenar(c, 'filtro-mes', '2027-01', 'change')
    c.captura('11-historial-filtrado')
    medir(c, 'Historial', '.pantalla:not([hidden])')
    c.tocar('#quitar-filtros')
    c.tocar('#lista .mov')
    c.captura('13-editar')
    medir(c, 'Editar', '#hoja')
    c.tocar('#borrar')
    c.esperar(CERRADA, 'el borrado')
    c.captura('14-borrado-con-deshacer')
    c.tocar('#hecho button')
    c.esperar("document.getElementById('hecho').textContent === 'Deshecho'", 'deshacer')
    c.tocar('.pantalla:not([hidden]) [data-ir=ajustes]')
    c.captura('4-ajustes')
    medir(c, 'Ajustes', '.pantalla:not([hidden])')
    c.js("scrollTo(0, 9999)")
    c.captura('15-ajustes-final')
    c.tocar('#vaciar')
    c.captura('16-borrar-todo')
    c.js("document.querySelector('.cuadro button:last-child').click()")
    c.js("scrollTo(0, 0)")
    c.tocar('[data-ir=ajustes-categorias]')
    c.captura('17-categorias')
    c.tocar('#cat-gasto .fila')
    c.captura('18-editar-categoria')
    medir(c, 'Editar categoría', '#hoja-cat')
    c.tocar('#borrar-cat')
    c.captura('19-borrar-categoria')
    c.js("document.querySelector('.cuadro button:last-child').click()")
    c.tocar('#cancelar-cat')
    c.tocar('nav [data-ir=inicio]')
    c.tocar('.segmentos input[value=balance]')
    c.captura('20-inicio-balance')
    c.tocar('.segmentos input[value=gastos]')
    prueba('Sin desplazamiento lateral', c.js('document.documentElement.scrollWidth <= innerWidth'))
    c.tocar('#anadir')
    c.escribir('12,50')
    c.tocar('input[value=restaurantes]')
    # Teclado del iPhone: deja unos 460 puntos a la vista. Con una categoría propia de nombre largo.
    c.js("(() => { const l = document.querySelector('#hoja input[value=otros-gastos]').parentElement, n = l.cloneNode(true); n.lastChild.textContent = 'Seguro del coche'; l.after(n); })()")
    c.cdp('Emulation.setDeviceMetricsOverride', width=393, height=460, deviceScaleFactor=2, mobile=True)
    time.sleep(.3)
    c.js("document.documentElement.classList.add('con-teclado'); document.querySelector('.cuerpo').scrollTop = 0")
    c.captura('7-anadir-con-teclado')
    prueba('Con teclado se ven todas las categorías, con 9 de gasto, y Guardar', c.js("""(() => { const v = (e) => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.bottom - 4); return !!t && (e.contains(t) || t.contains(e)); };
        return v(document.querySelector('input[value=otros-ingresos]').parentElement) && v(document.getElementById('guardar')); })()"""))
    c.cdp('Emulation.setDeviceMetricsOverride', width=393, height=852, deviceScaleFactor=2, mobile=True)
    time.sleep(.3)
    c.tocar('#guardar')
    c.esperar("!document.getElementById('hoja').open", 'el guardado')
    c.captura('8-recien-guardado')
    medir(c, 'Inicio', '.pantalla:not([hidden]), nav')
    c.tocar('#anadir')
    medir(c, 'Añadir', '#hoja')
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)

    f = fijar_fecha(c, '2027-01-31T23:59:58')
    c.app(base)
    antes = c.js("document.getElementById('mes').textContent")
    time.sleep(2.5)
    c.js("document.dispatchEvent(new Event('visibilitychange'))")
    prueba('Al volver otro día cambia el mes', [antes, c.js("document.getElementById('mes').textContent")] == ['Enero 2027', 'Febrero 2027'])
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)

    c.cdp('Emulation.setEmulatedMedia', features=[{'name': 'prefers-reduced-motion', 'value': 'reduce'}])
    c.app(base)
    c.tocar('#anadir')
    prueba('Sin animaciones con reducir movimiento', c.js("document.getAnimations().length") == 0)
    c.cdp('Emulation.setEmulatedMedia', features=[])


def parte_sinconexion(c, base, srv):
    c.app(base)
    c.esperar("document.getElementById('sin-conexion').textContent === 'Listo'", 'el service worker')
    c.js(f'{SEMBRAR}(5000)')
    decir('--- Sin conexión (servidor apagado)')
    srv.shutdown()
    srv.server_close()
    c.app(base)
    t = c.js("new Promise((b) => requestAnimationFrame(() => b(performance.now())))")
    prueba('Abre sin conexión en menos de 1 s', t < 1000, f'{t:.0f} ms')
    prueba('Conserva los datos', len(c.js(LEER)) == 5000)
    c.tocar('#anadir')
    c.escribir('5')
    c.tocar('input[value=comida]')
    c.tocar('#guardar')
    c.esperar("!document.getElementById('hoja').open", 'el guardado sin conexión')
    prueba('Guarda sin conexión', len(c.js(LEER)) == 5001)
    c.app(base + '?origen=icono')
    prueba('Abre con parámetros en la dirección', True)

    decir('--- Actualización')
    Servidor.version_sw = '99.0.0'
    servir(srv.server_port)
    c.app(base)
    c.esperar("document.getElementById('aviso-version')", 'el aviso de versión')
    prueba('Ofrece la versión nueva sin imponerla', c.js("document.getElementById('version').textContent") == VERSION)
    c.captura('9-version-nueva')
    c.tocar('#aviso-version button')
    c.esperar("document.getElementById('version')?.textContent === '99.0.0' && document.documentElement.dataset.listo !== undefined", 'la versión nueva')
    prueba('Actualizar conserva los datos', len(c.js(LEER)) == 5001)
    prueba('Borra la versión anterior guardada', c.js("caches.keys().then((k) => k.filter((n) => n.startsWith('gastos-app-')).join())") == 'gastos-app-99.0.0')


def parte_rendimiento(c, base, srv):
    decir('--- 5.000 movimientos, con la CPU cuatro veces más lenta')
    c.app(base)
    c.js(f'{SEMBRAR}(5000)')
    c.cdp('Emulation.setCPUThrottlingRate', rate=4)
    c.app(base)
    t = c.js("new Promise((b) => requestAnimationFrame(() => b(performance.now())))")
    prueba('Abre en menos de 1 s', t < 1000, f'{t:.0f} ms')
    c.js("window.t0 = performance.now(); document.querySelector('nav [data-ir=historial]').click()")
    t = c.js("new Promise((b) => requestAnimationFrame(() => setTimeout(() => b(performance.now() - t0))))")
    prueba('Abrir el historial tarda menos de 300 ms', t < 300, f'{t:.0f} ms')
    t = c.js("(() => { const b = document.getElementById('buscar'), t = performance.now(); b.value = 'nota 12'; b.dispatchEvent(new Event('input')); document.body.offsetHeight; return performance.now() - t; })()")
    prueba('Cada letra de la búsqueda tarda menos de 200 ms', t < 200, f'{t:.0f} ms')
    c.tocar('#quitar-filtros')
    prueba('No pinta los 5.000 de golpe', c.js("document.querySelectorAll('.pantalla:not([hidden]) .mov').length") < 400, c.js("document.querySelectorAll('.pantalla:not([hidden]) .mov').length"))
    peor = c.js("""(async () => { let peor = 0, antes = performance.now();
        for (let i = 0; i < 240; i++) { scrollBy(0, 900); await new Promise(requestAnimationFrame); const a = performance.now(); peor = Math.max(peor, a - antes); antes = a; } return peor; })()""")
    prueba('Desplazamiento sin parones de más de 100 ms', peor < 100, f'peor fotograma {peor:.0f} ms')
    c.js("""(async () => { for (let i = 0; i < 900 && document.querySelectorAll('.pantalla:not([hidden]) .mov').length < 5000; i++) { scrollTo(0, 1e7); await new Promise(requestAnimationFrame); } })()""")
    prueba('La lista llega hasta el último', c.js("document.querySelectorAll('.pantalla:not([hidden]) .mov').length") == 5000, c.js("document.querySelectorAll('.pantalla:not([hidden]) .mov').length"))
    c.js("document.querySelectorAll('#lista .mov')[4900].scrollIntoView()")
    time.sleep(.3)
    c.js("[...document.querySelectorAll('#lista .mov')].find((b) => b.getBoundingClientRect().top > 200).click()")
    t = c.js("""new Promise((b) => { const a = performance.now(); document.getElementById('formulario').requestSubmit();
        new MutationObserver(() => b(performance.now() - a)).observe(document.getElementById('hecho'), { childList: true }); })""")
    prueba('Editar al final de las 5.000 filas tarda menos de 1 s', t < 1000, f'{t:.0f} ms')
    t = c.js("import('./js/datos.js').then(async (m) => { const d = await m.cargar(), a = performance.now(); await m.reemplazarTodo(d); return performance.now() - a; })")
    prueba('Importar 5.000 tarda menos de 5 s', t < 5000, f'{t:.0f} ms')
    c.app(base)
    c.tocar('#anadir')
    c.escribir('2')
    c.js("document.querySelector('input[value=ocio]').click()")
    t = c.js("""new Promise((b) => { const a = performance.now(); document.getElementById('formulario').requestSubmit();
        new MutationObserver(() => b(performance.now() - a)).observe(document.getElementById('hecho'), { childList: true }); })""")
    prueba('Guardar con 5.000 tarda menos de 300 ms', t < 300, f'{t:.0f} ms')


def rellenar(c, ident, valor, evento='input'):
    c.js(f"(() => {{ const e = document.getElementById('{ident}'); e.value = {json.dumps(valor)}; e.dispatchEvent(new Event('{evento}')); }})()")


TODO = '''(async () => { const d = await new Promise((b) => { const p = indexedDB.open('gastos'); p.onsuccess = () => b(p.result); });
  const r = {}; for (const a of ['movimientos', 'categorias', 'cuentas', 'ajustes']) r[a] = await new Promise((b) => { const q = d.transaction(a).objectStore(a).getAll(); q.onsuccess = () => b(q.result); }); d.close(); return r; })()'''
TOTAL = "document.getElementById('total').textContent"
HECHO = "document.getElementById('hecho').textContent"
AVISO = "document.getElementById('aviso-error')?.textContent || ''"


def parte_movimientos(c, base, srv):
    f = fijar_fecha(c, '2027-01-15T18:00:00')
    c.app(base)
    c.js(f'{SEMBRAR}(0, {json.dumps(MUESTRA)})')
    c.app(base)
    decir('--- Editar, borrar y deshacer')
    original = c.js(LEER)
    c.tocar('#ultimos .mov')
    prueba('Editar muestra los datos', c.js("[document.getElementById('importe').value, document.getElementById('nota').value, document.querySelector('[name=categoria]:checked').value, document.getElementById('fecha').value]") == ['1,50', 'Café', 'restaurantes', '2027-01-15'])
    prueba('Editar no abre el teclado', c.js("document.activeElement.id") == 'titulo-hoja')
    rellenar(c, 'importe', '2,50')
    rellenar(c, 'fecha', '2026-12-20')
    c.tocar('#hoja input[value=nomina]')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el cambio')
    m = [x for x in c.js(LEER) if x['id'] == 'p10'][0]
    prueba('Cambia importe, fecha, categoría y tipo sin duplicar', [m['importe'], m['fecha'], m['categoria'], m['tipo'], m['creado']] == [250, '2026-12-20', 'nomina', 'ingreso', original[[x['id'] for x in original].index('p10')]['creado']] and len(c.js(LEER)) == 12)
    c.tocar('#hecho button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'deshacer')
    prueba('Deshacer un cambio deja todo igual', c.js(LEER) == original and c.js(TOTAL) == '924,21\u00a0€')
    c.tocar('#ultimos .mov')
    c.tocar('#borrar')
    c.esperar(CERRADA, 'el borrado')
    prueba('Borrar quita el movimiento y baja el total', len(c.js(LEER)) == 11 and c.js(TOTAL) == '922,71\u00a0€')
    c.tocar('#hecho button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'deshacer')
    prueba('Deshacer un borrado deja todo igual', c.js(LEER) == original)
    anotar(c, '9')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el guardado')
    c.tocar('#hecho button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'deshacer')
    prueba('Deshacer lo recién añadido', c.js(LEER) == original)
    c.tocar('#ultimos .mov')
    c.tocar('#borrar')
    c.esperar(CERRADA, 'el borrado')
    c.js("window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('x', 'UnknownError'); }")
    c.tocar('#hecho button')
    c.esperar("document.getElementById('aviso-deshacer')", 'el aviso')
    c.js("document.getElementById('anadir').click(); document.querySelector('.mov')?.click(); document.getElementById('vaciar').click()")
    prueba('Con un deshacer pendiente no se cambia nada', not c.js("!!document.querySelector('dialog[open]')") and 'Antes' in c.js(HECHO))
    c.js('IDBObjectStore.prototype.put = window.put')
    c.js("import('./js/estado.js').then((m) => { m.estado.listo = false; })")
    c.tocar('#aviso-deshacer button')
    prueba('Reintentar antes de tiempo no pierde el deshacer', c.js("!!document.getElementById('aviso-deshacer')"))
    c.js("import('./js/estado.js').then((m) => { m.estado.listo = true; })")
    c.tocar('#aviso-deshacer button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'el reintento')
    prueba('Si deshacer falla, se puede reintentar', c.js(LEER) == original)
    c.js("window.del = IDBObjectStore.prototype.delete; IDBObjectStore.prototype.delete = function () { throw new DOMException('x', 'UnknownError'); }")
    c.tocar('#ultimos .mov')
    c.tocar('#borrar')
    c.esperar("document.getElementById('error').textContent", 'el aviso')
    prueba('Si no se puede borrar, avisa y no lo quita', len(c.js(LEER)) == 12 and c.js("document.getElementById('hoja').open"))
    c.js("IDBObjectStore.prototype.delete = window.del")
    c.tocar('#cancelar')

    decir('--- Total, balance y mes anterior')
    prueba('Sin datos del mes anterior, lo dice', c.js("document.getElementById('comparacion').textContent") == 'Sin movimientos en diciembre para comparar')
    c.tocar('.segmentos input[value=balance]')
    prueba('Balance: ingresos menos gastos', c.js(TOTAL) == '938,28\u00a0€', c.js(TOTAL))
    time.sleep(.3)
    c.app(base)
    prueba('Recuerda la vista elegida', c.js(TOTAL) == '938,28\u00a0€')

    decir('--- Historial')
    c.tocar('nav [data-ir=historial]')
    filas = "document.querySelectorAll('#lista .mov').length"
    for texto, n in (('cafe', 1), ('CAFÉ', 1), ('comida', 2), ('51,12', 1), ('1842,50', 1), ('1.842', 1), ('casa alquiler', 1), ('luz', 0), ('  ', 11)):
        rellenar(c, 'buscar', texto)
        prueba(f'Buscar "{texto}"', c.js(filas) == n, c.js(filas))
    rellenar(c, 'buscar', '')
    rellenar(c, 'filtro-tipo', 'ingreso', 'change')
    prueba('Filtro de ingresos', c.js(filas) == 2)
    prueba('Con ingresos solo ofrece sus categorías', c.js("[...document.querySelectorAll('#filtro-categoria option')].length") == 5)
    rellenar(c, 'filtro-categoria', 'nomina', 'change')
    prueba('Filtros combinados y resumen', c.js(filas) == 1 and '1.842,50' in c.js("document.getElementById('suma-ingreso').textContent"))
    rellenar(c, 'filtro-tipo', 'gasto', 'change')
    prueba('Cambiar de tipo no deja un filtro imposible', c.js("document.getElementById('filtro-categoria').value") == '' and c.js(filas) == 9)
    c.tocar('#quitar-filtros')
    prueba('Quitar filtros', c.js(filas) == 11)
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)

    c.app(base)
    c.js(f'{SEMBRAR}(600)')
    c.app(base)
    c.tocar('nav [data-ir=historial]')
    for _ in range(12):
        c.js('scrollBy(0, 900)')
        time.sleep(.05)
    time.sleep(.3)
    sitio = "(() => { const b = [...document.querySelectorAll('#lista .mov')].filter((x) => x.getBoundingClientRect().top > 300)[1]; return [b.dataset.id, b.getBoundingClientRect().top]; })()"
    ident, y = c.js(sitio)
    c.js("[...document.querySelectorAll('#lista .mov')].filter((x) => x.getBoundingClientRect().top > 300)[2].click()")
    rellenar(c, 'nota', 'cambiada')
    c.js("document.getElementById('guardar').click()")
    c.esperar(CERRADA, 'el cambio')
    time.sleep(.3)
    y2 = c.js(f"document.querySelector('#lista [data-id={ident}]').getBoundingClientRect().top")
    prueba('Al editar, el historial no se mueve del sitio', abs(y - y2) < 3, f'{y2 - y:.0f} px')


def parte_categorias(c, base, srv):
    decir('--- Categorías')
    c.app(base)
    anotar(c, '10', 'ocio')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el guardado')
    c.tocar('.cabecera [data-ir=ajustes]')
    c.tocar('[data-ir=ajustes-categorias]')
    c.tocar('[data-nueva=gasto]')
    c.tocar('#guardar-cat')
    prueba('Sin nombre, avisa', c.js("document.getElementById('error-cat').textContent") == 'Escribe un nombre.')
    c.escribir('  cómida ')
    c.tocar('#guardar-cat')
    prueba('Nombre repetido, avisa', 'Ya hay' in c.js("document.getElementById('error-cat').textContent"))
    rellenar(c, 'nombre-cat', '<b>Viajes</b>')
    c.tocar('#iconos input[value=avion]')
    c.tocar('#guardar-cat')
    c.esperar("!document.getElementById('hoja-cat').open", 'la categoría')
    nueva = [x for x in c.js(TODO)['categorias'] if 'Viajes' in x['nombre']]
    prueba('Crea una categoría con nombre e icono', len(nueva) == 1 and nueva[0]['icono'] == 'avion' and nueva[0]['tipo'] == 'gasto')
    prueba('El nombre no ejecuta código', c.js("document.querySelectorAll('#cat-gasto b').length") == 0)
    c.js("[...document.querySelectorAll('#cat-gasto .fila')].find((b) => b.textContent.includes('Ocio')).click()")
    rellenar(c, 'nombre-cat', 'Planes')
    c.tocar('#guardar-cat')
    c.esperar("!document.getElementById('hoja-cat').open", 'el cambio')
    prueba('Cambia el nombre sin perder movimientos', 'Planes1 movimiento' in c.js("document.getElementById('cat-gasto').textContent"))
    c.js("[...document.querySelectorAll('#cat-gasto .fila')].find((b) => b.textContent.includes('Planes')).click()")
    c.js('history.back()')
    time.sleep(.3)
    prueba('Volver con una hoja abierta no cambia la pantalla', not c.js("document.getElementById('ajustes-categorias').hidden") and c.js("document.getElementById('hoja-cat').open"))
    c.tocar('#borrar-cat')
    prueba('Pregunta a cuál pasan, solo del mismo tipo', c.js("document.querySelectorAll('.cuadro option').length") == 9 and c.js("document.querySelector('.cuadro .principal').disabled"))
    c.js(f"(() => {{ const s = document.querySelector('.cuadro select'); s.value = '{nueva[0]['id']}'; s.dispatchEvent(new Event('change')); }})()")
    c.tocar('.cuadro .principal')
    c.esperar(f"{HECHO} === 'Categoría borrada'", 'el borrado')
    d = c.js(TODO)
    prueba('Borra la categoría y pasa sus movimientos', d['movimientos'][0]['categoria'] == nueva[0]['id'] and not [x for x in d['categorias'] if x['id'] == 'ocio'])
    for ident in ('devolucion', 'regalo', 'otros-ingresos'):
        c.js(f"import('./js/datos.js').then((m) => m.borrarCategoria('{ident}', 'nomina'))")
    c.app(base)
    c.tocar('.cabecera [data-ir=ajustes]')
    c.tocar('[data-ir=ajustes-categorias]')
    c.tocar('#cat-ingreso .fila')
    prueba('No deja borrar la última de un tipo', c.js("document.getElementById('borrar-cat').hidden"))
    mal = c.js("import('./js/datos.js').then((m) => m.borrarCategoria('casa', 'nomina')).then(() => 'hecho', (e) => e.message)")
    prueba('No mezcla gastos con ingresos', mal != 'hecho' and any(x['id'] == 'casa' for x in c.js(TODO)['categorias']))

    c.js("window.put = IDBObjectStore.prototype.put; window.n = 0; IDBObjectStore.prototype.put = function (...a) { if (++n > 0) throw new DOMException('x', 'UnknownError'); return put.apply(this, a); }")
    antes = c.js(TODO)
    mal = c.js(f"import('./js/datos.js').then((m) => m.borrarCategoria('{nueva[0]['id']}', 'casa')).then(() => 'hecho', () => 'fallo')")
    prueba('Si falla al pasar los movimientos, no borra la categoría', mal == 'fallo' and c.js(TODO) == antes)
    c.js('IDBObjectStore.prototype.put = window.put')
    c.tocar('#cancelar-cat')
    c.tocar('button.volver')
    c.esperar("!document.getElementById('ajustes').hidden", 'Ajustes')
    c.js('history.back()')
    c.esperar("!document.getElementById('inicio').hidden", 'Inicio')
    prueba('El gesto de volver regresa a la pantalla anterior', True)
    largo = c.js('history.length')
    for _ in range(3):
        c.tocar('.cabecera [data-ir=ajustes]')
        c.tocar('[data-ir=ajustes-categorias]')
        c.tocar('nav [data-ir=historial]')
        c.esperar("!document.getElementById('historial').hidden", 'el historial')
        c.tocar('nav [data-ir=inicio]')
    prueba('La barra inferior no acumula pantallas', c.js('history.state.encima') == 0 and c.js('history.length') <= largo + 1)


def parte_categoria_incierta(c, base, srv):
    decir('--- Categoría de la que no se sabe si se guardó')
    c.app(base)
    c.tocar('.cabecera [data-ir=ajustes]')
    c.tocar('[data-ir=ajustes-categorias]')
    c.js(f"""(async () => {{ const d = await {ABRIR}; window.retener = true;
        const s = d.transaction('categorias', 'readwrite').objectStore('categorias');
        const sigue = () => {{ if (window.retener) s.count().onsuccess = sigue; else d.close(); }}; sigue(); }})()""")
    c.js("window.anular = IDBTransaction.prototype.abort; IDBTransaction.prototype.abort = () => { throw new DOMException('x', 'InvalidStateError'); }")
    c.tocar('[data-nueva=gasto]')
    c.escribir('Viajes')
    c.tocar('#guardar-cat')
    c.esperar("document.getElementById('error-cat').textContent.startsWith('No se sabe')", 'el aviso de duda', 18)
    c.js('window.retener = false; IDBTransaction.prototype.abort = anular')
    time.sleep(.5)
    c.tocar('#cancelar-cat')
    c.esperar("document.getElementById('cat-gasto').textContent.includes('Viajes')", 'la categoría releída')
    prueba('Al cancelar muestra la categoría que sí se guardó', len(c.js(TODO)['categorias']) == 13)


def parte_migracion(c, base, srv):
    decir('--- De la versión 0.1.0 publicada a esta')
    vieja = SALIDA / 'v0.1.0'
    shutil.rmtree(vieja, ignore_errors=True)
    vieja.mkdir()
    tar = subprocess.run(['git', '-C', str(RAIZ), 'archive', 'b4221b8'], capture_output=True, check=True).stdout
    subprocess.run(['tar', '-x', '-C', str(vieja)], input=tar, check=True)
    Servidor.carpeta = str(vieja)
    c.app(base)
    c.esperar("document.getElementById('sin-conexion').textContent === 'Listo'", 'el service worker')
    anotar(c, '12,34')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el guardado')
    antes = c.js(TODO)
    prueba('Parte de la 0.1.0', c.js("document.getElementById('version').textContent") == '0.1.0')
    Servidor.carpeta = None
    c.app(base)
    c.esperar("document.getElementById('aviso-version')", 'el aviso de versión')
    c.tocar('#aviso-version button')
    c.esperar(f"document.getElementById('version')?.textContent === '{VERSION}' && document.documentElement.dataset.listo !== undefined", 'la versión nueva')
    prueba('La actualización conserva todos los datos', c.js(TODO) == antes)
    c.tocar('#ultimos .mov')
    rellenar(c, 'importe', '20')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el cambio')
    prueba('Un movimiento antiguo se puede editar', [m['importe'] for m in c.js(LEER)] == [2000])
    shutil.rmtree(vieja)


def parte_copias(c, base, srv):
    decir('--- Exportar e importar')
    c.app(base)
    c.js(f'{SEMBRAR}(500)')
    c.app(base)
    c.tocar('.segmentos input[value=balance]')
    time.sleep(.2)
    c.tocar('.cabecera [data-ir=ajustes]')
    c.js("window.copia = null; navigator.canShare = () => true; navigator.share = async (d) => { copia = [d.files[0].name, await d.files[0].text()]; }")
    c.tocar('#exportar')
    c.esperar(f"{HECHO} === 'Copia exportada'", 'la copia')
    nombre, texto = c.js('copia')
    antes = c.js(TODO)
    prueba('Exporta todo en JSON', nombre == f"gastos-copia-{time.strftime('%Y-%m-%d')}.json" and json.loads(texto)['movimientos'] == antes['movimientos'] and len(json.loads(texto)['categorias']) == 12)
    prueba('Muestra la última copia', c.js("document.getElementById('ultima-copia').textContent") == 'Hoy')
    time.sleep(2)
    c.js("window.veces = 0; navigator.share = () => { veces++; return new Promise((b) => setTimeout(b, 400)); }")
    c.js("document.getElementById('exportar').click(); document.getElementById('exportar').click()")
    time.sleep(.7)
    prueba('Dos toques en Exportar abren un solo menú, sin error', c.js('veces') == 1 and not c.js(AVISO))
    time.sleep(1.5)
    c.js("navigator.share = async () => { throw new DOMException('x', 'AbortError'); }; import('./js/datos.js').then((m) => m.ponerAjuste('exportado', '2020-01-01'))")
    c.tocar('#exportar')
    time.sleep(.3)
    prueba('Cerrar el menú no cuenta como copia', [a['valor'] for a in c.js(TODO)['ajustes'] if a['clave'] == 'exportado'] == ['2020-01-01'])

    def importar(t):
        c.js("document.getElementById('aviso-error')?.remove()")
        c.js(f"(() => {{ const d = new DataTransfer(); d.items.add(new File([{json.dumps(t)}], 'x.json')); const a = document.getElementById('archivo'); a.files = d.files; a.dispatchEvent(new Event('change')); }})()")

    def cambiada(f):
        d = json.loads(texto)
        f(d)
        return json.dumps(d)
    previo = c.js(TODO)
    for que, t in (('no es JSON', 'hola'), ('de otra app', '{"movimientos":[]}'), ('null', 'null'),
                   ('de una versión futura', cambiada(lambda d: d.update(formato=99))),
                   ('sin categorías', cambiada(lambda d: d.update(categorias=[]))),
                   ('con decimales', cambiada(lambda d: d['movimientos'][3].update(importe=1.5))),
                   ('con fecha falsa', cambiada(lambda d: d['movimientos'][3].update(fecha='2027-02-30'))),
                   ('con ids repetidos', cambiada(lambda d: d['movimientos'][3].update(id=d['movimientos'][4]['id']))),
                   ('con cuenta inexistente', cambiada(lambda d: d['movimientos'][3].update(cuenta='nada'))),
                   ('sin la cuenta personal', cambiada(lambda d: d.update(cuentas=[]))),
                   ('con categoría inexistente', cambiada(lambda d: d['movimientos'][3].update(categoria='nada')))):
        importar(t)
        c.esperar(AVISO, 'el aviso')
        prueba(f'Rechaza una copia {que}', 'No se ha importado nada' in c.js(AVISO) and not c.js("!!document.querySelector('.cuadro')"))
    prueba('Los rechazos no cambian nada', c.js(TODO) == previo)

    c.js("import('./js/datos.js').then((m) => m.borrarMovimiento('p0'))")
    c.app(base)
    c.tocar('.cabecera [data-ir=ajustes]')
    importar(texto)
    c.esperar("document.querySelector('.cuadro')", 'la pregunta')
    c.captura('21-importar')
    c.tocar('.cuadro .principal')
    c.esperar(f"{HECHO}.startsWith('Importado: 500')", 'la importación')
    d = c.js(TODO)
    prueba('Importar deja los datos idénticos', d['movimientos'] == antes['movimientos'] and d['categorias'] == antes['categorias'])
    c.tocar('#hecho button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'deshacer')
    prueba('Se puede deshacer la importación', len(c.js(LEER)) == 499)
    importar(texto)
    c.esperar("document.querySelector('.cuadro')", 'la pregunta')
    c.tocar('.cuadro .principal')
    c.esperar(f"{HECHO}.startsWith('Importado: 500')", 'la importación')
    c.js("window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('x', 'UnknownError'); }")
    c.tocar('#hecho button')
    c.esperar("document.getElementById('aviso-deshacer')", 'el aviso')
    c.js("document.getElementById('anadir').click(); document.querySelector('.mov')?.click(); document.getElementById('vaciar').click()")
    prueba('Con un deshacer pendiente no se cambia nada', not c.js("!!document.querySelector('dialog[open]')") and 'Antes' in c.js(HECHO))
    c.js('IDBObjectStore.prototype.put = window.put')
    c.tocar('#aviso-deshacer button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'el reintento')
    prueba('Si deshacer la importación falla, se puede reintentar', len(c.js(LEER)) == 499)
    c.js("window.put = IDBObjectStore.prototype.put; window.n = 0; IDBObjectStore.prototype.put = function (...a) { if (++n > 200) throw new DOMException('x', 'QuotaExceededError'); return put.apply(this, a); }")
    importar(texto)
    c.esperar("document.querySelector('.cuadro')", 'la pregunta')
    c.tocar('.cuadro .principal')
    c.esperar(AVISO, 'el aviso')
    prueba('Si falla a medias, quedan los datos anteriores', len(c.js(LEER)) == 499 and 'espacio' in c.js(AVISO))
    c.js("IDBObjectStore.prototype.put = window.put")

    decir('--- Aviso de copia')
    hoy = time.time()
    for dias, sale in ((29, False), (30, True)):
        f = time.strftime('%Y-%m-%d', time.localtime(hoy - dias * 86400))
        c.js(f"import('./js/datos.js').then((m) => m.ponerAjuste('exportado', '{f}'))")
        c.app(base)
        prueba(f"A los {dias} días {'avisa' if sale else 'no avisa'}", c.js("!!document.getElementById('aviso-copia')") == sale)
    c.captura('22-aviso-copia')

    decir('--- Borrar todo')
    c.tocar('.cabecera [data-ir=ajustes]')
    c.tocar('#vaciar')
    c.tocar('.cuadro button')
    c.esperar("document.querySelector('.cuadro h2')?.textContent === '¿Seguro?'", 'la segunda pregunta')
    c.tocar('.cuadro button')
    time.sleep(.2)
    prueba('Cancelar en la segunda pregunta no borra', len(c.js(LEER)) == 499)
    c.tocar('#vaciar')
    c.tocar('.cuadro button')
    c.esperar("document.querySelector('.cuadro h2')?.textContent === '¿Seguro?'", 'la segunda pregunta')
    prueba('Un doble toque no confirma', c.js("[...document.querySelectorAll('.cuadro button')].map((b) => [b.textContent, b.disabled])") == [['Cancelar', False], ['Borrar todo para siempre', True]])
    time.sleep(1.1)
    c.tocar('.cuadro button:last-child')
    c.esperar(f"{HECHO} === 'Datos borrados'", 'el borrado')
    d = c.js(TODO)
    prueba('Borra todo y repone las categorías iniciales', d['movimientos'] == [] and d['ajustes'] == [] and len(d['categorias']) == 12)
    c.tocar('nav [data-ir=inicio]')
    anotar(c, '5')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el guardado')
    prueba('Se puede seguir usando', len(c.js(LEER)) == 1)


ABRIR = "new Promise((b) => { const p = indexedDB.open('gastos'); p.onsuccess = () => b(p.result); })"


def anotar(c, importe, categoria='ocio'):
    c.tocar('#anadir')
    c.escribir(importe)
    c.tocar(f'input[value={categoria}]')


CERRADA = "!document.getElementById('hoja').open"


def parte_bloqueos(c, base, srv):
    decir('--- El iPhone no responde')
    c.app(base)
    # Otra conexión retiene la base de datos: nuestra escritura se queda en cola.
    c.js(f"""(async () => {{ const d = await {ABRIR}; window.retener = true;
        const s = d.transaction('movimientos', 'readwrite').objectStore('movimientos');
        const sigue = () => {{ if (window.retener) s.count().onsuccess = sigue; else d.close(); }}; sigue(); }})()""")
    anotar(c, '20')
    c.tocar('#guardar')
    prueba('Mientras guarda no se puede cancelar', c.js("document.getElementById('cancelar').disabled"))
    c.cdp('Input.dispatchKeyEvent', type='keyDown', key='Escape', code='Escape', windowsVirtualKeyCode=27)
    prueba('Ni cerrar con Escape', c.js("document.getElementById('hoja').open"))
    c.esperar("document.getElementById('error').textContent", 'el aviso de tiempo', 16)
    c.js('window.retener = false')
    time.sleep(.5)
    prueba('Al vencer el tiempo no escribe después', c.js(LEER) == [])
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el reintento')
    prueba('Al reintentar guarda uno', len(c.js(LEER)) == 1)
    f = c.cdp('Page.addScriptToEvaluateOnNewDocument', source="""window.veces = 0; window.abrirBien = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (...a) { return veces++ ? abrirBien.apply(this, a) : {}; };""")['identifier']
    c.abrir(base)
    c.esperar("document.getElementById('aviso-datos')", 'el aviso de apertura', 14)
    c.tocar('#aviso-datos button')
    c.esperar("document.documentElement.dataset.listo !== undefined", 'el segundo intento')
    prueba('Si la base de datos no abre, Reintentar funciona', c.js("document.querySelectorAll('.pantalla:not([hidden]) .mov').length") == 1)
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)


def parte_incierto(c, base, srv):
    decir('--- Guardado del que no se sabe el resultado')
    c.app(base)
    c.js(f"""(async () => {{ const d = await {ABRIR}; window.retener = true;
        const s = d.transaction('movimientos', 'readwrite').objectStore('movimientos');
        const sigue = () => {{ if (window.retener) s.count().onsuccess = sigue; else d.close(); }}; sigue(); }})()""")
    c.js("window.anular = IDBTransaction.prototype.abort; IDBTransaction.prototype.abort = () => { throw new DOMException('x', 'InvalidStateError'); }")
    anotar(c, '20')
    c.tocar('#guardar')
    c.esperar("document.getElementById('error').textContent.startsWith('No se sabe')", 'el aviso de duda', 18)
    prueba('Avisa de que no se sabe si se guardó', True)
    c.js('window.retener = false; IDBTransaction.prototype.abort = anular')
    time.sleep(.5)
    c.js("window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('x', 'QuotaExceededError'); }")
    c.tocar('#guardar')
    c.esperar("!document.getElementById('guardar').disabled", 'el segundo error')
    prueba('Otro error no afirma que no se guardó', c.js("document.getElementById('error').textContent").startswith('No se sabe'))
    c.tocar('#cancelar')
    c.esperar("document.querySelectorAll('.pantalla:not([hidden]) .mov').length === 1", 'la lista releída')
    prueba('Al cancelar muestra lo que sí quedó guardado', len(c.js(LEER)) == 1)
    c.js("IDBObjectStore.prototype.put = window.put")


def parte_resistencia(c, base, srv):
    decir('--- Conexión perdida y fallos al confirmar')
    c.app(base)
    c.js("""window.tx = IDBDatabase.prototype.transaction; window.fallos = 1;
        IDBDatabase.prototype.transaction = function (...a) { if (fallos-- > 0) throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); return tx.apply(this, a); }""")
    anotar(c, '7')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el segundo intento')
    prueba('Conexión perdida: guarda uno con otra conexión', len(c.js(LEER)) == 1)
    c.js("IDBDatabase.prototype.transaction = function (...a) { const t = tx.apply(this, a); if (a[1] === 'readwrite') { window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...b) { const q = put.apply(this, b); q.addEventListener('success', () => t.abort()); return q; }; } return t; }")
    anotar(c, '8')
    c.tocar('#guardar')
    c.esperar("document.getElementById('error').textContent", 'el aviso')
    prueba('Si se anula al confirmar, avisa y no lo da por guardado', c.js("document.getElementById('hoja').open") and len(c.js(LEER)) == 1)

    decir('--- Cambio de día con la hoja abierta')
    for elegida, espera in ((None, '2027-02-01'), ('2027-01-20', '2027-01-20')):
        f = fijar_fecha(c, '2027-01-31T23:59:58')
        c.app(base)
        c.tocar('#anadir')
        if elegida:
            c.js(f"document.getElementById('fecha').value = '{elegida}'")
        time.sleep(2.3)
        c.js("document.dispatchEvent(new Event('visibilitychange'))")
        prueba('Respeta la fecha elegida' if elegida else 'Actualiza la fecha automática', c.js("document.getElementById('fecha').value") == espera)
        c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)

    decir('--- Copia sin conexión')
    listo = "document.getElementById('sin-conexion').textContent === 'Listo'"
    c.app(base)
    c.esperar(listo, 'el service worker')
    c.js("caches.open('otra-app').then((x) => x.put('/otra', new Response('x')))")
    c.js(f"caches.delete('gastos-app-{VERSION}')")
    c.app(base)
    c.esperar(listo, 'la reparación')
    prueba('Repone la copia si la borran', c.js(f"caches.open('gastos-app-{VERSION}').then((x) => x.keys()).then((k) => k.length)") == len(eval('[' + (RAIZ / 'sw.js').read_text().split('ARCHIVOS = [')[1].split(']')[0] + ']')))
    Servidor.version_sw = '98.0.0'
    Servidor.roto = '/gastos/js/linea.js'
    c.app(base)
    time.sleep(1.5)
    c.app(base)
    prueba('Una descarga a medias no sustituye a la versión actual', c.js("document.getElementById('version').textContent") == VERSION and not c.js("!!document.getElementById('aviso-version')"))
    Servidor.roto = None
    c.app(base)
    c.esperar("document.getElementById('aviso-version')", 'el aviso de versión')
    c.tocar('#aviso-version button')
    c.esperar("document.getElementById('version')?.textContent === '98.0.0'", 'la versión nueva')
    prueba('No borra la caché de otras apps del dominio', c.js("caches.has('otra-app')"))
    srv.shutdown()
    srv.server_close()
    c.app(base)
    prueba('Tras reponerla y actualizar, abre sin conexión', len(c.js(LEER)) == 1)


# Las de rendimiento van solas, para que las demás no alteren los tiempos.
PARTES = {'migracion': parte_migracion, 'cat_incierta': parte_categoria_incierta, 'movimientos': parte_movimientos, 'categorias': parte_categorias, 'copias': parte_copias, 'incierto': parte_incierto, 'bloqueos': parte_bloqueos, 'resistencia': parte_resistencia, 'uso': parte_uso, 'diseno': parte_diseno, 'sinconexion': parte_sinconexion, 'rendimiento': parte_rendimiento}


def ejecutar_parte(nombre):
    srv = servir()
    base = f'http://127.0.0.1:{srv.server_port}/gastos/'
    c = Chrome(SALIDA / f'perfil-{nombre}')
    try:
        PARTES[nombre](c, base, srv)
        while c.leer(0.2):
            pass
    except Exception as e:
        prueba(f'Interrumpida: {type(e).__name__}', False, e)
    finally:
        peticiones = [e['params']['request']['url'] for e in c.eventos if e.get('method') == 'Network.requestWillBeSent']
        fuera = sorted({u for u in peticiones if not u.startswith((base.replace('gastos/', ''), 'blob:', 'data:'))})
        prueba('Ninguna petición a otros servidores', peticiones and not fuera, fuera or f'{len(peticiones)} peticiones')
        fallos = [e['params']['exceptionDetails'].get('exception', {}).get('description', '') for e in c.eventos if e.get('method') == 'Runtime.exceptionThrown']
        csp = [e['params']['entry']['text'] for e in c.eventos if e.get('method') == 'Log.entryAdded' and 'Content Security' in e['params']['entry']['text']]
        prueba('Ningún error sin tratar', not fallos and not csp, (fallos + csp) or '')
        c.cerrar()
    sys.exit(0 if all(resultados) else 1)


def lanzar(nombre):
    return subprocess.Popen([sys.executable, __file__, nombre], stdout=subprocess.PIPE, text=True)


if __name__ == '__main__':
    SALIDA.mkdir(exist_ok=True)
    if len(sys.argv) > 1:
        ejecutar_parte(sys.argv[1])
    for v in SALIDA.glob('*.png'):
        v.unlink()
    inicio = time.time()
    texto = f"Gastos {VERSION}. {time.strftime('%Y-%m-%d %H:%M')}\n"
    # Cuatro a la vez como mucho, para no saturar el Mac.
    with concurrent.futures.ThreadPoolExecutor(4) as grupo:
        juntas = list(grupo.map(lambda n: (lambda p: (p.communicate()[0], p.returncode))(lanzar(n)), [n for n in PARTES if n != 'rendimiento']))
    texto += ''.join(t for t, _ in juntas)
    sola = lanzar('rendimiento')
    texto += sola.communicate()[0]
    bien, mal = texto.count('\nBIEN '), texto.count('\nFALLO ')
    texto += f'\n{bien} bien, {mal} con fallo, {time.time() - inicio:.0f} s\n'
    (SALIDA / 'pruebas.txt').write_text(texto)
    print(texto)
    sys.exit(1 if mal or sola.returncode or any(r for _, r in juntas) else 0)
