// Catálogo de categorías: el usuario elige las suyas. No se guarda ninguna hasta que la toca.
// Nombres de 20 letras como mucho, los mismos que admite el formulario. El último campo, palabras para buscar.
import { anotarCambio, cambio, estado } from './estado.js';
import { $, crear } from './ui.js';
import { guardarCategoria } from './datos.js';
import { icono, rotulo } from './iconos.js';
import { normalizar } from './historial.js';
import { releer } from './hoja.js';

export const CATALOGO = {
  gasto: [
    ['Comida y bebida', [
      ['comida', 'Comida', 'cesta', 'alimentacion'],
      ['supermercado', 'Supermercado', 'carrito', 'compra mercadona lidl carrefour'],
      ['restaurantes', 'Restaurantes', 'cubiertos', 'cena comer fuera'],
      ['cafeteria', 'Café y bar', 'cafe', 'cafeteria desayuno cerveza'],
      ['a-domicilio', 'Comida a domicilio', 'pizza', 'glovo uber eats just eat reparto'],
      ['copas', 'Copas', 'copa', 'alcohol fiesta noche discoteca'],
      ['tabaco', 'Tabaco', 'cigarro', 'vaper estanco'],
    ]],
    ['Vivienda', [
      ['casa', 'Casa', 'casa', 'hogar vivienda'],
      ['alquiler', 'Alquiler', 'llave', 'renta piso'],
      ['hipoteca', 'Hipoteca', 'banco', 'prestamo piso'],
      ['comunidad', 'Comunidad', 'edificio', 'vecinos'],
      ['luz', 'Luz', 'luz', 'electricidad endesa iberdrola'],
      ['agua', 'Agua', 'agua', 'canal'],
      ['gas', 'Gas y calefacción', 'fuego', 'butano naturgy'],
      ['internet', 'Internet y móvil', 'wifi', 'telefono fibra movistar orange digi'],
      ['muebles', 'Muebles', 'sofa', 'decoracion ikea'],
      ['electrodomesticos', 'Electrodomésticos', 'lavadora', 'nevera'],
      ['reparaciones', 'Reparaciones', 'herramienta', 'reforma bricolaje leroy merlin fontanero'],
      ['limpieza', 'Limpieza', 'escoba', 'detergente lavanderia tintoreria'],
      ['jardin', 'Plantas y jardín', 'planta', 'flores'],
    ]],
    ['Transporte', [
      ['transporte', 'Transporte', 'coche', 'coche'],
      ['gasolina', 'Gasolina', 'surtidor', 'gasoil diesel combustible repsol cepsa'],
      ['recarga', 'Recarga eléctrica', 'enchufe', 'coche cargador'],
      ['transporte-publico', 'Transporte público', 'autobus', 'metro tren bus renfe cercanias abono'],
      ['taxi', 'Taxi y VTC', 'taxi', 'uber cabify bolt'],
      ['aparcamiento', 'Aparcamiento', 'parking', 'parking garaje zona azul ora'],
      ['peajes', 'Peajes', 'carretera', 'autopista'],
      ['taller', 'Taller e ITV', 'herramienta', 'coche mecanico ruedas revision'],
      ['bici', 'Bici y patinete', 'bici', 'bicicleta'],
    ]],
    ['Salud y cuidado', [
      ['salud', 'Salud', 'salud', 'medico'],
      ['farmacia', 'Farmacia', 'pastilla', 'medicinas'],
      ['dentista', 'Dentista', 'diente', 'dientes'],
      ['optica', 'Óptica', 'gafas', 'lentillas'],
      ['psicologia', 'Psicología', 'bocadillo', 'psicologo terapia'],
      ['peluqueria', 'Peluquería', 'tijeras', 'barberia pelo corte'],
      ['cosmetica', 'Cosmética', 'labial', 'belleza maquillaje perfume estetica'],
      ['gimnasio', 'Gimnasio', 'deporte', 'fitness entrenar'],
    ]],
    ['Compras', [
      ['compras', 'Compras', 'bolsa', 'amazon'],
      ['ropa', 'Ropa', 'ropa', 'zara moda'],
      ['calzado', 'Calzado', 'zapato', 'zapatos zapatillas'],
      ['tecnologia', 'Tecnología', 'ordenador', 'electronica informatica movil'],
      ['libros', 'Libros', 'libro', 'prensa papeleria'],
      ['regalos', 'Regalos', 'regalo', 'cumpleanos navidad'],
    ]],
    ['Ocio', [
      ['ocio', 'Ocio', 'entrada', 'planes'],
      ['cine', 'Cine y espectáculos', 'entrada', 'teatro conciertos museo'],
      ['viajes', 'Viajes', 'avion', 'vacaciones vuelos'],
      ['hoteles', 'Hoteles', 'cama', 'alojamiento airbnb booking'],
      ['videojuegos', 'Videojuegos', 'mando', 'juegos steam playstation nintendo xbox'],
      ['musica', 'Música', 'musica', 'instrumentos discos'],
      ['deporte', 'Deporte', 'balon', 'futbol padel equipacion'],
      ['aficiones', 'Aficiones', 'paleta', 'hobby manualidades'],
      ['loteria', 'Lotería y apuestas', 'dado', 'quiniela euromillones once'],
    ]],
    ['Familia', [
      ['hijos', 'Hijos', 'persona', 'ninos bebe panales'],
      ['colegio', 'Colegio y guardería', 'mochila', 'escuela comedor'],
      ['estudios', 'Estudios', 'estudios', 'universidad cursos formacion master'],
      ['mascotas', 'Mascotas', 'mascota', 'perro gato veterinario pienso'],
      ['donaciones', 'Donaciones', 'corazon', 'ong'],
    ]],
    ['Dinero y trámites', [
      ['suscripciones', 'Suscripciones', 'repetir', 'netflix spotify cuotas'],
      ['seguros', 'Seguros', 'escudo', 'coche hogar vida salud'],
      ['impuestos', 'Impuestos', 'recibo', 'hacienda ibi irpf tasas basura'],
      ['prestamos', 'Préstamos', 'tarjeta', 'credito financiacion plazos'],
      ['comisiones', 'Comisiones', 'porcentaje', 'banco'],
      ['multas', 'Multas', 'alerta', 'dgt sancion'],
      ['inversion', 'Inversión', 'inversion', 'bolsa fondos cripto acciones'],
      ['trabajo', 'Trabajo', 'maletin', 'oficina material autonomo gestoria'],
      ['otros-gastos', 'Otros', 'puntos', 'varios'],
    ]],
  ],
  ingreso: [
    ['Trabajo', [
      ['nomina', 'Nómina', 'billete', 'sueldo salario'],
      ['paga-extra', 'Paga extra', 'estrella', 'bonus incentivo'],
      ['horas-extra', 'Horas y dietas', 'reloj', 'guardias kilometraje'],
      ['autonomo', 'Autónomo', 'maletin', 'facturas clientes freelance'],
      ['propinas', 'Propinas', 'hucha', ''],
    ]],
    ['Ayudas y prestaciones', [
      ['pension', 'Pensión', 'persona', 'jubilacion'],
      ['paro', 'Paro', 'recibo', 'desempleo sepe'],
      ['ayudas', 'Ayudas y becas', 'estudios', 'subvencion'],
    ]],
    ['Ahorro y bienes', [
      ['intereses', 'Intereses', 'porcentaje', 'cuenta remunerada deposito'],
      ['rendimientos', 'Inversiones', 'inversion', 'dividendos bolsa fondos cripto'],
      ['alquiler-cobrado', 'Alquiler cobrado', 'llave', 'renta inquilino'],
      ['ventas', 'Ventas', 'etiqueta', 'wallapop vinted segunda mano'],
    ]],
    ['Otros ingresos', [
      ['devolucion', 'Devolución', 'vuelta', 'reembolso'],
      ['renta', 'Devolución Hacienda', 'banco', 'irpf declaracion renta impuestos'],
      ['bizum', 'Bizum recibido', 'movil', 'amigos pagos'],
      ['regalo', 'Regalo', 'regalo', 'cumpleanos'],
      ['premios', 'Premios', 'estrella', 'loteria sorteo'],
      ['otros-ingresos', 'Otros', 'puntos', 'varios'],
    ]],
  ],
};

