// Pruebas de cálculo, fechas y eventos. Las lanza pruebas/ejecutar.py.
import { escribirImporte, leerImporte, MAXIMO } from '../js/dinero.js';
import { aTexto, diasDelMes, esFecha, nombreDia, sumarDias, tituloMes } from '../js/fechas.js';
import { eventoDe, regla } from '../js/evento.js';
import { comprobarRecurrente, costeAnual, costeMensual, eventoPendiente, fechasEntre, firmaEvento, previstos, proximoCobro, textoPeriodo } from '../js/recurrencia.js';
import { SERVICIOS } from '../js/servicios.js';
import { comprobar } from '../js/datos.js';
import { dentroDeUnAnio, mesesHasta, plan } from '../js/ahorro.js';
import { diasEntre, mesAnterior } from '../js/fechas.js';

const r = [];
const igual = (nombre, real, esperado) => {
  const a = JSON.stringify(real);
  const b = JSON.stringify(esperado);
  r.push({ nombre, bien: a === b, detalle: a === b ? '' : `esperado ${b}, obtenido ${a}` });
};
const lanza = (nombre, f) => {
  try { f(); igual(nombre, 'sin error', 'error'); } catch { igual(nombre, 1, 1); }
};

for (const [t, c] of [
  ['1.200', 120000], ['1,20', 120], ['1.200,50', 120050], ['1.234.567,89', 123456789], ['12', 1200], ['12,5', 1250],
  ['12,', 1200], [',5', 50], ['0,01', 1], ['0,29', 29], ['1,15', 115], ['8,2', 820], ['1.5', 150], ['1.20', 120],
  ['1200.50', 120050], ['.50', 50], [' 1.200,00 € ', 120000], ['1\u00a0200,50\u00a0€', 120050], ['€ 9,99', 999],
  ['12 EUR', 1200], ['007', 700], ['99.999.999,99', MAXIMO],
]) igual(`importe "${t}"`, leerImporte(t).centimos, c);

for (const t of ['', ' ', '€', 'abc', '0', '0,00', '1,200', '1,234', '1.2000', '12.34.56', '1200.500', '0.500', '1,2,3', '1,200.50', '-5', '−5', '1e3', '100.000.000', '1 20', '.', ',', '<b>1</b>', '1€20', '12€50', '1EUR20', '€', '€ €', '١٢'])
  igual(`importe rechazado "${t}"`, leerImporte(t).centimos, undefined);

igual('escribir mil', escribirImporte(120000), '1.200,00\u00a0€');
igual('escribir céntimo', escribirImporte(1), '0,01\u00a0€');
igual('escribir cero', escribirImporte(0), '0,00\u00a0€');
igual('escribir negativo', escribirImporte(-123456789), '−1.234.567,89\u00a0€');
igual('escribir con signo', escribirImporte(500, '+'), '+5,00\u00a0€');
let ida = true;
for (let c = 1; c < 300000; c += 7) if (leerImporte(escribirImporte(c)).centimos !== c) ida = false;
igual('ida y vuelta de importes', ida, true);

igual('febrero 2028', diasDelMes(2028, 2), 29);
igual('febrero 2027', diasDelMes(2027, 2), 28);
igual('febrero 2100', diasDelMes(2100, 2), 28);
igual('diciembre', diasDelMes(2027, 12), 31);
igual('29 feb bisiesto', esFecha('2028-02-29'), true);
igual('29 feb normal', esFecha('2027-02-29'), false);
igual('31 abril', esFecha('2027-04-31'), false);
igual('mes 13', esFecha('2027-13-01'), false);
igual('fecha vacía', esFecha(''), false);
igual('fin de año', sumarDias('2026-12-31', 1), '2027-01-01');
igual('inicio de año', sumarDias('2027-01-01', -1), '2026-12-31');
igual('cambio de hora marzo', sumarDias('2027-03-27', 2), '2027-03-29');
igual('cambio de hora octubre', sumarDias('2027-10-30', 2), '2027-11-01');
igual('medianoche local', aTexto(new Date(2027, 0, 1, 0, 5)), '2027-01-01');
igual('casi medianoche', aTexto(new Date(2027, 0, 1, 23, 59)), '2027-01-01');
igual('hoy', nombreDia('2027-01-01', '2027-01-01'), 'Hoy');
igual('ayer en otro año', nombreDia('2026-12-31', '2027-01-01'), 'Ayer');
igual('mañana', nombreDia('2027-01-02', '2027-01-01'), 'Mañana');
igual('día normal', nombreDia('2027-01-04', '2027-01-20'), 'Lunes, 4 de enero');
igual('día de otro año', nombreDia('2026-12-04', '2027-01-20'), 'Viernes, 4 de diciembre de 2026');
igual('título del mes', tituloMes('2027-01-20'), 'Enero 2027');

