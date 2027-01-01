// Genera un evento de calendario (.ics) que se repite cada mes, a las 10:00, con alerta.
import { partes } from './fechas.js';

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
export function reglaMensual(dia) {
  if (dia <= 28) return 'FREQ=MONTHLY';
  const dias = [];
  for (let d = 28; d <= dia; d++) dias.push(d);
  return `FREQ=MONTHLY;BYMONTHDAY=${dias.join(',')};BYSETPOS=-1`;
}

export function eventoMensual({ uid, titulo, fecha, diasAntes, ahora = new Date() }) {
  const dia = fecha.replace(/-/g, '');
  const sello = ahora.toISOString().replace(/[-:]|\.\d{3}/g, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//asitorres//Gastos//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${sello}`,
    // Sin zona horaria: son las 10:00 allí donde esté el iPhone.
    `DTSTART:${dia}T100000`,
    `DTEND:${dia}T101500`,
    `RRULE:${reglaMensual(partes(fecha).dia)}`,
    `SUMMARY:${escapar(titulo)}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapar(titulo)}`,
    `TRIGGER:-P${diasAntes}D`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].map(plegar).join('\r\n');
}

// Abre el evento en Calendario. Lo usarán las suscripciones.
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
