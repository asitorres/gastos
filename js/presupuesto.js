// Presupuesto mensual, total y por categoría, con avisos al 80 % y al 100 %.
import { anotarCambio, cambio, estado, sumar } from './estado.js';
import { $, avisar, crear, hayDeshacerPendiente, hecho, quitarAviso, quitarHecho } from './ui.js';
import { ponerAjuste, ponerAjustes } from './datos.js';
import { escribirImporte, leerImporte } from './dinero.js';
import { diasDelMes, nombreMes, partes } from './fechas.js';
import { releer } from './hoja.js';
import { icono } from './iconos.js';
import { previstos } from './recurrencia.js';

const TOTAL = 'total';

// 0, 80 o 100. Con enteros: el 79,9 % no llega al 80 %.
export function nivel(gastado, limite) {
  return gastado >= limite ? 100 : gastado * 100 >= limite * 80 ? 80 : 0;
}

// Lo gastado este mes, hasta hoy, frente a cada límite. El total va primero.
export function calcular(presupuesto, movimientos, dia) {
  const mes = dia.slice(0, 7);
  const porCategoria = new Map();
  let total = 0;
  for (const m of movimientos) {
    if (m.tipo !== 'gasto' || m.fecha > dia || !m.fecha.startsWith(mes)) continue;
    porCategoria.set(m.categoria, (porCategoria.get(m.categoria) || 0) + m.importe);
    total += m.importe;
  }
  const uno = (id, limite, gastado) => ({ id, limite, gastado, queda: limite - gastado, porcentaje: Math.floor((gastado * 100) / limite), nivel: nivel(gastado, limite) });
  return [
    ...(presupuesto?.total ? [uno(TOTAL, presupuesto.total, total)] : []),
    ...Object.entries(presupuesto?.categorias ?? {}).map(([id, limite]) => uno(id, limite, porCategoria.get(id) || 0)),
  ];
}

const actuales = () => calcular(estado.ajustes.get('presupuesto'), estado.movimientos, estado.dia)
  .filter((x) => x.id === TOTAL || estado.categorias.has(x.id));
const nombre = (x) => (x.id === TOTAL ? 'Total' : estado.categorias.get(x.id).nombre);

function situacion(x) {
  if (x.queda < 0) return `Exceso de ${escribirImporte(-x.queda)}`;
  return x.queda === 0 ? 'Agotado' : `Quedan ${escribirImporte(x.queda)}`;
}
const clase = (x) => (x.queda < 0 ? 'exceso' : x.nivel ? 'cerca' : '');

export function barra(porcentaje, c = '') {
  const b = crear('div', `progreso ${c}`);
  b.setAttribute('aria-hidden', 'true');
  const i = crear('i');
  i.style.width = `${Math.min(100, Math.max(0, porcentaje))}%`;
  b.append(i);
  return b;
}

/* ---------- Aviso dentro de la app ---------- */

// Avisa una vez al llegar al 80 % y otra al 100 %. «Vale» lo recuerda hasta el mes siguiente.
const nivelesVistos = () => {
  const visto = estado.ajustes.get('presupuesto-visto');
  return visto?.mes === estado.dia.slice(0, 7) ? visto.niveles ?? {} : {};
};
const sinVer = () => {
  const vistos = nivelesVistos();
  return actuales().filter((x) => x.nivel > (vistos[x.id] || 0));
};

async function darPorVistos() {
  const valor = { mes: estado.dia.slice(0, 7), niveles: { ...nivelesVistos(), ...Object.fromEntries(sinVer().map((x) => [x.id, x.nivel])) } };
  estado.ajustes.set('presupuesto-visto', valor);
  quitarAviso('aviso-presupuesto');
  try {
    await ponerAjuste('presupuesto-visto', valor);
    anotarCambio();
    estado.ajustes.set('presupuesto-visto', valor);
  } catch (e) {
    console.error(e); // Solo volverá a salir el aviso.
  }
}

export function pintarAvisoPresupuesto() {
  const nuevos = sinVer();
  if (!nuevos.length) return quitarAviso('aviso-presupuesto');
  const lineas = nuevos.map((x) => `${nombre(x)}: ${x.nivel === 100 ? situacion(x).toLowerCase() : `${x.porcentaje} % gastado`}`);
  const texto = `Presupuesto de ${nombreMes(estado.dia)}. ${lineas.join('. ')}.`;
  if ($('aviso-presupuesto')?.firstChild.textContent === texto) return; // VoiceOver no lo repite.
  avisar('aviso-presupuesto', texto, [['Vale', darPorVistos]]);
}

