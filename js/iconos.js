import { servicio } from './servicios.js';

// Iconos propios, dibujados con trazos en una caja de 24x24.
const TRAZOS = {
  cesta: 'M3.5 10h17l-1.8 9.2H5.3zM8 10l3-6M16 10l-3-6M9.5 13.5v2.5M14.5 13.5v2.5',
  cubiertos: 'M6 4v5a2.5 2.5 0 0 0 5 0V4M8.5 4v16M17 20v-6h-2.5V8c0-2.5 1-4 2.5-4z',
  coche: 'M4 16v-4l2-5.5h12l2 5.5v4zM4 12h16M6 16v2.5M18 16v2.5M7.5 14h.01M16.5 14h.01',
  casa: 'M4 11l8-6.5 8 6.5M6 9.5V19.5h12V9.5M10 19.5v-5h4v5',
  salud: 'M9.5 4.5h5v5h5v5h-5v5h-5v-5h-5v-5h5z',
  entrada: 'M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3zM14 7v2M14 11v2M14 15v2',
  bolsa: 'M5.5 8.5h13l1 11h-15zM9 11V7.5a3 3 0 0 1 6 0V11',
  puntos: 'M4.5 12a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0M10.7 12a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0M16.9 12a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0',
  billete: 'M3.5 7h17v10h-17zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6.5 12h.01M17.5 12h.01',
  vuelta: 'M9 5L4.5 9.5 9 14M4.5 9.5H14a5 5 0 0 1 0 10h-3',
  regalo: 'M4.5 11.5h15v8h-15zM3.5 8h17v3.5h-17zM12 8v11.5M12 8C9 8 7.5 6.8 7.5 5.5S11 3.5 12 8c1-4.5 4.5-3.8 4.5-2.5S15 8 12 8',
  avion: 'M12 3.5c1 0 1.5 1 1.5 2.5v3.5l7 4v2l-7-2v3.5l2 1.5v1.5l-3.5-1-3.5 1v-1.5l2-1.5v-3.5l-7 2v-2l7-4V6c0-1.5.5-2.5 1.5-2.5z',
  libro: 'M12 6.5C10 5 7 4.8 4 5.2v13c3-.4 6-.2 8 1.3 2-1.5 5-1.7 8-1.3v-13c-3-.4-6-.2-8 1.3zM12 6.5v13',
  movil: 'M7.5 3.5h9v17h-9zM11 17.5h2',
  ropa: 'M9 4.5L4 7.5l1.5 4L8 10.5v9h8v-9l2.5 1 1.5-4-5-3a3 3 0 0 1-6 0z',
  mascota: 'M12 12c-2.5 0-5 3-5 5.2 0 1.5 1 2.3 2.5 2.3 1 0 1.7-.5 2.5-.5s1.5.5 2.5.5c1.5 0 2.5-.8 2.5-2.3C17 15 14.5 12 12 12zM5.5 10.5v1M9.5 6v1.5M14.5 6v1.5M18.5 10.5v1',
  deporte: 'M3.5 12h17M7 7.5v9M17 7.5v9M4.5 9.5v5M19.5 9.5v5',
  luz: 'M13 3.5L6 13.5h5.5L11 20.5l7-10h-5.5z',
  herramienta: 'M14.5 9.5L5 19M19.5 7.5a4 4 0 0 1-5.5 4.5 4 4 0 0 1 3-7.5l-1.5 3 1.5 1.5z',
  musica: 'M9 17.5V5.5l10-2v12M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  cafe: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5V6M12.5 3.5V6',
  estudios: 'M12 5L2.5 9.5 12 14l9.5-4.5zM6.5 11.5V16c3 2.5 8 2.5 11 0v-4.5M21.5 9.5V15',
  hucha: 'M4 12a7 5.5 0 0 1 7-5.5h3l3-2v3.3c1 .8 1.7 1.7 2 2.7h1.5v4H19c-.5 1-1.2 1.7-2 2.3v2.7h-3V18h-3v1.5H8v-2.3C5.5 16.2 4 14.3 4 12zM15.5 11h.01',
  volver: 'M14.5 5.5L8 12l6.5 6.5',
  seguir: 'M9.5 5.5L16 12l-6.5 6.5',
  calendario: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4',
  repetir: 'M5 11V9.5a3 3 0 0 1 3-3h10M15.5 3.5l3 3-3 3M19 13v1.5a3 3 0 0 1-3 3H6M8.5 20.5l-3-3 3-3',
  grafica: 'M3.5 17h17M7 17v-4M12 17V6M17 17v-7',
  reloj: 'M4.5 5v4.5H9M4.8 9.5A8 8 0 1 1 4 13M12 8.5V13l3 2',
  lapiz: 'M5 19l.8-3.8L15.5 5.5l3 3L8.8 18.2zM13.5 7.5l3 3',
  cerrar: 'M6 6l12 12M18 6L6 18',
  sube: 'M12 19V5M6 11l6-6 6 6',
  baja: 'M12 5v14M6 13l6 6 6-6',
  mas: 'M12 5v14M5 12h14',
  ajustes: 'M4 8h9M17 8h3M15 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4M4 16h3M11 16h9M9 18.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4',
};

// Los que se pueden elegir para una categoría.
export const ELEGIBLES = Object.keys(TRAZOS).filter((n) => !['grafica', 'mas', 'ajustes', 'volver', 'seguir', 'calendario', 'reloj', 'lapiz', 'cerrar', 'sube', 'baja'].includes(n));

// Para suscripciones que no están en el catálogo. Todos dan al menos 4,5:1 con letra blanca.
export const COLORES = ['#4A6FD6', '#8055D6', '#B8468F', '#0F7C8A', '#A35A12', '#66666E'];

const NS = 'http://www.w3.org/2000/svg';

export function svg(nombre, atributos = {}) {
  const e = document.createElementNS(NS, nombre);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}

// Círculo con el logo del servicio. Sin logo, la inicial sobre un color.
export function insignia({ servicio: id, color, nombre }) {
  const s = servicio(id);
  const e = document.createElement('span');
  e.className = 'insignia';
  e.setAttribute('aria-hidden', 'true');
  e.style.backgroundColor = s?.fondo ?? (COLORES.includes(color) ? color : COLORES[0]);
  e.style.color = s?.tinta ?? '#fff';
  if (s && !s.sinLogo) {
    const g = svg('svg', { viewBox: '0 0 24 24' });
    g.append(svg('use', { href: `iconos/servicios.svg#${s.id}` }));
    e.append(g);
  } else {
    e.textContent = (s?.nombre ?? nombre ?? '?').trim().charAt(0).toUpperCase();
  }
  return e;
}

// Círculo de un movimiento o un cobro: el logo o el color del servicio y, si no tiene, el icono de la categoría.
export function distintivo(x, categoria) {
  if (x.servicio || x.color) return insignia(x);
  const e = document.createElement('span');
  e.className = 'insignia contorno';
  e.setAttribute('aria-hidden', 'true');
  e.append(icono(categoria?.icono));
  return e;
}

export function icono(nombre) {
  const s = svg('svg', { viewBox: '0 0 24 24', class: `icono icono-${nombre}`, 'aria-hidden': 'true' });
  s.append(svg('path', { d: TRAZOS[nombre] || TRAZOS.puntos }));
  return s;
}
