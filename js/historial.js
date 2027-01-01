// Historial: todo hasta hoy, con búsqueda y filtros.
import { estado, sumar } from './estado.js';
import { $, crear, plural } from './ui.js';
import { crearLista } from './lista.js';
import { escribirImporte } from './dinero.js';
import { tituloMes } from './fechas.js';

export const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();

// Cada palabra debe estar en la nota, la categoría o el importe ("12,50" o "1.200").
export function filtrar(movimientos, categorias, { texto = '', tipo = '', categoria = '', mes = '', hasta }) {
  const palabras = normalizar(texto).split(' ').filter(Boolean);
  return movimientos.filter((m) => {
    if (m.fecha > hasta) return false;
    if (tipo && m.tipo !== tipo) return false;
    if (categoria && m.categoria !== categoria) return false;
    if (mes && !m.fecha.startsWith(mes)) return false;
    if (!palabras.length) return true;
    const importe = escribirImporte(m.importe);
    const donde = `${normalizar(`${categorias.get(m.categoria)?.nombre ?? ''} ${m.nota ?? ''}`)} ${normalizar(importe)} ${importe.replace(/\./g, '')}`;
    return palabras.every((p) => donde.includes(p));
  });
}

const lista = crearLista($('lista'), { meses: true });
const campos = ['buscar', 'filtro-tipo', 'filtro-categoria', 'filtro-mes'];

function opciones(select, grupos) {
  const valor = select.value;
  select.replaceChildren(...grupos);
  select.value = valor;
  if (select.selectedIndex < 0) select.selectedIndex = 0;
}

function opcion(valor, texto) {
  const o = crear('option', '', texto);
  o.value = valor;
  return o;
}

function pintarFiltros() {
  const grupos = [opcion('', 'Categoría')];
  for (const [tipo, titulo] of [['gasto', 'Gasto'], ['ingreso', 'Ingreso']]) {
    if ($('filtro-tipo').value && $('filtro-tipo').value !== tipo) continue;
    const g = crear('optgroup');
    g.label = titulo;
    for (const c of estado.categorias.values()) if (c.tipo === tipo) g.append(opcion(c.id, c.nombre));
    grupos.push(g);
  }
  opciones($('filtro-categoria'), grupos);
  const meses = [...new Set(estado.movimientos.filter((m) => m.fecha <= estado.dia).map((m) => m.fecha.slice(0, 7)))];
  opciones($('filtro-mes'), [opcion('', 'Fecha'), ...meses.map((m) => opcion(m, tituloMes(`${m}-01`)))]);
}

export function pintarHistorial({ nuevo, conservar = false } = {}) {
  pintarFiltros();
  const r = filtrar(estado.movimientos, estado.categorias, {
    texto: $('buscar').value,
    tipo: $('filtro-tipo').value,
    categoria: $('filtro-categoria').value,
    mes: $('filtro-mes').value,
    hasta: estado.dia,
  });
  const s = sumar(r);
  const filtrado = campos.some((c) => $(c).value);
  for (const c of campos) $(c).classList.toggle('activo', Boolean($(c).value));
  $('resumen').textContent = plural(r.length, 'movimiento', 'movimientos');
  for (const t of ['gasto', 'ingreso']) {
    $(`suma-${t}`).textContent = escribirImporte(s[t]);
    $(`suma-${t}`).parentElement.hidden = !s[t];
  }
  $('suma-ingreso').classList.add('hay');
  $('quitar-filtros').hidden = !filtrado;
  $('sin-resultados').hidden = r.length > 0;
  const futuros = estado.movimientos[0]?.fecha > estado.dia ? ' Los próximos están en Inicio.' : '';
  $('sin-resultados').textContent = (filtrado ? 'Nada coincide con la búsqueda.'
    : futuros ? 'No hay movimientos hasta hoy.' : 'Aún no hay movimientos.') + futuros;
  lista.pintar(r, { resaltar: nuevo, conservar });
}

for (const c of campos) {
  $(c).addEventListener(c === 'buscar' ? 'input' : 'change', () => pintarHistorial());
}
$('buscar').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('quitar-filtros').onclick = () => {
  for (const c of campos) $(c).value = '';
  pintarHistorial();
};
