// Hoja de una suscripción o de otro cobro que se repite: crear, editar, pausar, dar de baja y avisar.
import { anotarCambio, estado, recargar } from './estado.js';
import { $, avisarError, crear, hayDeshacerPendiente, plural, preguntar, quitarHecho } from './ui.js';
import { cambiarRecurrente, guardarRecurrente } from './datos.js';
import { escribirImporte, leerImporte } from './dinero.js';
import { diasDelMes, esFecha, hoy, partes, sumarDias, sumarMeses } from './fechas.js';
import { COLORES, insignia } from './iconos.js';
import { comprobarRecurrente, desdePendiente, eventoPendiente, fechasEntre, firmaEvento, siguienteCobro } from './recurrencia.js';
import { abrirEnCalendario, eventoDe } from './evento.js';
import { releer } from './hoja.js';

const CATEGORIA = { 'Vídeo': 'ocio', 'Música y audio': 'ocio', Juegos: 'ocio' };

let original = null;
let borrador = null;
let fechaInicial = ''; // Si no se toca la fecha, se conserva el día original (29, 30 o 31).
let incierto = false;
let alGuardar = () => {};
export const despuesDeCrear = (f) => { alGuardar = f; };

const NOMBRES = ['Azul', 'Morado', 'Rosa', 'Turquesa', 'Marrón', 'Gris'];
$('colores').append(...COLORES.map((c, n) => {
  const l = crear('label');
  const i = crear('input');
  i.type = 'radio';
  i.name = 'color';
  i.value = c;
  i.setAttribute('aria-label', NOMBRES[n]);
  const m = crear('span', 'muestra');
  m.style.background = c;
  l.append(i, m);
  return l;
}));

const siguiente = (r) => siguienteCobro(r, hoy());

export function pintarCategoriasRecurrente() {
  const s = $('categoria-rec');
  const valor = s.value;
  s.replaceChildren();
  for (const [tipo, titulo] of [['gasto', 'Gasto'], ['ingreso', 'Ingreso']]) {
    if (tipo === 'ingreso' && borrador?.suscripcion) continue;
    const g = crear('optgroup');
    g.label = titulo;
    for (const c of estado.categorias.values()) {
      if (c.tipo !== tipo) continue;
      const o = crear('option', '', c.nombre);
      o.value = c.id;
      g.append(o);
    }
    s.append(g);
  }
  s.value = valor;
  if (s.selectedIndex < 0) s.selectedIndex = 0;
}

