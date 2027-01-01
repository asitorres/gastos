// Datos en IndexedDB, solo en este dispositivo.
// Para cambiar la estructura: subir ESQUEMA y añadir un paso en migrar(), sin tocar los anteriores.
import { MAXIMO } from './dinero.js';
import { esFecha } from './fechas.js';

const NOMBRE = 'gastos';
const ESQUEMA = 1;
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
      Promise.resolve(trabajo(tx)).then((v) => { resultado = v; }, (e) => {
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

export const TODOS = ['movimientos', 'categorias', 'cuentas', 'ajustes'];

// { movimientos, categorias, cuentas, ajustes }, cada uno como lista.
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

// Borra la categoría y pasa sus movimientos a otra, todo o nada.
export const borrarCategoria = (id, destino) => transaccion(['movimientos', 'categorias'], 'readwrite', async (tx) => {
  const categorias = tx.objectStore('categorias');
  const movimientos = tx.objectStore('movimientos');
  const [vieja, nueva] = await Promise.all([pedir(categorias.get(id)), pedir(categorias.get(destino))]);
  if (!vieja || !nueva || id === destino || vieja.tipo !== nueva.tipo) throw new Error('La categoría de destino no es válida.');
  const suyos = await pedir(movimientos.index('categoria').getAll(id));
  await Promise.all([...suyos.map((m) => pedir(movimientos.put({ ...m, categoria: destino }))), pedir(categorias.delete(id))]);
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
