// Lista de movimientos agrupada por días. Se pinta por tandas: con 5.000 sigue siendo fluida.
import { estado } from './estado.js';
import { crear } from './ui.js';
import { distintivo } from './iconos.js';
import { escribirImporte } from './dinero.js';
import { cuandoLlega, fechaCorta, nombreDia, tituloMes } from './fechas.js';
import { textoPeriodo } from './recurrencia.js';

const TANDA = 60;

export function crearLista(contenedor, { meses = false } = {}) {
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
        s.append(crear('h3', '', nombreDia(fecha, estado.dia)), (ul = crear('ul')));
        cuerpo.append(s);
      }
      ul.append(fila(m, m.id === nuevo));
      // Alto previsto del día mientras no se ve: sin él, la lista salta al repintarse.
      ul.parentElement.style.setProperty('--filas', ul.childElementCount);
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

// Fila suelta, sin cabecera de día: nombre y cuándo a la izquierda; importe y cada cuánto, o la categoría, a la derecha.
export function filaSuelta(m, nueva) {
  const c = estado.categorias.get(m.categoria);
  const r = m.recurrente && estado.recurrentes.find((x) => x.id === m.recurrente);
  const li = crear('li');
  const b = crear('button', nueva ? 'mov nuevo' : 'mov');
  b.type = 'button';
  if (m.previsto) b.dataset.recurrente = m.recurrente;
  else b.dataset.id = m.id;
  const que = crear('span', 'que');
  const futuro = m.fecha >= estado.dia;
  que.append(crear('span', 'nombre', m.nota || c?.nombre || 'Sin categoría'), crear('small', '', futuro ? cuandoLlega(m.fecha, estado.dia) : nombreDia(m.fecha, estado.dia) === 'Ayer' ? 'Ayer' : fechaCorta(m.fecha, estado.dia)));
  const cuanto = crear('span', `cuanto ${m.tipo}`, escribirImporte(m.importe, m.tipo === 'ingreso' ? '+' : '−'));
  const detalle = r ? textoPeriodo(r) : m.nota ? c?.nombre : '';
  if (detalle) cuanto.append(crear('small', '', detalle));
  b.append(distintivo({ ...m, nombre: m.nota }, c), que, cuanto);
  li.append(b);
  return li;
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
  b.append(distintivo({ ...m, nombre: m.nota }, c), que, crear('span', `cuanto ${m.tipo}`, escribirImporte(m.importe, m.tipo === 'ingreso' ? '+' : '−')));
  li.append(b);
  return li;
}