export function abrirRecurrente(r, inicial = {}) {
  if (!estado.listo || $('hoja-rec').open || hayDeshacerPendiente()) return;
  if (r?.estado === 'activa' && desdePendiente(r) <= hoy()) {
    // Quedan cobros por apuntar: cambiar la suscripción ahora los perdería.
    recargar().then(() => {
      const actual = estado.recurrentes.find((x) => x.id === r.id);
      if (actual && desdePendiente(actual) > hoy()) abrirRecurrente(actual);
    }, releer);
    return;
  }
  quitarHecho();
  $('form-rec').reset();
  original = r;
  incierto = false;
  const { grupo, ...datos } = inicial;
  // El id nace con la hoja: reintentar un guardado no duplica.
  borrador = r ? { ...r } : {
    id: crypto.randomUUID(), creado: Date.now(), cuenta: 'personal', estado: 'activa', cada: 1, unidad: 'mes',
    fin: null, aviso: null, evento: null, porConfirmar: false, servicio: null, color: null, generadoHasta: null, suscripcion: false, nombre: '', ...datos,
  };
  pintarCategoriasRecurrente();
  const sub = borrador.suscripcion;
  $('titulo-rec').textContent = r ? (sub ? 'Editar suscripción' : 'Editar gasto o ingreso fijo') : (sub ? 'Nueva suscripción' : 'Nuevo gasto o ingreso fijo');
  $('nombre-rec').value = borrador.nombre;
  $('importe-rec').value = r ? escribirImporte(r.importe).replace(/\s*€/, '') : '';
  const categoria = r?.categoria ?? CATEGORIA[grupo] ?? (sub ? 'otros-gastos' : 'casa');
  if (estado.categorias.has(categoria)) $('categoria-rec').value = categoria;
  fechaInicial = (r ? siguiente(r) : hoy()) ?? '';
  $('fecha-rec').value = fechaInicial;
  $('ultimo-rec').checked = Boolean(r && fechaInicial && r.dia > partes(fechaInicial).dia);
  const periodo = `${borrador.cada} ${borrador.unidad}`;
  $('periodo-rec').value = periodo;
  if ($('periodo-rec').value !== periodo) $('periodo-rec').value = 'otro';
  $('cada-rec').value = borrador.cada;
  $('unidad-rec').value = borrador.unidad;
  $('fin-rec').value = borrador.fin ?? '';
  $('aviso-rec').value = borrador.aviso ?? '';
  $('campo-aviso').hidden = !sub;
  $('texto-fecha').textContent = sub ? 'Próximo cobro' : 'Próxima fecha';
  $('campo-color').hidden = !sub || Boolean(borrador.servicio);
  const color = borrador.color ?? COLORES[estado.recurrentes.length % COLORES.length];
  for (const i of document.querySelectorAll('[name=color]')) i.checked = i.value === color;

  $('acciones-rec').hidden = !r;
  $('hay-cambios').hidden = true;
  $('pausar-rec').hidden = r?.estado !== 'activa';
  $('reactivar-rec').hidden = !r || r.estado === 'activa';
  $('baja-rec').hidden = !r || r.estado === 'cancelada';
  pintarEvento();
  pintarInsignia();
  ajustarCampos();
  $('lectura-rec').textContent = '';
  $('error-rec').textContent = '';
  ocupado(false);
  $('hoja-rec').showModal();
  $('hoja-rec').querySelector('.cuerpo').scrollTop = 0;
  $(r ? 'titulo-rec' : 'importe-rec').focus();
}

function pintarInsignia() {
  const sub = borrador.suscripcion;
  $('insignia-rec').replaceChildren(...(sub ? [insignia({ servicio: borrador.servicio, color: colorElegido(), nombre: $('nombre-rec').value })] : []));
}
const colorElegido = () => (borrador.suscripcion && !borrador.servicio ? new FormData($('form-rec')).get('color') : null);

const EXPLICA = {
  anadir: () => 'El aviso aún no está en Calendario.',
  borrar: (r) => `El aviso de «${r.nombre}» sigue en Calendario. Bórralo allí.`,
  corregir: () => 'La suscripción ha cambiado. Borra el evento anterior en Calendario y añade el nuevo.',
  confirmar: () => 'Has abierto el aviso en Calendario. Confirma que está añadido y que no queda ninguno anterior.',
};

function pintarEvento() {
  const r = original;
  const pendiente = r && eventoPendiente(r, hoy());
  const conAviso = r?.estado === 'activa' && r.aviso && siguiente(r);
  $('bloque-evento').hidden = !pendiente && !conAviso;
  $('abrir-evento').hidden = !conAviso;
  $('evento-hecho').hidden = pendiente !== 'borrar' && pendiente !== 'confirmar';
  $('evento-hecho').textContent = pendiente === 'borrar' ? 'Ya lo he borrado' : 'Ya está añadido';
  $('texto-evento').textContent = pendiente ? EXPLICA[pendiente](r) : 'El aviso está en Calendario. Si lo abres otra vez, borra antes el anterior.';
}

// Las acciones usan lo guardado: con cambios a medias, primero hay que guardar.
function hayCambios() {
  if (!original) return;
  $('bloque-evento').hidden = true;
  $('acciones-rec').hidden = true;
  $('hay-cambios').hidden = false;
}

function periodoElegido() {
  const v = $('periodo-rec').value;
  if (v !== 'otro') {
    const [cada, unidad] = v.split(' ');
    return { cada: Number(cada), unidad };
  }
  return { cada: /^\d{1,2}$/.test($('cada-rec').value.trim()) ? Number($('cada-rec').value) : 0, unidad: $('unidad-rec').value };
}

// Día de cobro original. Una fecha de fin de mes corto puede venir de un 29, 30 o 31.
function diaElegido(fecha) {
  if ($('ultimo-rec').checked && !$('campo-ultimo').hidden) return original && fecha === fechaInicial && original.dia > partes(fecha).dia ? original.dia : 31;
  return partes(fecha).dia;
}

