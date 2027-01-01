// Datos en IndexedDB, solo en este dispositivo.
// Para cambiar la estructura: subir ESQUEMA y añadir un paso en migrar(), sin tocar los anteriores.
import { MAXIMO } from './dinero.js';
import { esFecha } from './fechas.js';
import { comprobarMeta } from './ahorro.js';
import { comprobarRecurrente, desdePendiente, fechasEntre, movimientoDe } from './recurrencia.js';

const NOMBRE = 'gastos';
const ESQUEMA = 3;
const ESPERA = 10_000;

const CATEGORIAS = [
  ['comida', 'Comida', 'gasto', 'cesta'],
  ['restaurantes', 'Restaurantes', 'gasto', 'cubiertos'],
  ['transporte', 'Transporte', 'gasto', 'coche'],
  ['casa', 'Casa', 'gasto', 'casa'],
  ['salud', 'Salud', 'gasto', 'salud'],
  ['ocio', 'Ocio', 'gasto', 'entrada'],
  ['compras', 'Compras', 'gasto', 'bolsa'],
  ['otros-gastos', 'Otros', 'gasto', 'puntos'],
  ['nomina', 'Nómina', 'ingreso', 'billete'],
  ['devolucion', 'Devolución', 'ingreso', 'vuelta'],
  ['regalo', 'Regalo', 'ingreso', 'regalo'],
  ['otros-ingresos', 'Otros', 'ingreso', 'puntos'],
];

function migrar(db, tx, desde) {
  if (desde < 1) {
    const mov = db.createObjectStore('movimientos', { keyPath: 'id' });
    mov.createIndex('fecha', 'fecha');
    mov.createIndex('categoria', 'categoria');
    mov.createIndex('cuenta', 'cuenta');
    db.createObjectStore('categorias', { keyPath: 'id' });
    db.createObjectStore('cuentas', { keyPath: 'id' });
    db.createObjectStore('ajustes', { keyPath: 'clave' });
    sembrar(tx);
  }
  if (desde < 2) db.createObjectStore('recurrentes', { keyPath: 'id' });
  if (desde < 3) db.createObjectStore('metas', { keyPath: 'id' });
}

function sembrar(tx) {
  tx.objectStore('cuentas').add({ id: 'personal', nombre: 'Personal', orden: 0 });
  CATEGORIAS.forEach(([id, nombre, tipo, icono], orden) => {
    tx.objectStore('categorias').add({ id, nombre, tipo, icono, orden });
  });
}

let conexion = null;

function abrir() {
  conexion ||= new Promise((bien, mal) => {
    const p = indexedDB.open(NOMBRE, ESQUEMA);
    p.onupgradeneeded = (e) => migrar(p.result, p.transaction, e.oldVersion);
    p.onerror = () => mal(p.error);
    p.onblocked = () => mal(new Error('La app está abierta en otra ventana. Ciérrala.'));
    p.onsuccess = () => {
      const db = p.result;
      // iOS puede cerrar la conexión en segundo plano: se vuelve a abrir en el siguiente uso.
      db.onclose = () => { conexion = null; };
      db.onversionchange = () => { db.close(); conexion = null; };
      bien(db);
    };
  }).catch((e) => { conexion = null; throw e; });
  return conexion;
}

// Ejecuta una transacción y solo termina bien cuando los datos están escritos.
// Si el iPhone no responde a tiempo, la anula para que no escriba más tarde sin avisar.
function intento(almacenes, modo, trabajo) {
  return new Promise((bien, mal) => {
    let vencido = false;
    let tx = null;
    const reloj = setTimeout(() => {
      vencido = true;
      // La conexión atascada se descarta: el siguiente intento abre otra.
      const vieja = conexion;
      conexion = null;
      vieja?.then((db) => db.close(), () => {});
      if (!tx) return mal(new Error('El iPhone no responde.'));
      try { tx.abort(); } catch { /* ya se estaba escribiendo: se espera el resultado */ }
      setTimeout(() => mal(Object.assign(new Error('No se sabe si se ha guardado.'), { incierto: true })), 3000);
    }, ESPERA);
    const fin = (f) => (v) => { clearTimeout(reloj); f(v); };

    abrir().then((db) => {
      if (vencido) return;
      let resultado;
      let fallo;
      tx = db.transaction(almacenes, modo, modo === 'readwrite' ? { durability: 'strict' } : undefined);
      tx.oncomplete = () => fin(bien)(resultado);
      tx.onerror = () => { fallo ||= tx.error; };
      tx.onabort = () => fin(mal)(fallo || tx.error || new Error('Operación cancelada.'));
      // Dentro de la promesa: un error inmediato también anula lo ya escrito.
      new Promise((listo) => { listo(trabajo(tx)); }).then((v) => { resultado = v; }, (e) => {
        fallo ||= e;
        try { tx.abort(); } catch { /* ya anulada */ }
      });
    }).catch(fin(mal));
  });
}

