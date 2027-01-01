// Metas de ahorro: lista, detalle de cada una y sus hojas.
import { anotarCambio, cambio, estado } from './estado.js';
import { $, crear, hayDeshacerPendiente, hecho, plural, quitarHecho } from './ui.js';
import { borrarMeta, guardarMeta } from './datos.js';
import { ahorrado, comprobarMeta, dentroDeUnAnio, ordenar, plan } from './ahorro.js';
import { barra, porcentaje } from './analisis.js';
import { escribirImporte, leerImporte } from './dinero.js';
import { esFecha, fechaCorta, hoy, nombreDia } from './fechas.js';
import { deshacer, releer } from './hoja.js';
import { icono } from './iconos.js';

let actual = null; // Id de la meta que se ve en detalle.
const buscar = (id) => estado.metas.find((m) => m.id === id);

function textoPlan(m, p) {
  if (!p.falta) return 'Conseguida';
  const falta = `Faltan ${escribirImporte(p.falta)}`;
  if (p.dias < 0) return `${falta}. La fecha era el ${fechaCorta(m.fecha, estado.dia)}`;
  if (p.dias === 0) return `${falta}. La fecha es hoy`;
  if (p.meses === 1) return `${falta} en ${plural(p.dias, 'día', 'días')}`;
  return `${falta}: ${escribirImporte(p.alMes)} al mes hasta el ${fechaCorta(m.fecha, estado.dia)}`;
}

const progreso = (m, total) => barra((total * 100) / m.importe);

/* ---------- Lista ---------- */

export function pintarMetas() {
  const metas = ordenar(estado.metas);
  $('resumen-metas').hidden = !metas.length;
  $('sin-metas').hidden = metas.length > 0;
  const total = metas.reduce((a, m) => a + ahorrado(m), 0);
  $('total-metas').textContent = escribirImporte(total);
  $('total-metas').classList.toggle('largo', total >= 1_000_000_00);
  $('lista-metas').replaceChildren(...metas.map((m) => {
    const p = plan(m, estado.dia);
    const b = crear('button', 'meta');
    b.type = 'button';
    const titulo = crear('span', 'linea-medida');
    titulo.append(crear('strong', 'que', m.nombre), crear('span', 'cuanto', porcentaje(p.total, m.importe)), icono('seguir'));
    b.append(titulo, progreso(m, p.total),
      crear('span', 'cifras', `${escribirImporte(p.total)} de ${escribirImporte(m.importe)}`),
      crear('span', 'nota', textoPlan(m, p)));
    b.dataset.meta = m.id;
    const li = crear('li');
    li.append(b);
    return li;
  }));
}

/* ---------- Detalle ---------- */

export const elegirMeta = (id) => { actual = id; };

export function pintarMeta() {
  const m = buscar(actual);
  $('detalle-meta').hidden = !m;
  $('meta-perdida').hidden = Boolean(m);
  if (!m) return;
  const p = plan(m, estado.dia);
  $('nombre-meta').textContent = m.nombre;
  $('ahorrado-meta').textContent = escribirImporte(p.total);
  $('ahorrado-meta').classList.toggle('largo', p.total >= 1_000_000_00);
  $('objetivo-meta').textContent = `${porcentaje(p.total, m.importe)} de ${escribirImporte(m.importe)}`;
  $('barra-meta').replaceChildren(progreso(m, p.total));
  $('plan-meta').textContent = textoPlan(m, p);
  $('retirar-meta').hidden = !p.total;
  $('bloque-aportes').hidden = !m.aportes.length;
  const aportes = [...m.aportes].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.creado - a.creado));
  $('lista-aportes').replaceChildren(...aportes.map((a) => {
    const b = crear('button', 'mov');
    b.type = 'button';
    const que = crear('span', 'que', a.importe > 0 ? 'Añadido' : 'Retirado');
    que.append(crear('small', '', nombreDia(a.fecha, estado.dia)));
    b.append(que, crear('span', 'cuanto', escribirImporte(a.importe)));
    b.onclick = () => abrirAporte(a);
    const li = crear('li');
    li.append(b);
    return li;
  }));
}

/* ---------- Guardar y deshacer ---------- */

function ponerMeta(m) {
  anotarCambio();
  estado.metas = [...estado.metas.filter((x) => x.id !== m.id), m];
}
function quitarMeta(id) {
  anotarCambio();
  estado.metas = estado.metas.filter((x) => x.id !== id);
}
const reponer = (m) => deshacer(() => guardarMeta(m), () => ponerMeta(m));
const retirar = (id) => deshacer(() => borrarMeta(id), () => quitarMeta(id));