function ajustarCampos() {
  const fecha = $('fecha-rec').value;
  $('campo-intervalo').hidden = $('periodo-rec').value !== 'otro';
  let finDeMesCorto = false;
  if (esFecha(fecha)) {
    const { anio, mes, dia } = partes(fecha);
    finDeMesCorto = dia === diasDelMes(anio, mes) && dia < 31;
  }
  const conserva = original && fecha === fechaInicial && original.dia > partes(fecha).dia;
  $('texto-ultimo').textContent = conserva && original.dia < 31 ? `Día ${original.dia} en los meses que lo tienen` : 'Siempre el último día del mes';
  $('campo-ultimo').hidden = !finDeMesCorto || periodoElegido().unidad === 'semana';
  $('campo-fin').classList.toggle('sin-fin', !$('fin-rec').value);
  $('pasados-rec').textContent = '';
  if (!original && esFecha(fecha) && fecha <= hoy()) {
    const { cada, unidad } = periodoElegido();
    if (cada && fecha >= minimo()) {
      const n = fechasEntre({ inicio: fecha, dia: diaElegido(fecha), cada, unidad, fin: $('fin-rec').value || null }, fecha, hoy()).length;
      $('pasados-rec').textContent = `Al guardar se ${n === 1 ? 'apunta' : 'apuntan'} ${plural(n, 'cobro', 'cobros')} desde esa fecha hasta hoy.`;
    }
  }
}
const minimo = () => `${sumarMeses(hoy().slice(0, 7), -12)}-01`;

function leer() {
  const { centimos, error } = leerImporte($('importe-rec').value);
  if (!centimos) return { error: error || 'Escribe el importe.', campo: 'importe-rec' };
  const nombre = $('nombre-rec').value.replace(/\s+/g, ' ').trim();
  if (!nombre) return { error: 'Escribe un nombre.', campo: 'nombre-rec' };
  const categoria = estado.categorias.get($('categoria-rec').value);
  if (!categoria) return { error: 'Elige una categoría.' };
  const fecha = $('fecha-rec').value;
  if (!esFecha(fecha)) return { error: 'Elige la fecha del próximo cobro.', campo: 'fecha-rec' };
  if (original && fecha < hoy()) return { error: fecha === fechaInicial ? 'Ese cobro ya ha llegado. Pon la fecha del siguiente.' : 'La próxima fecha no puede ser anterior a hoy.', campo: 'fecha-rec' };
  if (fecha < minimo()) return { error: 'La fecha no puede ser de hace más de un año.', campo: 'fecha-rec' };
  const { cada, unidad } = periodoElegido();
  if (!cada) return { error: 'Escribe un intervalo entre 1 y 99.', campo: 'cada-rec' };
  const fin = $('fin-rec').value || null;
  if (fin && fin < fecha) return { error: 'La fecha de fin es anterior al próximo cobro.', campo: 'fin-rec' };
  const r = {
    ...borrador,
    nombre, categoria: categoria.id, tipo: categoria.tipo, importe: centimos, cada, unidad, fin,
    inicio: fecha,
    dia: unidad === 'semana' ? partes(fecha).dia : diaElegido(fecha),
    color: colorElegido(),
    aviso: borrador.suscripcion && $('aviso-rec').value ? Number($('aviso-rec').value) : null,
    // Lo anterior a la fecha elegida ya está apuntado o no toca.
    generadoHasta: original ? sumarDias(fecha, -1) : null,
    // Otra fecha de inicio cambia desde cuándo avisa el evento, aunque caiga en el mismo día del mes.
    evento: borrador.evento && fecha !== fechaInicial ? 'cambiado' : borrador.evento,
  };
  try {
    comprobarRecurrente(r);
  } catch (e) {
    return { error: e.message };
  }
  return { r };
}

function ocupado(si) {
  for (const b of $('hoja-rec').querySelectorAll('button')) b.disabled = si;
}

function cerrar() {
  if ($('guardar-rec').disabled) return;
  $('hoja-rec').close();
  if (incierto) releer();
}

