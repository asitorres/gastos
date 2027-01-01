import { servicio } from './servicios.js';

// Iconos propios, dibujados con trazos en una caja de 24x24.
const TRAZOS = {
  cesta: 'M3.5 10h17l-1.8 9.2H5.3zM8 10l3-6M16 10l-3-6M9.5 13.5v2.5M14.5 13.5v2.5',
  cubiertos: 'M6 4v5a2.5 2.5 0 0 0 5 0V4M8.500 4v16M17 20v-6h-2.500V8c0-2.500 1-4 2.500-4z',
  coche: 'M4 16v-4l2-5.500h12l2 5.500v4zM4 12h16M6 16v2.500M18 16v2.500M7.500 14h.01M16.500 14h.01',
  casa: 'M4 11l8-6.500 8 6.500M6 9.500V19.500h12V9.500M10 19.500v-5h4v5',
  salud: 'M9.500 4.500h5v5h5v5h-5v5h-5v-5h-5v-5h5z',
  entrada: 'M4 7h16v3.500a1.500 1.500 0 0 0 0 3V17H4v-3.500a1.500 1.500 0 0 0 0-3zM14 7v2M14 11v2M14 15v2',
  bolsa: 'M5.500 8.500h13l1 11h-15zM9 11V7.500a3 3 0 0 1 6 0V11',
  puntos: 'M4.5 12a1.3 1.3 0 1 0 2.600 0 1.300 1.300 0 1 0-2.600 0M10.700 12a1.300 1.300 0 1 0 2.600 0 1.300 1.300 0 1 0-2.600 0M16.900 12a1.300 1.300 0 1 0 2.600 0 1.300 1.300 0 1 0-2.600 0',
  billete: 'M3.500 7h17v10h-17zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M6.500 12h.01M17.500 12h.01',
  vuelta: 'M9 5L4.500 9.500 9 14M4.500 9.500H14a5 5 0 0 1 0 10h-3',
  regalo: 'M4.500 11.500h15v8h-15zM3.500 8h17v3.500h-17zM12 8v11.500M12 8C9 8 7.500 6.800 7.500 5.500S11 3.500 12 8c1-4.500 4.500-3.800 4.500-2.500S15 8 12 8',
  avion: 'M12 3.500c1 0 1.500 1 1.500 2.500v3.500l7 4v2l-7-2v3.500l2 1.500v1.500l-3.500-1-3.500 1v-1.500l2-1.500v-3.500l-7 2v-2l7-4V6c0-1.500.5-2.500 1.500-2.500z',
  libro: 'M12 6.500C10 5 7 4.800 4 5.200v13c3-.4 6-.2 8 1.300 2-1.500 5-1.700 8-1.300v-13c-3-.4-6-.2-8 1.300zM12 6.500v13',
  movil: 'M7.500 3.500h9v17h-9zM11 17.500h2',
  ropa: 'M9 4.500L4 7.500l1.500 4L8 10.500v9h8v-9l2.500 1 1.500-4-5-3a3 3 0 0 1-6 0z',
  mascota: 'M12 12c-2.500 0-5 3-5 5.200 0 1.500 1 2.300 2.500 2.300 1 0 1.700-.5 2.500-.5s1.500.5 2.500.5c1.500 0 2.500-.8 2.500-2.300C17 15 14.500 12 12 12zM5.500 10.500v1M9.500 6v1.500M14.500 6v1.500M18.500 10.500v1',
  deporte: 'M3.500 12h17M7 7.500v9M17 7.500v9M4.500 9.500v5M19.500 9.500v5',
  luz: 'M13 3.500L6 13.500h5.500L11 20.500l7-10h-5.500z',
  herramienta: 'M14.500 9.500L5 19M19.500 7.500a4 4 0 0 1-5.500 4.500 4 4 0 0 1 3-7.500l-1.500 3 1.500 1.500z',
  musica: 'M9 17.500V5.500l10-2v12M9 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0M19 15.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0',
  cafe: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10.500h1.500a2.500 2.500 0 0 1 0 5H16M8.500 3.500V6M12.500 3.500V6',
  estudios: 'M12 5L2.500 9.500 12 14l9.500-4.500zM6.500 11.500V16c3 2.500 8 2.500 11 0v-4.500M21.500 9.500V15',
  hucha: 'M4 12a7 5.500 0 0 1 7-5.500h3l3-2v3.300c1 .8 1.700 1.700 2 2.700h1.500v4H19c-.5 1-1.200 1.700-2 2.300v2.700h-3V18h-3v1.500H8v-2.300C5.500 16.200 4 14.300 4 12zM15.500 11h.01',
  volver: 'M14.500 5.500L8 12l6.500 6.500',
  seguir: 'M9.500 5.500L16 12l-6.500 6.500',
  calendario: 'M4.500 6.500h15v13h-15zM4.500 10.500h15M8.500 4v4M15.500 4v4',
  repetir: 'M5 11V9.500a3 3 0 0 1 3-3h10M15.500 3.500l3 3-3 3M19 13v1.500a3 3 0 0 1-3 3H6M8.500 20.500l-3-3 3-3',
  lista: 'M4 7h.01M4 12h.01M4 17h.01M8.500 7H20M8.500 12H20M8.500 17H20',
  inicio: 'M3.500 17h17M7 17v-4M12 17V6M17 17v-7',
  mas: 'M12 5v14M5 12h14',
  ajustes: 'M4 8h9M17 8h3M15 10.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400M4 16h3M11 16h9M9 18.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400',
};

// Los que se pueden elegir para una categoría.
export const ELEGIBLES = Object.keys(TRAZOS).filter((n) => !['inicio', 'mas', 'ajustes', 'volver', 'seguir', 'lista', 'calendario'].includes(n));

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
  if (s?.logo) {
    const g = svg('svg', { viewBox: '0 0 24 24' });
    g.append(svg('use', { href: `iconos/servicios.svg#${s.id}` }));
    e.append(g);
  } else {
    e.textContent = (s?.nombre ?? nombre ?? '?').trim().charAt(0).toUpperCase();
  }
  return e;
}

export function icono(nombre) {
  const s = svg('svg', { viewBox: '0 0 24 24', class: `icono icono-${nombre}`, 'aria-hidden': 'true' });
  s.append(svg('path', { d: TRAZOS[nombre] || TRAZOS.puntos }));
  return s;
}
