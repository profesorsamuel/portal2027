/* portal2027-vistas.js — pestañas de la página unificada: «Asistencia y conducta» y «Apreciación».
   Las dos vistas comparten el mismo encabezado (el de Asistencia). Aquí solo se muestra una u otra;
   cada módulo (asistencia / apreciación) sigue guardando sus datos como siempre. */
(function () {
  'use strict';
  var P = window.portal2027;
  var el = P.el;
  var qs = new URLSearchParams(window.location.search);
  var actual = (qs.get('vista') === 'apreciacion' || qs.get('evaluacion') || qs.get('parte')) ? 'apreciacion' : 'asistencia';
  var botones = {};
  var DEFINICION = [['asistencia', 'Asistencia y conducta'], ['apreciacion', 'Apreciación']];

  function mostrar(v, cambiarUrl) {
    actual = v;
    document.body.classList.toggle('vista-apreciacion', v === 'apreciacion');
    document.body.classList.toggle('vista-asistencia', v === 'asistencia');
    DEFINICION.forEach(function (d) {
      var activa = d[0] === v;
      botones[d[0]].setAttribute('aria-selected', String(activa));
      botones[d[0]].classList.toggle('asis-pestana-activa', activa);
    });
    if (cambiarUrl && window.history && window.history.replaceState) {
      var u = new URL(window.location.href);
      if (v === 'apreciacion') { u.searchParams.set('vista', 'apreciacion'); }
      else { u.searchParams.delete('vista'); u.searchParams.delete('evaluacion'); u.searchParams.delete('parte'); }
      window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    }
  }

  var barra = el('div', { clase: 'asis-pestanas vistas-barra', role: 'tablist', 'aria-label': 'Asistencia o apreciación' },
    DEFINICION.map(function (d) {
      botones[d[0]] = el('button', { type: 'button', role: 'tab', clase: 'asis-pestana', texto: d[1],
        onclick: function () { if (actual !== d[0]) { mostrar(d[0], true); } } });
      return botones[d[0]];
    }));

  window.portal2027Vistas = { barra: barra, mostrar: mostrar, actual: function () { return actual; } };
  mostrar(actual, false);
})();
