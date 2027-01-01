// Importes siempre en céntimos, como enteros. Nunca se usan decimales.

export const MAXIMO = 99_999_999_99;

// Convierte lo escrito o pegado en céntimos.
// El punto separa miles y la coma, decimales: 1.200 = mil doscientos; 1,20 = uno con veinte.
// Un punto seguido de una o dos cifras solo puede ser un decimal: 1.5 = uno con cincuenta.
// Devuelve { centimos } o { error }. Con el campo vacío, error es ''.
export function leerImporte(texto) {
  const t = String(texto).replace(/[\s\u00a0\u202f]+/g, ' ').trim().replace(/^(?:€|EUR) ?| ?(?:€|EUR)$/gi, '');
  if (!t) return { error: '' };
  if (/^[-−]/.test(t)) return { error: 'Escribe el importe sin signo.' };

  const m =
    t.match(/^(\d+)(?:,(\d{0,2}))?$/) ||
    t.match(/^([1-9]\d{0,2}(?:\.\d{3})+)(?:,(\d{0,2}))?$/) ||
    t.match(/^([1-9]\d{0,2}(?: \d{3})+)(?:,(\d{0,2}))?$/) ||
    t.match(/^(\d+)\.(\d{1,2})$/) ||
    t.match(/^()[,.](\d{1,2})$/);
  if (!m) {
    return { error: /,\d{3,}$/.test(t) ? 'Como máximo, dos decimales.' : 'No entiendo este importe.' };
  }
  const enteros = m[1].replace(/\D/g, '').replace(/^0+(?=\d)/, '') || '0';
  if (enteros.length > 8) return { error: 'El importe es demasiado grande.' };
  const centimos = Number(enteros) * 100 + Number((m[2] || '').padEnd(2, '0'));
  if (centimos === 0) return { error: 'El importe tiene que ser mayor que cero.' };
  return { centimos };
}

// 120000 -> "1.200,00 €"
export function escribirImporte(centimos, signo = '') {
  const abs = Math.abs(centimos);
  const resto = abs % 100;
  const enteros = String((abs - resto) / 100).replace(/\B(?=(\d{3})+$)/g, '.');
  const s = signo || (centimos < 0 ? '−' : '');
  return `${s}${enteros},${String(resto).padStart(2, '0')}\u00a0€`;
}
