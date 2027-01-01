// Apartado de suscripciones: coste, lista por coste, catálogo y otros cobros que se repiten.
import { estado } from './estado.js';
import { $, crear } from './ui.js';
import { escribirImporte } from './dinero.js';
import { diasEntre, fechaCorta } from './fechas.js';
import { icono, insignia } from './iconos.js';
import { SERVICIOS } from './servicios.js';
import { costeAnual, costeMensual, eventoPendiente, siguienteCobro, textoPeriodo } from './recurrencia.js';
import { normalizar } from './historial.js';
import { abrirRecurrente } from './recurrentes.js';

const PENDIENTE = {
  anadir: 'Añade su aviso',
  borrar: 'Borra su aviso',
  corregir: 'Corrige su aviso',
  confirmar: 'Confirma su aviso',
};

const siguiente = (r) => siguienteCobro(r, estado.dia);
const terminada = (r) => r.estado === 'activa' && !siguiente(r);

function cuando(r) {
  if (r.estado === 'pausada') return 'En pausa';
  if (r.estado === 'cancelada') return 'De baja';
  const f = siguiente(r);
  if (!f) return 'Terminada';
  const d = diasEntre(estado.dia, f);
  const falta = d === 0 ? ', hoy' : d === 1 ? ', mañana' : d <= 7 ? `, en\u00a0${d}\u00a0días` : '';
  return fechaCorta(f, estado.dia).replace(/ /g, '\u00a0') + falta;
}

function fila(r) {
  const li = crear('li');
  const b = crear('button', 'mov');
  b.type = 'button';
  b.dataset.recurrente = r.id;
  const mensual = r.cada === 1 && r.unidad === 'mes';
  const que = crear('span', 'que', r.nombre);
  que.append(crear('small', '', `${textoPeriodo(r)}${mensual ? '' : `, ${escribirImporte(r.importe)}`} ·\u00a0${cuando(r)}`));
  const pendiente = eventoPendiente(r, estado.dia);
  if (pendiente) que.append(crear('small', 'pendiente', PENDIENTE[pendiente]));
  const cuanto = crear('span', `cuanto ${r.tipo}`, escribirImporte(costeMensual(r), r.tipo === 'ingreso' ? '+' : ''));
  if (!mensual) cuanto.append(crear('small', '', 'al mes'));
  b.append(r.suscripcion ? insignia(r) : icono(estado.categorias.get(r.categoria)?.icono), que, cuanto);
  li.append(b);
  return li;
}

export function pintarSuscripciones() {
  const porCoste = [...estado.recurrentes].sort((a, b) => costeAnual(b) - costeAnual(a) || a.nombre.localeCompare(b.nombre, 'es'));
  const viva = (r) => r.estado === 'activa' && !terminada(r);
  const grupos = {
    suscripciones: porCoste.filter((r) => viva(r) && r.suscripcion),
    otros: porCoste.filter((r) => viva(r) && !r.suscripcion),
    pausadas: porCoste.filter((r) => r.estado === 'pausada'),
    bajas: porCoste.filter((r) => r.estado === 'cancelada' || terminada(r)),
  };
  for (const [g, lista] of Object.entries(grupos)) $(`lista-${g}`).replaceChildren(...lista.map(fila));
  const anual = grupos.suscripciones.reduce((s, r) => s + costeAnual(r), 0);
  $('coste-mes').textContent = escribirImporte(Math.round(anual / 12));
  $('coste-anio').textContent = `${escribirImporte(anual)} al año`;
  $('sin-suscripciones').hidden = grupos.suscripciones.length > 0;
  $('bloque-pausadas').hidden = !grupos.pausadas.length;
  $('bloque-bajas').hidden = !grupos.bajas.length;
}

/* ---------- Catálogo ---------- */

export function pintarCatalogo() {
  const texto = normalizar($('buscar-servicio').value);
  const tengo = new Set(estado.recurrentes.filter((r) => r.estado !== 'cancelada').map((r) => r.servicio));
  const escrito = $('buscar-servicio').value.trim();
  $('otro-servicio').textContent = escrito ? `Añadir «${escrito}»` : 'No está: añadir otro servicio';
  const grupos = new Map();
  for (const s of SERVICIOS) {
    if (!normalizar(`${s.nombre} ${s.grupo}`).includes(texto)) continue;
    if (!grupos.has(s.grupo)) grupos.set(s.grupo, []);
    grupos.get(s.grupo).push(s);
  }
  $('servicios').replaceChildren(...[...grupos].map(([grupo, lista]) => {
    const s = crear('section');
    const r = crear('div', 'servicios');
    for (const x of lista) {
      const b = crear('button', 'servicio');
      b.type = 'button';
      b.append(insignia({ servicio: x.id }), crear('span', '', x.nombre));
      if (tengo.has(x.id)) b.append(crear('small', '', 'Ya añadido'));
      b.onclick = () => abrirRecurrente(null, { suscripcion: true, servicio: x.id, nombre: x.nombre, grupo: x.grupo });
      r.append(b);
    }
    s.append(crear('h2', '', grupo), r);
    return s;
  }));
  if (!grupos.size) $('servicios').append(crear('p', 'vacio', 'No está en el catálogo.'));
}

export function entrarCatalogo() {
  $('buscar-servicio').value = '';
  pintarCatalogo();
}

$('buscar-servicio').oninput = pintarCatalogo;
$('buscar-servicio').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('otro-servicio').onclick = () => abrirRecurrente(null, { suscripcion: true, servicio: null, nombre: $('buscar-servicio').value.trim() });
$('nuevo-recurrente').onclick = () => abrirRecurrente(null, { suscripcion: false });