const rec = (o) => ({ id: 'r', nombre: 'Prueba', tipo: 'gasto', importe: 1000, cuenta: 'personal', categoria: 'ocio', cada: 1, unidad: 'mes', inicio: '2027-01-15', dia: 15, fin: null, estado: 'activa', generadoHasta: null, aviso: null, evento: null, suscripcion: true, ...o });
const fechas = (o, a, b) => fechasEntre(rec(o), a, b).map((f) => f.slice(2)).join(' ');
igual('mensual', fechas({}, '2027-01-01', '2027-04-30'), '27-01-15 27-02-15 27-03-15 27-04-15');
igual('día 31: meses cortos y vuelta', fechas({ inicio: '2027-01-31', dia: 31 }, '2027-01-01', '2027-06-30'), '27-01-31 27-02-28 27-03-31 27-04-30 27-05-31 27-06-30');
igual('día 30 en bisiesto', fechas({ inicio: '2028-01-30', dia: 30 }, '2028-01-01', '2028-04-01'), '28-01-30 28-02-29 28-03-30');
igual('día 29', fechas({ inicio: '2027-01-29', dia: 29 }, '2027-02-01', '2027-03-31'), '27-02-28 27-03-29');
igual('último día desde un mes corto', fechas({ inicio: '2027-02-28', dia: 31 }, '2027-02-01', '2027-05-01'), '27-02-28 27-03-31 27-04-30');
igual('semanal con cambio de hora', fechas({ unidad: 'semana', inicio: '2027-03-22', dia: 22 }, '2027-03-22', '2027-04-06'), '27-03-22 27-03-29 27-04-05');
igual('cada 2 semanas, cambio de año', fechas({ unidad: 'semana', cada: 2, inicio: '2026-12-25', dia: 25 }, '2026-12-26', '2027-01-31'), '27-01-08 27-01-22');
igual('cada 2 meses', fechas({ cada: 2 }, '2027-02-01', '2027-07-31'), '27-03-15 27-05-15 27-07-15');
igual('cada 3 meses desde noviembre', fechas({ cada: 3, inicio: '2026-11-30', dia: 30 }, '2026-11-01', '2027-08-31'), '26-11-30 27-02-28 27-05-30 27-08-30');
igual('cada 6 meses', fechas({ cada: 6 }, '2027-01-16', '2028-01-31'), '27-07-15 28-01-15');
igual('anual 29 de febrero', fechas({ unidad: 'anio', inicio: '2028-02-29', dia: 29 }, '2028-01-01', '2032-12-31'), '28-02-29 29-02-28 30-02-28 31-02-28 32-02-29');
igual('cada 5 años', fechas({ unidad: 'anio', cada: 5 }, '2027-02-01', '2040-01-01'), '32-01-15 37-01-15');
igual('fecha de fin incluida', fechas({ fin: '2027-03-15' }, '2027-01-01', '2027-12-31'), '27-01-15 27-02-15 27-03-15');
igual('antes del inicio no hay nada', fechas({}, '2026-01-01', '2027-01-14'), '');
igual('próximo cobro', proximoCobro(rec(), '2027-01-16'), '2027-02-15');
igual('próximo cobro, el mismo día', proximoCobro(rec(), '2027-02-15'), '2027-02-15');
igual('terminada', proximoCobro(rec({ fin: '2027-02-20' }), '2027-02-16'), null);
let coincide = true;
for (const unidad of ['semana', 'mes', 'anio']) for (const cada of [1, 2, 5, 7]) for (const dia of [1, 28, 29, 30, 31]) {
  const r0 = rec({ unidad, cada, inicio: `2024-01-${String(dia).padStart(2, '0')}`, dia });
  const todas = fechasEntre(r0, '2024-01-01', '2034-12-31');
  for (const d of ['2024-01-31', '2025-02-28', '2028-02-29', '2029-12-31', '2031-03-30']) {
    if (fechasEntre(r0, d, '2034-12-31').join() !== todas.filter((f) => f >= d).join()) coincide = false;
  }
}
igual('empezar a contar en cualquier fecha da lo mismo', coincide, true);
igual('previstos: sin pausadas ni ya apuntados', previstos([rec({ generadoHasta: '2027-01-15' }), rec({ id: 'p', estado: 'pausada' })], '2027-01-01', '2027-02-28').map((m) => m.id), ['r:2027-02-15']);
igual('coste: semanal', [costeAnual(rec({ unidad: 'semana' })), costeMensual(rec({ unidad: 'semana' }))], [52000, 4333]);
igual('coste: cada 3 meses', costeAnual(rec({ cada: 3 })), 4000);
igual('coste: anual', [costeAnual(rec({ unidad: 'anio', importe: 4990 })), costeMensual(rec({ unidad: 'anio', importe: 4990 }))], [4990, 416]);
igual('texto de la periodicidad', [textoPeriodo(rec()), textoPeriodo(rec({ cada: 2, unidad: 'semana' })), textoPeriodo(rec({ unidad: 'anio' }))], ['Mensual', 'Cada 2 semanas', 'Anual']);
comprobarRecurrente(rec());
for (const [n, o] of Object.entries({ 'sin nombre': { nombre: ' ' }, decimales: { importe: 1.5 }, 'intervalo cero': { cada: 0 }, unidad: { unidad: 'dia' }, 'fin anterior': { fin: '2027-01-14' }, 'día imposible': { dia: 31 }, 'día menor': { dia: 3 }, estado: { estado: 'x' }, aviso: { aviso: 4 } })) lanza(`recurrente rechazado: ${n}`, () => comprobarRecurrente(rec(o)));
const conEvento = rec({ aviso: 3 });
conEvento.evento = firmaEvento(conEvento);
igual('evento al día', eventoPendiente(conEvento, '2027-01-01'), null);
igual('mover el inicio a otro cobro de la serie no cambia el evento', eventoPendiente({ ...conEvento, inicio: '2027-03-15' }, '2027-01-01'), null);
igual('en cada 2 meses, cambiar de mes sí lo cambia', eventoPendiente({ ...conEvento, cada: 2, evento: firmaEvento({ ...conEvento, cada: 2 }), inicio: '2027-02-15' }, '2027-01-01'), 'corregir');
igual('cambiar el importe pide corregir', eventoPendiente({ ...conEvento, importe: 2000 }, '2027-01-01'), 'corregir');
igual('pausar pide borrar', eventoPendiente({ ...conEvento, estado: 'pausada' }, '2027-01-01'), 'borrar');
igual('quitar el aviso pide borrar', eventoPendiente({ ...conEvento, aviso: null }, '2027-01-01'), 'borrar');
igual('sin evento no pide nada', eventoPendiente(rec({ aviso: 3, estado: 'cancelada' }), '2027-01-01'), null);

