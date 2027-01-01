// Lo que hay guardado, en memoria, y quién debe repintarse cuando cambia.
import { cargar } from './datos.js';
import { hoy } from './fechas.js';

export const estado = {
  movimientos: [], // De más nuevo a más viejo
  categorias: new Map(),
  cuentas: [],
  ajustes: new Map(),
  dia: hoy(),
  listo: false,
};

const porFecha = (a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.creado - a.creado);

const oyentes = [];
export const alCambiar = (f) => oyentes.push(f);

export function cambio(detalle = {}) {
  estado.dia = hoy();
  for (const f of oyentes) f(detalle);
}

export async function recargar() {
  const d = await cargar();
  estado.movimientos = d.movimientos.sort(porFecha);
  estado.categorias = new Map(d.categorias.map((c) => [c.id, c]));
  estado.cuentas = d.cuentas;
  estado.ajustes = new Map(d.ajustes.map((a) => [a.clave, a.valor]));
  estado.listo = true;
  cambio();
}

export function ponerMovimiento(m) {
  estado.movimientos = estado.movimientos.filter((x) => x.id !== m.id);
  estado.movimientos.push(m);
  estado.movimientos.sort(porFecha);
}

export function quitarMovimiento(id) {
  estado.movimientos = estado.movimientos.filter((x) => x.id !== id);
}

// { gasto, ingreso } en céntimos
export function sumar(movimientos) {
  const suma = { gasto: 0, ingreso: 0 };
  for (const m of movimientos) suma[m.tipo] += m.importe;
  return suma;
}