const deTipo = (tipo) => [...estado.categorias.values()].filter((c) => c.tipo === tipo);
const buscarPorNombre = (tipo, nombre) => deTipo(tipo).find((c) => normalizar(c.nombre) === normalizar(nombre));

// Las nuevas van al final, pero antes de «Otros» si esa es la última.
export function ordenNuevo(tipo) {
  const suyas = deTipo(tipo);
  const ultima = suyas.at(-1);
  const anterior = suyas.at(-2);
  if (anterior && ultima.id.startsWith('otros-')) return anterior.orden + (ultima.orden - anterior.orden) / 10;
  return Math.max(-1, ...[...estado.categorias.values()].map((c) => c.orden)) + 1;
}

export function ponerCategorias(...nuevas) {
  for (const c of nuevas) estado.categorias.set(c.id, c);
  estado.categorias = new Map([...estado.categorias.values()].sort((a, b) => a.orden - b.orden).map((c) => [c.id, c]));
}

let tipoActual = 'gasto';
let alElegir = null; // Al abrirse desde un movimiento: elegir una la pone en él y cierra.
let incierto = false; // El último intento pudo llegar a guardarse.
let ocupado = false;
let intentos = new Map(); // Reintentar guarda la misma, con su mismo id: no se duplica.

export function abrirCatalogo(tipo, elegir = null) {
  if (!estado.listo || $('hoja-catalogo').open) return;
  tipoActual = tipo;
  alElegir = elegir;
  incierto = false;
  intentos = new Map();
  $('titulo-catalogo').textContent = `Categorías de ${tipo}`;
  $('buscar-categoria').value = '';
  $('estado-catalogo').textContent = '';
  $('error-catalogo').textContent = '';
  $('cerrar-catalogo').textContent = elegir ? 'Cancelar' : 'Hecho';
  $('cerrar-catalogo').classList.toggle('principal', !elegir);
  pintar();
  $('hoja-catalogo').showModal();
  $('hoja-catalogo').querySelector('.cuerpo').scrollTop = 0;
  $('titulo-catalogo').focus();
}