// Lo común a las dos hojas: bloquear mientras se guarda, avisar si falla y no cerrar a medias.
function prepararHoja(sufijo) {
  const hoja = $(`hoja-${sufijo}`);
  const botones = ['guardar', 'cancelar', 'borrar'].map((b) => $(`${b}-${sufijo}`));
  const error = $(`error-${sufijo}`);
  const importe = $(`importe-${sufijo}`);
  const lectura = $(`lectura-${sufijo}`);
  let incierto = false; // El último intento pudo llegar a guardarse.
  const ocupado = (si) => { for (const b of botones) b.disabled = si; };
  const cerrar = () => {
    if (botones[0].disabled) return;
    hoja.close();
    if (incierto) releer();
  };
  botones[1].onclick = cerrar;
  $(`form-${sufijo}`).oninput = $(`form-${sufijo}`).onchange = () => { error.textContent = ''; };
  hoja.oncancel = (e) => { e.preventDefault(); cerrar(); };
  importe.oninput = () => {
    const { centimos, error: fallo } = leerImporte(importe.value);
    const leido = centimos ? escribirImporte(centimos) : fallo;
    lectura.textContent = leido === `${importe.value.trim()}\u00a0€` ? '' : leido;
  };
  return {
    abrir(foco) {
      incierto = false;
      error.textContent = '';
      lectura.textContent = '';
      ocupado(false);
      hoja.showModal();
      hoja.querySelector('.cuerpo').scrollTop = 0;
      $(foco).focus();
    },
    fallo(texto, campo) {
      error.textContent = texto;
      if (campo === importe.id) lectura.textContent = ''; // El aviso sale una sola vez.
      if (campo) $(campo).focus();
    },
    ocupada: () => botones[0].disabled,
    async escribir(tarea, borrando = false) {
      ocupado(true);
      try {
        await tarea();
        hoja.close();
        return true;
      } catch (e) {
        console.error(e);
        incierto ||= Boolean(e?.incierto);
        error.textContent = incierto
          ? `No se sabe si se ha ${borrando ? 'borrado. Toca Borrar' : 'guardado. Toca Guardar'} otra vez: no se duplicará.`
          : e?.name === 'QuotaExceededError' ? 'No se ha guardado: el iPhone no tiene espacio libre.'
          : `No se ha podido ${borrando ? 'borrar' : 'guardar'}. Inténtalo otra vez.`;
        return false;
      } finally {
        ocupado(false);
      }
    },
  };
}

const sinEuro = (centimos) => escribirImporte(Math.abs(centimos)).replace(/\s*€/, '');
const sePuedeAbrir = () => estado.listo && !hayDeshacerPendiente() && !document.querySelector('dialog[open]');

/* ---------- Hoja de la meta ---------- */

const hojaMeta = prepararHoja('meta');
let original = null; // La meta que se edita, o null si es nueva.
let borrador = null;

function abrirMeta(m = null) {
  if (!sePuedeAbrir()) return;
  quitarHecho();
  original = m;
  // El id nace con la hoja: reintentar un guardado nunca duplica la meta.
  borrador = m ?? { id: crypto.randomUUID(), creado: Date.now(), aportes: [] };
  $('titulo-meta').textContent = m ? 'Editar meta' : 'Nueva meta';
  $('importe-meta').value = m ? sinEuro(m.importe) : '';
  $('campo-nombre-meta').value = m?.nombre ?? '';
  $('fecha-meta').value = m?.fecha ?? dentroDeUnAnio(hoy());
  $('borrar-meta').hidden = !m;
  hojaMeta.abrir(m ? 'titulo-meta' : 'importe-meta');
}

$('form-meta').onsubmit = async (e) => {
  e.preventDefault();
  if (hojaMeta.ocupada()) return;
  const { centimos, error } = leerImporte($('importe-meta').value);
  if (!centimos) return hojaMeta.fallo(error || 'Escribe cuánto quieres ahorrar.', 'importe-meta');
  const nombre = $('campo-nombre-meta').value.replace(/\s+/g, ' ').trim();
  if (!nombre) return hojaMeta.fallo('Escribe un nombre.', 'campo-nombre-meta');
  const fecha = $('fecha-meta').value;
  // Una meta vencida se puede editar sin cambiar su fecha.
  if (!esFecha(fecha) || (fecha <= hoy() && fecha !== original?.fecha)) return hojaMeta.fallo('Elige una fecha futura.', 'fecha-meta');
  const antes = original;
  const meta = { ...borrador, nombre, importe: centimos, fecha };
  if (!(await hojaMeta.escribir(() => guardarMeta(meta)))) return;
  ponerMeta(meta);
  cambio();
  hecho(antes ? 'Meta cambiada' : 'Meta guardada', () => (antes ? reponer(antes) : retirar(meta.id)));
};

