// Ajustes que cambian cómo se ve la app. Un valor desconocido, como el de otra versión, cuenta como el de serie.
import { anotarCambio, cambio, estado } from './estado.js';
import { $, avisarError, crear } from './ui.js';
import { ponerAjuste } from './datos.js';

const CUANTOS = [['0', 'No mostrar'], ['3', '3'], ['5', '5'], ['10', '10']];
const PREFERENCIAS = {
  'pantalla-inicial': ['Al abrir la app', 'inicio', [['inicio', 'Inicio'], ['analisis', 'Análisis'], ['calendario', 'Calendario'], ['suscripciones', 'Suscripciones']]],
  'inicio-proximos': ['Próximos en Inicio', '5', CUANTOS],
  'inicio-ultimos': ['Últimos en Inicio', '5', CUANTOS],
  'periodo-analisis': ['Periodo de Análisis', '1', [['1', 'Este mes'], ['3', '3 meses'], ['6', '6 meses'], ['12', '12 meses']]],
  'aviso-copia-dias': ['Recordar la copia', '30', [['7', 'Cada 7 días'], ['15', 'Cada 15 días'], ['30', 'Cada 30 días'], ['60', 'Cada 60 días'], ['0', 'Nunca']]],
};

export function preferencia(clave) {
  const [, deSerie, opciones] = PREFERENCIAS[clave];
  const valor = estado.ajustes.get(clave);
  return opciones.some(([v]) => v === valor) ? valor : deSerie;
}

export function pintarPreferencias() {
  for (const clave of Object.keys(PREFERENCIAS)) $(`pref-${clave}`).value = preferencia(clave);
}

async function elegir(clave, valor) {
  if (!estado.listo) return pintarPreferencias();
  const antes = estado.ajustes.get(clave);
  estado.ajustes.set(clave, valor);
  cambio();
  try {
    await ponerAjuste(clave, valor);
    anotarCambio();
    estado.ajustes.set(clave, valor);
  } catch (e) {
    console.error(e);
    estado.ajustes.set(clave, antes);
    cambio();
    avisarError('No se ha podido guardar el ajuste. Inténtalo otra vez.');
  }
}

for (const [clave, [titulo, , opciones]] of Object.entries(PREFERENCIAS)) {
  const l = crear('label', 'fila', titulo);
  const s = crear('select');
  s.id = `pref-${clave}`;
  s.append(...opciones.map(([valor, texto]) => {
    const o = crear('option', '', texto);
    o.value = valor;
    return o;
  }));
  s.onchange = () => elegir(clave, s.value);
  l.append(s);
  $(clave === 'aviso-copia-dias' ? 'preferencias-copia' : 'preferencias').append(l);
}
