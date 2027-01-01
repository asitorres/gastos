// Lista de movimientos agrupada por días. Se pinta por tandas: con 5.000 sigue siendo fluida.
import { estado } from './estado.js';
import { crear } from './ui.js';
import { icono, insignia } from './iconos.js';
import { escribirImporte } from './dinero.js';
import { diasEntre, nombreDia, tituloMes } from './fechas.js';

const TANDA = 60;

export function crearLista(contenedor, { meses = false, cuantoFalta = false } = {}) {
  const cuerpo = crear('div');
  const fin = crear('div');
  contenedor.append(cuerpo, fin);

  let orden = [];
  let i = 0;
  let fecha;
  let mes;
  let ul;
  let nuevo;

  function tanda(cuantos) {
    const hasta = Math.min(i + cuantos, orden.length);
    for (; i < hasta; i++) {
      const m = orden[i];
      if (m.fecha !== fecha) {
        fecha = m.fecha;
        if (meses && fecha.slice(0, 7) !== mes) {
          mes = fecha.slice(0, 7);
          cuerpo.append(crear('h2', 'mes', tituloMes(fecha)));
        }
        const s = crear('section', 'dia');
        s.append(crear('h3', '', nombreDia(fecha, estado.dia) + (cuantoFalta ? faltan(fecha) : '')), (ul = crear('ul')));
        cuerpo.append(s);
      }
      ul.append(fila(m, m.id === nuevo));
    }
  }

  function seguir() {
    if (i >= orden.length || !contenedor.offsetParent) return;
    if (fin.getBoundingClientRect().top > innerHeight + 800) return;
    tanda(TANDA);
    // Si el final sigue a la vista, el observador no vuelve a avisar: se continúa aquí.
    requestAnimationFrame(seguir);
  }
  new IntersectionObserver(seguir, { rootMargin: '800px' }).observe(fin);

  return {
    // Con conservar, la lista se repinta sin moverse del sitio.
    pintar(movimientos, { resaltar, conservar = false } = {}) {
      const ancla = conservar && contenedor.offsetParent ? primeraVisible(cuerpo, movimientos) : null;
      const antes = ancla && i;
      orden = movimientos;
      nuevo = resaltar;
      i = 0;
      fecha = mes = undefined;
      cuerpo.replaceChildren();
      tanda(Math.max(TANDA, antes || 0));
      if (ancla) {
        // Dos pasadas: la primera hace que se midan los días que entran en pantalla.
        for (let n = 0; n < 2; n++) {
          const b = cuerpo.querySelector(`[data-id="${CSS.escape(ancla.id)}"]`);
          if (b) scrollBy(0, b.getBoundingClientRect().top - ancla.y);
        }
      }
    },
  };
}

function primeraVisible(cuerpo, movimientos) {
  const quedan = new Set(movimientos.map((m) => m.id));
  // Primero por días: medir las filas que no se ven obligaría a calcularlas todas.
  for (const s of cuerpo.querySelectorAll('.dia')) {
    if (s.getBoundingClientRect().bottom < 0) continue;
    for (const b of s.querySelectorAll('.mov')) {
      const y = b.getBoundingClientRect().top;
      if (y >= 0 && quedan.has(b.dataset.id)) return { id: b.dataset.id, y };
    }
  }
  return null;
}

function faltan(fecha) {
  const d = diasEntre(estado.dia, fecha);
  return d > 1 ? ` · en ${d} días` : '';
}

export function fila(m, nueva, marcarPrevisto = false) {
  const c = estado.categorias.get(m.categoria);
  const li = crear('li');
  const b = crear('button', nueva ? 'mov nuevo' : 'mov');
  b.type = 'button';
  // Un cobro previsto aún no es un movimiento: al tocarlo se abre la suscripción.
  if (m.previsto) b.dataset.recurrente = m.recurrente;
  else b.dataset.id = m.id;
  const categoria = c?.nombre ?? 'Sin categoría';
  const repetido = m.recurrente && m.nota;
  const que = crear('span', 'que', repetido ? m.nota : categoria);
  const detalle = [repetido ? categoria !== m.nota && categoria : m.nota, marcarPrevisto && m.fecha > estado.dia && 'Previsto'].filter(Boolean).join(' · ');
  if (detalle) que.append(crear('small', '', detalle));
  b.append(m.servicio || m.color ? insignia({ ...m, nombre: m.nota }) : icono(c?.icono), que, crear('span', `cuanto ${m.tipo}`, escribirImporte(m.importe, m.tipo === 'ingreso' ? '+' : '−')));
  li.append(b);
  return li;
}