$('borrar-meta').onclick = async () => {
  const antes = original;
  if (!antes || hojaMeta.ocupada()) return;
  if (!(await hojaMeta.escribir(() => borrarMeta(antes.id), true))) return;
  quitarMeta(antes.id);
  history.back(); // El detalle ya no existe: se vuelve a la lista.
  hecho('Meta borrada', () => reponer(antes));
};

/* ---------- Hoja para añadir o retirar ---------- */

const hojaAporte = prepararHoja('aporte');
let aporte = null;
let signo = 1;
let meta = null; // La meta tal como estaba al abrir la hoja.
let editando = false;
let fechaPuesta = ''; // La que puso la app; si sigue igual, el usuario no la ha elegido.

function abrirAporte(a = null, s = 1) {
  const m = buscar(actual);
  if (!m || !sePuedeAbrir()) return;
  quitarHecho();
  meta = m;
  editando = Boolean(a);
  aporte = a ?? { id: crypto.randomUUID(), creado: Date.now() };
  signo = a ? Math.sign(a.importe) : s;
  const que = signo > 0 ? 'dinero añadido' : 'dinero retirado';
  $('titulo-aporte').textContent = a ? `Editar ${que}` : signo > 0 ? 'Añadir dinero' : 'Retirar dinero';
  $('nota-aporte').textContent = `${m.nombre}: ${escribirImporte(ahorrado(m))} ahorrados.`;
  $('importe-aporte').value = a ? sinEuro(a.importe) : '';
  fechaPuesta = a ? '' : hoy();
  $('fecha-aporte').value = a?.fecha ?? fechaPuesta;
  $('borrar-aporte').hidden = !a;
  hojaAporte.abrir(a ? 'titulo-aporte' : 'importe-aporte');
}

async function guardarAportes(aportes, borrando, mensaje) {
  const antes = meta;
  const nueva = { ...antes, aportes };
  try {
    comprobarMeta(nueva);
  } catch (e) {
    return hojaAporte.fallo(borrando ? 'No se puede borrar: has retirado más de lo que quedaría.' : e.message);
  }
  if (!(await hojaAporte.escribir(() => guardarMeta(nueva), borrando))) return;
  ponerMeta(nueva);
  cambio();
  hecho(mensaje, () => reponer(antes));
}

$('form-aporte').onsubmit = (e) => {
  e.preventDefault();
  if (hojaAporte.ocupada()) return;
  const { centimos, error } = leerImporte($('importe-aporte').value);
  if (!centimos) return hojaAporte.fallo(error || 'Escribe el importe.', 'importe-aporte');
  const fecha = $('fecha-aporte').value;
  if (!esFecha(fecha) || fecha > hoy()) return hojaAporte.fallo('Elige la fecha de hoy o una anterior.', 'fecha-aporte');
  const nuevo = { ...aporte, importe: signo * centimos, fecha };
  guardarAportes([...meta.aportes.filter((x) => x.id !== nuevo.id), nuevo], false,
    `${editando ? 'Cambiado' : signo > 0 ? 'Añadido' : 'Retirado'}: ${escribirImporte(centimos)}`);
};

$('borrar-aporte').onclick = () => {
  if (!editando || hojaAporte.ocupada()) return;
  guardarAportes(meta.aportes.filter((x) => x.id !== aporte.id), true, `Borrado: ${escribirImporte(Math.abs(aporte.importe))}`);
};

// Al volver otro día con la hoja abierta, cambia la fecha si no la eligió el usuario.
export function ponerAporteDeHoy() {
  if ($('hoja-aporte').open && fechaPuesta && $('fecha-aporte').value === fechaPuesta) fechaPuesta = $('fecha-aporte').value = hoy();
}

$('nueva-meta').onclick = () => abrirMeta();
$('editar-meta').onclick = () => abrirMeta(buscar(actual));
$('anadir-meta').onclick = () => abrirAporte(null, 1);
$('retirar-meta').onclick = () => abrirAporte(null, -1);