igual('con aviso y sin evento, pide añadirlo', eventoPendiente(rec({ aviso: 3 }), '2027-01-01'), 'anadir');
igual('terminada, no pide añadirlo', eventoPendiente(rec({ aviso: 3, fin: '2027-02-20' }), '2027-03-01'), null);
igual('abierto sin confirmar', eventoPendiente({ ...conEvento, porConfirmar: true }, '2027-01-01'), 'confirmar');
lanza('recurrente rechazado: año 9999', () => comprobarRecurrente(rec({ generadoHasta: '9999-12-30' })));

// Las fechas que saldrían de cada regla en Calendario son las mismas que apunta la app.
function fechasDeRegla(r, hasta) {
  const g = Object.fromEntries(regla(r, r.inicio).split(';').map((x) => x.split('=')));
  const cada = Number(g.INTERVAL ?? 1);
  const dos = (n) => String(n).padStart(2, '0');
  const limite = g.UNTIL ? g.UNTIL.slice(0, 8).replace(/(....)(..)(..)/, '$1-$2-$3') : hasta;
  const lista = [];
  const [a0, m0, d0] = r.inicio.split('-').map(Number);
  for (let n = 0; ; n += cada) {
    let f;
    if (g.FREQ === 'WEEKLY') f = new Date(Date.UTC(a0, m0 - 1, d0 + 7 * n)).toISOString().slice(0, 10);
    else {
      const i = a0 * 12 + m0 - 1 + n * (g.FREQ === 'YEARLY' ? 12 : 1);
      const [a, m] = [Math.floor(i / 12), (i % 12) + 1];
      const largo = new Date(Date.UTC(a, m, 0)).getUTCDate();
      const dias = (g.BYMONTHDAY ? g.BYMONTHDAY.split(',').map(Number) : [d0]).filter((d) => d <= largo);
      f = `${a}-${dos(m)}-${dos(dias.length ? dias.at(-1) : 99)}`; // BYSETPOS=-1: el último
    }
    if (f.slice(0, 7) > hasta.slice(0, 7)) return lista;
    if (f <= limite && f <= hasta && !f.endsWith('99')) lista.push(f);
  }
}
let reglasBien = '';
for (const unidad of ['semana', 'mes', 'anio']) for (const cada of [1, 2, 3, 6]) for (const inicio of ['2027-01-15', '2027-01-29', '2027-01-30', '2027-01-31', '2028-02-29', '2027-12-31']) for (const fin of [null, '2031-02-28']) {
  const r1 = rec({ unidad, cada, inicio, dia: Number(inicio.slice(-2)), fin });
  if (fechasDeRegla(r1, '2036-12-31').join() !== fechasEntre(r1, r1.inicio, '2036-12-31').join()) reglasBien += `${unidad} ${cada} ${inicio} ${fin}; `;
}
igual('Calendario y la app dan las mismas fechas (144 reglas)', reglasBien, '');

