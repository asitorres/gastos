// Exportar, importar y borrar todos los datos.
import { anotarCambio, estado, recargar } from './estado.js';
import { $, avisar, avisarDeshacer, avisarError, hayDeshacerPendiente, hecho, plural, preguntar, quitarAviso, quitarHecho } from './ui.js';
import { borrarTodo, cargar, comprobar, ponerAjuste, reemplazarTodo } from './datos.js';
import { aTexto, diasEntre, esFecha, hoy } from './fechas.js';
import { comprobarRecurrente, desdePendiente, fechasEntre } from './recurrencia.js';
import { comprobarMeta } from './ahorro.js';
import { COLORES, ELEGIBLES } from './iconos.js';
import { preferencia } from './preferencias.js';
import { releer } from './hoja.js';
import { VERSION } from './version.js';

const MAX_ATRASADOS = 5000;
const FORMATO = 3; // El 1 no tenía recurrentes; el 2 no tenía metas.

// El presupuesto de la 0.4.0 ya no existe: sus ajustes ni se exportan ni se importan.
const sinPresupuesto = (ajustes) => ajustes.filter((a) => a.clave !== 'presupuesto' && a.clave !== 'presupuesto-visto');

export const hacerCopia = (datos, dia) => ({ app: 'gastos', formato: FORMATO, version: VERSION, exportado: dia, ...datos, ajustes: sinPresupuesto(datos.ajustes) });

// Comprueba una copia entera antes de tocar nada. Devuelve los datos listos para guardar o lanza un error.
export function leerCopia(texto) {
  let c;
  try {
    c = JSON.parse(texto);
  } catch {
    throw new Error('El archivo no es una copia de Gastos.');
  }
  if (c?.app !== 'gastos' || !Number.isInteger(c.formato)) throw new Error('El archivo no es una copia de Gastos.');
  if (c.formato > FORMATO) throw new Error('La copia es de una versión más nueva. Actualiza la app.');
  if (c.formato < 2) c.recurrentes = [];
  if (c.formato < 3) c.metas = [];
  for (const a of ['movimientos', 'categorias', 'cuentas', 'ajustes', 'recurrentes', 'metas']) {
    if (!Array.isArray(c[a])) throw new Error('La copia está incompleta.');
  }
  const unicos = (lista, clave) => {
    const ids = new Set();
    for (const x of lista) {
      if (typeof x?.[clave] !== 'string' || !x[clave] || ids.has(x[clave])) throw new Error('La copia tiene datos repetidos o sin identificar.');
      ids.add(x[clave]);
    }
  };
  unicos(c.movimientos, 'id');
  unicos(c.categorias, 'id');
  unicos(c.cuentas, 'id');
  unicos(c.ajustes, 'clave');
  unicos(c.recurrentes, 'id');
  unicos(c.metas, 'id');

  const categorias = c.categorias.map((x, i) => {
    if (typeof x.nombre !== 'string' || !x.nombre.trim() || !['gasto', 'ingreso'].includes(x.tipo)) throw new Error('La copia tiene una categoría que no es válida.');
    const { color, oculta, ...resto } = x;
    return { ...resto, ...(COLORES.includes(color) && { color }), ...(oculta === true && { oculta }), orden: Number.isFinite(x.orden) ? x.orden : i, icono: ELEGIBLES.includes(x.icono) ? x.icono : 'puntos' };
  });
  for (const t of ['gasto', 'ingreso']) {
    const suyas = categorias.filter((x) => x.tipo === t);
    if (!suyas.length) throw new Error('La copia está incompleta: faltan categorías.');
    // Con todas ocultas no se podría apuntar nada.
    if (suyas.every((x) => x.oculta)) delete suyas[0].oculta;
  }
  const cuentas = c.cuentas.map((x) => {
    if (typeof x.nombre !== 'string') throw new Error('La copia tiene una cuenta que no es válida.');
    return x;
  });
  if (!cuentas.some((x) => x.id === 'personal')) throw new Error('La copia está incompleta: falta la cuenta.');

  const tipos = new Map(categorias.map((x) => [x.id, x.tipo]));
  const ids = new Set(cuentas.map((x) => x.id));
  const movimientos = c.movimientos.map((m, i) => {
    try {
      comprobar(m);
      if (tipos.get(m.categoria) !== m.tipo || !ids.has(m.cuenta)) throw new Error('La categoría o la cuenta no existen.');
    } catch (e) {
      throw new Error(`El movimiento ${i + 1} de la copia no es válido. ${e.message}`);
    }
    return { ...m, nota: typeof m.nota === 'string' ? m.nota : '', creado: Number.isFinite(m.creado) ? m.creado : 0 };
  });
  let atrasados = 0;
  for (const r of c.recurrentes) {
    try {
      comprobarRecurrente(r);
      if (tipos.get(r.categoria) !== r.tipo || !ids.has(r.cuenta)) throw new Error('La categoría o la cuenta no existen.');
    } catch (e) {
      throw new Error(`Un cobro que se repite no es válido. ${e.message}`);
    }
    if (r.estado === 'activa') atrasados += fechasEntre(r, desdePendiente(r), hoy()).length;
    if (atrasados > MAX_ATRASADOS) throw new Error('Tiene demasiados cobros atrasados por apuntar.');
  }
  const numerar = (x) => ({ ...x, creado: Number.isFinite(x.creado) ? x.creado : 0 });
  const metas = c.metas.map((m) => {
    try {
      comprobarMeta(m);
    } catch (e) {
      throw new Error(`Una meta de ahorro no es válida. ${e.message}`);
    }
    return { ...numerar(m), aportes: m.aportes.map(numerar) };
  });
  const ajustes = sinPresupuesto(c.ajustes).filter((a) => a.clave !== 'exportado');
  // La copia importada ya es una copia: el aviso cuenta desde su fecha.
  if (esFecha(c.exportado)) ajustes.push({ clave: 'exportado', valor: c.exportado });
  return { movimientos, categorias, cuentas, ajustes, recurrentes: c.recurrentes, metas };
}

