// Genera el evento de calendario (.ics) de una suscripción y lo abre en Calendario.
import { partes } from './fechas.js';
import { escribirImporte } from './dinero.js';

const escapar = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// RFC 5545: ninguna línea de más de 75 octetos.
function plegar(linea) {
  const cod = new TextEncoder();
  let salida = '';
  let largo = 0;
  for (const c of linea) {
    const n = cod.encode(c).length;
    if (largo + n > 73) {
      salida += '\r\n ';
      largo = 1;
    }
    salida += c;
    largo += n;
  }
  return salida;
}

// Día 29, 30 o 31: en los meses cortos cae el último día y luego vuelve al original.
export function regla({ cada, unidad, dia, fin }, fecha) {
  const { mes } = partes(fecha);
  const partesRegla = [`FREQ=${{ semana: 'WEEKLY', mes: 'MONTHLY', anio: 'YEARLY' }[unidad]}`];
  if (cada > 1) partesRegla.push(`INTERVAL=${cada}`);
  if (dia > 28 && (unidad === 'mes' || (unidad === 'anio' && mes === 2))) {
    const dias = [];
    for (let d = 28; d <= dia; d++) dias.push(d);
    if (unidad === 'anio') partesRegla.push('BYMONTH=2');
    partesRegla.push(`BYMONTHDAY=${dias.join(',')}`, 'BYSETPOS=-1');
  }
  if (fin) partesRegla.push(`UNTIL=${fin.replace(/-/g, '')}T235959`);
  return partesRegla.join(';');
}

// Evento a las 10:00 del día de cobro, con alerta los días antes que se pidan, también a las 10:00.
export function eventoDe(r, fecha, ahora = new Date()) {
  const dia = fecha.replace(/-/g, '');
  const titulo = `${r.nombre}: ${escribirImporte(r.importe).replace('\u00a0', ' ')}`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//asitorres//Gastos//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    // Identificador nuevo cada vez: el evento corregido no choca con el que se ha borrado.
    `UID:${r.id}-${ahora.getTime()}@gastos`,
    `DTSTAMP:${ahora.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    // Sin zona horaria: son las 10:00 allí donde esté el iPhone.
    `DTSTART:${dia}T100000`,
    `DTEND:${dia}T101500`,
    `RRULE:${regla(r, fecha)}`,
    `SUMMARY:${escapar(titulo)}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapar(titulo)}`,
    `TRIGGER:-P${r.aviso}D`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].map(plegar).join('\r\n');
}

// Abre el evento en Calendario.
export async function abrirEnCalendario(texto, nombre) {
  // iOS reconoce mejor un evento con dirección propia. La sirve el service worker, sin salir del iPhone.
  if (!navigator.serviceWorker?.controller) throw new Error('El uso sin conexión aún se está preparando. Cierra la app, ábrela y repite.');
  const url = new URL(`evento/${Date.now()}.ics`, document.baseURI).href;
  await caches.delete('gastos-evento');
  const cache = await caches.open('gastos-evento');
  await cache.put(url, new Response(texto, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `inline; filename="${nombre}"` },
  }));
  location.assign(url);
}