async function transaccion(almacenes, modo, trabajo) {
  try {
    return await intento(almacenes, modo, trabajo);
  } catch (e) {
    // Conexión perdida: un segundo intento con una nueva. Repetir es seguro: se guarda por id.
    if (e?.name !== 'InvalidStateError' && !/connection/i.test(e?.message || '')) throw e;
    conexion = null;
    return intento(almacenes, modo, trabajo);
  }
}

const pedir = (peticion) => new Promise((bien, mal) => {
  peticion.onsuccess = () => bien(peticion.result);
  peticion.onerror = () => mal(peticion.error);
});

export const TODOS = ['movimientos', 'categorias', 'cuentas', 'ajustes', 'recurrentes', 'metas'];

// { movimientos, categorias, cuentas, ajustes, recurrentes, metas }, cada uno como lista.
export const cargar = () => transaccion(TODOS, 'readonly', async (tx) => {
  const listas = await Promise.all(TODOS.map((a) => pedir(tx.objectStore(a).getAll())));
  const datos = Object.fromEntries(TODOS.map((a, i) => [a, listas[i]]));
  datos.categorias.sort((a, b) => a.orden - b.orden);
  return datos;
});

export function comprobar(m) {
  if (!m.id || typeof m.id !== 'string') throw new Error('Falta el identificador.');
  if (m.tipo !== 'gasto' && m.tipo !== 'ingreso') throw new Error('Falta el tipo.');
  if (!Number.isSafeInteger(m.importe) || m.importe <= 0 || m.importe > MAXIMO) throw new Error('El importe no es válido.');
  if (!esFecha(m.fecha)) throw new Error('La fecha no es válida.');
}

export async function guardarMovimiento(m) {
  comprobar(m);
  return transaccion(['movimientos', 'categorias', 'cuentas'], 'readwrite', async (tx) => {
    const [categoria, cuenta] = await Promise.all([
      pedir(tx.objectStore('categorias').get(m.categoria)),
      pedir(tx.objectStore('cuentas').get(m.cuenta)),
    ]);
    if (!categoria || categoria.tipo !== m.tipo) throw new Error('La categoría no es válida.');
    if (!cuenta) throw new Error('La cuenta no existe.');
    await pedir(tx.objectStore('movimientos').put(m));
  });
}

export const borrarMovimiento = (id) => transaccion(['movimientos'], 'readwrite', (tx) => pedir(tx.objectStore('movimientos').delete(id)));

export const ponerAjuste = (clave, valor) => transaccion(['ajustes'], 'readwrite', (tx) => pedir(tx.objectStore('ajustes').put({ clave, valor })));

export const guardarCategoria = (c) => transaccion(['categorias'], 'readwrite', (tx) => pedir(tx.objectStore('categorias').put(c)));

export const guardarCategorias = (lista) => transaccion(['categorias'], 'readwrite', (tx) => Promise.all(lista.map((c) => pedir(tx.objectStore('categorias').put(c)))));

export async function guardarMeta(m) {
  comprobarMeta(m);
  return transaccion(['metas'], 'readwrite', (tx) => pedir(tx.objectStore('metas').put(m)));
}

export const borrarMeta = (id) => transaccion(['metas'], 'readwrite', (tx) => pedir(tx.objectStore('metas').delete(id)));