/* ---------- Pantallas ---------- */

// Fila de Inicio: lo más urgente. Si el total va bien, la categoría que más se acerca a su límite.
export function pintarResumenPresupuesto() {
  const lista = actuales();
  const total = lista.find((x) => x.id === TOTAL);
  const [peor] = lista.filter((x) => x.id !== TOTAL && x.nivel).sort((a, b) => b.gastado * a.limite - a.gastado * b.limite);
  const x = peor && !(total?.queda < 0) && peor.nivel >= (total?.nivel ?? 0) ? peor : total;
  $('resumen-presupuesto').textContent = !x ? (lista.length ? 'En orden' : 'Sin definir') : x === peor ? `${nombre(x)}: ${x.queda < 0 ? `${escribirImporte(-x.queda)} de más` : situacion(x).toLowerCase()}` : situacion(x);
  $('resumen-presupuesto').className = `valor ${x ? clase(x) : ''}`;
}

export function pintarPresupuesto() {
  const lista = actuales();
  const [total] = lista.filter((x) => x.id === TOTAL);
  const mes = nombreMes(estado.dia);
  $('titulo-presupuesto').textContent = `Presupuesto de ${mes}`;
  $('presupuesto-total').hidden = !total;
  $('sin-presupuesto').hidden = lista.length > 0;
  $('cambiar-presupuesto').textContent = lista.length ? 'Cambiar presupuesto' : 'Poner presupuesto';
  if (total) {
    const { anio, mes: m } = partes(estado.dia);
    const fin = `${estado.dia.slice(0, 7)}-${diasDelMes(anio, m)}`;
    const faltan = [...estado.movimientos.filter((x) => x.fecha > estado.dia && x.fecha <= fin), ...previstos(estado.recurrentes, estado.dia, fin)];
    const previsto = total.gastado + sumar(faltan).gasto;
    $('rotulo-queda').textContent = total.queda < 0 ? 'Te has pasado en' : 'Te quedan';
    $('queda').textContent = escribirImporte(Math.abs(total.queda));
    $('queda').className = `total ${total.queda < 0 ? 'exceso' : ''} ${Math.abs(total.queda) >= 1_000_000_00 ? 'largo' : ''}`;
    $('barra-total').replaceChildren(barra(total.porcentaje, clase(total)));
    $('gastado-total').textContent = `${escribirImporte(total.gastado)} de ${escribirImporte(total.limite)} · ${total.porcentaje} %`;
    $('previsto-total').textContent = previsto > total.gastado
      ? `Con lo que falta por pagar: ${escribirImporte(previsto)}${previsto > total.limite ? `, ${escribirImporte(previsto - total.limite)} por encima` : ''}` : '';
    $('previsto-total').className = `nota ${total.queda < 0 ? 'exceso' : previsto > total.limite ? 'cerca' : ''}`;
  }
  const categorias = lista.filter((x) => x.id !== TOTAL).sort((a, b) => b.gastado * a.limite - a.gastado * b.limite);
  $('bloque-por-categoria').hidden = !categorias.length;
  $('presupuesto-categorias').replaceChildren(...categorias.map((x) => {
    const li = crear('li', 'medida');
    const t = crear('div', 'linea-medida');
    t.append(icono(estado.categorias.get(x.id).icono), crear('span', 'que', nombre(x)), crear('span', `cuanto ${clase(x)}`, situacion(x)));
    li.append(t, barra(x.porcentaje, clase(x)), crear('p', 'nota', `${escribirImporte(x.gastado)} de ${escribirImporte(x.limite)} · ${x.porcentaje} %`));
    return li;
  }));
}

/* ---------- Cambiar ---------- */

let incierto = false; // El último intento pudo llegar a guardarse.
const campos = () => [...$('form-pre').querySelectorAll('input')];