function pintar() {
  const palabras = normalizar($('buscar-categoria').value).split(' ').filter(Boolean);
  const grupos = CATALOGO[tipoActual].map(([titulo, lista]) => {
    const g = crear('section');
    const r = crear('div', 'rejilla');
    for (const dato of lista) {
      const donde = normalizar(`${titulo} ${dato[1]} ${dato[3]}`);
      if (palabras.every((p) => donde.includes(p))) r.append(casilla(dato));
    }
    g.append(crear('h3', '', titulo), r);
    return r.childElementCount ? g : null;
  }).filter(Boolean);
  $('catalogo-categorias').replaceChildren(...grupos);
  $('sin-categorias').hidden = grupos.length > 0;
}

function casilla(dato) {
  const [id, nombre, dibujo] = dato;
  const suya = buscarPorNombre(tipoActual, nombre);
  const b = crear('button');
  b.type = 'button';
  b.dataset.categoria = id;
  if (suya && !suya.oculta) b.className = 'puesta';
  b.setAttribute('aria-label', `${nombre}${!suya ? '' : suya.oculta ? ', oculta' : ', ya la tienes'}`);
  b.append(icono(dibujo), rotulo(nombre));
  b.onclick = () => elegir(dato, b);
  return b;
}

async function elegir([id, nombre, dibujo], b) {
  if (ocupado) return;
  const suya = buscarPorNombre(tipoActual, nombre);
  $('error-catalogo').textContent = '';
  if (suya && !suya.oculta) {
    if (alElegir) terminar(suya.id);
    else $('estado-catalogo').textContent = `Ya tienes ${nombre}`;
    return;
  }
  const c = suya ? { ...suya, oculta: false } : intentos.get(id) ?? {
    // Si renombró la de serie, su id ya está en uso.
    id: estado.categorias.has(id) ? crypto.randomUUID() : id, nombre, tipo: tipoActual, icono: dibujo, orden: ordenNuevo(tipoActual),
  };
  intentos.set(id, c);
  ocupado = true;
  try {
    await guardarCategoria(c);
    anotarCambio();
    ponerCategorias(c);
    cambio({ conservar: true });
    if (alElegir) return terminar(c.id);
    b.replaceWith(casilla([id, nombre, dibujo]));
    document.querySelector(`#catalogo-categorias [data-categoria="${id}"]`)?.focus();
    $('estado-catalogo').textContent = `${suya ? 'Visible' : 'Añadida'}: ${nombre}`;
  } catch (fallo) {
    console.error(fallo);
    incierto ||= Boolean(fallo?.incierto);
    $('estado-catalogo').textContent = '';
    $('error-catalogo').textContent = incierto
      ? 'No se sabe si se ha guardado. Tócala otra vez: no se duplicará.'
      : 'No se ha podido guardar. Inténtalo otra vez.';
  } finally {
    ocupado = false;
  }
}

function terminar(id) {
  const avisar = alElegir;
  $('hoja-catalogo').close();
  avisar(id);
}

function cerrar() {
  if (ocupado) return;
  $('hoja-catalogo').close();
  if (incierto) releer();
}

$('buscar-categoria').oninput = pintar;
$('buscar-categoria').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
$('cerrar-catalogo').onclick = cerrar;
$('hoja-catalogo').oncancel = (e) => { e.preventDefault(); cerrar(); };
for (const b of document.querySelectorAll('[data-catalogo]')) b.onclick = () => abrirCatalogo(b.dataset.catalogo);
document.addEventListener('mas-categorias', (e) => abrirCatalogo(e.detail.tipo, e.detail.elegir));
