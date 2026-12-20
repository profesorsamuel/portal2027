/* portal2027-calculadora-notas.js — Generador de tabla de notas y calificación de un ejercicio.
   Fórmula MEDUCA, escala lineal base 5.0:  nota = (puntos ÷ total) × 4 + 1, redondeada a 1 decimal.
   Solo calcula en el navegador: no usa la base de datos ni guarda nombres ni notas. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MAX_TOTAL = 200;
  var filas = []; // resultados del grupo, para copiar, descargar e imprimir

  if (/(^|[?&])modo=estudiante(&|$)/.test(location.search)) {
    document.body.classList.add('modo-estudiante');
    document.querySelector('header p').textContent = 'Calcula tu nota con la fórmula MEDUCA · Escala de 1.0 a 5.0';
  }

  function aNumero(texto) {
    var t = String(texto == null ? '' : texto).trim().replace(',', '.');
    if (t === '' || !/^\d+(\.\d+)?$/.test(t)) return NaN;
    return parseFloat(t);
  }
  function nota(puntos, total) {
    var n = (puntos / total) * 4 + 1;
    return Math.round((n + 1e-9) * 10) / 10;
  }
  function fmt(n) { return n.toFixed(1); }
  function fmtPuntos(p) { return (Math.round(p * 100) / 100).toString().replace('.', ','); }

  function leerConfig() {
    var total = aNumero($('total').value);
    var minima = aNumero($('minima').value);
    var aviso = '';
    if (!(total >= 1 && total <= MAX_TOTAL)) aviso = 'El total de puntos debe estar entre 1 y ' + MAX_TOTAL + '.';
    else if (!(minima >= 1 && minima <= 5)) aviso = 'La nota mínima debe estar entre 1.0 y 5.0.';
    $('aviso-datos').textContent = aviso;
    return aviso ? null : { total: total, minima: minima };
  }

  function el(tag, texto, clase) {
    var e = document.createElement(tag);
    if (texto !== undefined) e.textContent = texto;
    if (clase) e.className = clase;
    return e;
  }
  function etiqueta(aprobado) {
    return el('span', aprobado ? 'Aprobado' : 'Reprobado', 'etiqueta ' + (aprobado ? 'aprobado' : 'reprobado'));
  }

  function dibujarEscala(cfg) {
    var cuerpo = $('cuerpo-escala');
    cuerpo.textContent = '';
    if (!cfg) return;
    var actual = aNumero($('puntos').value);
    for (var p = 0; p <= cfg.total; p++) {
      var n = nota(p, cfg.total), ok = n >= cfg.minima;
      var tr = el('tr', undefined, (ok ? '' : 'fila-reprobado') + (p === actual ? ' fila-actual' : ''));
      tr.appendChild(el('td', String(p)));
      tr.appendChild(el('td', fmt(n)));
      var td = el('td'); td.appendChild(etiqueta(ok)); tr.appendChild(td);
      cuerpo.appendChild(tr);
    }
  }

  function calcularUno(cfg) {
    var salida = $('nota-uno'), estado = $('estado-uno');
    estado.textContent = ''; estado.className = '';
    var txt = $('puntos').value.trim();
    if (!cfg || txt === '') { salida.textContent = '—'; return; }
    var p = aNumero(txt);
    if (isNaN(p)) { salida.textContent = '—'; estado.textContent = 'Escribe un número válido.'; estado.className = 'etiqueta pendiente'; return; }
    if (p > cfg.total) { salida.textContent = '—'; estado.textContent = 'Excede el total de ' + fmtPuntos(cfg.total) + ' puntos.'; estado.className = 'etiqueta reprobado'; return; }
    var n = nota(p, cfg.total), ok = n >= cfg.minima;
    salida.textContent = fmt(n);
    estado.textContent = ok ? 'Aprobado' : 'Reprobado';
    estado.className = 'etiqueta ' + (ok ? 'aprobado' : 'reprobado');
  }

  // Cada línea: «Nombre; puntos», «Nombre, puntos», «Nombre<TAB>puntos» o «Nombre puntos». Sin número = sin calificar.
  function parsear(texto) {
    var salida = [];
    texto.split(/\r?\n/).forEach(function (linea) {
      linea = linea.trim();
      if (!linea) return;
      var m = linea.match(/^(.*?)[\s;,\t]+(\d+(?:[.,]\d+)?)\s*$/);
      if (m && m[1].trim()) salida.push({ nombre: m[1].trim().replace(/[;,\t]+$/, '').trim(), puntos: aNumero(m[2]) });
      else if (/^\d+(?:[.,]\d+)?$/.test(linea)) salida.push({ nombre: '(sin nombre)', puntos: aNumero(linea) });
      else salida.push({ nombre: linea.replace(/[;,\t]+$/, '').trim(), puntos: NaN });
    });
    return salida;
  }

  function calificarGrupo(cfg) {
    var cuerpo = $('cuerpo-resultados'), resumen = $('resumen');
    cuerpo.textContent = ''; resumen.textContent = '';
    filas = [];
    var hay = $('lista').value.trim() !== '';
    $('contenedor-resultados').hidden = !hay || !cfg;
    resumen.hidden = !hay || !cfg;
    ['copiar', 'csv', 'imprimir'].forEach(function (id) { $(id).disabled = true; });
    $('estado').textContent = '';
    if (!hay || !cfg) return;

    var lista = parsear($('lista').value), excedidos = 0;
    lista.forEach(function (r, i) {
      var tr = el('tr'), fila = { n: i + 1, nombre: r.nombre, puntos: '', nota: '', estado: '' };
      tr.appendChild(el('td', String(i + 1)));
      tr.appendChild(el('td', r.nombre));
      if (isNaN(r.puntos)) {
        fila.estado = 'Sin calificar';
        tr.appendChild(el('td', '—')); tr.appendChild(el('td', '—'));
        var tdS = el('td'); tdS.appendChild(el('span', 'Sin calificar', 'etiqueta pendiente')); tr.appendChild(tdS);
      } else if (r.puntos > cfg.total) {
        excedidos++;
        fila.puntos = fmtPuntos(r.puntos); fila.estado = 'Excede el total';
        tr.appendChild(el('td', fila.puntos)); tr.appendChild(el('td', '—'));
        var tdE = el('td'); tdE.appendChild(el('span', 'Excede el total', 'etiqueta reprobado')); tr.appendChild(tdE);
      } else {
        var n = nota(r.puntos, cfg.total), ok = n >= cfg.minima;
        fila.puntos = fmtPuntos(r.puntos); fila.nota = fmt(n); fila.valor = n; fila.estado = ok ? 'Aprobado' : 'Reprobado';
        tr.className = ok ? '' : 'fila-reprobado';
        tr.appendChild(el('td', fila.puntos)); tr.appendChild(el('td', fila.nota));
        var tdO = el('td'); tdO.appendChild(etiqueta(ok)); tr.appendChild(tdO);
      }
      filas.push(fila);
      cuerpo.appendChild(tr);
    });

    var cal = filas.filter(function (f) { return f.valor !== undefined; });
    var aprobados = cal.filter(function (f) { return f.estado === 'Aprobado'; }).length;
    var suma = cal.reduce(function (s, f) { return s + f.valor; }, 0);
    function dato(valor, texto) { var d = el('div', undefined, 'dato'); d.appendChild(el('strong', valor)); d.appendChild(el('span', texto)); resumen.appendChild(d); }
    dato(String(cal.length), 'calificados');
    dato(cal.length ? fmt(Math.round((suma / cal.length + 1e-9) * 10) / 10) : '—', 'promedio');
    dato(String(aprobados), 'aprobados');
    dato(String(cal.length - aprobados), 'reprobados');
    dato(cal.length ? fmt(Math.max.apply(null, cal.map(function (f) { return f.valor; }))) : '—', 'nota más alta');
    dato(cal.length ? fmt(Math.min.apply(null, cal.map(function (f) { return f.valor; }))) : '—', 'nota más baja');

    var msg = [];
    if (excedidos) msg.push(excedidos + ' línea(s) con más puntos que el total; revíselas.');
    var sinCal = filas.length - cal.length - excedidos;
    if (sinCal) msg.push(sinCal + ' sin calificar.');
    $('estado').textContent = msg.join(' ');
    var activo = filas.length > 0;
    ['copiar', 'csv', 'imprimir'].forEach(function (id) { $(id).disabled = !activo; });
  }

  function textoTabla(sep) {
    var enc = ['N.º', 'Estudiante', 'Puntos', 'Nota', 'Estado'];
    var lineas = [enc.join(sep)];
    filas.forEach(function (f) { lineas.push([f.n, f.nombre, f.puntos, f.nota, f.estado].join(sep)); });
    return lineas.join('\n');
  }
  function celdaCsv(v) {
    var s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita fórmulas al abrir en Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function copiar() {
    var texto = textoTabla('\t');
    var ok = function () { $('estado').textContent = 'Resultados copiados. Péguelos en Excel o en un documento.'; };
    var fallo = function () { $('estado').textContent = 'No se pudo copiar. Use «Descargar CSV».'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(ok, fallo);
    else fallo();
  }
  function descargarCsv() {
    var cfg = leerConfig(); if (!cfg) return;
    var nombre = ($('ejercicio').value.trim() || 'ejercicio').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'ejercicio';
    var csv = ['N.º', 'Estudiante', 'Puntos', 'Nota', 'Estado'].map(celdaCsv).join(',') + '\n' +
      filas.map(function (f) { return [f.n, f.nombre, f.puntos, f.nota, f.estado].map(celdaCsv).join(','); }).join('\n');
    var url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = 'notas_' + nombre + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  function actualizarTodo() {
    var cfg = leerConfig();
    $('formula').textContent = cfg
      ? 'Nota = (puntos obtenidos ÷ ' + fmtPuntos(cfg.total) + ') × 4 + 1 · Aprueba con ' + fmt(cfg.minima) + ' o más'
      : 'Nota = (puntos obtenidos ÷ total de puntos) × 4 + 1';
    dibujarEscala(cfg);
    calcularUno(cfg);
    calificarGrupo(cfg);
  }

  $('total').addEventListener('input', actualizarTodo);
  $('minima').addEventListener('input', actualizarTodo);
  $('puntos').addEventListener('input', function () { var c = leerConfig(); calcularUno(c); dibujarEscala(c); });
  $('lista').addEventListener('input', function () { calificarGrupo(leerConfig()); });
  $('copiar').addEventListener('click', copiar);
  $('csv').addEventListener('click', descargarCsv);
  $('imprimir').addEventListener('click', function () { window.print(); });
  $('limpiar').addEventListener('click', function () { $('lista').value = ''; calificarGrupo(leerConfig()); });
  $('volver').addEventListener('click', function () {
    if (history.length > 1) history.back(); else { window.close(); location.href = '../'; }
  });

  actualizarTodo();
})();