async function escribir(tarea, mensaje) {
  ocupado(true);
  try {
    await tarea();
  } catch (e) {
    console.error(e);
    incierto ||= Boolean(e?.incierto);
    $('error-rec').textContent = incierto ? 'No se sabe si se ha guardado. Repítelo: no se duplicará.'
      : e?.name === 'QuotaExceededError' ? 'No se ha guardado: el iPhone no tiene espacio libre.'
      : 'No se ha podido guardar. Inténtalo otra vez.';
    return false;
  } finally {
    ocupado(false);
  }
  $('hoja-rec').close();
  estado.listo = false;
  try {
    await recargar(mensaje);
  } catch (e) {
    console.error(e);
    releer();
  }
  return true;
}

async function guardar(e) {
  e.preventDefault();
  if ($('guardar-rec').disabled) return;
  const { r, error, campo } = leer();
  $('error-rec').textContent = error || '';
  if (error) {
    if (campo === 'importe-rec') $('lectura-rec').textContent = '';
    if (campo) $(campo).focus();
    return;
  }
  const antes = original;
  const dia = hoy();
  const vispera = sumarDias(r.inicio, -1);
  // Los cobros anteriores a la fecha elegida se apuntan con las condiciones de antes.
  const tarea = antes ? () => cambiarRecurrente(r.id, vispera < dia ? vispera : dia, (actual) => ({
    ...r,
    evento: actual.evento && r.evento === 'cambiado' ? 'cambiado' : actual.evento ?? null,
    porConfirmar: Boolean(actual.porConfirmar),
  })) : () => guardarRecurrente(r);
  if (!(await escribir(tarea, `${r.nombre}: guardado`))) return;
  if (!antes) alGuardar(r);
  // Si ya se dejó para luego, queda marcado en la lista y no se repite la pregunta.
  if (eventoPendiente(r, dia) !== 'anadir' || r.aviso !== antes?.aviso) await recordarEvento(r.id);
}

// Ofrece añadir el aviso o recuerda corregirlo o borrarlo.
async function recordarEvento(id) {
  const r = estado.recurrentes.find((x) => x.id === id);
  const pendiente = r && eventoPendiente(r, hoy());
  if (!pendiente) return;
  if (pendiente === 'borrar' || pendiente === 'confirmar') return confirmarEvento(r, pendiente);
  if (await preguntar({
    titulo: pendiente === 'corregir' ? 'Corrige el aviso' : 'Añadir el aviso',
    texto: pendiente === 'corregir'
      ? `En Calendario sigue el evento anterior de «${r.nombre}». Borra el anterior y añade el nuevo.`
      : `Calendario te avisará ${plural(r.aviso, 'día', 'días')} antes de cada cobro, a las 10:00.`,
    botones: [{ texto: 'Abrir en Calendario', valor: 'si', principal: true }],
    cancelar: 'Más tarde',
  })) await abrirEvento(id);
}

async function confirmarEvento(r, pendiente, habiaOtro = false) {
  const ya = await preguntar(pendiente === 'borrar' ? {
    titulo: 'Borra el aviso',
    texto: `El aviso de «${r.nombre}» sigue en Calendario. Ábrelo allí y borra todos los eventos futuros.`,
    botones: [{ texto: 'Ya lo he borrado', valor: 'si', principal: true }],
    cancelar: 'Más tarde',
  } : {
    titulo: habiaOtro ? '¿Has añadido el aviso y borrado el anterior?' : '¿Has añadido el aviso?',
    texto: 'La app no puede ver tu Calendario. Si aún no está, te lo recordará en la lista.',
    botones: [{ texto: 'Sí, ya está', valor: 'si', principal: true }],
    cancelar: 'Todavía no',
  });
  if (ya) await eventoHecho(r.id);
}

async function cambiarEvento(id, cambiar) {
  const nuevo = await cambiarRecurrente(id, null, (r) => ({ ...r, ...cambiar(r) }));
  anotarCambio();
  estado.recurrentes = estado.recurrentes.map((x) => (x.id === id ? nuevo : x));
  document.dispatchEvent(new Event('repintar'));
}

