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
  carrito: 'M3.5 5H6l2 10h9.500l2-7H6.600M8 19a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M15 19a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0',
  pizza: 'M4 6.500c5-2.5 11-2.5 16 0L12 20.500zM5.3 9c4.2-2 9.2-2 13.4 0M10.5 12h.01M13.5 13.500h.01',
  copa: 'M6.5 4h11l-.8 5a4.8 4.8 0 0 1-9.4 0zM12 13v6.500M8.5 19.500h7',
  cigarro: 'M3.5 14.500h13V18h-13zM12.5 14.500V18M19.5 14.500V18M19.5 11.500c0-2.5-3-2-3-5',
  llave: 'M4 15.500a4 4 0 1 0 8 0 4 4 0 1 0-8 0M10.8 12.700L19.5 4M16.5 7l2.5 2.500M13.5 10l2 2',
  banco: 'M3.5 9.500L12 4l8.5 5.500zM6 12.500V17M10 12.500V17M14 12.500V17M18 12.500V17M3.5 20h17',
  edificio: 'M6 20V4h12v16M3.5 20h17M10 8h.01M14 8h.01M10 12h.01M14 12h.01M10.5 20v-4h3v4',
  agua: 'M12 3.500c3.5 4.5 6 7.3 6 10.500a6 6 0 0 1-12 0c0-3.2 2.5-6 6-10.500z',
  fuego: 'M12.5 3.500c.5 4 5 5.5 5 10.500a5.5 5.5 0 0 1-11 0c0-2 .8-3.5 2-4.5.3 1.5 1 2.3 2 2.5-.5-3 .5-6 2-8.500z',
  wifi: 'M3.5 9.500a12 12 0 0 1 17 0M6.5 13a8 8 0 0 1 11 0M9.5 16.300a4 4 0 0 1 5 0M12 19.500h.01',
  sofa: 'M6 11V8a2.5 2.5 0 0 1 2.5-2.500h7A2.5 2.5 0 0 1 18 8v3M3.5 12.500a1.8 1.8 0 0 1 3.5 0V14h10v-1.500a1.8 1.8 0 0 1 3.5 0V18h-17zM6 18v1.500M18 18v1.5',
  lavadora: 'M5.5 3.500h13v17h-13zM5.5 7.500h13M8 5.500h.01M8.5 14a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0',
  escoba: 'M19.5 4L12 11.500M9 10l5 5c-1.5 3-4.5 5-9.5 5C6 18 6.5 13.5 9 10zM8.5 20l2-3',
  planta: 'M12 20V11M12 14.500c0-4-2.5-6-7-6 0 4.5 2.5 6 7 6zM12 11c0-4 2.5-6.5 7-6.5 0 4.5-2.5 6.5-7 6.500zM8 20h8',
  surtidor: 'M5 20V5.500A1.5 1.5 0 0 1 6.5 4H12a1.5 1.5 0 0 1 1.5 1.500V20M3.5 20H15M7.5 7.500H11v3H7.500zM13.5 12H15a1.5 1.5 0 0 1 1.5 1.500V16a1.8 1.8 0 0 0 3.5 0V9l-3-3',
  enchufe: 'M9 3.500V8M15 3.500V8M6.5 8h11v3a5.5 5.5 0 0 1-11 0zM12 16.500v4',
  autobus: 'M5 4.500h14V17H5zM5 12h14M8 17v2.500M16 17v2.500M8 14.500h.01M16 14.500h.01',
  taxi: 'M4 17.500v-4L6 9h12l2 4.500v4zM4 13.500h16M6 17.500v2M18 17.500v2M9.5 9V5.500h5V9M7.5 15.500h.01M16.5 15.500h.01',
  parking: 'M4.5 4.500h15v15h-15zM10 16.500v-9h2.800a2.6 2.6 0 0 1 0 5.200H10',
  carretera: 'M8.5 4L4 20M15.5 4L20 20M12 5v2.500M12 10.500v3M12 16.500V19',
  bici: 'M2.5 15.500a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M14.5 15.500a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M6 15.500L9 9h6l3 6.500M9 9l3 6.500H6M12 15.500L15 9l-1-3h2.500M7.5 6.500h3L9 9',
  pastilla: 'M6 18a4.1 4.1 0 0 1 0-5.800L12.2 6a4.1 4.1 0 0 1 5.8 5.800L11.8 18A4.1 4.1 0 0 1 6 18zM9 9l6 6',
  diente: 'M12 6C10 4.5 6 4 6 8.500c0 3 1.5 4 1.7 7 .2 2.5.8 4 1.8 4s1-5 2.5-5 1.5 5 2.5 5 1.6-1.5 1.8-4c.2-3 1.7-4 1.7-7C18 4 14 4.5 12 6z',
  gafas: 'M3 14.500a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M14 14.500a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M10 14c1-1 3-1 4 0M3 14l2-7M21 14l-2-7',
  bocadillo: 'M4 5h16v11.500h-8L8 20.500v-4H4zM8 9h8M8 12.500h5',
  tijeras: 'M4.5 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M4.5 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M9 8.500L20 17M9 15.500L20 7',
  labial: 'M8.5 13h7v7h-7zM10 13V7l4-3v9',
  zapato: 'M3.5 7.500V16h17c0-3-2-4-5-4.500L10.5 8c-1.5 1.5-4.5 1.5-7-.5zM3.5 16v2.500h17V16M12.5 12l1.5-1.5',
  ordenador: 'M5 5h14v10.500H5zM2.5 19h19',
  cama: 'M3.5 6v13M3.5 16h17v3M20.5 16v-3a3 3 0 0 0-3-3H11v6M5.7 12.500a1.7 1.7 0 1 0 3.4 0 1.7 1.7 0 1 0-3.4 0',
  mando: 'M7.5 8h9a4.5 4.5 0 0 1 4.3 3.800l.7 4c.4 2.2-2 3.2-3.4 1.500L15.5 15h-7l-2.6 2.300c-1.4 1.7-3.8.7-3.4-1.500l.7-4A4.5 4.5 0 0 1 7.5 8zM8.5 10v3M7 11.500h3M15.5 11.500h.01',
  balon: 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 8.500l3.3 2.4-1.3 3.900h-4l-1.3-3.900zM12 4v4.500M15.3 10.900l4.3-1.300M14 14.800l2.7 3.600M10 14.800l-2.7 3.600M8.7 10.900L4.4 9.6',
  paleta: 'M12 4a8 8 0 1 0 0 16c1.5 0 2-1 1.5-2-.6-1.3.2-2.5 1.5-2.500h2a3 3 0 0 0 3-3C20 7.5 16.5 4 12 4zM8 12h.01M10 8h.01M14.5 8h.01',
  dado: 'M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01',
  persona: 'M8.5 7.500a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M5.5 20v-1a6.5 6.5 0 0 1 13 0v1',
  mochila: 'M6 20v-9.500a6 6 0 0 1 12 0V20zM9.5 5V3.500h5V5M9 20v-5.500h6V20M9.5 10.500h5',
  corazon: 'M12 19.500S4 14.5 4 9.300A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.300c0 5.2-8 10.2-8 10.200z',
  escudo: 'M12 3.500l7 2.500v5.500c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2.2 2.200L15 10.4',
  recibo: 'M6 3.500h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.500zM9 8h6M9 12h6',
  tarjeta: 'M3.5 6h17v12h-17zM3.5 10h17M7 14.500h3',
  porcentaje: 'M6 18L18 6M5.5 7.500a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14.5 16.500a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  alerta: 'M12 4L2.5 19.500h19zM12 10v4.500M12 17h.01',
  inversion: 'M3.5 17l6-6 4 4 7-8M15.5 7h5v5',
  maletin: 'M3.5 8h17v11h-17zM9 8V5h6v3M3.5 13h17',
  estrella: 'M12 4l2.5 5.2 5.7.8-4.1 4 1 5.700L12 17l-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  etiqueta: 'M4 4.500h7.500l8.5 8.5-7 7-8.5-8.500zM8 8.500h.01',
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
export const ELEGIBLES = Object.keys(TRAZOS).filter((n) => !['grafica', 'mas', 'ajustes', 'volver', 'seguir', 'calendario', 'lapiz', 'cerrar', 'sube', 'baja'].includes(n));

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
  if (COLORES.includes(categoria?.color)) e.style.backgroundColor = e.style.borderColor = categoria.color;
  return e;
}

// El icono de una categoría, con su color si lo tiene.
export function iconoDe(categoria) {
  const i = icono(categoria?.icono);
  tenir(i, categoria);
  return i;
}

// Nombre para las casillas: con una palabra larga, letra algo menor para no partirla.
export function rotulo(nombre) {
  const s = document.createElement('span');
  s.textContent = nombre;
  if (nombre.split(' ').some((p) => p.length > 11)) s.className = 'larga';
  return s;
}

export function tenir(elemento, categoria) {
  if (!COLORES.includes(categoria?.color)) return;
  elemento.classList.add('tenido');
  elemento.style.setProperty('--tinte', categoria.color);
}

export function icono(nombre) {
  const s = svg('svg', { viewBox: '0 0 24 24', class: `icono icono-${nombre}`, 'aria-hidden': 'true' });
  s.append(svg('path', { d: TRAZOS[nombre] || TRAZOS.puntos }));
  return s;
}
