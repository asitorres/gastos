// Lo que hay guardado, en memoria, y quién debe repintarse cuando cambia.
import { cargar, ponerAlDia } from './datos.js';
import { hoy } from './fechas.js';
import { avisar, hecho, plural, quitarAviso } from './ui.js';

export const estado = {
  movimientos: [], // De más nuevo a más viejo
  categorias: new Map(),
  cuentas: [],
  ajustes: new Map(),
  recurrentes: [],
  metas: [],
  dia: hoy(),
  alDia: null, // Último día en que se apuntaron los cobros
  listo: false,
};

const porFecha = (a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.creado - a.creado);

const oyentes = [];
export const alCambiar = (f) => oyentes.push(f);

export function cambio(detalle = {}) {
  estado.dia = hoy();
  for (const f of oyentes) f(detalle);
}

let escrituras = 0; // Cambios hechos en memoria mientras se relee.
export const anotarCambio = () => { escrituras++; };

// Apunta los cobros que hayan llegado. Si falla, los datos se ven igual y se avisa.
async function apuntarCobros(d, dia) {
  if (!d.recurrentes.some((r) => r.estado === 'activa' && (!r.generadoHasta || r.generadoHasta < dia))) {
    quitarAviso('aviso-cobros');
    return null;
  }
  try {
    const nuevos = await ponerAlDia(dia);
    quitarAviso('aviso-cobros');
    return nuevos;
  } catch (e) {
    console.error(e);
    avisar('aviso-cobros', 'No se han podido apuntar los cobros que han llegado.', [['Reintentar', () => recargar().catch(console.error)]]);
    return 0;
  }
}

async function releerTodo(mensaje, deshacer) {
  const dia = hoy();
  const alEmpezar = escrituras;
  let d = await cargar();
  const nuevos = await apuntarCobros(d, dia);
  // Aunque no haya cobros nuevos, puede haber cambiado hasta qué día está apuntado cada uno.
  for (let vistas = nuevos === null ? alEmpezar : -1; vistas !== escrituras;) {
    vistas = escrituras;
    d = await cargar();
  }
  estado.movimientos = d.movimientos.sort(porFecha);
  estado.categorias = new Map(d.categorias.map((c) => [c.id, c]));
  estado.cuentas = d.cuentas;
  estado.recurrentes = d.recurrentes;
  estado.metas = d.metas;
  estado.ajustes = new Map(d.ajustes.map((a) => [a.clave, a.valor]));
  estado.listo = true;
  estado.alDia = dia;
  cambio();
  const cobros = nuevos && `${nuevos === 1 ? 'Se ha apuntado' : 'Se han apuntado'} ${plural(nuevos, 'cobro', 'cobros')}`;
  if (mensaje || cobros) hecho([mensaje, cobros].filter(Boolean).join('. '), deshacer);
}

// De una en una. El mensaje sale al terminar, junto con los cobros apuntados.
let cola = Promise.resolve();
export function recargar(mensaje, deshacer) {
  const esta = cola.then(() => releerTodo(mensaje, deshacer));
  cola = esta.catch(() => {});
  return esta;
}

export function ponerMovimiento(m) {
  escrituras++;
  estado.movimientos = estado.movimientos.filter((x) => x.id !== m.id);
  estado.movimientos.push(m);
  estado.movimientos.sort(porFecha);
}

export function quitarMovimiento(id) {
  escrituras++;
  estado.movimientos = estado.movimientos.filter((x) => x.id !== id);
}

// { gasto, ingreso } en céntimos
export function sumar(movimientos) {
  const suma = { gasto: 0, ingreso: 0 };
  for (const m of movimientos) suma[m.tipo] += m.importe;
  return suma;
}