async function eventoHecho(id) {
  try {
    await cambiarEvento(id, (r) => (eventoPendiente(r, hoy()) === 'borrar' ? { evento: null, porConfirmar: false } : { porConfirmar: false }));
  } catch (e) {
    console.error(e);
    avisarError('No se ha podido guardar el cambio del aviso.');
  }
}

async function abrirEvento(id) {
  const r = estado.recurrentes.find((x) => x.id === id);
  const fecha = r && siguiente(r);
  if (!fecha) return;
  try {
    // Primero se guarda y luego se abre: Calendario puede dejar la app en segundo plano.
    await cambiarEvento(id, (x) => ({ evento: firmaEvento(x), porConfirmar: true }));
    await abrirEnCalendario(eventoDe(r, fecha), `${r.id}.ics`);
  } catch (e) {
    console.error(e);
    await cambiarEvento(id, () => ({ evento: r.evento ?? null, porConfirmar: Boolean(r.porConfirmar) })).catch(console.error);
    avisarError(`No se ha podido abrir Calendario. ${e?.message ?? ''}`);
    return;
  }
  await confirmarEvento(r, 'confirmar', Boolean(r.evento));
}

async function cambiarEstado(nuevo) {
  const { id, nombre } = original;
  const dia = hoy();
  const ayer = sumarDias(dia, -1);
  const mensaje = `${nombre}: ${{ activa: 'activa otra vez', pausada: 'en pausa', cancelada: 'de baja' }[nuevo]}`;
  if (await escribir(() => cambiarRecurrente(id, dia, (r) => ({
    ...r,
    estado: nuevo,
    // Al reactivar no se apuntan los cobros que cayeron durante la pausa.
    generadoHasta: nuevo === 'activa' && (!r.generadoHasta || r.generadoHasta < ayer) ? ayer : r.generadoHasta,
  })), mensaje)) await recordarEvento(id);
}

$('pausar-rec').onclick = () => cambiarEstado('pausada');
$('reactivar-rec').onclick = () => cambiarEstado('activa');
$('baja-rec').onclick = async () => {
  const r = original;
  if (await preguntar({
    titulo: `Dar de baja «${r.nombre}»`,
    texto: `Deja de apuntar cobros y conserva los anteriores.${r.suscripcion ? ' La app no cancela el servicio: hazlo también con la empresa.' : ''}`,
    botones: [{ texto: 'Dar de baja', valor: 'si', principal: true }],
  })) await cambiarEstado('cancelada');
};
$('borrar-rec').onclick = async () => {
  const r = original;
  if (await preguntar({
    titulo: `Borrar «${r.nombre}»`,
    texto: `Se quita de la lista. Los movimientos ya apuntados se conservan.${r.evento ? ' Borra también su aviso en Calendario.' : ''}`,
    botones: [{ texto: 'Borrar', valor: 'si', principal: true }],
  })) await escribir(() => cambiarRecurrente(r.id, hoy(), () => null), `${r.nombre}: borrado`);
};
$('abrir-evento').onclick = async () => {
  const { id } = original;
  $('hoja-rec').close();
  await abrirEvento(id);
};
$('evento-hecho').onclick = async () => {
  const { id } = original;
  $('hoja-rec').close();
  await eventoHecho(id);
};

$('form-rec').onsubmit = guardar;
$('cancelar-rec').onclick = cerrar;
$('hoja-rec').oncancel = (e) => { if (e.target === $('hoja-rec')) { e.preventDefault(); cerrar(); } };
$('importe-rec').oninput = () => {
  const { centimos, error } = leerImporte($('importe-rec').value);
  const leido = centimos ? escribirImporte(centimos) : error;
  $('lectura-rec').textContent = leido === `${$('importe-rec').value.trim()}\u00a0€` ? '' : leido;
  $('error-rec').textContent = '';
};
$('nombre-rec').oninput = pintarInsignia;
$('colores').onchange = pintarInsignia;
for (const c of ['fecha-rec', 'periodo-rec', 'unidad-rec', 'fin-rec', 'ultimo-rec']) $(c).addEventListener('change', ajustarCampos);
$('cada-rec').oninput = ajustarCampos;
for (const t of ['input', 'change']) $('form-rec').addEventListener(t, hayCambios);
