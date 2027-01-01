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
  inicio: 'M3.500 17h17M7 17v-4M12 17V6M17 17v-7',
  mas: 'M12 5v14M5 12h14',
  ajustes: 'M4 8h9M17 8h3M15 10.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400M4 16h3M11 16h9M9 18.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400',
};

const NS = 'http://www.w3.org/2000/svg';

export function svg(nombre, atributos = {}) {
  const e = document.createElementNS(NS, nombre);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}

export function icono(nombre) {
  const s = svg('svg', { viewBox: '0 0 24 24', class: 'icono', 'aria-hidden': 'true' });
  s.append(svg('path', { d: TRAZOS[nombre] || TRAZOS.puntos }));
  return s;
}
