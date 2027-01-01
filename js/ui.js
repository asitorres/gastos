// Piezas comunes de la pantalla: avisos, mensajes breves y preguntas.
export const $ = (id) => document.getElementById(id);

export function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export function boton(texto, accion, clase = '') {
  const b = crear('button', clase, texto);
  b.type = 'button';
  b.onclick = accion;
  return b;
}

export const quitarAviso = (id) => $(id)?.remove();

// botones: [[texto, accion], ...]
export function avisar(id, texto, botones = []) {
  quitarAviso(id);
  const a = crear('div', 'aviso');
  a.id = id;
  a.setAttribute('role', 'alert');
  a.append(crear('p', '', texto));
  for (const [t, accion] of botones) a.append(boton(t, accion));
  $('avisos').append(a);
  if (id === 'aviso-datos' || id === 'aviso-error' || id === 'aviso-deshacer') scrollTo(0, 0);
}

export const avisarError = (texto) => avisar('aviso-error', texto, [['Cerrar', () => quitarAviso('aviso-error')]]);

// Si deshacer falla, lo anterior se conserva para poder repetirlo.
export function avisarDeshacer(texto, repetir) {
  const cerrar = () => quitarAviso('aviso-deshacer');
  avisar('aviso-deshacer', texto, [['Reintentar', () => { cerrar(); repetir(); }], ['Cerrar', cerrar]]);
}

// Mensaje breve. Con deshacer, dura más para que dé tiempo a tocarlo.
let reloj;
export function hecho(texto, deshacer) {
  clearTimeout(reloj);
  $('hecho').replaceChildren(crear('span', '', texto));
  if (deshacer) {
    $('hecho').append(boton('Deshacer', () => {
      quitarHecho();
      deshacer();
    }));
  }
  reloj = setTimeout(quitarHecho, deshacer ? 8000 : 2500);
}
export function quitarHecho() {
  clearTimeout(reloj);
  $('hecho').replaceChildren();
}

// Con un deshacer pendiente no se cambia nada más: reintentarlo pisaría lo nuevo.
export function hayDeshacerPendiente() {
  if (!$('aviso-deshacer')) return false;
  scrollTo(0, 0);
  hecho('Antes, reintenta o cierra el aviso de deshacer.');
  return true;
}

// Pregunta con botones. Devuelve el valor del botón tocado, o null si se cancela.
// Con prudente, Cancelar va primero y los demás tardan en responder: un doble toque no confirma.
export function preguntar({ titulo, texto, contenido, botones, prudente = false, cancelar: textoCancelar = 'Cancelar' }) {
  return new Promise((bien) => {
    const d = crear('dialog', 'cuadro');
    let valor = null;
    const h = crear('h2', '', titulo);
    h.id = 'titulo-cuadro';
    h.tabIndex = -1;
    h.autofocus = true;
    d.setAttribute('aria-labelledby', h.id);
    d.append(h);
    if (texto) d.append(crear('p', '', texto));
    if (contenido) d.append(contenido);
    const todos = botones.map((b) => boton(b.texto, () => { valor = b.valor; d.close(); }, b.principal ? 'principal' : ''));
    if (prudente) {
      for (const b of todos) b.disabled = true;
      setTimeout(() => { for (const b of todos) b.disabled = false; }, 1000);
    }
    const cancelar = boton(textoCancelar, () => d.close());
    d.append(...(prudente ? [cancelar, ...todos] : [...todos, cancelar]));
    d.onclose = () => { d.remove(); bien(valor); };
    document.body.append(d);
    d.showModal();
  });
}

export const numero = (n) => n.toLocaleString('es-ES', { useGrouping: true });
export const plural = (n, uno, varios) => `${numero(n)} ${n === 1 ? uno : varios}`;
