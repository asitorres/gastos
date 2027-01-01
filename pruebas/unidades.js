// Pruebas de cálculo, fechas y eventos. Las lanza pruebas/ejecutar.py.
import { escribirImporte, leerImporte, MAXIMO } from '../js/dinero.js';
import { aTexto, diasDelMes, esFecha, nombreDia, sumarDias, tituloMes } from '../js/fechas.js';
import { eventoMensual, reglaMensual } from '../js/evento.js';
import { comprobar } from '../js/datos.js';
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

igual('regla día 15', reglaMensual(15), 'FREQ=MONTHLY');
igual('regla día 28', reglaMensual(28), 'FREQ=MONTHLY');
igual('regla día 29', reglaMensual(29), 'FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1');
igual('regla día 31', reglaMensual(31), 'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
const ev = eventoMensual({ uid: 'u', titulo: `a,b;c\\d\n${'ñ'.repeat(80)}`, fecha: '2027-01-31', diasAntes: 3 });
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