/* ---------- Exportar ---------- */

let ultimoToque = -Infinity;

export async function exportar() {
  // Dos toques seguidos abren un solo menú.
  if (performance.now() - ultimoToque < 2000) return;
  ultimoToque = performance.now();
  quitarAviso('aviso-error');
  try {
    const dia = hoy();
    const nombre = `gastos-copia-${dia}.json`;
    const texto = JSON.stringify(hacerCopia(await cargar(), dia), null, 1);
    const archivo = new File([texto], nombre, { type: 'application/json' });
    // En el iPhone, el menú Compartir permite guardarla en Archivos.
    if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [archivo] })) {
      await navigator.share({ files: [archivo] });
    } else {
      const url = URL.createObjectURL(archivo);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
    estado.ajustes.set('exportado', dia);
    pintarCopia();
    hecho('Copia exportada');
    try {
      await ponerAjuste('exportado', dia);
      anotarCambio();
      estado.ajustes.set('exportado', dia);
      pintarCopia();
    } catch (e) {
      console.error(e);
      avisarError('La copia se ha exportado, pero no se ha podido apuntar la fecha.');
    }
  } catch (e) {
    if (e?.name === 'AbortError') return; // Se cerró el menú sin guardar: no cuenta como copia.
    console.error(e);
    avisarError(e?.name === 'InvalidStateError'
      ? 'El menú Compartir ya está abierto. Si no lo ves, cierra la app y ábrela de nuevo.'
      : 'No se ha podido exportar. Inténtalo otra vez.');
  }
}

// Días sin copia, contados desde la última o desde lo primero que se apuntó.
export function diasSinCopia(movimientos, exportado, dia) {
  if (!movimientos.length) return 0;
  if (exportado) return diasEntre(exportado, dia);
  const primero = movimientos.reduce((a, m) => Math.min(a, m.creado || Infinity), Infinity);
  return Number.isFinite(primero) ? diasEntre(aTexto(new Date(primero)), dia) : 0;
}