function abrir() {
  if (!estado.listo || hayDeshacerPendiente()) return;
  quitarHecho();
  incierto = false;
  const p = estado.ajustes.get('presupuesto');
  const campo = (id, texto, valor) => {
    const l = crear('label', 'campo', texto);
    const i = crear('input');
    i.type = 'text';
    i.inputMode = 'decimal';
    i.autocomplete = 'off';
    i.placeholder = 'Sin límite';
    i.dataset.id = id;
    i.value = valor ? escribirImporte(valor).replace(/\s*€/, '') : '';
    l.append(i, crear('span', '', '€'));
    return l;
  };
  $('campo-total').replaceChildren(campo(TOTAL, 'Total', p?.total));
  $('campos-categorias').replaceChildren(...[...estado.categorias.values()].filter((c) => c.tipo === 'gasto').map((c) => campo(c.id, c.nombre, p?.categorias?.[c.id])));
  $('error-pre').textContent = '';
  ocupado(false);
  sumarCampos();
  $('hoja-pre').showModal();
  $('hoja-pre').querySelector('.cuerpo').scrollTop = 0;
  $('titulo-pre').focus();
}

function ocupado(si) {
  for (const b of ['guardar-pre', 'cancelar-pre']) $(b).disabled = si;
}

// Informa de la suma, sin impedir guardar: pasarse del total puede ser a propósito.
function sumarCampos() {
  let suma = 0;
  let total = 0;
  for (const i of campos()) {
    const { centimos } = leerImporte(i.value);
    if (i.dataset.id === TOTAL) total = centimos || 0;
    else suma += centimos || 0;
  }
  $('suma-pre').textContent = suma ? `Las categorías suman ${escribirImporte(suma)}${total && suma > total ? `, ${escribirImporte(suma - total)} más que el total` : ''}.` : '';
}

async function guardar(e) {
  e.preventDefault();
  if ($('guardar-pre').disabled) return;
  const valor = { total: null, categorias: {} };
  for (const i of campos()) {
    if (!i.value.trim()) continue;
    const { centimos, error } = leerImporte(i.value);
    if (!centimos) {
      const cual = i.dataset.id === TOTAL ? 'Total' : estado.categorias.get(i.dataset.id)?.nombre;
      $('error-pre').textContent = `${cual}: ${error || 'escribe un importe o déjalo vacío.'}`;
      i.focus();
      return;
    }
    if (i.dataset.id === TOTAL) valor.total = centimos;
    else valor.categorias[i.dataset.id] = centimos;
  }
  // Lo ya avisado vale para los límites que no cambian.
  const antes = estado.ajustes.get('presupuesto');
  const limite = (p, id) => (id === TOTAL ? p?.total : p?.categorias?.[id]);
  const visto = {
    mes: estado.dia.slice(0, 7),
    niveles: Object.fromEntries(Object.entries(nivelesVistos()).filter(([id]) => limite(antes, id) === limite(valor, id))),
  };
  ocupado(true);
  try {
    await ponerAjustes({ presupuesto: valor, 'presupuesto-visto': visto });
  } catch (fallo) {
    console.error(fallo);
    incierto ||= Boolean(fallo?.incierto);
    $('error-pre').textContent = incierto ? 'No se sabe si se ha guardado. Repítelo.'
      : fallo?.name === 'QuotaExceededError' ? 'No se ha guardado: el iPhone no tiene espacio libre.'
      : 'No se ha podido guardar. Inténtalo otra vez.';
    return;
  } finally {
    ocupado(false);
  }
  anotarCambio();
  estado.ajustes.set('presupuesto', valor);
  estado.ajustes.set('presupuesto-visto', visto);
  $('hoja-pre').close();
  cambio();
  hecho('Presupuesto guardado');
}

// Comprueba el presupuesto de una copia. Devuelve el valor limpio o lanza un error.
export function comprobarPresupuesto(p, tipos, maximo) {
  const vale = (v) => Number.isSafeInteger(v) && v > 0 && v <= maximo;
  const categorias = Object.entries(p?.categorias ?? {});
  if (!p || typeof p !== 'object' || (p.total != null && !vale(p.total)) || categorias.some(([id, v]) => tipos.get(id) !== 'gasto' || !vale(v))) {
    throw new Error('El presupuesto de la copia no es válido.');
  }
  return { total: p.total ?? null, categorias: Object.fromEntries(categorias) };
}

function cerrar() {
  if ($('guardar-pre').disabled) return;
  $('hoja-pre').close();
  if (incierto) releer();
}
$('cambiar-presupuesto').onclick = abrir;
$('form-pre').onsubmit = guardar;
$('form-pre').oninput = () => { $('error-pre').textContent = ''; sumarCampos(); };
$('cancelar-pre').onclick = cerrar;
$('hoja-pre').oncancel = (e) => { e.preventDefault(); cerrar(); };
