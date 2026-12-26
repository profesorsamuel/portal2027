/* Página anterior de calificación: abrir el registro de clases. */
(function () {
  'use strict';
  var q = new URLSearchParams(window.location.search);
  var destino = new URL('portal2027-clases.html', window.location.href);
  ['asignacion', 'trimestre', 'clase'].forEach(function (k) {
    if (q.has(k)) destino.searchParams.set(k, q.get(k));
  });
  window.location.replace(destino.href);
})();
