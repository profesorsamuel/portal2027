/* portal2027-notas.js — regla ÚNICA para escribir una nota a mano.
   Toda pantalla del profesor (libreta, clases, apreciación, asistencia/conducta/preguntas, importación)
   debe leer lo escrito con leer() y mostrarlo con formato(). Así una nota siempre tiene el mismo aspecto:
   un número de 0.0 a 5.0 con UN solo decimal (4.5, 3.0, 5.0). Vacío no es cero. */
(function (raiz, fabrica) {
  'use strict';
  var modulo = fabrica();
  if (typeof module !== 'undefined' && module.exports) { module.exports = modulo; }
  var P = (raiz.portal2027 = raiz.portal2027 || {});
  P.notas = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var MENSAJE = 'La nota debe ir de 0.0 a 5.0 con un solo decimal (por ejemplo 4.5).';

  // Devuelve { ok, vacio, valor, error }. Acepta coma o punto. «4», «4.5» y «4.50» valen; «4.25» y «5.1» no.
  function leer(texto) {
    var t = String(texto === null || texto === undefined ? '' : texto).trim().replace(',', '.');
    if (t === '') { return { ok: true, vacio: true, valor: null, error: '' }; }
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) { return { ok: false, vacio: false, valor: NaN, error: MENSAJE }; }
    var n = Number(t);
    if (!isFinite(n) || n < 0 || n > 5) { return { ok: false, vacio: false, valor: NaN, error: MENSAJE }; }
    if (Math.abs(n * 10 - Math.round(n * 10)) > 1e-9) { return { ok: false, vacio: false, valor: NaN, error: MENSAJE }; }
    return { ok: true, vacio: false, valor: Math.round(n * 10) / 10, error: '' };
  }

  // Número ya validado (o guardado) -> «4.5». Sin valor -> '' (nunca «0.0»).
  function formato(v) {
    if (v === null || v === undefined || v === '' || !isFinite(Number(v))) { return ''; }
    return (Math.floor(Number(v) * 10 + 0.5 + 1e-9) / 10).toFixed(1);
  }

  // Al salir de una casilla de nota: «4» -> «4.0», «4,5» -> «4.5». Si no es válida la deja como está.
  function normalizarCaja(input) {
    var r = leer(input.value);
    if (r.ok && !r.vacio) { input.value = formato(r.valor); }
    return r;
  }

  return { MENSAJE: MENSAJE, leer: leer, formato: formato, normalizarCaja: normalizarCaja };
});
