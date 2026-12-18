/* portal2027-vistas.js — página unificada: «Asistencia y conducta» y «Apreciación» en UNA sola hoja.
   Ya no se esconde una vista para mostrar la otra: las dos secciones se ven juntas, una debajo de la otra.
   La barra de arriba son solo accesos rápidos para bajar a cada sección. */
(function () {
  'use strict';
  var P = window.portal2027;
  var el = P.el;
  var qs = new URLSearchParams(window.location.search);
  var pedidaApreciacion = (qs.get('vista') === 'apreciacion' || qs.get('evaluacion') || qs.get('parte')) ? true : false;

  function irA(v) {
    var destino = v === 'apreciacion'
      ? document.getElementById('contenido-apreciacion')
      : (document.querySelector('#contenido .asis-lista') || document.getElementById('contenido'));
    if (destino && destino.scrollIntoView) { destino.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }

  var DEFINICION = [['asistencia', 'Asistencia y conducta'], ['apreciacion', 'Apreciación']];
  var barra = el('div', { clase: 'asis-pestanas vistas-barra', role: 'navigation', 'aria-label': 'Ir a una sección de la hoja' },
    DEFINICION.map(function (d) {
      return el('button', { type: 'button', clase: 'asis-pestana', texto: d[1], onclick: function () { irA(d[0]); } });
    }));

  document.body.classList.add('vista-asistencia', 'vista-apreciacion');
  window.portal2027Vistas = { barra: barra, mostrar: irA, actual: function () { return 'todo'; } };

  // Si llegan desde la libreta pidiendo una apreciación, bajar a esa sección cuando ya esté dibujada.
  if (pedidaApreciacion) {
    var intentos = 0;
    var t = setInterval(function () {
      var cont = document.getElementById('contenido-apreciacion');
      intentos++;
      if (cont && cont.querySelector('.ap-selector')) { clearInterval(t); irA('apreciacion'); }
      else if (intentos > 60) { clearInterval(t); }
    }, 250);
  }
})();
