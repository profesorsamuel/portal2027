/* portal2027-festival-compacto.js
   1) Mueve el festival Ciencia en Escena a la semana 12 (lunes 17 a viernes 21 de mayo de 2027), también en el texto
      de las tareas del proyecto. Debe cargarse justo DESPUÉS de portal2027-proyecto-final.js.
   2) Vista del estudiante: cada bloque de «Ciencia en Escena» se pliega (festival, cronograma, partes, espacios
      creativos) y dentro del festival se pliegan el programa, las 4 actividades y la tabla de evaluación. */
(function () {
  'use strict';
  var P = window.portal2027 || {};

  /* ---------- 1) Fechas del festival: 17 al 21 de mayo ---------- */
  var INICIO = '2027-05-17', MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  function sumar(iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); var p = function (x) { return (x < 10 ? '0' : '') + x; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  var DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  function corto(iso) { var d = new Date(iso + 'T12:00:00'); return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; }
  try {
    var PF = P.proyectoFinal, FE = PF && PF.FESTIVAL;
    if (FE && FE.dias && FE.dias[0] && FE.dias[0].fecha !== INICIO) {
      var viejas = FE.dias.map(function (d) { return corto(d.fecha); });
      var semanaVieja = FE.semana;
      FE.dias.forEach(function (d, i) { d.fecha = sumar(INICIO, i); });
      FE.semana = 12;
      (PF.ETAPAS || []).forEach(function (e) {
        var t = String(e.texto || '');
        viejas.forEach(function (v, i) { t = t.split('• ' + v + ':').join('• ' + corto(FE.dias[i].fecha) + ':'); });
        t = t.split('(semana ' + semanaVieja + ')').join('(semana 12)');
        t = t.replace('semana 12: repaso general · semana 13: examen', 'semana 12: festival y repaso · semana 13: examen');
        e.texto = t;
      });
    }
  } catch (e) { console.error('Fechas del festival', e); }

  /* ---------- 2) Vista compacta (solo estudiantes) ---------- */
  var ABIERTO = { 'Partes del proyecto': true };   /* lo que se muestra abierto al inicio */
  function llave(txt) { return String(txt || '').replace(/\s*\(\d+[^)]*\)\s*$/, '').trim(); }
  function conmutador(k, texto, nodos, nivel) {
    var caja = document.createElement('div'); caja.className = 'cmp-sub cmp-' + nivel;
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'cmp-toggle';
    var cuerpo = document.createElement('div'); cuerpo.className = 'cmp-cuerpo';
    function estado() { var a = !!ABIERTO[k]; cuerpo.hidden = !a; btn.setAttribute('aria-expanded', a ? 'true' : 'false'); }
    btn.textContent = texto;
    btn.addEventListener('click', function () { ABIERTO[k] = !ABIERTO[k]; estado(); });
    nodos.forEach(function (n) { cuerpo.appendChild(n); });
    caja.append(btn, cuerpo); estado();
    return caja;
  }
  function subgrupos(cuerpo) {
    var hijos = Array.prototype.slice.call(cuerpo.children), i;
    for (i = 0; i < hijos.length; i++) {
      var n = hijos[i], t = n.textContent || '';
      if (n.tagName === 'UL' && !n.closest('.cmp-sub') && hijos[i - 1] && hijos[i - 1].tagName === 'P' && !/^Las 4 actividades/.test(hijos[i - 1].textContent) && /día|lunes|martes|GRAN FINAL|salón/i.test(t)) {
        var ref = n.nextSibling, c = conmutador('festival:programa', '📅 Programa de los 5 días', [n], 'sub'); cuerpo.insertBefore(c, ref);
      } else if (n.tagName === 'P' && /^Las 4 actividades/.test(t) && hijos[i + 1] && hijos[i + 1].tagName === 'UL') {
        var c2 = conmutador('festival:actividades', '🎭 Las 4 actividades de cada equipo', [hijos[i + 1]], 'sub'); cuerpo.insertBefore(c2, n); n.remove();
      } else if (n.tagName === 'P' && /^📊/.test(t) && hijos[i + 1] && hijos[i + 2]) {
        var tabla = hijos[i + 1].querySelector && hijos[i + 1].querySelector('table'); if (tabla) { tabla.classList.add('cmp-tabla'); }
        var c3 = conmutador('festival:tabla', '📊 Tabla de evaluación del jurado', [hijos[i + 1], hijos[i + 2]], 'sub'); cuerpo.insertBefore(c3, n); n.remove();
      }
    }
  }
  function procesar(sec) {
    var h = sec.querySelector(':scope > h4');
    if (!h || h.getAttribute('data-cmp') || sec.classList.contains('equipo-ce')) { return; }
    h.setAttribute('data-cmp', '1');
    var k = llave(h.textContent), txt = h.textContent, nodos = [];
    while (h.nextSibling) { nodos.push(h.nextSibling); sec.removeChild(h.nextSibling); }
    var c = conmutador(k, txt, nodos, 'sec');
    h.textContent = ''; h.appendChild(c.firstChild);
    var cuerpo = c.lastChild;
    sec.appendChild(cuerpo);
    if (/^🎪/.test(k)) { subgrupos(cuerpo); }
    sec.classList.add('cmp-seccion');
  }
  function barrer() {
    if (!document.body || document.body.getAttribute('data-rol') !== 'estudiante') { return; }
    var secs = document.querySelectorAll('section.grupo-tareas27');
    for (var i = 0; i < secs.length; i++) {
      var s = secs[i], h = s.querySelector(':scope > h4');
      if (h && /^(🎪|🗓|Partes del proyecto|🌟)/.test(h.textContent.trim())) { procesar(s); }
    }
  }
  var prog = false;
  function iniciar() {
    new MutationObserver(function () { if (prog) { return; } prog = true; requestAnimationFrame(function () { prog = false; barrer(); }); })
      .observe(document.body, { childList: true, subtree: true });
    barrer();
  }
  if (document.body) { iniciar(); } else { document.addEventListener('DOMContentLoaded', iniciar); }
})();
