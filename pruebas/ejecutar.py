#!/usr/bin/env python3
"""Pruebas de la app en Chrome, sin instalar nada. Uso: python3 pruebas/ejecutar.py
Guarda la salida y las capturas en revision/ (fuera del repositorio)."""
import base64, functools, http.server, json, os, pathlib, select, shutil, subprocess, sys, threading, time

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
    version_sw = None  # Para simular la publicación de una versión nueva

    def translate_path(self, ruta):
        if not ruta.startswith('/gastos/'):
            return str(RAIZ / 'no-existe')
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
            e.scrollIntoView({{block: 'nearest'}}); const r = e.getBoundingClientRect();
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
  const meter = (i, f, tipo, categoria, importe, nota = '') => s.put({ id: 'p' + i, creado: i, tipo, cuenta: 'personal', categoria, importe, fecha: f, nota });
  const h = new Date(); h.setHours(12);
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
    prueba('Arranca vacía', c.js("document.querySelector('.vacio') !== null"))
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
    c.tocar('input[value=casa]')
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
    prueba('Sigue todo al recargar', c.js("document.querySelectorAll('.mov').length") == 2)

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

    decir('--- Evento de calendario')
    c.app(base)
    c.tocar('nav [data-ir=ajustes]')
    c.captura('4-ajustes')
    c.js("window.urls = []; window.clic = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { urls.push([this.download, this.href]); }")
    c.tocar('[data-evento=descargar]')
    n, u = c.js('urls[0]')
    prueba('Descargar crea un .ics', n == 'prueba-gastos.ics' and u.startswith('blob:'))
    c.js("window.compartido = null; navigator.canShare = () => true; navigator.share = async (d) => { compartido = [d.files[0].name, d.files[0].type, await d.files[0].text()]; }")
    c.tocar('[data-evento=compartir]')
    c.esperar('compartido', 'compartir')
    n, t, ics = c.js('compartido')
    prueba('Compartir entrega un text/calendar', n.endswith('.ics') and t == 'text/calendar')
    prueba('Evento mensual a las 10:00 con alerta', all(x in ics for x in ('RRULE:FREQ=MONTHLY', 'T100000', 'TRIGGER:-P1D', 'BEGIN:VALARM')))
    c.tocar('[data-evento=abrir]')
    time.sleep(1)
    claves = c.js("caches.open('gastos-evento').then((x) => x.keys()).then((k) => k.map((r) => r.url))")
    prueba('Abrir usa una dirección de la app', len(claves) == 1 and claves[0].startswith(base + 'evento/'))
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
    prueba('Lo futuro va primero en la lista', c.js("document.querySelector('.dia h3').textContent") == 'Próximo: viernes, 22 de enero')
    prueba('Hoy marcado en la línea', c.js("document.querySelector('.de-hoy').textContent") == 'Hoy 15')
    c.captura('5-inicio')
    c.js('scrollTo(0, 9999)')
    c.captura('6-inicio-final')
    prueba('Sin desplazamiento lateral', c.js('document.documentElement.scrollWidth <= innerWidth'))
    c.tocar('#anadir')
    c.escribir('12,50')
    c.tocar('input[value=restaurantes]')
    # Teclado del iPhone: deja unos 460 puntos a la vista
    c.cdp('Emulation.setDeviceMetricsOverride', width=393, height=460, deviceScaleFactor=2, mobile=True)
    time.sleep(.3)
    c.js("document.querySelector('.cuerpo').scrollTop = 0")
    c.captura('7-anadir-con-teclado')
    prueba('Con teclado se ven todas las categorías de gasto y Guardar', c.js("""(() => { const v = (e) => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.bottom - 4); return !!t && (e.contains(t) || t.contains(e)); };
        return v(document.querySelector('input[value=otros-gastos]').parentElement) && v(document.getElementById('guardar')); })()"""))
    c.cdp('Emulation.setDeviceMetricsOverride', width=393, height=852, deviceScaleFactor=2, mobile=True)
    time.sleep(.3)
    c.tocar('#guardar')
    c.esperar("!document.getElementById('hoja').open", 'el guardado')
    c.captura('8-recien-guardado')
    chicos = c.js("""[...document.querySelectorAll('button, input, label')].filter((e) => e.offsetParent && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map((e) => e.id || e.textContent)""")
    prueba('Zonas táctiles de 44 px en Inicio', not chicos, chicos or '')
    c.tocar('#anadir')
    chicos = c.js("""[...document.querySelectorAll('#hoja button, #hoja input, #hoja label')].filter((e) => (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map((e) => e.id || e.textContent)""")
    prueba('Zonas táctiles de 44 px al añadir', not chicos, chicos or '')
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
    prueba('No pinta los 5.000 de golpe', c.js("document.querySelectorAll('.mov').length") < 400, c.js("document.querySelectorAll('.mov').length"))
    peor = c.js("""(async () => { let peor = 0, antes = performance.now();
        for (let i = 0; i < 240; i++) { scrollBy(0, 900); await new Promise(requestAnimationFrame); const a = performance.now(); peor = Math.max(peor, a - antes); antes = a; } return peor; })()""")
    prueba('Desplazamiento sin parones de más de 100 ms', peor < 100, f'peor fotograma {peor:.0f} ms')
    c.js("""(async () => { for (let i = 0; i < 900 && document.querySelectorAll('.mov').length < 5000; i++) { scrollTo(0, 1e7); await new Promise(requestAnimationFrame); } })()""")
    prueba('La lista llega hasta el último', c.js("document.querySelectorAll('.mov').length") == 5000, c.js("document.querySelectorAll('.mov').length"))
    c.app(base)
    c.tocar('#anadir')
    c.escribir('2')
    c.js("document.querySelector('input[value=ocio]').click()")
    t = c.js("""new Promise((b) => { const a = performance.now(); document.getElementById('formulario').requestSubmit();
        new MutationObserver(() => b(performance.now() - a)).observe(document.getElementById('hecho'), { childList: true }); })""")
    prueba('Guardar con 5.000 tarda menos de 300 ms', t < 300, f'{t:.0f} ms')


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
    prueba('Si la base de datos no abre, Reintentar funciona', c.js("document.querySelectorAll('.mov').length") == 1)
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
    c.esperar("document.querySelectorAll('.mov').length === 1", 'la lista releída')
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
    prueba('Repone la copia si la borran', c.js(f"caches.open('gastos-app-{VERSION}').then((x) => x.keys()).then((k) => k.length)") == 14)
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
PARTES = {'incierto': parte_incierto, 'bloqueos': parte_bloqueos, 'resistencia': parte_resistencia, 'uso': parte_uso, 'diseno': parte_diseno, 'sinconexion': parte_sinconexion, 'rendimiento': parte_rendimiento}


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
    juntas = [lanzar(n) for n in PARTES if n != 'rendimiento']
    texto += ''.join(p.communicate()[0] for p in juntas)
    sola = lanzar('rendimiento')
    texto += sola.communicate()[0]
    bien, mal = texto.count('\nBIEN '), texto.count('\nFALLO ')
    texto += f'\n{bien} bien, {mal} con fallo, {time.time() - inicio:.0f} s\n'
    (SALIDA / 'pruebas.txt').write_text(texto)
    print(texto)
    sys.exit(1 if mal or any(p.returncode for p in [*juntas, sola]) else 0)
