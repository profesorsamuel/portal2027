/* portal2027-cuadro-aprobados-pdf.js — «Cuadro de estudiantes aprobados y reprobados» en PDF (A4 horizontal).
   Una página por materia (todos sus grados juntos, como el modelo oficial). Texto vectorial y nítido.
   Este módulo SOLO dibuja: recibe los resúmenes ya calculados por portal2027.aprobadosCore.calcularGrupo()
   y no lee ni escribe nada en la base. Requiere jsPDF (window.jspdf.jsPDF) y portal2027.aprobadosCore. */
(function (raiz, fabrica) {
  'use strict';
  var API = fabrica(raiz);
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; }
  var P = (raiz.portal2027 = raiz.portal2027 || {});
  P.cuadroAprobadosPdf = API;
})(typeof window !== 'undefined' ? window : globalThis, function (raiz) {
  'use strict';

  var W = 842, H = 595, M = 28;                       // A4 horizontal en puntos
  var COL = {
    navy: [30, 41, 59], indigo: [79, 70, 229], blanco: [255, 255, 255], total: [238, 240, 250],
    naranja: [255, 243, 224], texto: [30, 30, 30], suave: [90, 90, 90], titulo: [49, 46, 129]
  };
  var NOTAS = [
    'NOTA: 1- Haga el % de cada nivel y por asignatura.',
    '2- Deberá remitir a la Dirección 1 original y 1 copia.',
    '3- El/la profesor(a) de la asignatura y la dirección deberán conservar una copia.',
    '4- En la columna de reprobados anotar la cantidad hasta la fecha.'
  ];
  // Pesos relativos de las 16 columnas (se escalan al ancho útil).
  var PESOS = [58, 78, 30, 30, 42, 52, 30, 30, 42, 52, 30, 30, 42, 52, 36, 36];

  var EXTRA_WINANSI = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  function seguro(t) {                                  // fuentes estándar del PDF (Latin-1 / WinAnsi)
    t = String(t === null || t === undefined ? '' : t).replace(/\s+/g, ' ').trim();
    var s = '';
    for (var i = 0; i < t.length; i++) {
      var ch = t.charAt(i), c = ch.charCodeAt(0);
      if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255) || EXTRA_WINANSI.indexOf(ch) !== -1) { s += ch; continue; }
      var base = ch.normalize ? ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : '';
      s += (base && base.charCodeAt(0) < 127) ? base : (c >= 0xD800 && c <= 0xDFFF ? '' : '?');
    }
    return s;
  }
  function limpio(t) { return seguro(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }
  function nombreArchivo(d) {
    return 'Cuadro_Aprobados_' + (limpio(d.asignatura) || 'Materia') + '_' + (limpio(d.trimestre) || 'Trimestre') + '_' + (limpio(d.anio) || 'Anio') + '.pdf';
  }
  function claseJsPDF() {
    var J = raiz.jspdf && raiz.jspdf.jsPDF;
    if (!J) { throw new Error('No se pudo cargar la biblioteca de PDF. Revise su conexión a internet y recargue la página.'); }
    return J;
  }
  function core() {
    var C = raiz.portal2027 && raiz.portal2027.aprobadosCore;
    if (!C) { throw new Error('Falta el módulo de aprobados (portal2027.aprobadosCore).'); }
    return C;
  }
  function nuevo() { return { M: 0, F: 0, X: 0 }; }

  // Fila TOTALES: suma de conteos; los porcentajes se calculan sobre la matrícula total (nunca se promedian).
  function totales(resumenes) {
    var g = { grupo: 'TOTALES', activos: 0, ap: nuevo(), rep: nuevo(), sin: nuevo(), ret: nuevo() };
    resumenes.forEach(function (s) {
      g.activos += s.activos;
      ['ap', 'rep', 'sin', 'ret'].forEach(function (k) { ['M', 'F', 'X'].forEach(function (x) { g[k][x] += s[k][x]; }); });
    });
    return g;
  }
  function celdasFila(s, C) {
    return [s.grupo, s.activos,
      s.ap.M, s.ap.F, C.tot(s.ap), C.pct(C.tot(s.ap), s.activos),
      s.rep.M, s.rep.F, C.tot(s.rep), C.pct(C.tot(s.rep), s.activos),
      s.sin.M, s.sin.F, C.tot(s.sin), C.pct(C.tot(s.sin), s.activos),
      s.ret.M, s.ret.F].map(function (v) { return String(v); });
  }
  function textoPendientes(resumenes, C) {
    var pend = [].concat.apply([], resumenes.map(function (s) { return s.pendientes || []; }));
    return pend.map(function (p) { return p.grupo + ' - ' + p.nombre + ': ' + Number(p.minimo).toFixed(2); });
  }

  function construir(d, J, existente) {
    var C = core();
    var doc = existente || new (J || claseJsPDF())({ unit: 'pt', format: 'a4', orientation: 'landscape', compress: true });
    if (existente) { doc.addPage('a4', 'landscape'); }
    var fam = 'helvetica', ancho = W - 2 * M, y = M;
    function color(c) { doc.setTextColor.apply(doc, c); }
    function relleno(c) { doc.setFillColor.apply(doc, c); }
    function trazo(c) { doc.setDrawColor.apply(doc, c); }

    // Encabezado institucional (recuadro).
    trazo(COL.navy); doc.setLineWidth(1.4); doc.rect(M, y, ancho, 34, 'S');
    doc.setFont(fam, 'bold'); doc.setFontSize(12.5); color(COL.navy);
    doc.text(seguro(d.institucion), W / 2, y + 21, { align: 'center' });
    y += 34 + 20;
    doc.setFontSize(11); color(COL.titulo);
    doc.text('CUADRO DE ESTUDIANTES APROBADOS Y REPROBADOS', W / 2, y, { align: 'center' });
    y += 15; doc.setFontSize(10); color(COL.navy);
    doc.text('NOMBRE DEL PROFESOR: ' + seguro(d.profesor), W / 2, y, { align: 'center' });
    y += 24;

    // Datos de la asignatura.
    function par(etq, val, x, yy) {
      doc.setFont(fam, 'bold'); doc.setFontSize(9.5); color(COL.texto); doc.text(etq + ':', x, yy);
      var w = doc.getTextWidth(etq + ':') + 4;
      doc.setFont(fam, 'normal'); doc.text(seguro(val), x + w, yy);
    }
    par('ASIGNATURA', d.asignatura, M, y); par('NIVELES', d.nivelesTxt, W * 0.40, y); par('TRIMESTRE', d.trimestre, W * 0.74, y);
    y += 16;
    par('AÑO ELECTIVO', d.anio, M, y); par('JORNADA', d.jornada, W * 0.40, y);
    y += 14;

    // Tabla: dos filas de encabezado, una fila por grado y fila TOTALES.
    var filas = d.resumenes.map(function (s) { return celdasFila(s, C); }), tot = totales(d.resumenes);
    var filaTot = celdasFila(tot, C);
    var n = filas.length + 1, h1 = 20, h2 = 18;
    var reservaAbajo = 150;                                           // examen + causas + notas + firmas
    var disp = H - M - reservaAbajo - y - h1 - h2;
    var hF = Math.max(14, Math.min(26, disp / Math.max(n, 1)));
    var suma = PESOS.reduce(function (a, b) { return a + b; }, 0), w = PESOS.map(function (p) { return p * ancho / suma; });
    var xs = [M]; w.forEach(function (x) { xs.push(xs[xs.length - 1] + x); });
    var yFin = y + h1 + h2 + n * hF;
    var fs = Math.min(10, hF * 0.5 + 2);

    relleno(COL.indigo); doc.rect(M, y, ancho, h1 + h2, 'F');
    relleno(COL.naranja); doc.rect(xs[14], y + h1 + h2, w[14] + w[15], filas.length * hF, 'F');
    relleno(COL.total); doc.rect(M, y + h1 + h2 + filas.length * hF, ancho, hF, 'F');
    trazo(COL.navy); doc.setLineWidth(0.8);
    doc.rect(M, y, ancho, yFin - y, 'S');
    for (var r = 0; r <= n; r++) { var yy = y + h1 + h2 + r * hF; doc.line(M, yy, M + ancho, yy); }
    doc.line(xs[2], y + h1, M + ancho, y + h1);      // GRADO y MATRÍCULA ocupan las dos filas
    xs.forEach(function (xx, i) {
      if (i === 0 || i === xs.length - 1) { return; }
      var corto = (i === 3 || i === 4 || i === 5 || i === 7 || i === 8 || i === 9 || i === 11 || i === 12 || i === 13 || i === 15);   // subcolumnas internas: no cruzan el encabezado superior
      doc.line(xx, corto ? y + h1 : y, xx, yFin);
    });
    doc.setFont(fam, 'bold'); doc.setFontSize(8.5); color(COL.blanco);
    var grupos = [[0, 0, 'GRADO'], [1, 1, 'MATRÍCULA\nPOR GRADO'], [2, 5, 'APROBADOS'], [6, 9, 'REPROBADOS HASTA LA FECHA'], [10, 13, 'SIN CALIFICACIONES'], [14, 15, 'RETIRADOS']];
    grupos.forEach(function (g) {
      var x0 = xs[g[0]], x1 = xs[g[1] + 1], cx = (x0 + x1) / 2;
      if (g[0] <= 1) { doc.text(g[2].split('\n').map(seguro), cx, y + (h1 + h2) / 2 + (g[2].indexOf('\n') >= 0 ? -3 : 3), { align: 'center' }); }
      else { doc.text(seguro(g[2]), cx, y + h1 / 2 + 3, { align: 'center' }); }
    });
    var sub = ['M', 'F', 'TOTAL', '%', 'M', 'F', 'TOTAL', '%', 'H', 'M', 'TOTAL', '%', 'H', 'M'];
    sub.forEach(function (t, i) { doc.text(t, (xs[i + 2] + xs[i + 3]) / 2, y + h1 + h2 / 2 + 3, { align: 'center' }); });

    var NEGRITA = { 0: 1, 4: 1, 8: 1, 12: 1 };                      // grado y columnas TOTAL, como en el modelo
    function dibujaFila(cs, i, todaNegrita) {
      var cy = y + h1 + h2 + i * hF + hF / 2 + fs * 0.35;
      doc.setFontSize(fs); color(COL.texto);
      cs.forEach(function (t, c) {
        doc.setFont(fam, (todaNegrita || NEGRITA[c]) ? 'bold' : 'normal');
        doc.text(seguro(t), (xs[c] + xs[c + 1]) / 2, cy, { align: 'center' });
      });
    }
    filas.forEach(function (cs, i) { dibujaFila(cs, i, false); });
    dibujaFila(filaTot, filas.length, true);
    y = yFin;

    // Zona inferior anclada al fondo: firmas, notas, causas; el espacio sobrante es para «cuidar su nota de Examen».
    var firmaTxtY = H - M - 4, firmaLineaY = firmaTxtY - 12;
    var notaTop = firmaLineaY - 18 - NOTAS.length * 10.5;
    var causasTop = notaTop - 12 - 16;
    var examenBase = causasTop - 14;

    if (d.mostrarExamen) {
      var yE = y + 20;
      doc.setFont(fam, 'bold'); doc.setFontSize(10.5); color(COL.titulo);
      doc.text('Estudiantes que deben cuidar su nota de Examen', M, yE);
      trazo([200, 203, 225]); doc.setLineWidth(0.6); doc.line(M, yE + 4, M + ancho, yE + 4);
      doc.setFont(fam, 'normal'); doc.setFontSize(9); color(COL.texto);
      var lista = textoPendientes(d.resumenes, C);
      var texto = lista.length ? lista.join('  |  ') : 'No hay estudiantes aprobados a la espera de nota de Examen en los grados seleccionados.';
      var lineas = doc.splitTextToSize(seguro(texto), ancho), maxL = Math.max(1, Math.floor((examenBase - (yE + 18)) / 11));
      if (lineas.length > maxL) {
        lineas = lineas.slice(0, maxL);
        lineas[maxL - 1] = String(lineas[maxL - 1]).replace(/\s*\|?\s*[^|]*$/, '') + '  | ... (la lista completa está en pantalla)';
      }
      lineas.forEach(function (l, i) { doc.text(l, M, yE + 18 + i * 11); });
    }

    doc.setFont(fam, 'bold'); doc.setFontSize(9.5); color(COL.texto);
    doc.text('CAUSAS DEL RETIRO DEL ALUMNO SIN CALIFICACIONES:', M, causasTop - 4);
    relleno(COL.naranja); doc.rect(M, causasTop, ancho, 16, 'F');
    trazo([120, 120, 120]); doc.setLineWidth(0.8); doc.line(M, causasTop + 16, M + ancho, causasTop + 16);

    NOTAS.forEach(function (t, i) {
      doc.setFont(fam, i === 0 ? 'bold' : 'normal'); doc.setFontSize(8.5); color(COL.texto);
      if (i === 0) { doc.text('NOTA:', M, notaTop + i * 10.5); doc.setFont(fam, 'normal'); doc.text(seguro(t.replace(/^NOTA:\s*/, '')), M + doc.getTextWidth('NOTA: ') + 2, notaTop + i * 10.5); }
      else { doc.text(seguro(t), M, notaTop + i * 10.5); }
    });

    trazo(COL.navy); doc.setLineWidth(0.9);
    [[W * 0.28, 'FIRMA DEL PROFESOR'], [W * 0.72, 'FIRMA DEL DIRECTOR']].forEach(function (f) {
      doc.line(f[0] - 110, firmaLineaY, f[0] + 110, firmaLineaY);
      doc.setFont(fam, 'normal'); doc.setFontSize(9); color(COL.texto);
      doc.text(f[1], f[0], firmaTxtY, { align: 'center' });
    });

    if (!existente && doc.getNumberOfPages() !== 1) { throw new Error('El cuadro debe quedar en una sola página.'); }
    doc.setProperties({ title: 'Cuadro de aprobados y reprobados · ' + seguro(d.asignatura) + ' · ' + seguro(d.trimestre) + ' · ' + seguro(d.anio), subject: 'Cuadro de aprobados y reprobados', creator: 'Portal ' + seguro(d.anio) });
    doc.__diseno = { filas: filas.length, altoFila: hF, finTabla: yFin, causasTop: causasTop };   // solo para pruebas
    return doc;
  }

  function archivo(datos) { return construir(datos).output('blob'); }
  function descargar(datos) { var doc = construir(datos), nombre = nombreArchivo(datos); doc.save(nombre); return nombre; }
  // Varias materias en un solo PDF (una página por materia). Con «ventana» (abierta por el clic) se abre para imprimir.
  function varios(lista, opciones, ventana) {
    if (!lista.length) { return Promise.reject(new Error('No hay materias para incluir.')); }
    opciones = opciones || {};
    return Promise.resolve().then(function () {
      var doc;
      lista.forEach(function (datos) { doc = construir(datos, null, doc); });
      var nombre = opciones.nombreArchivo || ('Cuadros_Aprobados_' + limpio(lista[0].trimestre) + '_' + limpio(lista[0].anio) + '.pdf');
      if (ventana && !ventana.closed) { ventana.location.href = URL.createObjectURL(doc.output('blob')); }
      else { doc.save(nombre); }
      return nombre;
    });
  }

  return { construir: construir, archivo: archivo, descargar: descargar, varios: varios, nombreArchivo: nombreArchivo, totales: totales, seguro: seguro, limpio: limpio };
});