export function pintarCopia() {
  const exportado = estado.ajustes.get('exportado');
  const dias = diasSinCopia([...estado.movimientos, ...estado.metas], exportado, estado.dia);
  const hace = exportado && diasEntre(exportado, estado.dia);
  $('ultima-copia').textContent = !exportado ? 'Nunca' : hace <= 0 ? 'Hoy' : hace === 1 ? 'Ayer' : `Hace ${hace} días`;
  const cada = Number(preferencia('aviso-copia-dias')); // 0, nunca.
  if (cada && dias >= cada) avisar('aviso-copia', `Llevas ${dias} días sin exportar tus datos.`, [['Exportar', exportar]]);
  else quitarAviso('aviso-copia');
}

// Al perder las suscripciones, la app ya no podrá recordar qué eventos hay que borrar.
const avisosEnCalendario = () => (estado.recurrentes.some((r) => r.evento) ? ' Los avisos que tengas en Calendario no se borran: bórralos allí.' : '');

/* ---------- Importar ---------- */

async function importar(archivo) {
  quitarAviso('aviso-error');
  quitarHecho();
  let nuevos;
  try {
    nuevos = leerCopia(await archivo.text());
  } catch (e) {
    avisarError(`No se ha importado nada. ${e.message}`);
    return;
  }
  const ok = await preguntar({
    titulo: 'Importar la copia',
    texto: `La copia tiene ${plural(nuevos.movimientos.length, 'movimiento', 'movimientos')}. Sustituye todo lo que hay ahora: ${plural(estado.movimientos.length, 'movimiento', 'movimientos')}, tus suscripciones, tus metas y tus categorías.${avisosEnCalendario()}`,
    botones: [{ texto: 'Sustituir mis datos', valor: 'si', principal: true }],
  });
  if (!ok) return;
  try {
    estado.listo = false; // Nada puede cambiar hasta que termine.
    const antes = await cargar();
    await reemplazarTodo(nuevos);
    await recargar(`Importado: ${plural(nuevos.movimientos.length, 'movimiento', 'movimientos')}`, () => volverA(antes));
  } catch (e) {
    console.error(e);
    avisarError(e?.name === 'QuotaExceededError' ? 'No se ha importado: el iPhone no tiene espacio libre.' : 'No se ha podido importar. Comprueba tus datos.');
    releer();
  }
}

async function volverA(antes) {
  estado.listo = false;
  try {
    await reemplazarTodo(antes);
    await recargar('Deshecho');
  } catch (e) {
    console.error(e);
    avisarDeshacer('No se ha podido deshacer la importación. No cierres la app y reinténtalo.', () => volverA(antes));
    releer();
  }
}

/* ---------- Borrar todo ---------- */

async function vaciar() {
  const n = plural(estado.movimientos.length, 'movimiento', 'movimientos');
  if (!(await preguntar({
    titulo: 'Borrar todos los datos',
    texto: `Se borran ${n}, tus suscripciones, tus metas, tus categorías y los ajustes. Si quieres conservarlos, exporta antes una copia.${avisosEnCalendario()}`,
    botones: [{ texto: 'Continuar', valor: 'si' }],
  }))) return;
  if (!(await preguntar({
    titulo: '¿Seguro?',
    texto: `Última confirmación: se borran ${n} y no se puede deshacer.`,
    prudente: true,
    botones: [{ texto: 'Borrar todo para siempre', valor: 'si' }],
  }))) return;
  estado.listo = false;
  try {
    await borrarTodo();
    await recargar('Datos borrados');
  } catch (e) {
    console.error(e);
    avisarError('No se han podido borrar los datos.');
    releer();
  }
}

$('exportar').onclick = exportar;
$('importar').onclick = () => { if (estado.listo && !hayDeshacerPendiente()) $('archivo').click(); };
$('archivo').onchange = () => {
  const [a] = $('archivo').files;
  $('archivo').value = '';
  if (a && estado.listo) importar(a);
};
$('vaciar').onclick = () => { if (estado.listo && !hayDeshacerPendiente()) vaciar(); };
