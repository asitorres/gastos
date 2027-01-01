// Las fechas se guardan como texto AAAA-MM-DD, en la hora local del iPhone.

const dos = (n) => String(n).padStart(2, '0');

export const aTexto = (d) => `${String(d.getFullYear()).padStart(4, '0')}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const hoy = () => aTexto(new Date());

export function partes(fecha) {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return { anio, mes, dia };
}

// Mediodía: así un cambio de hora nunca mueve el día.
export function aFecha(fecha) {
  const { anio, mes, dia } = partes(fecha);
  return new Date(anio, mes - 1, dia, 12);
}

export const diasDelMes = (anio, mes) => new Date(anio, mes, 0, 12).getDate();

export function esFecha(fecha) {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const { anio, mes, dia } = partes(fecha);
  return anio >= 1970 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasDelMes(anio, mes);
}

export function sumarDias(fecha, dias) {
  const d = aFecha(fecha);
  d.setDate(d.getDate() + dias);
  return aTexto(d);
}

const fMes = new Intl.DateTimeFormat('es-ES', { month: 'long' });
const fDia = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export const nombreMes = (fecha) => fMes.format(aFecha(fecha));
export const tituloMes = (fecha) => `${mayuscula(nombreMes(fecha))} ${partes(fecha).anio}`;

export function nombreDia(fecha, ref = hoy()) {
  if (fecha === ref) return 'Hoy';
  if (fecha === sumarDias(ref, -1)) return 'Ayer';
  if (fecha === sumarDias(ref, 1)) return 'Mañana';
  const texto = mayuscula(fDia.format(aFecha(fecha)));
  const { anio } = partes(fecha);
  return anio === partes(ref).anio ? texto : `${texto} de ${anio}`;
}

// Días enteros entre dos fechas (b - a).
export const diasEntre = (a, b) => Math.round((aFecha(b) - aFecha(a)) / 86_400_000);

export function mesAnterior(mes) {
  const [anio, m] = mes.split('-').map(Number);
  return m === 1 ? `${anio - 1}-12` : `${anio}-${dos(m - 1)}`;
}

const fCorta = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });

// "3 feb" o, si es de otro año, "3 feb 2028"
export function fechaCorta(fecha, ref = hoy()) {
  const t = fCorta.format(aFecha(fecha)).replace('.', '');
  return partes(fecha).anio === partes(ref).anio ? t : `${t} ${partes(fecha).anio}`;
}

export function sumarMeses(mes, n) {
  const [anio, m] = mes.split('-').map(Number);
  const i = anio * 12 + m - 1 + n;
  return `${Math.floor(i / 12)}-${dos((i % 12) + 1)}`;
}

// "Hoy", "Mañana", "En 9 días" o, si falta más de dos semanas, "3 feb"
export function cuandoLlega(fecha, ref = hoy()) {
  const d = diasEntre(ref, fecha);
  if (d === 0) return 'Hoy';
  if (d === 1) return 'Mañana';
  return d > 1 && d <= 14 ? `En ${d} días` : fechaCorta(fecha, ref);
}
