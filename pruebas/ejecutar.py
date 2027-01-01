#!/usr/bin/env python3
"""Pruebas de la app en Chrome, sin instalar nada. Uso: python3 pruebas/ejecutar.py
Guarda la salida y las capturas en revision/ (fuera del repositorio)."""
import base64, concurrent.futures, functools, http.server, json, os, pathlib, select, shutil, subprocess, sys, threading, time

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SALIDA = RAIZ / 'revision'
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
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
        .filter((e) => e.offsetParent && e.type !== 'radio' && e.type !== 'checkbox' && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map((e) => e.id || e.textContent)""")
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
    prueba('Menos de 300 KB sin iconos', peso < 300_000, f'{peso / 1000:.1f} KB')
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

    decir('--- Evento de calendario')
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
    prueba('Lo futuro va en Próximos', 'En 7 días' in c.js("document.querySelector('#proximos .mov').textContent"))
    prueba('Lo futuro no sale en Últimos', 'Luz' not in c.js("document.getElementById('ultimos').textContent"))
    c.captura('5-inicio')
    c.js('scrollTo(0, 9999)')
    c.captura('6-inicio-final')
    c.tocar('nav [data-ir=analisis]')
    prueba('Hoy marcado en la línea', c.js("document.querySelector('#linea .de-hoy').textContent") == 'Hoy 15')
    c.tocar('nav [data-ir=inicio]')
    c.tocar('#mas-inicio')
    c.captura('60-mas')
    c.js("document.querySelector('.cuadro button:last-child').click()")
    c.tocar('.pantalla:not([hidden]) .cabecera [data-ir=historial]')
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
    c.tocar('#historial .volver')
    c.esperar("!document.getElementById('inicio').hidden", 'Inicio')
    c.tocar('#inicio [data-ir=ajustes]')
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
    rellenar(c, 'vista', 'balance', 'change')
    c.captura('20-inicio-balance')
    rellenar(c, 'vista', 'gastos', 'change')
    prueba('Sin desplazamiento lateral', c.js('document.documentElement.scrollWidth <= innerWidth'))
    c.tocar('#anadir')
    c.escribir('12,50')
    c.tocar('#hoja input[value=restaurantes]')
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
    antes = c.js("document.getElementById('rotulo-total').textContent")
    time.sleep(2.5)
    c.js("document.dispatchEvent(new Event('visibilitychange'))")
    prueba('Al volver otro día cambia el mes', [antes, c.js("document.getElementById('rotulo-total').textContent")] == ['Gasto de enero', 'Gasto de febrero'])
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)

    # Safari da :focus-visible a los desplegables aunque se toquen con el dedo; aquí se imita con focus().
    c.app(base)
    marco = '''(() => { const s = document.getElementById('vista'); s.focus();
        const e = getComputedStyle(s.closest('.selector'));
        return [s.matches(':focus-visible'), e.outlineStyle, e.outlineColor]; })()'''
    prueba('Sin cuadro blanco al abrir un desplegable', c.js(marco) == [True, 'solid', 'rgba(0, 0, 0, 0)'], c.js(marco))
    for tipo in ('keyDown', 'keyUp'):
        c.cdp('Input.dispatchKeyEvent', type=tipo, key='Tab', code='Tab', windowsVirtualKeyCode=9)
    prueba('Con tabulador sí se marca', c.js(marco) == [True, 'solid', 'rgb(255, 255, 255)'], c.js(marco))
    c.tocar('.rotulo, h1')
    prueba('Al volver a tocar se quita', c.js("getComputedStyle(document.documentElement).getPropertyValue('--foco')") == 'transparent')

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
    c.js("window.t0 = performance.now(); document.querySelector('#inicio [data-ir=historial]').click()")
    t = c.js("new Promise((b) => requestAnimationFrame(() => setTimeout(() => b(performance.now() - t0))))")
    prueba('Abrir el historial tarda menos de 300 ms', t < 300, f'{t:.0f} ms')
    t = c.js("(() => { const b = document.getElementById('buscar'), t = performance.now(); b.value = 'nota 12'; b.dispatchEvent(new Event('input')); document.body.offsetHeight; return performance.now() - t; })()")
    prueba('Cada letra de la búsqueda tarda menos de 200 ms', t < 200, f'{t:.0f} ms')
    c.tocar('#quitar-filtros')
    c.js(f"{PONER_REC}({json.dumps([rec(f'k{i}', f'Cobro {i}', 500 + i, '2027-01-01', unidad='semana', generadoHasta='2099-01-01') for i in range(50)])})")
    t = c.js("(async () => { const a = await import('./js/analisis.js'); document.querySelector('[name=periodo][value=\"12\"]').click(); const t = performance.now(); a.pintarAnalisis(); document.body.offsetHeight; return performance.now() - t; })()")
    prueba('Análisis de 12 meses tarda menos de 200 ms', t < 200, f'{t:.0f} ms')
    c.tocar('nav [data-ir=inicio]')
    c.esperar("!document.getElementById('inicio').hidden", 'Inicio')
    t = c.js("(() => { const t = performance.now(); document.querySelector('nav [data-ir=calendario]').click(); document.body.offsetHeight; return performance.now() - t; })()")
    prueba('Abrir el calendario tarda menos de 300 ms', t < 300, f'{t:.0f} ms')
    c.tocar('nav [data-ir=inicio]')
    c.tocar('#inicio .cabecera [data-ir=historial]')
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
    c.js(f"(() => {{ const e = document.getElementById('{ident}'); e.value = {json.dumps(valor)}; e.dispatchEvent(new Event('{evento}', {{ bubbles: true }})); }})()")


TODO = '''(async () => { const d = await new Promise((b) => { const p = indexedDB.open('gastos'); p.onsuccess = () => b(p.result); });
  const r = {}; for (const a of ['movimientos', 'categorias', 'cuentas', 'ajustes', 'recurrentes', 'metas'].filter((x) => d.objectStoreNames.contains(x))) r[a] = await new Promise((b) => { const q = d.transaction(a).objectStore(a).getAll(); q.onsuccess = () => b(q.result); }); d.close(); return r; })()'''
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
    rellenar(c, 'vista', 'balance', 'change')
    prueba('Balance: ingresos menos gastos', c.js(TOTAL) == '938,28\u00a0€', c.js(TOTAL))
    time.sleep(.3)
    c.app(base)
    prueba('Recuerda la vista elegida', c.js(TOTAL) == '938,28\u00a0€')

    decir('--- Historial')
    c.tocar('.pantalla:not([hidden]) .cabecera [data-ir=historial]')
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
    c.tocar('.pantalla:not([hidden]) .cabecera [data-ir=historial]')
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
    c.tocar('main:not([hidden]) .volver')
    c.esperar("!document.getElementById('ajustes').hidden", 'Ajustes')
    c.js('history.back()')
    c.esperar("!document.getElementById('inicio').hidden", 'Inicio')
    prueba('El gesto de volver regresa a la pantalla anterior', True)
    largo = c.js('history.length')
    for _ in range(3):
        c.tocar('.cabecera [data-ir=ajustes]')
        c.tocar('[data-ir=ajustes-categorias]')
        c.tocar('nav [data-ir=calendario]')
        c.esperar("!document.getElementById('calendario').hidden", 'el calendario')
        c.tocar('nav [data-ir=inicio]')
    prueba('La barra inferior no acumula pantallas', c.js('history.state.encima') == 0 and c.js('history.length') <= largo + 1)


def parte_catalogo(c, base, srv):
    decir('--- Catálogo de categorías y ajustes')
    c.app(base)
    serie = sorted(c.js(TODO)['categorias'], key=lambda x: x['orden'])
    r = c.js("""import('./js/catalogo.js').then(async ({ CATALOGO }) => { const { ELEGIBLES } = await import('./js/iconos.js'); const { normalizar } = await import('./js/historial.js');
        return Object.entries(CATALOGO).map(([t, g]) => { const l = g.flatMap((x) => x[1]); return { t, n: l.length, ids: new Set(l.map((x) => x[0])).size, nombres: new Set(l.map((x) => normalizar(x[1]))).size,
            largos: l.filter((x) => x[1].length > 20).map((x) => x[1]), sinIcono: l.filter((x) => !ELEGIBLES.includes(x[2])).map((x) => x[1]), todos: l.map((x) => [x[0], x[1]]) }; }); })""")
    prueba('Catálogo sin repetidos, con icono y nombres que caben', all(x['n'] == x['ids'] == x['nombres'] and not x['largos'] and not x['sinIcono'] for x in r), [(x['t'], x['n'], x['largos'], x['sinIcono']) for x in r])
    ids = [i for x in r for i, _ in x['todos']]
    prueba('Gasto e ingreso no comparten ids y están las de serie', len(ids) == len(set(ids)) and all([x['id'], x['nombre']] in [y for z in r for y in z['todos']] for x in serie))

    anotar(c, '45,20', 'ocio')
    c.tocar('[data-mas=gasto]')
    c.captura('70-catalogo')
    medir(c, 'Catálogo', '#hoja-catalogo')
    partidas = c.js("[...document.querySelectorAll('#catalogo-categorias button span')].filter((s) => { const n = s.textContent.split(' ').length, r = document.createRange(); r.selectNodeContents(s); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > n; }).map((s) => s.textContent)")
    prueba('Ninguna palabra partida, salvo Electrodomésticos', set(partidas) <= {'Electrodomésticos'}, partidas)
    c.tocar('#buscar-categoria')
    c.escribir('GASÓIL')
    prueba('Busca por otras palabras, sin tildes', c.js("[...document.querySelectorAll('#catalogo-categorias button')].map((b) => b.textContent)") == ['Gasolina'])
    c.tocar('[data-categoria=gasolina]')
    c.esperar("!document.getElementById('hoja-catalogo').open", 'la elección')
    prueba('La elegida se añade y queda puesta en el movimiento', c.js("document.querySelector('[name=categoria]:checked').value") == 'gasolina' and c.js("document.getElementById('importe').value") == '45,20')
    c.captura('71-anadir-con-gasolina')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el guardado')
    prueba('Guarda el gasto en la categoría nueva', c.js(LEER)[0]['categoria'] == 'gasolina')
    orden = "[...document.querySelectorAll('#cat-gasto .nombre')].map((x) => x.textContent)"
    c.tocar('.cabecera [data-ir=ajustes]')
    c.tocar('[data-ir=ajustes-categorias]')
    prueba('Las nuevas van antes de Otros', c.js(orden)[-2:] == ['Gasolina', 'Otros'])

    c.tocar('[data-catalogo=gasto]')
    for i in ('mascotas', 'mascotas', 'gasolina', 'seguros'):
        c.tocar(f'[data-categoria={i}]')
        time.sleep(.2)
    prueba('Desde Ajustes se añaden varias sin repetir ninguna', c.js(orden) == [x['nombre'] for x in serie if x['tipo'] == 'gasto'][:-1] + ['Gasolina', 'Mascotas', 'Seguros', 'Otros'], c.js(orden))
    c.tocar('#cerrar-catalogo')

    abrir = lambda nombre: c.js(f"[...document.querySelectorAll('#cat-gasto .fila')].find((b) => b.textContent.startsWith('{nombre}')).click()")
    cerrada = "!document.getElementById('hoja-cat').open"
    abrir('Ocio')
    rellenar(c, 'nombre-cat', 'Planes')
    c.tocar('#colores-cat input[value="#B8468F"]')
    c.captura('72-editar-categoria')
    medir(c, 'Editar con color', '#hoja-cat')
    c.tocar('#guardar-cat')
    c.esperar(cerrada, 'el color')
    c.tocar('[data-catalogo=gasto]')
    c.tocar('[data-categoria=ocio]')
    time.sleep(.2)
    c.tocar('#cerrar-catalogo')
    cats = {x['nombre']: x for x in c.js(TODO)['categorias'] if x['tipo'] == 'gasto'}
    prueba('Añadir una que se renombró no pisa la renombrada', cats['Planes']['id'] == 'ocio' and cats['Planes']['color'] == '#B8468F' and cats['Ocio']['id'] != 'ocio')
    abrir('Gasolina')
    c.tocar('#visible-cat')
    c.tocar('#guardar-cat')
    c.esperar(cerrada, 'ocultar')
    c.captura('73-categorias')
    c.tocar('#ordenar')
    medir(c, 'Ordenar', '#ajustes-categorias')
    c.tocar('[data-mover="seguros -1"]')
    time.sleep(.2)
    c.captura('74-ordenar')
    prueba('Cambia el orden y deja el foco en la flecha', c.js(orden).index('Seguros') == c.js(orden).index('Mascotas') - 1 and c.js("document.activeElement.dataset.mover") == 'seguros -1', c.js(orden))
    antes = c.js(orden)
    c.tocar('#ordenar')
    c.app(base)
    c.tocar('#anadir')
    en_hoja = "[...document.querySelectorAll('#categorias fieldset:first-child label')].map((x) => x.textContent)"
    prueba('El orden se conserva y la oculta no sale al añadir', c.js(en_hoja) == [x for x in antes if x != 'Gasolina'], c.js(en_hoja))
    c.captura('75-anadir')
    c.tocar('#cancelar')
    c.tocar('#ultimos .mov')
    prueba('Un movimiento de la oculta conserva su categoría al editarlo', c.js("document.querySelector('[name=categoria]:checked')?.value") == 'gasolina')
    c.tocar('#cancelar')
    c.tocar('#anadir')
    c.tocar('[data-mas=gasto]')
    c.tocar('[data-categoria=gasolina]')
    c.esperar("!document.getElementById('hoja-catalogo').open", 'mostrarla')
    prueba('Elegir la oculta en el catálogo la vuelve a mostrar', c.js("document.querySelector('[name=categoria]:checked').value") == 'gasolina' and not [x for x in c.js(TODO)['categorias'] if x['id'] == 'gasolina' and x.get('oculta')])
    c.tocar('#cancelar')
    prueba('La copia conserva color y oculta, y descarta un color inventado', c.js("""import('./js/copia.js').then(async (m) => { const d = await (await import('./js/datos.js')).cargar();
        d.categorias.find((x) => x.id === 'casa').oculta = true; d.categorias.find((x) => x.id === 'salud').color = 'url(x)';
        const r = m.leerCopia(JSON.stringify(m.hacerCopia(d, '2027-01-01'))).categorias, de = (i) => r.find((x) => x.id === i); return [de('ocio').color, de('casa').oculta, de('salud').color ?? null]; })""") == ['#B8468F', True, None])
    c.js("import('./js/datos.js').then(async (m) => { const d = await m.cargar(); await m.guardarCategorias(d.categorias.filter((x) => x.tipo === 'ingreso' && x.id !== 'nomina').map((x) => ({ ...x, oculta: true }))); })")
    c.app(base)
    c.tocar('.cabecera [data-ir=ajustes]')
    c.tocar('[data-ir=ajustes-categorias]')
    c.tocar('#cat-ingreso .fila')
    prueba('La última visible no se puede ocultar ni borrar', c.js("document.getElementById('campo-visible').hidden && document.getElementById('borrar-cat').hidden"))
    c.tocar('#cancelar-cat')

    c.tocar('main:not([hidden]) .volver')
    c.esperar("!document.getElementById('ajustes').hidden", 'Ajustes')
    c.captura('76-ajustes')
    medir(c, 'Ajustes', '#ajustes')
    for clave, valor in (('inicio-ultimos', '0'), ('periodo-analisis', '6'), ('pantalla-inicial', 'analisis'), ('aviso-copia-dias', '7')):
        rellenar(c, f'pref-{clave}', valor, 'change')
    time.sleep(.3)
    c.app(base)
    prueba('Abre en la pantalla y el periodo elegidos', not c.js("document.getElementById('analisis').hidden") and c.js("document.getElementById('titulo-gasto').textContent") == 'Gasto de 6 meses')
    c.captura('77-analisis')
    c.tocar('nav [data-ir=inicio]')
    prueba('Inicio sin últimos movimientos', c.js("document.getElementById('bloque-ultimos').hidden"))
    f = fijar_fecha(c, time.strftime('%Y-%m-%dT12:00:00', time.localtime(time.time() + 8 * 86400)))
    c.app(base)
    prueba('Recuerda la copia a los 7 días', c.js("!!document.getElementById('aviso-copia')"))
    c.js("import('./js/datos.js').then((m) => m.ponerAjuste('aviso-copia-dias', '0'))")
    c.app(base)
    prueba('Con Nunca, no la recuerda', not c.js("!!document.getElementById('aviso-copia')"))
    c.js("import('./js/datos.js').then((m) => Promise.all([m.ponerAjuste('pantalla-inicial', 'nada'), m.ponerAjuste('inicio-ultimos', 99)]))")
    c.app(base)
    prueba('Un ajuste desconocido cuenta como el de serie', not c.js("document.getElementById('inicio').hidden") and c.js("document.querySelectorAll('#ultimos .mov').length") == 1)
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)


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


def parte_migracion1(c, base, srv):
    migrar(c, base, 'b4221b8', '0.1.0')


def parte_migracion2(c, base, srv):
    migrar(c, base, '8a6aaf3', '0.2.0')


def parte_migracion3(c, base, srv):
    migrar(c, base, 'a1de944', '0.3.0')


def parte_migracion4(c, base, srv):
    migrar(c, base, 'c013083', '0.4.0')


def parte_migracion5(c, base, srv):
    migrar(c, base, '4a7aec4', '0.4.1')


def parte_migracion7(c, base, srv):
    migrar(c, base, 'a311c75', '0.7.0')


def migrar(c, base, commit, version):
    decir(f'--- De la versión {version} publicada a esta')
    vieja = SALIDA / f'v{version}'
    shutil.rmtree(vieja, ignore_errors=True)
    vieja.mkdir()
    tar = subprocess.run(['git', '-C', str(RAIZ), 'archive', commit], capture_output=True, check=True).stdout
    subprocess.run(['tar', '-x', '-C', str(vieja)], input=tar, check=True)
    Servidor.carpeta = str(vieja)
    c.app(base)
    c.esperar("document.getElementById('sin-conexion').textContent === 'Listo'", 'el service worker')
    anotar(c, '12,34')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el guardado')
    antes = c.js(TODO)
    prueba(f'Parte de la {version}', c.js("document.getElementById('version').textContent") == version)
    Servidor.carpeta = None
    c.app(base)
    c.esperar("document.getElementById('aviso-version')", 'el aviso de versión')
    c.tocar('#aviso-version button')
    c.esperar(f"document.getElementById('version')?.textContent === '{VERSION}' && document.documentElement.dataset.listo !== undefined", 'la versión nueva')
    prueba('La actualización conserva todos los datos', c.js(TODO) == {'recurrentes': [], **antes, 'metas': []})
    c.tocar('#ultimos .mov')
    rellenar(c, 'importe', '20')
    c.tocar('#guardar')
    c.esperar(CERRADA, 'el cambio')
    prueba('Un movimiento antiguo se puede editar', [m['importe'] for m in c.js(LEER)] == [2000])
    shutil.rmtree(vieja)
    c.js("import('./js/datos.js').then((m) => m.guardarMeta({ id: 'x', creado: 1, nombre: 'Meta', importe: 100, fecha: '2030-01-01', aportes: [] }))")
    prueba('Se puede crear una meta tras actualizar', len(c.js(METAS)) == 1)
    prueba('Se puede crear una suscripción tras actualizar', crear_sub(c, 'netflix', '12,99') is not None and len(c.js(REC)) == 1)


REC = '''(async () => { const d = await new Promise((b) => { const p = indexedDB.open('gastos'); p.onsuccess = () => b(p.result); });
  const r = await new Promise((b) => { const q = d.transaction('recurrentes').objectStore('recurrentes').getAll(); q.onsuccess = () => b(q.result); }); d.close(); return r; })()'''
PONER_REC = '''(async (lista) => { const d = await new Promise((b) => { const p = indexedDB.open('gastos'); p.onsuccess = () => b(p.result); });
  const tx = d.transaction('recurrentes', 'readwrite'); for (const r of lista) tx.objectStore('recurrentes').put(r);
  await new Promise((b) => { tx.oncomplete = b; }); d.close(); })'''
CAMBIAR_DIA = "(() => { const R = window.RealDate ??= Date; const t = new R('%s').getTime(); window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(t); } static now() { return t; } }; })()"
REC_CERRADA = "!document.getElementById('hoja-rec').open"


def rec(ident, nombre, importe, inicio, **otros):
    return {'id': ident, 'creado': 1, 'cuenta': 'personal', 'estado': 'activa', 'cada': 1, 'unidad': 'mes', 'fin': None, 'aviso': None, 'evento': None,
            'servicio': None, 'color': None, 'generadoHasta': None, 'suscripcion': True, 'nombre': nombre, 'importe': importe, 'inicio': inicio,
            'dia': int(inicio[-2:]), 'tipo': 'gasto', 'categoria': 'ocio', **otros}


def en_lista(c):
    if c.js("!document.getElementById('ficha').hidden"):
        c.tocar('#ficha .volver')
        c.esperar("!document.getElementById('suscripciones').hidden", 'la lista')


def abrir_ficha(c, nombre):
    en_lista(c)
    c.js(f"[...document.querySelectorAll('#suscripciones .mov')].find((b) => b.querySelector('.que').textContent.startsWith('{nombre}')).click()")
    c.esperar("!document.getElementById('ficha').hidden", 'la ficha')


def abrir_edicion(c, nombre):
    abrir_ficha(c, nombre)
    c.js("document.getElementById('editar-ficha').click()")


def crear_sub(c, servicio, importe, fecha=None, aviso=None, periodo=None):
    c.js("document.querySelector('nav [data-ir=suscripciones]').click()")
    c.tocar('#suscripciones [data-ir=catalogo]')
    c.js(f"[...document.querySelectorAll('.servicio')].find((b) => b.querySelector('use')?.getAttribute('href').endsWith('#{servicio}')).click()")
    c.escribir(importe)
    for ident, v in (('fecha-rec', fecha), ('aviso-rec', aviso), ('periodo-rec', periodo)):
        if v:
            rellenar(c, ident, v, 'change')
    c.tocar('#guardar-rec')
    c.esperar(REC_CERRADA, 'la suscripción')
    c.esperar("!document.getElementById('suscripciones').hidden", 'la vuelta a la lista')
    time.sleep(.2)
    return c.js("document.getElementById('lista-suscripciones').textContent")


def parte_suscripciones(c, base, srv):
    decir('--- Suscripciones')
    f = fijar_fecha(c, '2027-01-15T18:00:00')
    c.app(base)
    c.tocar('nav [data-ir=suscripciones]')
    c.captura('23-suscripciones-vacio')
    c.tocar('#suscripciones [data-ir=catalogo]')
    time.sleep(.5)
    c.captura('24-catalogo')
    medir(c, 'Catálogo', '.pantalla:not([hidden])')
    logos = c.js("""(async () => { const d = new DOMParser().parseFromString(await (await fetch('iconos/servicios.svg')).text(), 'image/svg+xml');
        const { SERVICIOS } = await import('./js/servicios.js'); return SERVICIOS.filter((s) => !s.sinLogo && !d.getElementById(s.id)).map((s) => s.id); })()""")
    prueba('Cada servicio con logo tiene su dibujo', not logos, logos or '')
    rellenar(c, 'buscar-servicio', 'musica')
    prueba('Busca por tipo de servicio sin acentos', c.js("document.querySelectorAll('.servicio').length") >= 8)
    rellenar(c, 'buscar-servicio', 'zzz')
    c.captura('40-catalogo-sin-resultados')
    prueba('Sin resultados, ofrece añadirlo a mano', 'No está en el catálogo' in c.js("document.getElementById('servicios').textContent"))
    rellenar(c, 'buscar-servicio', '')
    c.js("[...document.querySelectorAll('.servicio')].find((b) => b.textContent === 'Netflix').click()")
    prueba('Al elegir un servicio, pide el importe', c.js("[document.activeElement.id, document.getElementById('nombre-rec').value]") == ['importe-rec', 'Netflix'])
    c.tocar('#guardar-rec')
    prueba('Sin importe, avisa', 'importe' in c.js("document.getElementById('error-rec').textContent"))
    c.js("document.getElementById('importe-rec').focus()")
    c.escribir('12,99')
    rellenar(c, 'fecha-rec', '2027-02-03', 'change')
    c.captura('25-nueva-suscripcion')
    medir(c, 'Nueva suscripción', '#hoja-rec')
    rellenar(c, 'aviso-rec', '3', 'change')
    c.tocar('#guardar-rec')
    c.esperar("document.querySelector('.cuadro')", 'la oferta de aviso')
    c.captura('26-anadir-aviso')
    c.tocar('.cuadro .principal')
    c.esperar("caches.open('gastos-evento').then((x) => x.keys()).then((k) => k.length)", 'el evento')
    time.sleep(.5)
    clave = c.js("caches.open('gastos-evento').then((x) => x.keys()).then((k) => k[0].url)")
    ics = c.js(f"fetch({json.dumps(clave)}).then(async (r) => [r.headers.get('content-type'), await r.text()])")
    prueba('El aviso abre un evento mensual a las 10:00, 3 días antes', ics[0].startswith('text/calendar') and all(x in ics[1] for x in ('DTSTART:20270203T100000', 'RRULE:FREQ=MONTHLY', 'TRIGGER:-P3D', 'SUMMARY:Netflix: 12\\,99 €')), ics[0])
    c.esperar("document.querySelector('.cuadro h2')?.textContent === '¿Has añadido el aviso?'", 'la confirmación')
    c.captura('37-confirmar-aviso')
    c.tocar('.cuadro button:last-child')
    c.esperar("document.querySelector('.pendiente')", 'la marca')
    prueba('Sin confirmar, queda marcado en la lista', 'Confirma' in c.js("document.querySelector('.pendiente').textContent"))
    abrir_ficha(c, 'Netflix')
    c.tocar('#evento-hecho')
    c.esperar("document.getElementById('evento-hecho').hidden", 'la confirmación')
    en_lista(c)
    prueba('Al confirmar, se quita la marca', not c.js("document.querySelector('.pendiente')"))
    c.esperar("!document.getElementById('suscripciones').hidden", 'la lista')
    prueba('Vuelve a la lista al añadir', c.js("document.querySelectorAll('#lista-suscripciones .mov').length") == 1)
    crear_sub(c, 'amazon-prime', '49,90', '2027-06-10', periodo='1 anio')
    crear_sub(c, 'spotify', '11,99', '2027-01-20')
    crear_sub(c, 'chatgpt', '23', '2027-01-28')
    nombres = "[...document.querySelectorAll('#lista-suscripciones .que')].map((e) => e.firstChild.textContent)"
    prueba('Ordenadas por coste', c.js(nombres) == ['ChatGPT', 'Netflix', 'Spotify', 'Amazon Prime'], c.js(nombres))
    prueba('Coste al mes y al año', [c.js("document.getElementById('coste-mes').textContent"), c.js("document.getElementById('coste-anio').textContent")] == ['52,14\u00a0€', '625,66\u00a0€ al año'], c.js("document.getElementById('coste-mes').textContent"))
    c.tocar('#suscripciones [data-ir=catalogo]')
    c.captura('41-catalogo-con-anadidas')
    prueba('El catálogo marca las que ya tienes', c.js("document.querySelectorAll('.servicio small').length") == 4)
    c.tocar('#otro-servicio')
    c.escribir('30')
    rellenar(c, 'nombre-rec', 'Gimnasio')
    rellenar(c, 'fecha-rec', '2027-02-28', 'change')
    prueba('A fin de mes corto, ofrece el último día', not c.js("document.getElementById('campo-ultimo').hidden"))
    c.js("document.getElementById('ultimo-rec').click()")
    rellenar(c, 'periodo-rec', 'otro', 'change')
    rellenar(c, 'cada-rec', '4')
    rellenar(c, 'unidad-rec', 'mes', 'change')
    c.captura('27-otro-servicio')
    medir(c, 'Otro servicio', '#hoja-rec')
    c.tocar('#guardar-rec')
    c.esperar(REC_CERRADA, 'el guardado')
    g = [x for x in c.js(REC) if x['nombre'] == 'Gimnasio'][0]
    prueba('Intervalo propio y último día del mes', [g['cada'], g['unidad'], g['dia'], g['inicio']] == [4, 'mes', 31, '2027-02-28'])
    time.sleep(.3)
    c.tocar('#nuevo-recurrente')
    c.escribir('1.850')
    rellenar(c, 'nombre-rec', 'Nómina')
    rellenar(c, 'categoria-rec', 'nomina', 'change')
    rellenar(c, 'fecha-rec', '2026-12-30', 'change')
    prueba('Avisa de los cobros pasados que apuntará', '1 cobro desde' in c.js("document.getElementById('pasados-rec').textContent"), c.js("document.getElementById('pasados-rec').textContent"))
    prueba('El aviso de Calendario es solo para suscripciones', c.js("document.getElementById('campo-aviso').hidden"))
    c.tocar('#guardar-rec')
    c.esperar("document.querySelectorAll('#lista-otros .mov').length === 1", 'la nómina')
    m = c.js(LEER)
    prueba('Ingreso recurrente: apunta el cobro pasado', [[x['tipo'], x['importe'], x['fecha'], x['nota']] for x in m] == [['ingreso', 185000, '2026-12-30', 'Nómina']])
    time.sleep(3)
    c.captura('28-suscripciones')
    c.js('scrollTo(0, 9999)')
    c.captura('29-suscripciones-final')
    medir(c, 'Suscripciones', '.pantalla:not([hidden]), nav')

    decir('--- Cambiar, pausar y dar de baja')
    abrir = lambda n: abrir_ficha(c, n)
    abrir('Netflix')
    prueba('La ficha muestra importe, periodicidad y próximo pago', [c.js(f"document.getElementById('{i}').textContent").replace('\u00a0', ' ') for i in ('importe-ficha', 'periodo-ficha', 'proximo-ficha')] == ['−12,99 €', 'Mensual', 'Próximo pago: miércoles, 3 de febrero'])
    c.captura('61-ficha')
    medir(c, 'Ficha', '.pantalla:not([hidden])')
    c.tocar('#editar-ficha')
    prueba('Al editar muestra sus datos', c.js("['importe-rec', 'fecha-rec', 'periodo-rec', 'aviso-rec'].map((i) => document.getElementById(i).value)") == ['12,99', '2027-02-03', '1 mes', '3'])
    c.captura('30-editar-suscripcion')
    c.js("document.querySelector('#hoja-rec .cuerpo').scrollTop = 9999")
    c.captura('31-editar-suscripcion-final')
    medir(c, 'Editar suscripción', '#hoja-rec')
    rellenar(c, 'importe-rec', '13,99')
    c.tocar('#guardar-rec')
    c.esperar("document.querySelector('.cuadro h2')?.textContent === 'Corrige el aviso'", 'el recordatorio')
    prueba('Al cambiar, recuerda corregir el evento', True)
    c.tocar('.cuadro button:last-child')
    prueba('Al guardar, la ficha ya tiene el importe nuevo', '13,99' in c.js("document.getElementById('importe-ficha').textContent"))
    en_lista(c)
    c.esperar("document.querySelector('.pendiente')", 'la marca')
    prueba('Si lo dejas para luego, queda marcado en la lista', 'Corrige' in c.js("document.querySelector('.pendiente').textContent"))
    c.captura('32-aviso-pendiente')
    abrir('Netflix')
    c.tocar('#activa-ficha')
    c.esperar("document.querySelector('.cuadro h2')?.textContent === 'Borra el aviso'", 'el recordatorio')
    prueba('Al pausar, recuerda borrar el evento', True)
    c.tocar('.cuadro .principal')
    time.sleep(.3)
    en_lista(c)
    n = [x for x in c.js(REC) if x['nombre'] == 'Netflix'][0]
    prueba('Pausada y sin evento pendiente', n['estado'] == 'pausada' and n['evento'] is None and c.js("document.querySelectorAll('#lista-pausadas .mov').length") == 1)
    abrir('Netflix')
    c.tocar('#activa-ficha')
    c.esperar("document.querySelector('.cuadro h2')?.textContent === 'Añadir el aviso'", 'la oferta')
    prueba('Al reactivar, ofrece volver a poner el aviso', True)
    c.tocar('.cuadro button:last-child')
    en_lista(c)
    c.esperar("document.querySelector('.pendiente')", 'la marca')
    prueba('Si lo dejas para luego, pide añadirlo en la lista', 'Añade' in c.js("document.querySelector('.pendiente').textContent"))
    c.js("import('./js/datos.js').then(async (m) => { const d = await m.cargar(); const r = d.recurrentes.find((x) => x.nombre === 'Netflix'); const { firmaEvento } = await import('./js/recurrencia.js'); await m.guardarRecurrente({ ...r, evento: firmaEvento(r) }); document.dispatchEvent(new Event('releer')); })")
    c.esperar("!document.querySelector('.pendiente')", 'la recarga')
    abrir_edicion(c, 'Netflix')
    rellenar(c, 'fecha-rec', '2027-04-03', 'change')
    c.tocar('#guardar-rec')
    c.esperar("document.querySelector('.cuadro h2')?.textContent === 'Corrige el aviso'", 'el recordatorio')
    prueba('Mover el cobro a otro mes de la misma serie pide corregir', True)
    c.tocar('.cuadro button:last-child')
    time.sleep(.3)
    abrir('Spotify')
    c.tocar('#baja-rec')
    c.esperar("document.querySelector('.cuadro')", 'la pregunta')
    c.tocar('.cuadro .principal')
    c.esperar("document.getElementById('cuando-ficha').textContent === 'De baja'", 'la baja')
    en_lista(c)
    c.esperar("document.querySelectorAll('#lista-bajas .mov').length === 1", 'la baja')
    c.js('scrollTo(0, 9999)')
    c.captura('42-de-baja')
    prueba('De baja no cuenta en el coste', c.js("document.getElementById('coste-mes').textContent") == '48,65\u00a0€', c.js("document.getElementById('coste-mes').textContent"))
    abrir('Spotify')
    c.tocar('#borrar-rec')
    c.esperar("document.querySelector('.cuadro')", 'la pregunta')
    c.tocar('.cuadro .principal')
    c.esperar("!document.getElementById('suscripciones').hidden && document.querySelector('#bloque-bajas').hidden", 'el borrado y la vuelta a la lista')
    prueba('Borrar una suscripción conserva los movimientos', len(c.js(LEER)) == 1)

    c.js("window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('x', 'QuotaExceededError'); }")
    antes = c.js(REC)
    abrir('ChatGPT')
    c.tocar('#activa-ficha')
    c.esperar("document.getElementById('aviso-error')?.textContent.includes('espacio')", 'el aviso')
    prueba('Si no se puede pausar, avisa y el interruptor vuelve', c.js(REC) == antes and c.js("document.getElementById('activa-ficha').checked"))
    c.tocar('#editar-ficha')
    rellenar(c, 'importe-rec', '99')
    c.tocar('#guardar-rec')
    c.esperar("document.getElementById('error-rec').textContent.includes('espacio')", 'el aviso')
    c.js('IDBObjectStore.prototype.put = window.put')
    prueba('Si no se puede guardar, avisa y no cambia nada', c.js(REC) == antes and c.js("document.getElementById('hoja-rec').open"))
    c.tocar('#cancelar-rec')


def parte_estrecho(c, base, srv):
    decir('--- iPhone de 375 px')
    fijar_fecha(c, '2027-01-15T18:00:00')
    c.app(base)
    c.js(f'{PONER_REC}({json.dumps(DEMO)})')
    c.app(base)
    c.cdp('Emulation.setDeviceMetricsOverride', width=375, height=667, deviceScaleFactor=2, mobile=True)
    for p in ('inicio', 'analisis', 'calendario', 'suscripciones'):
        c.js(f"document.querySelector('nav [data-ir={p}]').click()")
        medir(c, f'{p} a 375 px', '.pantalla:not([hidden]), nav')
        sobra = c.js("[...document.querySelectorAll('nav span')].filter((e) => e.getBoundingClientRect().width > e.parentElement.getBoundingClientRect().width).map((e) => e.textContent)")
        prueba(f'Las etiquetas de la barra caben: {p}', not sobra, sobra or '')
    c.js("document.querySelector('nav [data-ir=suscripciones]').click()")
    c.captura('38-suscripciones-375')
    c.js(CAMBIAR_DIA % '2027-05-31T10:00:00')
    c.js("import('./js/estado.js').then((m) => m.recargar())")
    c.js("document.querySelector('nav [data-ir=calendario]').click()")
    c.js("document.getElementById('ir-hoy').click()")
    c.captura('39-calendario-6-semanas')


ANALISIS = [('2026-02-28', 'gasto', 'casa', 1), ('2026-03-01', 'gasto', 'casa', 50000), ('2026-10-15', 'ingreso', 'nomina', 180000), ('2026-10-16', 'gasto', 'comida', 30000),
            ('2026-11-01', 'gasto', 'comida', 25000), ('2026-12-31', 'gasto', 'ocio', 9000), ('2026-12-01', 'ingreso', 'nomina', 180000), ('2027-01-02', 'gasto', 'comida', 21000),
            ('2027-01-05', 'gasto', 'ocio', 4000), ('2027-01-10', 'ingreso', 'nomina', 184250), ('2027-01-12', 'gasto', 'casa', 72000), ('2027-01-20', 'gasto', 'ocio', 99999)]


def parte_analisis(c, base, srv):
    decir('--- Análisis')
    fijar_fecha(c, '2027-01-15T18:00:00')
    c.app(base)
    c.tocar('nav [data-ir=analisis]')
    c.captura('43-analisis-vacio')
    movs = [{'id': f'a{n}', 'fecha': f, 'tipo': t, 'categoria': k, 'importe': i, 'cuenta': 'personal', 'nota': '', 'creado': 1} for n, (f, t, k, i) in enumerate(ANALISIS)]
    movs.append({**movs[0], 'id': 's1', 'fecha': '2027-01-03', 'categoria': 'ocio', 'importe': 1299, 'nota': 'Netflix', 'recurrente': 'x', 'servicio': 'netflix', 'color': None})
    movs.append({**movs[0], 'id': 's2', 'fecha': '2027-01-04', 'categoria': 'casa', 'importe': 5000, 'nota': 'Seguro', 'recurrente': 'y', 'servicio': None, 'color': None})
    c.js(f"import('./js/datos.js').then(async (m) => {{ for (const x of {json.dumps(movs)}) await m.guardarMovimiento(x); }})")
    a = lambda n: c.js(f"Promise.all([import('./js/analisis.js'), import('./js/datos.js')]).then(async ([m, d]) => m.analizar((await d.cargar()).movimientos, '2027-01-15', {n}))")
    r = a(1)
    prueba('Este mes: sin lo futuro ni otros meses', [r['gasto'], r['ingreso'], r['suscripciones']] == [103299, 184250, 1299], r)
    prueba('Categorías de mayor a menor', [[x['id'], x['importe']] for x in r['categorias']] == [['casa', 77000], ['comida', 21000], ['ocio', 5299]])
    prueba('3 meses', [a(3)['gasto'], a(3)['ingreso'], [m['mes'] for m in a(3)['meses']]] == [137299, 364250, ['2026-11', '2026-12', '2027-01']])
    prueba('6 meses', a(6)['gasto'] == 167299)
    r = a(12)
    prueba('12 meses: desde febrero, con el cambio de año', r['gasto'] == 217300 and r['meses'][0] == {'mes': '2026-02', 'gasto': 1, 'ingreso': 0}, r['meses'][0])
    prueba('La suma por meses y por categorías es el total', sum(m['gasto'] for m in r['meses']) == r['gasto'] == sum(x['importe'] for x in r['categorias']))
    prueba('Porcentajes', c.js("import('./js/analisis.js').then((m) => [m.porcentaje(0, 5), m.porcentaje(1, 1000), m.porcentaje(999, 1000), m.porcentaje(5, 5), m.porcentaje(1, 0)])") == ['0 %', '<1 %', '99 %', '100 %', '0 %'])
    c.app(base)
    c.tocar('nav [data-ir=analisis]')
    prueba('Peso de las suscripciones', c.js("document.getElementById('peso').textContent") == '1 %' and '12,99' in c.js("document.getElementById('nota-peso').textContent"))
    c.captura('44-analisis-mes')
    medir(c, 'Análisis', '.pantalla:not([hidden])')
    for n, v in ((3, '45-analisis-3'), (12, '46-analisis-12')):
        c.js(f"document.querySelector('[name=periodo][value=\"{n}\"]').click()")
        prueba(f'{n} meses: una fila por mes', c.js("document.querySelectorAll('#tabla-meses tr').length") == n)
        c.js("document.getElementById('cifras').open = true")
        c.captura(v)
        medir(c, f'Análisis de {n} meses', '.pantalla:not([hidden])')
    fin = lambda d, n: c.js(f"import('./js/analisis.js').then((m) => m.finAnterior('{d}', {n}))")
    prueba('Compara con el mismo tramo anterior', [fin('2027-01-15', 1), fin('2027-03-31', 1), fin('2027-02-28', 1), fin('2027-03-30', 1), fin('2027-01-15', 12)] == ['2026-12-15', '2027-02-28', '2027-01-31', '2027-02-28', '2026-01-15'])
    c.js("document.querySelector('[name=periodo][value=\"1\"]').click()")
    prueba('Sin gasto en el tramo anterior no inventa un porcentaje', c.js("document.getElementById('cambio-gasto').textContent") == '')
    c.js("document.querySelector('[name=periodo][value=\"6\"]').click()")
    prueba('Cambio frente a los 6 meses anteriores', c.js("document.getElementById('cambio-gasto').textContent") == 'Más:235 %', c.js("document.getElementById('cambio-gasto').textContent"))
    c.js("document.querySelector('[name=categoria-analisis][value=comida]').click()")
    prueba('Filtra por categoría', c.js("document.getElementById('gasto-analisis').textContent") == '760,00\u00a0€' and c.js("document.getElementById('bloque-balance').hidden"), c.js("document.getElementById('gasto-analisis').textContent"))
    c.captura('62-analisis-categoria')
    c.js("document.querySelector('[name=categoria-analisis][value=\"\"]').click()")
    c.js("Promise.all([import('./js/datos.js'), import('./js/estado.js')]).then(async ([d, e]) => { await d.guardarMovimiento({ id: 'caro', tipo: 'gasto', cuenta: 'personal', categoria: 'casa', importe: 123456789, fecha: '2027-01-14', nota: '', creado: 1 }); await e.recargar(); })")
    c.cdp('Emulation.setDeviceMetricsOverride', width=375, height=667, deviceScaleFactor=2, mobile=True)
    c.captura('53-analisis-importe-grande')
    prueba('La tabla cabe con importes de un millón', c.js("(() => { const t = document.querySelector('.meses'); return t.offsetWidth <= t.parentElement.offsetWidth; })()"))
    medir(c, 'Análisis a 375 px', '.pantalla:not([hidden])')
    c.cdp('Emulation.setDeviceMetricsOverride', width=393, height=852, deviceScaleFactor=2, mobile=True)


def parte_cobros(c, base, srv):
    decir('--- Cobros que llegan solos')
    ver = lambda: sorted([x['fecha'], x['nota'], x['importe']] for x in c.js(LEER))
    f = fijar_fecha(c, '2027-01-15T18:00:00')
    c.app(base)
    c.js(f"{PONER_REC}({json.dumps([rec('a', 'Mensual', 1000, '2027-01-31', generadoHasta='2027-01-15'), rec('b', 'Semanal', 300, '2027-01-18', unidad='semana', generadoHasta='2027-01-15'), rec('p', 'Pausada', 500, '2027-01-20', estado='pausada', generadoHasta='2027-01-15'), rec('t', 'Termina', 700, '2027-01-20', fin='2027-02-20', generadoHasta='2027-01-15')])})")
    c.app(base)
    prueba('Antes de la fecha no apunta nada', ver() == [])
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)
    f = fijar_fecha(c, '2027-03-31T09:00:00')
    c.app(base)
    c.esperar("document.getElementById('hecho').textContent.includes('cobros')", 'el mensaje')
    espera = sorted([['2027-01-31', 'Mensual', 1000], ['2027-02-28', 'Mensual', 1000], ['2027-03-31', 'Mensual', 1000], ['2027-01-20', 'Termina', 700], ['2027-02-20', 'Termina', 700]]
                    + [[d, 'Semanal', 300] for d in ('2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22', '2027-03-01', '2027-03-08', '2027-03-15', '2027-03-22', '2027-03-29')])
    prueba('Tras 10 semanas sin abrir, apunta todos una vez', ver() == espera, len(ver()))
    c.app(base)
    c.app(base)
    prueba('Abrir más veces no duplica', ver() == espera)
    c.js("import('./js/datos.js').then((m) => m.borrarMovimiento('a:2027-03-31'))")
    c.app(base)
    prueba('Un cobro borrado a mano no vuelve', len(ver()) == len(espera) - 1)
    c.js("import('./js/datos.js').then((m) => Promise.all([m.ponerAlDia('2027-04-05'), m.ponerAlDia('2027-04-05')]))")
    prueba('Dos avisos a la vez no duplican', len([x for x in ver() if x[0] == '2027-04-05']) == 1)
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)

    f = fijar_fecha(c, '2027-04-30T10:00:00')
    c.js("window.x = 1")
    c.app(base)
    c.tocar('nav [data-ir=suscripciones]')
    abrir_ficha(c, 'Pausada')
    c.tocar('#activa-ficha')
    c.esperar("document.getElementById('cuando-ficha').textContent !== 'En pausa'", 'la reactivación')
    prueba('Al reactivar no apunta los de la pausa', not [x for x in ver() if x[1] == 'Pausada'])
    abrir_edicion(c, 'Mensual')
    prueba('Día 31: el próximo es el 31 de mayo', c.js("document.getElementById('fecha-rec').value") == '2027-05-31')
    rellenar(c, 'importe-rec', '12')
    c.tocar('#guardar-rec')
    c.esperar(REC_CERRADA, 'el cambio')
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)
    f = fijar_fecha(c, '2027-07-01T10:00:00')
    c.app(base)
    prueba('El precio nuevo solo vale desde el próximo cobro', [x for x in ver() if x[1] == 'Mensual'] == [['2027-01-31', 'Mensual', 1000], ['2027-02-28', 'Mensual', 1000], ['2027-04-30', 'Mensual', 1000], ['2027-05-31', 'Mensual', 1200], ['2027-06-30', 'Mensual', 1200]], [x for x in ver() if x[1] == 'Mensual'])
    c.js("window.put = IDBObjectStore.prototype.put")
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)
    f = fijar_fecha(c, '2027-08-02T10:00:00')
    g = c.cdp('Page.addScriptToEvaluateOnNewDocument', source="window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('x', 'UnknownError'); }")['identifier']
    antes = ver()
    c.app(base)
    c.esperar("document.getElementById('aviso-cobros')", 'el aviso')
    prueba('Si falla al apuntar, avisa y no deja nada a medias', ver() == antes)
    c.js('IDBObjectStore.prototype.put = window.put')
    c.tocar('#aviso-cobros button')
    c.esperar("!document.getElementById('aviso-cobros')", 'el reintento')
    prueba('Reintentar apunta los que faltan', len(ver()) > len(antes) and ['2027-07-31', 'Mensual', 1200] in ver())
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=g)
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)

    decir('--- Cambio de día con la app abierta')
    f = fijar_fecha(c, '2027-09-14T23:58:00')
    c.app(base)
    c.js(f"{PONER_REC}({json.dumps([rec('h', 'Noche', 900, '2027-09-15', generadoHasta='2027-09-14'), rec('k', 'Hoja', 800, '2027-09-15', generadoHasta='2027-09-14')])})")
    c.app(base)
    c.tocar('nav [data-ir=suscripciones]')
    abrir = lambda n: abrir_ficha(c, n)
    abrir('Hoja')
    c.js(CAMBIAR_DIA % '2027-09-15T00:02:00')
    c.tocar('#activa-ficha')
    c.esperar("document.getElementById('cuando-ficha').textContent === 'En pausa'", 'la pausa')
    en_lista(c)
    c.esperar("document.querySelectorAll('#lista-pausadas .mov').length === 1", 'la lista')
    prueba('Pausar tras medianoche apunta el cobro de hoy', ['2027-09-15', 'Hoja', 800] in ver())
    prueba('Y también el de las demás', ['2027-09-15', 'Noche', 900] in ver())
    abrir_edicion(c, 'Noche')
    c.js(CAMBIAR_DIA % '2027-10-30T10:00:00')
    c.js("document.dispatchEvent(new Event('visibilitychange'))")
    time.sleep(.5)
    prueba('Al volver otro día, apunta aunque la hoja siga abierta', ['2027-10-15', 'Noche', 900] in ver())
    rellenar(c, 'periodo-rec', '1 semana', 'change')
    c.tocar('#guardar-rec')
    prueba('No guarda una fecha que ya ha pasado', 'ya ha llegado' in c.js("document.getElementById('error-rec').textContent") and len([x for x in ver() if x[1] == 'Noche']) == 2)
    c.tocar('#cancelar-rec')
    c.js("Promise.all([1, 2, 3].map(() => import('./js/estado.js').then((m) => m.recargar())))")
    prueba('Tres recargas a la vez no duplican', len([x for x in ver() if x[1] == 'Noche']) == 2)
    c.js(CAMBIAR_DIA % '2027-10-01T10:00:00')
    c.js("import('./js/estado.js').then((m) => m.recargar())")
    c.js(CAMBIAR_DIA % '2027-10-30T10:00:00')
    c.js("import('./js/estado.js').then((m) => m.recargar())")
    prueba('Reloj atrás y adelante: sin duplicados', len([x for x in ver() if x[1] == 'Noche']) == 2)
    visto = c.js("""(async () => { const e = await import('./js/estado.js'), d = await import('./js/datos.js');
        const p = e.recargar(); const m = { id: 'carrera', tipo: 'gasto', cuenta: 'personal', categoria: 'casa', importe: 5, fecha: '2027-10-30', nota: '', creado: 1 };
        await d.guardarMovimiento(m); e.ponerMovimiento(m); await p; return e.estado.movimientos.some((x) => x.id === 'carrera'); })()""")
    prueba('Guardar durante una recarga no oculta el movimiento', visto)
    c.js(CAMBIAR_DIA % '2027-11-15T10:00:00')
    c.js("import('./js/estado.js').then((m) => m.recargar())")
    previstos_hoy = "import('./js/recurrencia.js').then(async (r) => { const { estado } = await import('./js/estado.js'); return r.previstos(estado.recurrentes, '2027-11-15', '2027-11-15').length; })"
    abrir('Noche')
    c.tocar('#activa-ficha')
    c.esperar("document.getElementById('cuando-ficha').textContent === 'En pausa'", 'la pausa')
    time.sleep(.3)
    abrir_edicion(c, 'Noche')
    prueba('Pausada el día del cobro, propone el siguiente', c.js("document.getElementById('fecha-rec').value") == '2027-12-15')
    rellenar(c, 'fecha-rec', '2027-11-15', 'change')
    rellenar(c, 'importe-rec', '10')
    c.tocar('#guardar-rec')
    c.esperar(REC_CERRADA, 'el cambio')
    time.sleep(.3)
    abrir('Noche')
    c.tocar('#activa-ficha')
    c.esperar("document.getElementById('cuando-ficha').textContent !== 'En pausa'", 'la reactivación')
    time.sleep(.3)
    prueba('Pausar, cambiar y reactivar el día del cobro: uno solo y sin previsto', len([x for x in ver() if x[:2] == ['2027-11-15', 'Noche']]) == 1 and c.js(previstos_hoy) == 0)
    c.js(CAMBIAR_DIA % '2027-11-16T00:00:05')
    abrir_edicion(c, 'Noche')
    c.esperar("document.getElementById('hoja-rec').open", 'la hoja')
    prueba('Tras medianoche, la hoja se abre al primer toque', True)
    c.tocar('#cancelar-rec')
    bien = c.js("""(async () => { const e = await import('./js/estado.js');
        const p = e.recargar(); { const v = document.getElementById('vista'); v.value = 'balance'; v.dispatchEvent(new Event('change')); }; await p; await new Promise((b) => setTimeout(b, 200)); return e.estado.ajustes.get('vista'); })()""")
    prueba('Cambiar la vista durante una recarga se conserva', bien == 'balance', bien)
    c.js("import('./js/datos.js').then((m) => m.borrarCategoria('ocio', 'casa'))")
    prueba('Borrar una categoría cambia también las suscripciones', {x['categoria'] for x in c.js(REC)} == {'casa'})


DEMO = [rec('n', 'Netflix', 1299, '2027-01-20', servicio='netflix', generadoHasta='2027-01-15'), rec('s', 'Spotify', 1199, '2027-01-20', servicio='spotify', generadoHasta='2027-01-15'),
        rec('c', 'ChatGPT', 2300, '2027-01-08', servicio='chatgpt', categoria='otros-gastos'), rec('i', 'iCloud+', 299, '2027-01-27', servicio='icloud', categoria='otros-gastos', generadoHasta='2027-01-15'),
        rec('y', 'YouTube Premium', 1399, '2027-01-03', servicio='youtube-premium'), rec('z', 'Gimnasio', 3000, '2027-01-31', color='#8055D6', categoria='salud', generadoHasta='2027-01-15'),
        rec('q', 'Alquiler', 72000, '2027-02-01', suscripcion=False, categoria='casa', generadoHasta='2027-01-15'), rec('w', 'Nómina', 184250, '2027-01-29', suscripcion=False, tipo='ingreso', categoria='nomina', generadoHasta='2027-01-15')]


def parte_calendario(c, base, srv):
    decir('--- Calendario y próximos')
    f = fijar_fecha(c, '2027-01-15T18:00:00')
    c.app(base)
    c.js(f'{SEMBRAR}(0, {json.dumps([x for x in MUESTRA if x[3] not in (72000, 184250)])})')
    c.js(f'{PONER_REC}({json.dumps(DEMO)})')
    c.app(base)
    time.sleep(3)
    c.captura('33-inicio-con-suscripciones')
    prueba('Total pendiente del mes', [c.js("document.getElementById('pendiente').textContent"), c.js("document.getElementById('por-cobrar').textContent")] == ['119,37\u00a0€', '1.842,50\u00a0€'], c.js("document.getElementById('pendiente').textContent"))
    prueba('Próximos con fecha y días que faltan', all(x in c.js("document.querySelector('#proximos .mov').textContent") for x in ('En 5 días', 'Mensual')))
    c.js("document.getElementById('bloque-proximos').scrollIntoView()")
    c.captura('34-proximos')
    c.tocar('#proximos .mov')
    prueba('Tocar un próximo abre su ficha', not c.js("document.getElementById('ficha').hidden") and c.js("document.getElementById('nombre-ficha').textContent") == 'Netflix')
    c.tocar('#ficha .volver')
    c.esperar("!document.getElementById('inicio').hidden", 'Inicio')
    rellenar(c, 'vista', 'pagar', 'change')
    prueba('Inicio puede mostrar lo que queda por pagar', c.js(TOTAL) == '119,37\u00a0€')
    rellenar(c, 'vista', 'gastos', 'change')
    c.js("import('./js/suscripciones.js'); document.querySelector('nav [data-ir=suscripciones]').click()")
    abrir_ficha(c, 'ChatGPT')
    prueba('La ficha enseña los pagos hechos', c.js("document.querySelectorAll('#pagos .mov').length") == 1 and '1 pago, 23,00' in c.js("document.getElementById('suma-pagos').textContent"))
    dia = lambda f: c.js(f"document.querySelector('[data-dia=\"{f}\"]').click()")
    titulo = lambda m: c.js(f"document.querySelector('[data-mes=\"{m}\"] h2').textContent").replace('\u00a0', ' ')
    c.tocar('nav [data-ir=calendario]')
    c.esperar("!document.getElementById('calendario').hidden", 'el calendario')
    prueba('Enero de 2027 empieza en viernes', c.js("document.querySelector('[data-dia=\"2027-01-01\"]').style.gridColumnStart") == '5' and c.js("document.querySelectorAll('[data-mes=\"2027-01\"] button').length") == 31)
    arriba = "(() => { const t = document.querySelector('[data-mes=\"2027-01\"]').getBoundingClientRect().top; return t >= 60 && t < 120; })()"
    prueba('Se abre en el mes de hoy', c.js(arriba))
    c.captura('35-calendario')
    medir(c, 'Calendario', '.pantalla:not([hidden])')
    dia('2027-01-20')
    prueba('Un día muestra sus cobros', c.js("document.querySelectorAll('#lista-dia .mov').length") == 2)
    c.captura('63-dia')
    medir(c, 'Hoja de un día', '#hoja-dia')
    c.tocar('#cerrar-dia')
    dia('2027-01-08')
    c.js("[...document.querySelectorAll('#lista-dia .mov')].find((b) => b.textContent.includes('ChatGPT')).click()")
    prueba('Desde el día se edita el movimiento', c.js("document.getElementById('hoja').open && !document.getElementById('hoja-dia').open"))
    c.tocar('#borrar')
    c.esperar(CERRADA, 'el borrado')
    dia('2027-01-08')
    prueba('Y se borra', not c.js("document.getElementById('lista-dia').textContent.includes('ChatGPT')"))
    c.tocar('#cerrar-dia')
    dia('2027-01-10')
    c.tocar('#anadir-dia')
    prueba('Añadir en un día pone su fecha', c.js("document.getElementById('fecha').value") == '2027-01-10')
    c.tocar('#cancelar')
    prueba('Un mes futuro muestra lo previsto', titulo('2027-02') == 'Febrero 2027Previsto 814,96 €+1.842,50 €', titulo('2027-02'))
    c.js('scrollTo(0, 1e6)')
    c.captura('36-calendario-futuro')
    prueba('Llega hasta 12 meses y se para', c.js("document.querySelector('.mes-calendario:last-child').dataset.mes") == '2028-01')
    alto = c.js("[...document.querySelectorAll('.mes-calendario')].filter((s) => Math.abs(s.getBoundingClientRect().height - parseFloat(s.style.containIntrinsicHeight)) > 1).map((s) => s.dataset.mes)")
    prueba('Cada mes ocupa el alto reservado', not alto, alto or '')
    c.tocar('#ir-hoy')
    prueba('Ir a hoy', c.js(arriba))
    dia('2027-02-20')
    c.tocar('#lista-dia .mov')
    c.esperar("!document.getElementById('ficha').hidden", 'la ficha')
    c.tocar('#ficha .volver')
    c.esperar("!document.getElementById('calendario').hidden", 'el calendario')
    prueba('Al volver de una ficha, el calendario sigue donde estaba', c.js(arriba))
    c.js("""import('./js/datos.js').then(async (m) => { await m.guardarMovimiento({ id: 'viejo', tipo: 'gasto', cuenta: 'personal', categoria: 'casa', importe: 100, fecha: '2025-06-10', nota: '', creado: 1 }); document.dispatchEvent(new Event('releer')); })""")
    c.esperar("!document.getElementById('meses-antes').hidden", 'los meses anteriores')
    prueba('Empieza un año atrás', c.js("document.querySelector('.mes-calendario').dataset.mes") == '2026-01')
    c.js("document.getElementById('meses-antes').click()")
    prueba('Y se pueden ver los anteriores', c.js("document.querySelector('.mes-calendario').dataset.mes") == '2025-06' and c.js("document.getElementById('meses-antes').hidden"))
    c.cdp('Page.removeScriptToEvaluateOnNewDocument', identifier=f)

    decir('--- Copias con suscripciones')
    t = c.js("Promise.all([import('./js/copia.js'), import('./js/datos.js')]).then(async ([a, d]) => JSON.stringify(a.hacerCopia(await d.cargar(), '2027-01-15')))")
    igual = c.js(f"import('./js/copia.js').then((m) => m.leerCopia({json.dumps(t)}).recurrentes)")
    prueba('La copia incluye las suscripciones', igual == c.js(REC) and len(igual) == 8)
    vieja = json.loads(t)
    vieja['formato'] = 1
    del vieja['recurrentes']
    prueba('Lee copias de la versión anterior', c.js(f"import('./js/copia.js').then((m) => m.leerCopia({json.dumps(json.dumps(vieja))}).recurrentes.length)") == 0)
    mala = json.loads(t)
    mala['recurrentes'][0]['cada'] = 0
    mala2 = json.loads(t)
    mala2['recurrentes'][0]['generadoHasta'] = '9999-12-30'
    mala3 = json.loads(t)
    mala3['recurrentes'] = [dict(mala3['recurrentes'][0], id=f'm{i}', unidad='semana', inicio='1970-01-01', dia=1, generadoHasta=None) for i in range(3)]
    for que, m in (('fechas del año 9999', mala2), ('miles de cobros atrasados', mala3)):
        prueba(f'Rechaza una copia con {que}', c.js(f"import('./js/copia.js').then((m) => m.leerCopia({json.dumps(json.dumps(m))})).then(() => '', (e) => e.message)") != '')
    prueba('Rechaza una suscripción imposible', 'periodicidad' in c.js(f"import('./js/copia.js').then((m) => m.leerCopia({json.dumps(json.dumps(mala))})).then(() => '', (e) => e.message)"))


METAS = """(async () => { const d = await new Promise((b) => { const p = indexedDB.open('gastos'); p.onsuccess = () => b(p.result); });
  const r = await new Promise((b) => { const q = d.transaction('metas').objectStore('metas').getAll(); q.onsuccess = () => b(q.result); }); d.close(); return r; })()"""


def parte_metas(c, base, srv):
    decir('--- Metas de ahorro')
    fijar_fecha(c, '2027-01-15T18:00:00')
    c.app(base)
    texto = lambda i: c.js(f"document.getElementById('{i}').textContent").replace('\u00a0', ' ')
    cerrada = lambda s: c.esperar(f"!document.getElementById('hoja-{s}').open", 'el cierre de la hoja')
    aportes = lambda: [a['importe'] for a in c.js(METAS)[0]['aportes']]

    def nueva(importe, nombre, fecha):
        c.tocar('#nueva-meta')
        c.escribir(importe)
        rellenar(c, 'campo-nombre-meta', nombre)
        rellenar(c, 'fecha-meta', fecha, 'change')
        c.tocar('#guardar-meta')

    def apuntar(boton, importe, fecha=None):
        c.tocar(boton)
        c.escribir(importe)
        if fecha:
            rellenar(c, 'fecha-aporte', fecha, 'change')
        c.tocar('#guardar-aporte')
    c.tocar('#inicio [data-ir=metas]')
    c.captura('54-metas-vacio')
    c.tocar('#nueva-meta')
    prueba('La fecha propuesta es dentro de un año', c.js("document.getElementById('fecha-meta').value") == '2028-01-15')
    c.tocar('#guardar-meta')
    prueba('Pide el importe', 'cuánto' in texto('error-meta'))
    c.escribir('1.200')
    c.tocar('#guardar-meta')
    prueba('Pide el nombre', texto('error-meta') == 'Escribe un nombre.')
    rellenar(c, 'campo-nombre-meta', '  Viaje   a Japón ')
    rellenar(c, 'fecha-meta', '2027-01-15', 'change')
    c.tocar('#guardar-meta')
    prueba('Pide una fecha futura', texto('error-meta') == 'Elige una fecha futura.')
    rellenar(c, 'fecha-meta', '2027-06-30', 'change')
    c.captura('55-nueva-meta')
    medir(c, 'Nueva meta', '#hoja-meta')
    c.js("window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('x', 'QuotaExceededError'); }")
    c.tocar('#guardar-meta')
    c.esperar("document.getElementById('error-meta').textContent", 'el aviso')
    prueba('Avisa si no se puede guardar y no cierra', 'espacio' in texto('error-meta') and c.js("document.getElementById('hoja-meta').open") and c.js(METAS) == [])
    c.js('IDBObjectStore.prototype.put = window.put')
    c.js("document.getElementById('guardar-meta').click(); document.getElementById('guardar-meta').click()")
    cerrada('meta')
    m = c.js(METAS)
    prueba('Guarda importe en céntimos, nombre y fecha, una sola vez', [[x['nombre'], x['importe'], x['fecha'], x['aportes']] for x in m] == [['Viaje a Japón', 120000, '2027-06-30', []]], m)
    prueba('Ahorro al mes necesario', 'Faltan 1.200,00 €: 200,00 € al mes hasta el 30 jun' in texto('lista-metas'), texto('lista-metas'))
    c.tocar('#hecho button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'deshacer')
    prueba('Deshacer quita la meta nueva', c.js(METAS) == [] and not c.js("document.getElementById('sin-metas').hidden"))

    nueva('1.200', 'Viaje a Japón', '2027-06-30')
    cerrada('meta')
    c.tocar('.meta')
    prueba('Sin ahorro no se puede retirar', c.js("document.getElementById('retirar-meta').hidden"))
    apuntar('#anadir-meta', '300', '2027-01-16')
    prueba('No admite ahorro con fecha futura', 'hoy' in texto('error-aporte') and aportes() == [])
    rellenar(c, 'fecha-aporte', '2027-01-10', 'change')
    c.tocar('#guardar-aporte')
    cerrada('aporte')
    apuntar('#anadir-meta', '150,50')
    cerrada('aporte')
    prueba('Suma lo añadido', [texto('ahorrado-meta'), texto('objetivo-meta')] == ['450,50 €', '38 % de 1.200,00 €'], texto('objetivo-meta'))
    apuntar('#retirar-meta', '450,51')
    prueba('No deja retirar más de lo ahorrado', 'más de lo que hay' in texto('error-aporte') and aportes() == [30000, 15050])
    c.tocar('#cancelar-aporte')
    apuntar('#retirar-meta', '200')
    cerrada('aporte')
    prueba('Resta lo retirado', texto('ahorrado-meta') == '250,50 €' and aportes() == [30000, 15050, -20000])
    c.tocar('#hecho button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'deshacer')
    prueba('Deshacer repone lo retirado', texto('ahorrado-meta') == '450,50 €' and aportes() == [30000, 15050])
    apuntar('#retirar-meta', '200')
    cerrada('aporte')
    c.captura('56-detalle-meta')
    medir(c, 'Detalle de meta', '.pantalla:not([hidden])')
    c.tocar('#lista-aportes li:last-child .mov')
    c.captura('57-editar-aporte')
    medir(c, 'Editar dinero añadido', '#hoja-aporte')
    c.tocar('#borrar-aporte')
    prueba('No deja borrar si el ahorro quedaría en negativo', 'No se puede borrar' in texto('error-aporte') and len(aportes()) == 3)
    rellenar(c, 'importe-aporte', '400')
    c.tocar('#guardar-aporte')
    cerrada('aporte')
    prueba('Editar cambia el importe sin duplicar', sorted(aportes()) == [-20000, 15050, 40000] and texto('ahorrado-meta') == '350,50 €')
    c.tocar('#lista-aportes li:last-child .mov')
    c.tocar('#cancelar-aporte')
    c.js("[...document.querySelectorAll('#lista-aportes .mov')].find((b) => b.textContent.startsWith('Retirado')).click()")
    c.tocar('#borrar-aporte')
    cerrada('aporte')
    prueba('Borrar una retirada la devuelve', texto('ahorrado-meta') == '550,50 €')
    prueba('El ahorro no cuenta como movimiento', c.js(LEER) == [])

    c.tocar('#meta .volver')
    c.esperar("!document.getElementById('metas').hidden", 'la lista')
    for imp, nom, f in (('600', 'Portátil', '2027-02-10'), ('90', 'Regalo de cumpleaños con un nombre larguísimo', '2027-03-01'), ('1000000', 'Entrada del piso', '2035-01-01')):
        nueva(imp, nom, f)
        cerrada('meta')
    c.js("[...document.querySelectorAll('.meta')].find((b) => b.textContent.includes('Regalo')).click()")
    apuntar('#anadir-meta', '90')
    cerrada('aporte')
    prueba('Meta conseguida', texto('plan-meta') == 'Conseguida' and '100 %' in texto('objetivo-meta'))
    c.tocar('#meta .volver')
    c.esperar("!document.getElementById('metas').hidden", 'la lista')
    prueba('Orden: por fecha y las conseguidas al final', c.js("[...document.querySelectorAll('.meta strong')].map((e) => e.textContent.slice(0, 6))") == ['Portát', 'Viaje ', 'Entrad', 'Regalo'])
    prueba('Total de todas las metas', texto('total-metas') == '640,50 €')
    time.sleep(2)
    c.js("document.getElementById('hecho').replaceChildren(); scrollTo(0, 0)")
    c.captura('58-metas')
    medir(c, 'Metas', '.pantalla:not([hidden])')
    c.cdp('Emulation.setDeviceMetricsOverride', width=375, height=667, deviceScaleFactor=2, mobile=True)
    medir(c, 'Metas a 375 px', '.pantalla:not([hidden])')
    c.cdp('Emulation.setDeviceMetricsOverride', width=393, height=852, deviceScaleFactor=2, mobile=True)

    antes = c.js(METAS)
    c.tocar('.meta')
    c.tocar('#editar-meta')
    c.captura('59-editar-meta')
    c.tocar('#borrar-meta')
    c.esperar("!document.getElementById('metas').hidden", 'la vuelta a la lista')
    prueba('Borrar una meta vuelve a la lista', len(c.js(METAS)) == 3)
    c.tocar('#hecho button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'deshacer')
    orden = lambda l: sorted(l, key=lambda x: x['id'])
    prueba('Deshacer repone la meta entera', orden(c.js(METAS)) == orden(antes))
    c.app(base)
    c.tocar('#inicio [data-ir=metas]')
    prueba('Siguen al reabrir', c.js("document.querySelectorAll('.meta').length") == 4)

    decir('--- Copias con metas')
    leer = lambda d: c.js(f"import('./js/copia.js').then((m) => m.leerCopia({json.dumps(json.dumps(d))}).metas).catch((e) => e.message)")
    d = c.js("Promise.all([import('./js/datos.js'), import('./js/copia.js')]).then(async ([d, m]) => m.hacerCopia(await d.cargar(), '2027-01-15'))")
    prueba('La copia incluye las metas idénticas', d['formato'] == 3 and leer(d) == d['metas'] == c.js(METAS))
    prueba('Lee copias sin metas', leer({k: v for k, v in {**d, 'formato': 2}.items() if k != 'metas'}) == [])
    for que, cambia in (('sin nombre', {'nombre': ' '}), ('con decimales', {'importe': 1.5}), ('con fecha falsa', {'fecha': '2027-02-30'}), ('sin su ahorro', {'aportes': None}),
                        ('en negativo', {'aportes': [{'id': 'a', 'importe': -1, 'fecha': '2027-01-01'}]})):
        prueba(f'Rechaza una meta {que}', 'meta de ahorro no es válida' in str(leer({**d, 'metas': [{**d['metas'][0], **cambia}]})))
    viejo = [{'clave': 'presupuesto', 'valor': {}}, {'clave': 'presupuesto-visto', 'valor': {}}, {'clave': 'vista', 'valor': 'gastos'}]
    prueba('El presupuesto antiguo ni se exporta ni se importa', c.js(f'''import('./js/copia.js').then((m) => {{ const d = {json.dumps({**d, 'ajustes': viejo})};
        return [m.hacerCopia(d, '2027-01-15').ajustes, m.leerCopia(JSON.stringify(d)).ajustes].map((l) => l.map((a) => a.clave)); }})''') == [['vista'], ['vista', 'exportado']])
    c.js("import('./js/datos.js').then((m) => m.borrarTodo())")
    prueba('Borrar todo borra las metas', c.js(METAS) == [])

    decir('--- Metas: casos límite')
    mala = {'id': 'html', 'creado': 1, 'nombre': '<img src=x onerror="window.colado=1">', 'importe': 50000, 'fecha': '2027-01-10', 'aportes': [{'id': f'a{i}', 'creado': i, 'importe': 100, 'fecha': '2026-12-01'} for i in range(300)]}
    c.js(f"import('./js/datos.js').then((m) => m.guardarMeta({json.dumps(mala)}))")
    c.app(base)
    c.tocar('#inicio [data-ir=metas]')
    c.tocar('.meta')
    c.tocar('#anadir-meta')
    prueba('El nombre no se interpreta como HTML', c.js("!window.colado && !document.querySelector('#metas img, #meta img, #hoja-aporte img')") and '<img' in texto('nombre-meta'))
    c.js('history.back()')
    time.sleep(.3)
    prueba('El gesto de volver no cambia la pantalla bajo la hoja', c.js("document.getElementById('hoja-aporte').open && !document.getElementById('meta').hidden"))
    c.js(CAMBIAR_DIA % '2027-01-16T09:00:00')
    c.js("document.dispatchEvent(new Event('visibilitychange'))")
    prueba('La fecha del ahorro pasa al día nuevo', c.js("document.getElementById('fecha-aporte').value") == '2027-01-16')
    rellenar(c, 'fecha-aporte', '2027-01-02', 'change')
    c.js(CAMBIAR_DIA % '2027-01-17T09:00:00')
    c.js("document.dispatchEvent(new Event('visibilitychange'))")
    prueba('La fecha elegida se respeta', c.js("document.getElementById('fecha-aporte').value") == '2027-01-02')
    c.tocar('#cancelar-aporte')
    prueba('Meta vencida: lo dice y no pide ahorro al mes', texto('plan-meta') == 'Faltan 200,00 €. La fecha era el 10 ene', texto('plan-meta'))
    c.tocar('#editar-meta')
    rellenar(c, 'fecha-meta', '2027-01-09', 'change')
    c.tocar('#guardar-meta')
    prueba('Una meta vencida no pasa a otra fecha pasada', texto('error-meta') == 'Elige una fecha futura.')
    rellenar(c, 'fecha-meta', '2027-01-10', 'change')
    rellenar(c, 'campo-nombre-meta', 'Vieja')
    c.tocar('#guardar-meta')
    cerrada('meta')
    prueba('Una meta vencida se edita sin cambiar la fecha', [[m['nombre'], m['fecha'], len(m['aportes'])] for m in c.js(METAS)] == [['Vieja', '2027-01-10', 300]])
    antes = c.js(METAS)
    c.tocar('#editar-meta')
    c.tocar('#borrar-meta')
    c.esperar("!document.getElementById('metas').hidden", 'la lista')
    c.js("window.put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('x', 'UnknownError'); }")
    c.tocar('#hecho button')
    c.esperar("document.getElementById('aviso-deshacer')", 'el aviso')
    c.js("document.getElementById('nueva-meta').click()")
    prueba('Si deshacer falla, avisa y no deja cambiar nada', not c.js("!!document.querySelector('dialog[open]')"))
    c.js('IDBObjectStore.prototype.put = window.put')
    c.tocar('#aviso-deshacer button')
    c.esperar(f"{HECHO} === 'Deshecho'", 'el reintento')
    prueba('Reintentar repone la meta entera', c.js(METAS) == antes)


def parte_copias(c, base, srv):
    decir('--- Exportar e importar')
    c.app(base)
    c.js(f'{SEMBRAR}(500)')
    c.app(base)
    rellenar(c, 'vista', 'balance', 'change')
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
PARTES = {'migracion1': parte_migracion1, 'migracion2': parte_migracion2, 'migracion3': parte_migracion3, 'migracion4': parte_migracion4, 'migracion5': parte_migracion5, 'migracion7': parte_migracion7, 'catalogo': parte_catalogo, 'metas': parte_metas, 'suscripciones': parte_suscripciones, 'cobros': parte_cobros, 'analisis': parte_analisis, 'estrecho': parte_estrecho, 'calendario': parte_calendario, 'cat_incierta': parte_categoria_incierta, 'movimientos': parte_movimientos, 'categorias': parte_categorias, 'copias': parte_copias, 'incierto': parte_incierto, 'bloqueos': parte_bloqueos, 'resistencia': parte_resistencia, 'uso': parte_uso, 'diseno': parte_diseno, 'sinconexion': parte_sinconexion, 'rendimiento': parte_rendimiento}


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