// Borra la categoría y pasa sus movimientos a otra, todo o nada.
export const borrarCategoria = (id, destino) => transaccion(['movimientos', 'categorias', 'recurrentes'], 'readwrite', async (tx) => {
  const categorias = tx.objectStore('categorias');
  const movimientos = tx.objectStore('movimientos');
  const [vieja, nueva] = await Promise.all([pedir(categorias.get(id)), pedir(categorias.get(destino))]);
  if (!vieja || !nueva || id === destino || vieja.tipo !== nueva.tipo) throw new Error('La categoría de destino no es válida.');
  const recurrentes = tx.objectStore('recurrentes');
  const [suyos, repetidos] = await Promise.all([pedir(movimientos.index('categoria').getAll(id)), pedir(recurrentes.getAll())]);
  await Promise.all([
    ...suyos.map((m) => pedir(movimientos.put({ ...m, categoria: destino }))),
    ...repetidos.filter((x) => x.categoria === id).map((x) => pedir(recurrentes.put({ ...x, categoria: destino }))),
    pedir(categorias.delete(id)),
  ]);
});

export async function guardarRecurrente(r) {
  comprobarRecurrente(r);
  return transaccion(['recurrentes', 'categorias'], 'readwrite', async (tx) => {
    const c = await pedir(tx.objectStore('categorias').get(r.categoria));
    if (!c || c.tipo !== r.tipo) throw new Error('La categoría no es válida.');
    await pedir(tx.objectStore('recurrentes').put(r));
  });
}

// Cambia uno que ya existe. Relee lo guardado y, antes, apunta con las condiciones anteriores los cobros
// que hayan llegado: la hoja puede llevar abierta desde ayer. Si cambiar devuelve null, lo borra.
export const cambiarRecurrente = (id, hasta, cambiar) => transaccion(['recurrentes', 'categorias', 'movimientos'], 'readwrite', async (tx) => {
  const recurrentes = tx.objectStore('recurrentes');
  const r = await pedir(recurrentes.get(id));
  if (!r) {
    if (cambiar({}) === null) return null; // Ya estaba borrado.
    throw new Error('Ya no existe.');
  }
  if (hasta) await apuntar(tx, r, hasta, Date.now());
  const nuevo = cambiar(r);
  if (!nuevo) {
    await pedir(recurrentes.delete(id));
    return null;
  }
  comprobarRecurrente(nuevo);
  const c = await pedir(tx.objectStore('categorias').get(nuevo.categoria));
  if (!c || c.tipo !== nuevo.tipo) throw new Error('La categoría no es válida.');
  await pedir(recurrentes.put(nuevo));
  return nuevo;
});

// Apunta los cobros de uno hasta una fecha. Devuelve cuántos.
async function apuntar(tx, r, hasta, ahora) {
  if (r.estado !== 'activa' || (r.generadoHasta && r.generadoHasta >= hasta)) return 0;
  const movimientos = tx.objectStore('movimientos');
  let nuevos = 0;
  for (const f of fechasEntre(r, desdePendiente(r), hasta)) {
    const m = movimientoDe(r, f, ahora + nuevos);
    if (await pedir(movimientos.getKey(m.id))) continue;
    await pedir(movimientos.put(m));
    nuevos++;
  }
  r.generadoHasta = hasta;
  await pedir(tx.objectStore('recurrentes').put(r));
  return nuevos;
}

// Apunta los cobros que han llegado, aunque hayan pasado semanas. Movimientos y fecha van en la misma
// transacción: un cobro ni se pierde ni se repite, y uno borrado a mano no vuelve a salir.
export const ponerAlDia = (hoy) => transaccion(['recurrentes', 'movimientos'], 'readwrite', async (tx) => {
  const ahora = Date.now();
  let nuevos = 0;
  for (const r of await pedir(tx.objectStore('recurrentes').getAll())) nuevos += await apuntar(tx, r, hoy, ahora + nuevos);
  return nuevos;
});

// Cambia todos los datos de una vez: si algo falla, quedan los anteriores.
export const reemplazarTodo = (datos) => transaccion(TODOS, 'readwrite', async (tx) => {
  for (const a of TODOS) {
    const almacen = tx.objectStore(a);
    almacen.clear();
    for (const x of datos[a]) almacen.put(x);
  }
  await pedir(tx.objectStore('ajustes').count());
});

export const borrarTodo = () => transaccion(TODOS, 'readwrite', async (tx) => {
  for (const a of TODOS) tx.objectStore(a).clear();
  sembrar(tx);
  await pedir(tx.objectStore('ajustes').count());
});