igual('regla día 15', regla(rec(), '2027-01-15'), 'FREQ=MONTHLY');
igual('regla día 29', regla(rec({ dia: 29 }), '2027-01-29'), 'FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1');
igual('regla día 31 cada 2 meses', regla(rec({ dia: 31, cada: 2 }), '2027-01-31'), 'FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
igual('regla semanal', regla(rec({ unidad: 'semana', cada: 2, dia: 31 }), '2027-01-31'), 'FREQ=WEEKLY;INTERVAL=2');
igual('regla anual', regla(rec({ unidad: 'anio', dia: 31 }), '2027-12-31'), 'FREQ=YEARLY');
igual('regla anual 29 de febrero', regla(rec({ unidad: 'anio', dia: 29 }), '2028-02-29'), 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1');
igual('regla con fin', regla(rec({ fin: '2027-06-30' }), '2027-01-15'), 'FREQ=MONTHLY;UNTIL=20270630T235959');
igual('catálogo sin repetidos', new Set(SERVICIOS.map((x) => x.id)).size, SERVICIOS.length);
const ev = eventoDe(rec({ nombre: `a,b;c\\d\n${'ñ'.repeat(80)}`, aviso: 3 }), '2027-01-31');
igual('evento: inicio a las 10:00', ev.includes('\r\nDTSTART:20270131T100000\r\n'), true);
igual('evento: alerta', ev.includes('\r\nTRIGGER:-P3D\r\n'), true);
igual('evento: escapa', ev.includes('SUMMARY:a\\,b\\;c\\\\d\\n'), true);
igual('evento: líneas de 75 octetos', ev.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), true);
igual('evento: solo CRLF', /[^\r]\n/.test(ev), false);
igual('evento: sello', /\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/.test(ev), true);

const m = { id: 'x', tipo: 'gasto', importe: 100, fecha: '2027-01-01' };
comprobar(m);
lanza('guardar: decimales', () => comprobar({ ...m, importe: 1.5 }));
lanza('guardar: cero', () => comprobar({ ...m, importe: 0 }));
lanza('guardar: texto', () => comprobar({ ...m, importe: '100' }));
lanza('guardar: fecha falsa', () => comprobar({ ...m, fecha: '2027-02-30' }));
lanza('guardar: tipo falso', () => comprobar({ ...m, tipo: 'otro' }));


igual('días entre años', diasEntre('2026-12-31', '2027-01-30'), 30);
igual('días con cambio de hora', diasEntre('2027-03-01', '2027-04-01'), 31);
igual('mes anterior a enero', mesAnterior('2027-01'), '2026-12');

const meta = (importe, fecha, ...aportes) => ({ importe, fecha, aportes: aportes.map((x) => ({ importe: x })) });
igual('meses hasta: mismo día', mesesHasta('2027-01-15', '2027-03-15'), 2);
igual('meses hasta: un día más', mesesHasta('2027-01-15', '2027-03-16'), 3);
igual('meses hasta: cambio de año', mesesHasta('2027-12-20', '2028-01-05'), 1);
igual('meses hasta: fin de mes corto', mesesHasta('2027-02-28', '2027-03-31'), 1);
igual('meses hasta: del 31 al 28', mesesHasta('2027-01-31', '2027-02-28'), 1);
igual('plan: reparte y redondea hacia arriba', plan(meta(10000, '2027-04-15'), '2027-01-15'), { total: 0, falta: 10000, dias: 90, meses: 3, alMes: 3334 });
igual('plan: ahorro de más', plan(meta(100, '2027-04-15', 200, -50), '2027-01-15').falta, 0);
igual('plan: vence hoy', plan(meta(100, '2027-01-15'), '2027-01-15'), { total: 0, falta: 100, dias: 0, meses: 1, alMes: 100 });
igual('plan: vencida', plan(meta(100, '2027-01-14', 40), '2027-01-15'), { total: 40, falta: 60, dias: -1, meses: 0, alMes: 0 });
igual('dentro de un año desde el 29 de febrero', dentroDeUnAnio('2028-02-29'), '2029-02-28');

// inicio.js, historial.js y copia.js necesitan la página: se cargan con los elementos mínimos.
const html = await (await fetch('../index.html')).text();
document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
const { comparar } = await import('../js/inicio.js');
const { diasSinCopia } = await import('../js/copia.js');
const g = (fecha, importe, tipo = 'gasto') => ({ fecha, importe, tipo });
const lista = [g('2027-02-10', 500), g('2027-02-28', 100), g('2027-01-10', 300), g('2027-01-28', 50), g('2027-01-31', 1000), g('2027-01-05', 2000, 'ingreso')];
const comp = (dia, vista) => { const c = comparar(lista, dia, vista); return [c.ahora, c.antes, c.corte, c.entero]; };
igual('comparar hasta el mismo día', comp('2027-02-10'), [500, 300, 10, false]);
igual('comparar el último día: mes anterior entero', comp('2027-02-28'), [600, 1350, 31, true]);
igual('comparar el balance', comp('2027-02-10', 'balance'), [-500, 1700, 10, false]);
igual('comparar con un mes más corto', (({ corte, entero }) => [corte, entero])(comparar(lista, '2027-03-30')), [28, true]);
igual('comparar el 29 de febrero', (({ corte, entero }) => [corte, entero])(comparar(lista, '2028-02-29')), [31, true]);
igual('comparar el 31 de marzo', (({ corte, hasta }) => [corte, hasta])(comparar(lista, '2027-03-31')), [28, '2027-02-28']);
igual('comparar el 31 de diciembre', (({ corte, hasta }) => [corte, hasta])(comparar(lista, '2027-12-31')), [30, '2027-11-30']);
igual('comparar en enero', comparar([g('2026-12-10', 70)], '2027-01-15').antes, 70);
const creado = new Date(2027, 0, 1, 23, 50).getTime();
igual('sin copia: cuenta desde el primero apuntado', diasSinCopia([{ creado }, { creado: creado + 1e9 }], undefined, '2027-01-31'), 30);
igual('sin movimientos no avisa', diasSinCopia([], '2020-01-01', '2027-01-31'), 0);

window.resultado = r;
