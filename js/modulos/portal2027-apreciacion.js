/* portal2027-apreciacion.js — página de una Apreciación semanal: porcentajes + 4 partes + nota final.
   La nota de la Apreciación = suma ponderada de: Notas diarias, Comportamiento, Asistencia y Preguntas/notas agregadas.
   Los porcentajes los escribe el profesor (suman 100). Parte vacía no cuenta como cero: su peso se reparte.
   TODO el cálculo lo hace la base (migración 0151: portal2027_apreciacion_resumen); aquí solo se muestra y se capturan datos. */
(function () {
  'use strict';

  var P = window.portal2027, el = P.el, db = P.db;
  var contenido = document.getElementById('contenido-apreciacion') || document.getElementById('contenido');
  var unificada = contenido.id === 'contenido-apreciacion';   // dentro de la página unificada (pestaña de Apreciación)
  // Si alguien abre la página antigua de Apreciación (marcador o enlace viejo), pasa a la página unificada. El modo «solo=1» (ventanas de la clase) se queda aquí.
  if (!unificada && !/[?&]solo=1(&|$)/.test(window.location.search)) {
    window.location.replace('portal2027-asistencia.html' + (window.location.search || '?') + (window.location.search ? '&' : '') + 'vista=apreciacion');
    return;
  }

  var PARTES = [
    { k: 'diarias', titulo: 'Notas diarias', sub: 'Plataforma: tareas, laboratorios, ejercicios, lecturas' },
    { k: 'comportamiento', titulo: 'Comportamiento', sub: 'Conducta en clase (Bien / Mal)' },
    { k: 'asistencia', titulo: 'Asistencia', sub: 'Ausencias y tardanzas' },
    { k: 'extra', titulo: 'Preguntas y notas agregadas', sub: 'Preguntas en el salón, donaciones, tareas extras…' }
  ];
  // Debe coincidir con portal2027_parte_apreciacion() de la migración 0151.
  var EXTRA_TIPOS = ['Pregunta', 'Pregunta en salón', 'Participación en clase', 'Nota agregada', 'Donación', 'Tarea extra'];
  var TIPOS_NUEVOS = ['Pregunta en salón', 'Nota agregada', 'Donación', 'Tarea extra'];

  var S = { asig: null, trims: [], evals: [], ev: null, mats: [], registros: [], resumen: null, parte: 'diarias', ctx: null, dia: null, zonaDia: null, vistaAsistencia: 'dia', vistaComportamiento: 'dia', fechaAsistencia: '', diasAsistencia: null, diasComportamiento: null, configAsistencia: null, erroresDia: 0, ultimoError: '' };
  var soloParte = false;
  var cola = Promise.resolve();
  var zonas = {};

  async function consultar(q) { var r = await q; if (r.error) { throw r.error; } return r.data; }
  async function todas(fabrica) {
    var salida = [], desde = 0;
    for (;;) {
      var lote = await consultar(fabrica().range(desde, desde + 999));
      salida = salida.concat(lote);
      if (lote.length < 1000) { return salida; }
      desde += 1000;
    }
  }
  function encolar(fn) { var p = cola.then(fn); cola = p.catch(function () { /* un fallo no bloquea lo siguiente */ }); return p; }
  function nombreEst(e) { return ((e.apellidos || '') + ', ' + (e.nombres || '')).replace(/^, |, $/g, ''); }
  // Presentación: las notas siempre con un decimal (4.0, 5.0, 2.8). Solo se muestra; el valor guardado no cambia.
  function num(v) { return v === null || v === undefined || v === '' || !isFinite(Number(v)) ? '—' : Number(v).toFixed(1); }
  function claseNota(v) {
    if (v === null || v === undefined || v === '' || !isFinite(Number(v))) { return 'nota-vacia'; }
    var n = Number(Number(v).toFixed(1));
    return n >= 4 ? 'nota-alta' : n >= 3 ? 'nota-media' : 'nota-baja';
  }
  // Caja de nota: 5 → «5.0», 2.5 → «2.5»; si la nota guardada tiene dos decimales (4.25) se deja tal cual para no alterarla al editar.
  function notaTexto(v) { var n = Number(v); return Math.abs(n * 10 - Math.round(n * 10)) < 1e-9 ? n.toFixed(1) : String(n); }
  function insignia(v) { return el('span', { clase: 'ap-nota ' + claseNota(v), texto: num(v) }); }
  // Contador de errores de la pantalla (solo para el resumen de arriba y la franja roja).
  function falloDia(texto, e) { S.erroresDia += 1; S.ultimoError = texto + (e ? P.traducirError(e) : ''); P.aviso(S.ultimoError, 'error'); }
  function okDia() { S.erroresDia = 0; S.ultimoError = ''; }
  // Resumen con chips de color y barra de progreso: marcas (o notas) puestas, estudiantes sin marca y errores.
  function resumenChips(palabra, puestas, total, sin) {
    var pct = total ? Math.round(puestas * 100 / total) : 0;
    var chips = el('div', { clase: 'ap-resumen-fila' }, [
      el('span', { clase: 'ap-chip chip-info', texto: puestas + ' de ' + total + ' ' + palabra + 's puestas (' + pct + ' %)' }),
      el('span', { clase: 'ap-chip ' + (sin ? 'chip-falta' : 'chip-ok'), title: sin ? 'Sin ' + palabra + ' la nota queda vacía y no cuenta en la nota final de la semana.' : null,
        texto: sin ? (sin === 1 ? '1 estudiante' : sin + ' estudiantes') + ' sin ' + palabra : 'Todos con ' + palabra }),
      el('span', { clase: 'ap-chip ' + (S.erroresDia ? 'chip-error' : 'chip-ok'), role: 'status',
        texto: S.erroresDia ? S.erroresDia + (S.erroresDia === 1 ? ' error' : ' errores') : 'Sin errores' })
    ]);
    return el('div', { clase: 'ap-resumen', role: 'group', 'aria-label': 'Resumen de ' + palabra + 's' }, [chips,
      el('progress', { clase: 'ap-progreso', max: String(total || 1), value: puestas, 'aria-label': 'Avance de ' + palabra + 's puestas' })]);
  }
  function pctTxt(v) { return String(Number(v)) + ' %'; }
  function nuevoId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') { return window.crypto.randomUUID(); }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function parseNota(t) {
    t = String(t).trim().replace(',', '.');
    if (t === '') { return { ok: true, v: null }; }
    var n = Number(t);
    if (!isFinite(n) || n < 0 || n > 5) { return { ok: false }; }
    return { ok: true, v: Math.round(n * 100) / 100 };
  }
  function fechaCorta(f) { return f ? f.slice(8, 10) + '/' + f.slice(5, 7) : ''; }
  function parteDeTipo(t) {
    if (t === 'Comportamiento') { return 'comportamiento'; }
    if (t === 'Asistencia') { return 'asistencia'; }
    if (EXTRA_TIPOS.indexOf(t) !== -1) { return 'extra'; }
    if (t === 'Conducta') { return 'legado'; }
    return 'diarias';
  }
  function errorPantalla(t) {
    contenido.textContent = '';
    contenido.appendChild(el('p', { clase: 'mensaje error', role: 'alert', texto: t }));
    contenido.appendChild(el('a', { clase: 'boton boton-secundario', href: P.rutaInicio(), texto: 'Volver al inicio' }));
  }

  /* ---------- datos ---------- */
  function filaDe(mid) {
    var f = (S.resumen && S.resumen.filas || []).filter(function (x) { return x.matricula_id === mid; })[0];
    return f || { partes: {}, nota: null, manual: false };
  }
  function config() { return S.resumen && S.resumen.config && S.resumen.config.existe ? S.resumen.config : null; }

  async function cargarResumen() {
    S.resumen = await consultar(db.rpc('portal2027_apreciacion_resumen', { p_evaluacion: S.ev.id }));
  }
  async function cargarEvaluacion() {
    var r = await Promise.all([
      cargarResumen(),
      todas(function () { return db.from('portal2027_registros_semana').select('id,matricula_id,tipo,descripcion,valor,version,grupo,creado_en').eq('evaluacion_id', S.ev.id).order('id'); })
    ]);
    S.registros = r[1];
  }
  function promedioParte(k) {
    var vals = S.mats.map(function (m) { return filaDe(m.id).partes[k]; }).filter(function (v) { return v !== null && v !== undefined; });
    if (!vals.length) { return { prom: null, n: 0 }; }
    return { prom: vals.reduce(function (a, b) { return a + Number(b); }, 0) / vals.length, n: vals.length };
  }

  /* ---------- porcentajes ---------- */
  function bloquePorcentajes() {
    var c = config();
    var caja = el('section', { clase: 'ap-bloque' });
    caja.appendChild(el('h2', { texto: 'Porcentajes de todos sus salones' }));
    caja.appendChild(el('p', { clase: 'ap-ayuda', texto: c
      ? 'Los escribe usted. Deben sumar 100 %. Valen para todos sus salones de este año escolar. Una parte sin nota no cuenta como cero: su peso se reparte entre las partes que sí tienen nota.'
      : 'Todavía no hay porcentajes: mientras tanto la nota se calcula como siempre (promedio simple). Escriba los 4 porcentajes (suman 100) y guárdelos para activar el cálculo por partes.' }));
    var fila = el('div', { clase: 'ap-pct' });
    var inputs = {};
    PARTES.forEach(function (p) {
      var inp = el('input', { type: 'text', inputmode: 'decimal', maxlength: '6', value: c ? String(Number(c[p.k])) : '', 'aria-label': 'Porcentaje de ' + p.titulo });
      inputs[p.k] = inp;
      fila.appendChild(el('label', { clase: 'ap-p-' + p.k }, [p.titulo + ' (%)', inp]));
    });
    var total = el('span', { clase: 'ap-total', role: 'status', 'aria-live': 'polite' });
    var boton = el('button', { clase: 'boton boton-chico', type: 'button', texto: 'Guardar porcentajes', disabled: true });
    function leer() {
      var vals = {}, suma = 0, ok = true;
      PARTES.forEach(function (p) {
        var t = inputs[p.k].value.trim().replace(',', '.'), n = Number(t);
        if (t === '' || !isFinite(n) || n < 0 || n > 100) { ok = false; vals[p.k] = null; } else { vals[p.k] = Math.round(n * 100) / 100; suma += vals[p.k]; }
      });
      return { vals: vals, suma: Math.round(suma * 100) / 100, ok: ok };
    }
    function refrescar() {
      var l = leer(), bien = l.ok && Math.abs(l.suma - 100) < 0.005;
      total.textContent = 'Total: ' + String(l.suma) + ' %' + (bien ? ' ✓' : ' (debe ser 100)');
      total.className = 'ap-total ' + (bien ? 'ok' : 'mal');
      boton.disabled = !bien;
    }
    PARTES.forEach(function (p) { inputs[p.k].addEventListener('input', refrescar); });
    boton.addEventListener('click', function () {
      var l = leer();
      boton.disabled = true;
      encolar(async function () {
        try {
          var d = await consultar(db.rpc('portal2027_apreciacion_config_guardar', {
            p_asignacion: S.asig.id, p_diarias: l.vals.diarias, p_comportamiento: l.vals.comportamiento, p_asistencia: l.vals.asistencia, p_extra: l.vals.extra }));
          await cargarResumen();
          pintar();
          P.aviso('Porcentajes guardados. Notas recalculadas: ' + (d && d.notas_recalculadas || 0) + '.', 'ok');
        } catch (e) { P.aviso('No se guardaron los porcentajes. ' + P.traducirError(e), 'error'); boton.disabled = false; }
      });
    });
    fila.appendChild(total); fila.appendChild(boton);
    caja.appendChild(fila);
    refrescar();
    return caja;
  }

  /* ---------- los 4 botones ---------- */
  function tarjetas() {
    var c = config();
    var cont = el('div', { clase: 'ap-tarjetas', role: 'group', 'aria-label': 'Partes de la apreciación' });
    PARTES.forEach(function (p) {
      var pr = promedioParte(p.k);
      var b = el('button', { type: 'button', clase: 'ap-tarjeta ap-p-' + p.k, 'aria-pressed': String(S.parte === p.k), onclick: function () { S.parte = p.k; okDia(); pintar(); } }, [
        el('span', { clase: 'ap-tarjeta-titulo', texto: p.titulo }),
        el('span', { clase: 'ap-tarjeta-peso', texto: c ? pctTxt(c[p.k]) : '— %' }),
        el('span', { clase: 'ap-tarjeta-sub', texto: p.sub }),
        el('span', { clase: 'ap-tarjeta-prom', texto: pr.n ? 'Promedio del grupo: ' + num(pr.prom) + ' · con nota: ' + pr.n + ' de ' + S.mats.length : 'Sin notas todavía' })
      ]);
      cont.appendChild(b);
    });
    return cont;
  }

  /* ---------- vistas de cada parte ---------- */
  function enlace(ruta, texto) {
    return el('a', { clase: 'boton boton-secundario boton-chico', href: P.raiz + 'pages/' + ruta + '?asignacion=' + encodeURIComponent(S.asig.id), texto: texto });
  }
  function columnasDe(parte) {
    var m = {};
    S.registros.filter(function (r) { return parteDeTipo(r.tipo) === parte; }).forEach(function (r) {
      var k = r.grupo || r.id, c = m[k] || (m[k] = { grupo: r.grupo, tipo: r.tipo, descripcion: r.descripcion, creado_en: r.creado_en, porMat: {} });
      c.porMat[r.matricula_id] = r;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return (a.tipo + a.descripcion).localeCompare(b.tipo + b.descripcion, 'es'); });
  }
  function celdaNombre(m) {
    return el('th', { scope: 'row', clase: 'nombre' }, [nombreEst(m.estudiante), m.estado && m.estado !== 'activo' ? el('small', { texto: ' (' + m.estado + ')' }) : null]);
  }
  function guardarRegistro(c, m, input) {
    return encolar(async function () {
      var reg = c.porMat[m.id], p = parseNota(input.value);
      function restaurar() { input.value = reg && reg.valor !== null && reg.valor !== undefined ? notaTexto(reg.valor) : ''; }
      if (!p.ok) { falloDia('La nota debe ser un número de 0 a 5.'); restaurar(); pintar(); return; }
      var actual = reg && reg.valor !== null && reg.valor !== undefined ? Number(reg.valor) : null;
      if (actual === p.v) { return; }
      try {
        var q = await consultar(p.v === null && reg ? db.rpc('portal2027_quitar_nota_agregada', { p_id: reg.id, p_version: reg.version }) : db.rpc('portal2027_guardar_registro_semana', {
          p_id: reg ? reg.id : null, p_evaluacion: S.ev.id, p_matricula: m.id, p_tipo: c.tipo, p_descripcion: c.descripcion || '',
          p_valor: p.v, p_version: reg ? reg.version : 0, p_grupo: c.grupo }));
        if (reg) { reg.version = q.version; reg.valor = p.v; }
        else {
          reg = { id: q.id, version: q.version, valor: p.v, matricula_id: m.id, tipo: c.tipo, descripcion: c.descripcion, grupo: c.grupo };
          c.porMat[m.id] = reg; S.registros.push(reg);
        }
        await cargarResumen(); okDia();
        pintar();
      } catch (e) { falloDia('No se guardó. ', e); restaurar(); pintar(); }
    });
  }
  // Una columna por cada registro de la parte (como el Desglose). editable=false: solo lectura.
  function tablaRegistros(parte, editable, textoVacio) {
    var cols = columnasDe(parte);
    if (!cols.length) { return el('p', { clase: 'vacio-texto', texto: textoVacio }); }
    var claveVista = 'portal2027-columnas-ocultas:' + S.ev.id + ':' + parte;
    var ocultas = [];
    try { ocultas = JSON.parse(localStorage.getItem(claveVista) || '[]'); if (!Array.isArray(ocultas)) ocultas = []; } catch (e) { ocultas = []; }
    var ids = cols.map(function (c) { return String(c.grupo || Object.keys(c.porMat)[0] || c.descripcion); });
    ocultas = ocultas.filter(function (id) { return ids.indexOf(id) !== -1; });
    function guardarVista() { try { localStorage.setItem(claveVista, JSON.stringify(ocultas)); } catch (e) { /* almacenamiento no disponible */ } }
    var controles = el('div', { clase: 'ap-mostrar-columnas' });
    function pintarControles() {
      controles.textContent = '';
      controles.appendChild(el('strong', { texto: 'Mostrar columnas' }));
      controles.appendChild(el('button', { type: 'button', clase: 'boton boton-chico ap-vista-todas',
        texto: 'Ver todas', disabled: ocultas.length === 0, onclick: function () {
          ocultas = []; guardarVista(); pintarControles(); pintarTabla();
        } }));
      controles.appendChild(el('button', { type: 'button', clase: 'boton boton-chico ap-vista-ninguna',
        texto: 'Ocultar todas', disabled: ocultas.length === ids.length, onclick: function () {
          ocultas = ids.slice(); guardarVista(); pintarControles(); pintarTabla();
        } }));
      cols.forEach(function (c, i) {
        var id = ids[i], visible = ocultas.indexOf(id) === -1;
        controles.appendChild(el('button', { type: 'button', clase: 'boton boton-chico',
          'aria-pressed': String(visible), texto: (visible ? '✓ ' : '○ ') + (c.descripcion || c.tipo),
          onclick: function () {
            ocultas = visible ? ocultas.concat(id) : ocultas.filter(function (x) { return x !== id; });
            guardarVista(); pintarControles(); pintarTabla();
          } }));
      });
    }
    var tablaZona = el('div', { clase: 'ap-scroll' });
    var resumenZona = el('div', { clase: 'ap-resumen-zona' });
    function pintarTabla() {
    var visibles = cols.filter(function (c, i) { return ocultas.indexOf(ids[i]) === -1; });
    function conNota(m, c) { var r = c.porMat[m.id]; return !!r && r.valor !== null && r.valor !== undefined; }
    var puestas = 0, sinNota = 0;
    S.mats.forEach(function (m) { var n = visibles.filter(function (c) { return conNota(m, c); }).length; puestas += n; if (!n) { sinNota += 1; } });
    resumenZona.textContent = ''; resumenZona.appendChild(resumenChips('nota', puestas, S.mats.length * visibles.length, sinNota));
    var cab = [el('th', { scope: 'col', clase: 'nombre', texto: 'Estudiante' })];
    visibles.forEach(function (c) {
      var fechaCreacion = c.creado_en ? new Date(c.creado_en).toLocaleDateString('es-PA', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
      var titulo = [el('div', { clase: 'ap-col-tipo', texto: c.tipo }), el('div', { clase: 'ap-col-desc', texto: c.descripcion || '—' }),
        el('small', { clase: 'ap-col-fecha', texto: 'Creada: ' + fechaCreacion })];
      if (editable && c.grupo) titulo.push(el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Editar encabezado', disabled: !!S.ev.bloqueada,
        onclick: function () {
          var modal = el('dialog', { clase: 'ap-dialogo-comentario' });
          var tipoEdit = el('select', { 'aria-label': 'Tipo de columna' }, TIPOS_NUEVOS.map(function (t) { return el('option', { value: t, texto: t }); }));
          tipoEdit.value = c.tipo;
          var descEdit = el('input', { type: 'text', maxlength: '120', value: c.descripcion || '', 'aria-label': 'Descripción de la columna' });
          var cerrar = el('button', { type: 'button', clase: 'boton boton-secundario', texto: 'Cancelar', onclick: function () { modal.close(); } });
          var guardar = el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Guardar encabezado', onclick: function () {
            if (!descEdit.value.trim()) { P.aviso('Escriba la descripción de la columna.', 'error'); descEdit.focus(); return; }
            guardar.disabled = true;
            encolar(async function () {
              try {
                await consultar(db.rpc('portal2027_editar_encabezado_agregado', { p_evaluacion: S.ev.id, p_grupo: c.grupo,
                  p_tipo: tipoEdit.value, p_descripcion: descEdit.value.trim() }));
                modal.close(); await cargarEvaluacion(); pintar(); P.aviso('Encabezado actualizado.', 'ok');
              } catch (e) { guardar.disabled = false; P.aviso('No se pudo editar el encabezado. ' + P.traducirError(e), 'error'); }
            });
          } });
          modal.append(el('h3', { texto: 'Editar encabezado' }), el('label', null, ['Tipo ', tipoEdit]),
            el('label', null, ['Descripción ', descEdit]), el('p', { texto: 'Fecha de creación: ' + fechaCreacion }),
            el('div', { clase: 'ap-dialogo-acciones' }, [cerrar, guardar]));
          modal.addEventListener('close', function () { modal.remove(); });
          document.body.appendChild(modal); modal.showModal(); descEdit.focus();
        } }));
      titulo.push(el('button', { type: 'button', clase: 'ap-gancho', texto: '✓', title: 'Ocultar columna',
        'aria-label': 'Ocultar columna ' + (c.descripcion || c.tipo), onclick: function () {
          ocultas.push(String(c.grupo || Object.keys(c.porMat)[0] || c.descripcion));
          guardarVista(); pintarControles(); pintarTabla();
        } }));
      if (editable && c.grupo) titulo.push(el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Eliminar columna', disabled: !!S.ev.bloqueada, onclick: function () {
        encolar(async function () {
          if (Object.keys(c.porMat).some(function (id) { var r = c.porMat[id]; return r && r.valor !== null && r.valor !== undefined; })) {
            P.aviso('Borre primero las notas de esta columna.', 'error'); return;
          }
          if (!(await P.confirmar('Eliminar columna', '¿Eliminar «' + (c.descripcion || c.tipo) + '» y las notas de todos los estudiantes?', 'Eliminar columna'))) return;
          try {
            await consultar(db.rpc('portal2027_borrar_columna_agregada', { p_evaluacion: S.ev.id, p_grupo: c.grupo }));
            await cargarEvaluacion(); pintar();
            P.aviso('Columna eliminada y apreciación actualizada.', 'ok');
          } catch (e) { P.aviso('No se eliminó la columna. ' + P.traducirError(e), 'error'); }
        });
      } }));
      cab.push(el('th', { scope: 'col' }, titulo));
    });
    cab.push(el('th', { scope: 'col', texto: 'Parte' }));
    var cuerpo = S.mats.map(function (m) {
      var celdas = [celdaNombre(m)];
      visibles.forEach(function (c) {
        var reg = c.porMat[m.id], v = reg && reg.valor !== null && reg.valor !== undefined ? notaTexto(reg.valor) : '';
        if (!editable) { celdas.push(el('td', null, [insignia(v === '' ? null : v)])); return; }
        var inp = el('input', { type: 'text', inputmode: 'decimal', maxlength: '4', clase: 'ap-nota-input ' + (v === '' ? 'nota-vacia' : claseNota(v)), value: v, disabled: !!(S.ev && S.ev.bloqueada),
          'aria-label': 'Nota de ' + nombreEst(m.estudiante) + ' en ' + c.tipo + ' ' + (c.descripcion || '') });
        inp.addEventListener('change', function () { guardarRegistro(c, m, inp); });
        inp.addEventListener('keydown', function (k) {
          if (k.key !== 'Enter') { return; }
          k.preventDefault();
          var todos = Array.prototype.slice.call(inp.closest('table').querySelectorAll('input.ap-nota-input'));
          var sig = todos[todos.indexOf(inp) + visibles.length];
          if (sig) { sig.focus(); sig.select(); } else { inp.blur(); }
        });
        celdas.push(el('td', null, [inp]));
      });
      celdas.push(el('td', { clase: 'ap-final' }, [insignia(filaDe(m.id).partes[parte])]));
      return el('tr', { clase: visibles.some(function (c) { return conNota(m, c); }) ? null : 'ap-fila-pendiente' }, celdas);
    });
    tablaZona.textContent = '';
    tablaZona.appendChild(el('table', { clase: 'ap-tabla' }, [el('thead', null, [el('tr', null, cab)]), el('tbody', null, cuerpo)]));
    }
    pintarControles(); pintarTabla();
    return el('div', null, [resumenZona, controles, tablaZona]);
  }
  function tablaSimple(parte) {
    var cuerpo = S.mats.map(function (m) { return el('tr', null, [celdaNombre(m), el('td', { clase: 'ap-final' }, [insignia(filaDe(m.id).partes[parte])])]); });
    return el('div', { clase: 'ap-scroll' }, [el('table', { clase: 'ap-tabla' }, [
      el('thead', null, [el('tr', null, [el('th', { scope: 'col', clase: 'nombre', texto: 'Estudiante' }), el('th', { scope: 'col', texto: 'Nota de la parte' })])]),
      el('tbody', null, cuerpo)])]);
  }
  async function actualizarSemana(ses) {
    var semanas = S.evals.filter(function (ev) {
      return ev.trimestre_id === S.ev.trimestre_id && ev.semana_inicio && ev.semana_fin &&
        ses.fecha >= ev.semana_inicio && ses.fecha <= ev.semana_fin && !ev.bloqueada;
    });
    for (var i = 0; i < semanas.length; i++) {
      await consultar(db.rpc('portal2027_aplicar_asistencia_comportamiento', { p_evaluacion: semanas[i].id }));
    }
    var destino = semanas[0];
    if (destino && destino.id !== S.ev.id) {
      await seleccionarFecha(ses.fecha);
    } else if (destino) {
      await cargarEvaluacion();
    }
  }
  function evaluacionDeFecha(fecha) {
    return S.evals.filter(function (ev) {
      return ev.trimestre_id === S.ev.trimestre_id && ev.semana_inicio && ev.semana_fin &&
        fecha >= ev.semana_inicio && fecha <= ev.semana_fin;
    })[0];
  }
  async function seleccionarFecha(fecha) {
    var ev = evaluacionDeFecha(fecha);
    if (ev && ev.id !== S.ev.id) {
      await elegirEvaluacion(ev.id);
      var selector = document.getElementById('ap-eval');
      if (selector) selector.value = ev.id;
    }
    S.fechaAsistencia = fecha;
    pintarDia();
  }

  /* ---------- por día: Asistencia y Comportamiento ---------- */
  var ESTADOS_ASIS = ['presente', 'tardanza', 'ausente', 'justificada'];
  var ABREV_ASIS = { presente: 'P', tardanza: 'T', ausente: 'A', justificada: 'AJ' };
  var NOMBRES_ASIS = { presente: 'Presente', tardanza: 'Tardanza', ausente: 'Ausente', justificada: 'Ausencia justificada' };
  function claveDia(a, b) { return a + '|' + b; }
  function sigAsis(e) { if (!e) return 'presente'; var i = ESTADOS_ASIS.indexOf(e); return i === ESTADOS_ASIS.length - 1 ? null : ESTADOS_ASIS[i + 1]; }
  function sigConducta(e) { return e === 'bien' ? 'mal' : e === 'mal' ? null : 'bien'; }
  function hoyTexto() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  async function cargarDia() {
    var asig = S.asig.id, tr = S.ev.trimestre_id;
    var r = await Promise.all([
      todas(function () { return db.from('portal2027_sesiones_asistencia').select('id,fecha,bloque,bloqueada,eliminada_en').eq('asignacion_id', asig).eq('trimestre_id', tr).is('eliminada_en', null).order('fecha').order('bloque').order('id'); }),
      todas(function () { return db.from('portal2027_asistencia').select('sesion_id,matricula_id,estado,version,sesion:portal2027_sesiones_asistencia!inner(asignacion_id,trimestre_id)').eq('sesion.asignacion_id', asig).eq('sesion.trimestre_id', tr).order('id'); }),
      todas(function () { return db.from('portal2027_comportamiento').select('sesion_id,matricula_id,estado,version,comentario,sesion:portal2027_sesiones_asistencia!inner(asignacion_id,trimestre_id)').eq('sesion.asignacion_id', asig).eq('sesion.trimestre_id', tr).order('id'); }),
      consultar(db.from('portal2027_config_conducta_semanal').select('base,descuento_ausencia,descuento_tardanza,minimo').eq('asignacion_id', asig).maybeSingle()),
      db.from('portal2027_justificantes_asistencia').select('sesion_id,matricula_id,ruta,nombre').eq('asignacion_id', asig).then(function (respuesta) { return respuesta.error ? [] : respuesta.data; })
    ]);
    var d = { ses: r[0], asis: {}, comp: {}, docs: {} };
    r[4].forEach(function (x) { d.docs[claveDia(x.sesion_id, x.matricula_id)] = x; });
    r[1].forEach(function (x) { d.asis[claveDia(x.sesion_id, x.matricula_id)] = { estado: x.estado, version: x.version }; });
    r[2].forEach(function (x) { d.comp[claveDia(x.sesion_id, x.matricula_id)] = { estado: x.estado, version: x.version, comentario: x.comentario || '' }; });
    S.dia = d;
    S.configAsistencia = r[3] || { base: 5, descuento_ausencia: 0.5, descuento_tardanza: 0.25, minimo: 1 };
  }

  function pintarDia() {
    var z = S.zonaDia;
    if (!z || !z.isConnected) return;
    z.textContent = '';
    z.appendChild(vistaDia());
  }

  function marcarAsis(ses, mat) {
    var k = claveDia(ses.id, mat.id);
    encolar(async function () {
      var prev = S.dia.asis[k] || { estado: null, version: 0 };
      try {
        var r = await consultar(db.rpc('portal2027_guardar_asistencia', { p_sesion: ses.id, p_matricula: mat.id, p_estado: sigAsis(prev.estado), p_version: prev.version || 0 }));
        S.dia.asis[k] = { estado: r.estado, version: r.version };
        await actualizarSemana(ses); okDia();
      } catch (e) { falloDia('No se guardó la asistencia. ', e); }
      pintarDia();
    });
  }

  function marcarConducta(ses, mat, estado) {
    var k = claveDia(ses.id, mat.id);
    encolar(async function () {
      var prev = S.dia.comp[k] || { estado: null, version: 0, comentario: '' };
      try {
        var r = await consultar(db.rpc('portal2027_guardar_comportamiento', { p_sesion: ses.id, p_matricula: mat.id, p_estado: estado, p_version: prev.version || 0 }));
        S.dia.comp[k] = { estado: r.estado, version: r.version, comentario: prev.comentario || '' };
        await actualizarSemana(ses); okDia();
      } catch (e) { falloDia('No se guardó la conducta. ', e); }
      pintarDia();
    });
  }

  function guardarComentario(ses, mat, texto) {
    var k = claveDia(ses.id, mat.id), limpio = texto.trim();
    encolar(async function () {
      try {
        await consultar(db.rpc('portal2027_guardar_comentario_conducta', { p_sesion: ses.id, p_matricula: mat.id, p_comentario: limpio }));
        await cargarDia();
      } catch (e) { falloDia('No se guardó el comentario. ', e); }
      pintarDia();
    });
  }

  function crearSesion(fecha) {
    var trimestre = S.trims.filter(function (t) { return t.id === S.ev.trimestre_id; })[0];
    if (!fecha || !trimestre || (trimestre.fecha_inicio && fecha < trimestre.fecha_inicio) || (trimestre.fecha_fin && fecha > trimestre.fecha_fin)) {
      P.aviso('Seleccione una fecha dentro del trimestre.', 'error'); return;
    }
    if (S.dia.ses.some(function (s) { return s.fecha === fecha; })) { P.aviso('Ya hay una sesión en esa fecha.', 'info'); return; }
      encolar(async function () {
        try {
          await consultar(db.rpc('portal2027_crear_sesion', { p_asignacion: S.asig.id, p_trimestre: S.ev.trimestre_id, p_fecha: fecha, p_bloque: 1, p_descripcion: '' }));
          await cargarDia();
          await seleccionarFecha(fecha); okDia();
        } catch (e) { falloDia('No se agregó la sesión. ', e); }
        pintarDia();
      });
  }

  function guardarMarcaAsis(ses, mat, estado) {
    var k = claveDia(ses.id, mat.id);
    encolar(async function () {
      var prev = S.dia.asis[k] || { estado: null, version: 0 };
      if (prev.estado === estado) return;
      try {
        var r = await consultar(db.rpc('portal2027_guardar_asistencia', { p_sesion: ses.id, p_matricula: mat.id, p_estado: estado, p_version: prev.version || 0 }));
        S.dia.asis[k] = { estado: r.estado, version: r.version };
        await actualizarSemana(ses); okDia();
      } catch (e) { falloDia('No se guardó la asistencia. ', e); }
      pintarDia();
    });
  }

  async function abrirJustificante(ses, mat, archivo) {
    var clave = claveDia(ses.id, mat.id), ruta = ses.id + '/' + mat.id + '/' + nuevoId() + '/' + archivo.name;
    if (archivo.size > 10485760 || !/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(archivo.type)) {
      P.aviso('Use una foto JPG, PNG, WebP o PDF de máximo 10 MB.', 'error'); return;
    }
    try {
      var subida = await db.storage.from('portal2027-justificantes').upload(ruta, archivo, { contentType: archivo.type });
      if (subida.error) throw subida.error;
      try {
        await consultar(db.from('portal2027_justificantes_asistencia').upsert({ sesion_id: ses.id, matricula_id: mat.id, asignacion_id: S.asig.id, ruta: ruta, nombre: archivo.name }, { onConflict: 'sesion_id,matricula_id' }));
      } catch (e) { await db.storage.from('portal2027-justificantes').remove([ruta]); throw e; }
      S.dia.docs[clave] = { ruta: ruta, nombre: archivo.name };
      P.aviso('Justificante guardado.', 'ok'); okDia(); pintarDia();
    } catch (e) { falloDia('No se guardó el justificante. ', e); }
  }
  async function verJustificante(ruta) {
    var r = await db.storage.from('portal2027-justificantes').createSignedUrl(ruta, 60);
    if (r.error) { P.aviso('No se pudo abrir el justificante.', 'error'); return; }
    window.open(r.data.signedUrl, '_blank', 'noopener');
  }

  function vistaDia() {
    var cont = el('div', { clase: 'ap-dia' });
    var trimestre = S.trims.filter(function (t) { return t.id === S.ev.trimestre_id; })[0] || {};
    var fecha = el('input', { type: 'date', min: trimestre.fecha_inicio || null, max: trimestre.fecha_fin || null,
      value: S.fechaAsistencia || (S.dia.ses.filter(function (s) { return s.fecha >= S.ev.semana_inicio && s.fecha <= S.ev.semana_fin; }).slice(-1)[0] || {}).fecha || S.ev.semana_inicio || trimestre.fecha_inicio || '',
      'aria-label': 'Fecha para pasar asistencia' });
    cont.appendChild(el('div', { clase: 'ap-acciones' }, [el('label', null, ['Fecha de la sesión ', fecha]),
      el('button', { clase: 'boton boton-chico', type: 'button', texto: 'Agregar sesión en esta fecha', onclick: function () { crearSesion(fecha.value); } })]));
    var ses = S.dia.ses;
    if (!ses.length) { cont.appendChild(el('p', { clase: 'ap-ayuda ap-estado', texto: 'Todavía no hay sesiones en este trimestre. Elija una fecha válida y agregue la primera.' })); return cont; }
    var esAsis = S.parte === 'asistencia';
    if ((esAsis ? S.vistaAsistencia : S.vistaComportamiento) === 'dia') {
      var fechaVista = S.fechaAsistencia;
      if (fechaVista && S.ev.semana_inicio && S.ev.semana_fin &&
          (fechaVista < S.ev.semana_inicio || fechaVista > S.ev.semana_fin)) {
        var correspondiente = S.evals.filter(function (ev) {
          return ev.trimestre_id === S.ev.trimestre_id && ev.semana_inicio <= fechaVista && ev.semana_fin >= fechaVista;
        })[0];
        cont.appendChild(el('p', { clase: 'mensaje info ap-estado', texto: 'La fecha ' + fechaVista + ' corresponde a ' +
          (correspondiente ? correspondiente.etiqueta : 'otra semana') + '. Su nota se guarda allí; esta apreciación (' +
          S.ev.etiqueta + ') solo muestra las fechas ' + S.ev.semana_inicio + ' a ' + S.ev.semana_fin + '.' }));
      }
    }
    {
      var claveVista = esAsis ? 'vistaAsistencia' : 'vistaComportamiento';
      var claveDias = esAsis ? 'diasAsistencia' : 'diasComportamiento';
      var nombreParte = esAsis ? 'asistencia' : 'comportamiento';
      var vista = el('select', { 'aria-label': 'Vista de ' + nombreParte }, [el('option', { value: 'dia', texto: 'Solo un día' }), el('option', { value: 'periodo', texto: 'Período completo' }), el('option', { value: 'seleccion', texto: 'Seleccionar días' })]);
      vista.value = S[claveVista];
      vista.addEventListener('change', function () { S[claveVista] = vista.value; pintarDia(); });
      cont.appendChild(el('label', null, ['Ver ' + nombreParte + ': ', vista]));
      if (S[claveVista] === 'dia') {
        var fechas = Array.from(new Set(ses.map(function (s) { return s.fecha; })));
        if (fechas.indexOf(S.fechaAsistencia) === -1) {
          S.fechaAsistencia = fechas.filter(function (f) { return f >= S.ev.semana_inicio && f <= S.ev.semana_fin; })[0] || fechas[fechas.length - 1];
        }
        var elegir = el('select', { 'aria-label': 'Día de ' + nombreParte }, fechas.map(function (f) { return el('option', { value: f, texto: f }); }));
        elegir.value = S.fechaAsistencia;
        elegir.addEventListener('change', function () { seleccionarFecha(elegir.value).catch(function (e) { P.aviso('No se pudo abrir la apreciación de esa fecha. ' + P.traducirError(e), 'error'); }); });
        cont.appendChild(el('label', null, [' Día: ', elegir]));
        ses = ses.filter(function (s) { return s.fecha === S.fechaAsistencia; });
      } else if (S[claveVista] === 'seleccion') {
        if (S[claveDias] === null) S[claveDias] = ses.map(function (s) { return s.id; });
        var opciones = el('div', { clase: 'ap-acciones', role: 'group', 'aria-label': 'Días que desea ver' });
        S.dia.ses.forEach(function (s) {
          var check = el('input', { type: 'checkbox' }); check.checked = S[claveDias].indexOf(s.id) !== -1;
          check.addEventListener('change', function () {
            S[claveDias] = check.checked ? S[claveDias].concat(s.id) : S[claveDias].filter(function (id) { return id !== s.id; });
            pintarDia();
          });
          opciones.appendChild(el('label', null, [check, ' ' + s.fecha + (s.bloque > 1 ? ' · bloque ' + s.bloque : '')]));
        });
        cont.appendChild(opciones);
        ses = ses.filter(function (s) { return S[claveDias].indexOf(s.id) !== -1; });
      }
    }
    var cab = [el('th', { scope: 'col', clase: 'nombre', texto: 'Estudiante' })].concat(ses.map(function (s) {
      return el('th', { scope: 'col' }, [el('div', { texto: fechaCorta(s.fecha) }), s.bloqueada ? el('small', { texto: 'Bloqueada' }) : null]);
    }));
    var contMarcas = 0, contSin = 0;
    var filas = S.mats.map(function (m) {
      var celdas = [el('th', { scope: 'row', clase: 'nombre', texto: nombreEst(m.estudiante) })];
      ses.forEach(function (s) {
        var k = claveDia(s.id, m.id), bloq = !!s.bloqueada, nombre = nombreEst(m.estudiante) + ' · ' + fechaCorta(s.fecha);
        if (esAsis) {
          var a = S.dia.asis[k] || { estado: null };
          var botones = el('div', { clase: 'ap-marcas', role: 'group', 'aria-label': 'Asistencia de ' + nombre });
          ESTADOS_ASIS.forEach(function (estado) {
            var activo = a.estado === estado;
            botones.appendChild(el('button', { type: 'button', clase: 'ap-marca ap-marca-' + estado, disabled: bloq,
              'aria-label': NOMBRES_ASIS[estado] + ' · ' + nombre, 'aria-pressed': activo ? 'true' : 'false',
              title: NOMBRES_ASIS[estado], texto: ABREV_ASIS[estado],
              onclick: function () { guardarMarcaAsis(s, m, activo ? null : estado); } }));
          });
          var doc = S.dia.docs[k];
          var archivo = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,application/pdf', capture: 'environment',
            'aria-label': 'Fotografiar o adjuntar justificante de ' + nombre });
          archivo.style.display = 'none';
          archivo.addEventListener('change', function () { if (archivo.files[0]) abrirJustificante(s, m, archivo.files[0]); });
          var adjuntos = el('div', { clase: 'ap-adjuntos' }, [
            el('button', { type: 'button', disabled: bloq, title: 'Tomar foto o adjuntar justificante',
              'aria-label': 'Adjuntar justificante · ' + nombre, texto: doc ? '📎 Cambiar' : '📎 Adjuntar',
              onclick: function () { archivo.click(); } }), archivo]);
          if (doc) adjuntos.appendChild(el('button', { type: 'button', title: doc.nombre,
            'aria-label': 'Ver justificante · ' + nombre, texto: 'Ver', onclick: function () { verJustificante(doc.ruta); } }));
          celdas.push(el('td', null, [botones, adjuntos]));
        } else {
          var c = S.dia.comp[k] || { estado: null, comentario: '' };
          var txt = c.estado === 'bien' ? 'Bien' : c.estado === 'mal' ? 'Mal' : '—';
          var ta = el('textarea', { maxlength: '500', disabled: bloq, 'aria-label': 'Comentario · ' + nombre, placeholder: 'Qué hizo', value: c.comentario });
          var marcas = el('div', { clase: 'ap-marcas ap-conducta', role: 'group', 'aria-label': 'Comportamiento de ' + nombre });
          ['bien', 'mal'].forEach(function (estado) {
            var activo = c.estado === estado;
            marcas.appendChild(el('button', { type: 'button', clase: 'ap-marca ap-conducta-' + estado,
              disabled: bloq, 'aria-pressed': activo ? 'true' : 'false',
              'aria-label': (estado === 'bien' ? 'Bien, 5 puntos' : 'Mal, 1 punto') + ' · ' + nombre,
              texto: estado === 'bien' ? 'Bien' : 'Mal',
              onclick: function () { marcarConducta(s, m, activo ? null : estado); } }));
          });
          var icono = el('button', { type: 'button', clase: 'ap-icono-comentario',
            title: c.comentario ? 'Ver o editar comentario' : 'Escribir comentario',
            'aria-label': (c.comentario ? 'Ver o editar comentario' : 'Escribir comentario') + ' · ' + nombre,
            texto: c.comentario ? '💬' : '🗨️', onclick: function () {
              var dialogo = el('dialog', { clase: 'ap-dialogo-comentario' });
              var titulo = el('h3', { texto: 'Comentario · ' + nombre });
              var guardar = el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Guardar y cerrar', disabled: bloq });
              var cancelar = el('button', { type: 'button', clase: 'boton boton-secundario', texto: 'Cancelar' });
              guardar.addEventListener('click', function () {
                guardar.disabled = true;
                encolar(async function () {
                  try {
                    await consultar(db.rpc('portal2027_guardar_comentario_conducta', { p_sesion: s.id, p_matricula: m.id, p_comentario: ta.value.trim() }));
                    dialogo.close(); dialogo.remove();
                    await cargarDia(); okDia(); pintarDia();
                  } catch (e) { guardar.disabled = false; falloDia('No se guardó el comentario. ', e); }
                });
              });
              cancelar.addEventListener('click', function () { dialogo.close(); dialogo.remove(); });
              dialogo.addEventListener('close', function () { dialogo.remove(); });
              dialogo.appendChild(titulo);
              dialogo.appendChild(el('p', { texto: 'Fecha: ' + s.fecha + ' · ' + (c.estado === 'mal' ? 'Mal' : c.estado === 'bien' ? 'Bien' : 'Sin marca') }));
              dialogo.appendChild(ta);
              dialogo.appendChild(el('div', { clase: 'ap-dialogo-acciones' }, [cancelar, guardar]));
              document.body.appendChild(dialogo); dialogo.showModal(); ta.focus();
            } });
          celdas.push(el('td', null, [marcas, icono]));
        }
      });
      if (esAsis) {
        var marcasAsistencia = ses.map(function (s) { return (S.dia.asis[claveDia(s.id,m.id)] || {}).estado; }).filter(Boolean);
        var notaAsistencia = marcasAsistencia.length ? Math.round(marcasAsistencia.reduce(function (total, e) { return total + ((e === 'ausente' || e === 'A') ? 1 : (e === 'tardanza' || e === 'T') ? 4 : 5); }, 0) * 100 / marcasAsistencia.length) / 100 : null;
        celdas.push(el('td', { clase: 'ap-final' }, [insignia(notaAsistencia)]));
      } else {
        var marcasConducta = ses.map(function (s) { return (S.dia.comp[claveDia(s.id,m.id)] || {}).estado; }).filter(Boolean);
        var notaConducta = marcasConducta.length ? Math.round(marcasConducta.reduce(function (total, e) { return total + (e === 'mal' ? 1 : 5); }, 0) * 100 / marcasConducta.length) / 100 : null;
        celdas.push(el('td', { clase: 'ap-final' }, [insignia(notaConducta)]));
      }
      var nMarcas = (esAsis ? marcasAsistencia : marcasConducta).length;
      contMarcas += nMarcas; if (!nMarcas) { contSin += 1; }
      return el('tr', { clase: nMarcas ? null : 'ap-fila-pendiente' }, celdas);
    });
    cont.insertBefore(resumenChips('marca', contMarcas, S.mats.length * ses.length, contSin), cont.firstChild);
    if (S.ultimoError) { cont.insertBefore(el('p', { clase: 'mensaje error ap-estado', role: 'alert', texto: S.ultimoError }), cont.children[1] || null); }
    cab.push(el('th', { scope: 'col', texto: esAsis ? (S.vistaAsistencia === 'periodo' ? 'Nota del período' : 'Promedio') : 'Promedio' }));
    cont.appendChild(el('p', { clase: 'ap-ayuda ap-estado ap-leyenda', texto: esAsis ? 'Nota de asistencia: promedio de los días registrados (P = 5, T = 4, A = 1, AJ = 5).' : 'Comportamiento: Bien = 5, Mal = 1. El promedio usa solo los días visibles que tengan marca.' }));
    cont.appendChild(el('div', { clase: 'ap-scroll' }, [el('table', { clase: 'ap-tabla' }, [el('thead', null, [el('tr', null, cab)]), el('tbody', null, filas)])]));
    return cont;
  }

  function vistaParte() {
    var p = PARTES.filter(function (x) { return x.k === S.parte; })[0];
    var caja = el('section', { clase: 'ap-bloque ap-parte ap-p-' + S.parte, 'aria-live': 'polite' });
    caja.appendChild(el('h2', { texto: p.titulo + ' · ' + S.ev.etiqueta }));
    if (S.parte === 'diarias') {
      caja.appendChild(el('p', { clase: 'ap-ayuda ap-estado', texto: 'Estas notas vienen de la plataforma (tareas, laboratorios, ejercicios, lecturas). Cada tipo promedia sus notas (mínimo 1) y la parte es el promedio de los tipos. Para poner o cambiar notas use «Calificar tareas».' }));
      caja.appendChild(el('div', { clase: 'ap-acciones' }, [enlace('portal2027-clases.html', 'Abrir Calificar tareas'), enlace('portal2027-libreta.html', 'Abrir la libreta')]));
      caja.appendChild(tablaRegistros('diarias', false, 'Todavía no hay registros de notas diarias en esta apreciación.'));
    } else if (S.parte === 'extra') {
      caja.appendChild(el('p', { clase: 'ap-ayuda ap-estado', texto: 'Aquí agrega las notas que usted decida: preguntas en el salón, donaciones, tareas extras… Cree una columna y escriba la nota de 0 a 5 de cada estudiante (vacío = no cuenta). La parte es el promedio de estas notas.' }));
      var tipo = el('select', { 'aria-label': 'Tipo de nota' }, TIPOS_NUEVOS.map(function (t) { return el('option', { value: t, texto: t }); }));
      var desc = el('input', { type: 'text', maxlength: '120', placeholder: 'Ej.: Pregunta sobre la célula', 'aria-label': 'Descripción de la nota' });
      var agregar = el('button', { clase: 'boton boton-chico', type: 'button', texto: 'Agregar columna', disabled: !!S.ev.bloqueada });
      agregar.addEventListener('click', function () {
        if (desc.value.trim() === '') { P.aviso('Escriba una descripción para la columna.', 'error'); return; }
        agregar.disabled = true;
        encolar(async function () {
          try {
            await consultar(db.rpc('portal2027_crear_columna_registro_semana', { p_evaluacion: S.ev.id, p_tipo: tipo.value, p_descripcion: desc.value.trim(), p_grupo: nuevoId() }));
            await cargarEvaluacion(); pintar();
          } catch (e) { P.aviso('No se pudo agregar. ' + P.traducirError(e), 'error'); agregar.disabled = false; }
        });
      });
      caja.appendChild(el('div', { clase: 'ap-nueva' }, [el('label', null, ['Tipo', tipo]), el('label', null, ['Descripción', desc]), agregar]));
      caja.appendChild(tablaRegistros('extra', true, 'Todavía no hay columnas. Agregue la primera con el botón de arriba.'));
    } else {
      var esAsis = S.parte === 'asistencia';
      caja.appendChild(el('p', { clase: 'ap-ayuda ap-estado', texto: esAsis
        ? 'Se calcula automáticamente con los días registrados de la semana: P = 5, T = 4, A = 1 y AJ = 5.'
        : 'Se calcula automáticamente con las marcas de la semana: Bien = 5 y Mal = 1. Puede escribir un comentario en cada fecha.' }));

      caja.appendChild(el('p', { clase: 'ap-ayuda ap-estado', texto: 'Los cambios se guardan automáticamente. Si no hay marcas, la nota queda vacía.' }));
      var zona = el('div');
      S.zonaDia = zona;
      zona.appendChild(el('p', { clase: 'ap-ayuda ap-estado', texto: 'Cargando días…' }));
      caja.appendChild(zona);

      encolar(async function () {
        try { await cargarDia(); }
        catch (e) { zona.textContent = ''; zona.appendChild(el('p', { clase: 'mensaje error', texto: 'No se pudieron cargar los días. Si es la primera vez, ejecute la migración 0152 en Supabase. ' + P.traducirError(e) })); return; }
        pintarDia();
      });
    }
    return caja;
  }

  /* ---------- nota final ---------- */
  function bloqueFinal() {
    var c = config();
    var caja = el('section', { clase: 'ap-bloque ap-final-bloque' });
    caja.appendChild(el('h2', { texto: 'Nota de la apreciación · ' + S.ev.etiqueta }));
    caja.appendChild(el('p', { clase: 'ap-ayuda', texto: c
      ? 'Nota = (porcentaje × nota de cada parte) sumado, dividido entre los porcentajes de las partes que sí tienen nota.'
      : 'Sin porcentajes guardados: se muestra la nota que hoy tiene la libreta.' }));
    var cab = [el('th', { scope: 'col', clase: 'nombre', texto: 'Estudiante' })];
    PARTES.forEach(function (p) { cab.push(el('th', { scope: 'col', clase: 'ap-th-' + p.k }, [p.titulo, c ? el('div', { clase: 'ap-col-desc', texto: pctTxt(c[p.k]) }) : null])); });
    cab.push(el('th', { scope: 'col', texto: 'Nota' }));
    var cuerpo = S.mats.map(function (m) {
      var f = filaDe(m.id), pa = f.partes || {};
      var final = c ? pa.final : f.nota;
      var desfase = c && !f.manual && f.nota !== null && pa.final !== null && Number(f.nota) !== Number(pa.final);
      var celdaF = el('td', { clase: 'ap-final' + (desfase ? ' ap-desfase' : ''), title: desfase ? 'La libreta guarda ' + num(f.nota) + '. Se actualizará al guardar un registro de esta semana.' : null }, [
        insignia(f.manual ? f.nota : final), f.manual ? el('span', { clase: 'ap-manual', texto: 'corregida a mano' }) : null]);
      return el('tr', null, [celdaNombre(m)].concat(PARTES.map(function (p) { return el('td', null, [insignia(pa[p.k])]); }), [celdaF]));
    });
    caja.appendChild(el('div', { clase: 'ap-scroll' }, [el('table', { clase: 'ap-tabla' }, [el('thead', null, [el('tr', null, cab)]), el('tbody', null, cuerpo)])]));
    return caja;
  }

  /* ---------- pintar ---------- */
  function pintarTarjetasYFinal() {
    zonas.tarjetas.textContent = ''; zonas.tarjetas.appendChild(tarjetas());
    zonas.final.textContent = ''; zonas.final.appendChild(bloqueFinal());
  }
  function pintar() {
    if (!soloParte) {
      zonas.pct.textContent = ''; zonas.pct.appendChild(bloquePorcentajes());
      pintarTarjetasYFinal();
    }
    zonas.parte.textContent = ''; zonas.parte.appendChild(vistaParte());
  }

  async function elegirEvaluacion(id) {
    if (S.ev && S.ev.id !== id) { S.fechaAsistencia = ''; S.diasAsistencia = null; S.diasComportamiento = null; okDia(); }
    S.ev = S.evals.filter(function (e) { return e.id === id; })[0] || S.evals[0];
    try { var u = new URL(window.location.href); u.searchParams.set('evaluacion', S.ev.id); window.history.replaceState(null, '', u.toString()); } catch (e) { /* sin historial: no importa */ }
    try { await cargarEvaluacion(); pintar(); }
    catch (e) { P.aviso('No se pudo abrir esta apreciación. ' + P.traducirError(e), 'error'); }
  }

  async function iniciar() {
    if (!db) { errorPantalla(P.errorCarga); return; }
    var info;
    try { info = await P.cargarSesion(); } catch (e) { errorPantalla(P.traducirError(e)); return; }
    var ok = info && (info.roles.indexOf('profesor') !== -1 || info.roles.indexOf('administrador') !== -1);
    if (!ok) { window.location.replace(P.rutaInicio()); return; }
    db.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') { window.location.replace(P.rutaInicio()); } });
    var qs = new URLSearchParams(window.location.search);
    var id = qs.get('asignacion');
    contenido.textContent = '';
    try {
      var asig = id ? await consultar(db.from('portal2027_asignaciones').select('id, salon:portal2027_salones(id,nombre,anio_id,anio:portal2027_anios(anio)), materia:portal2027_materias(nombre)').eq('id', id).maybeSingle()) : null;
      if (!asig) { errorPantalla('No se encontró esta asignación o no tiene acceso a ella.'); return; }
      S.asig = asig;
      var r = await Promise.all([
        consultar(db.from('portal2027_trimestres').select('id,numero,fecha_inicio,fecha_fin').eq('anio_id', asig.salon.anio_id).order('numero')),
        todas(function () { return db.from('portal2027_evaluaciones').select('id,tema,semana,semana_inicio,semana_fin,trimestre_id,bloqueada').eq('asignacion_id', asig.id).eq('categoria', 'apreciacion').not('semana', 'is', null).is('eliminada_en', null).order('id'); }),
        todas(function () { return db.from('portal2027_matriculas').select('id,estado,estudiante:portal2027_estudiantes(nombres,apellidos)').eq('salon_id', asig.salon.id).eq('anio_id', asig.salon.anio_id).order('id'); })
      ]);
      S.trims = r[0];
      S.mats = r[2].filter(function (m) { return m.estudiante; }).sort(function (a, b) { return nombreEst(a.estudiante).localeCompare(nombreEst(b.estudiante), 'es'); });
      var numTri = {}; S.trims.forEach(function (t) { numTri[t.id] = t.numero; });
      S.evals = r[1].sort(function (a, b) { return ((numTri[a.trimestre_id] || 0) - (numTri[b.trimestre_id] || 0)) || (a.semana - b.semana); });
      var contador = {};
      S.evals.forEach(function (e) {
        var t = numTri[e.trimestre_id] || 0; contador[t] = (contador[t] || 0) + 1;
        var fechas = e.semana_inicio && e.semana_fin ? ' (' + fechaCorta(e.semana_inicio) + ' – ' + fechaCorta(e.semana_fin) + ')' : '';
        e.etiqueta = 'Apreciación ' + contador[t] + ' · Trimestre ' + t;
        e.opcion = 'T' + t + ' · Apreciación ' + contador[t] + ' — ' + (e.tema || 'Semana ' + e.semana) + fechas;
      });

      if (!unificada) {
        contenido.appendChild(el('header', { clase: 'panel-cabecera' }, [
        el('div', null, [el('p', { clase: 'panel-centro', texto: 'C.E.B.G. El Jiral · Apreciación' }), el('h1', { texto: asig.materia.nombre + ' · ' + asig.salon.nombre }), el('p', { clase: 'panel-datos', texto: 'Año lectivo ' + asig.salon.anio.anio + ' · ' + S.mats.length + ' estudiantes' })]),
        el('div', { clase: 'cabecera-acciones' }, [
          el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-libreta.html?asignacion=' + encodeURIComponent(asig.id), texto: 'Volver a la libreta' }),
          el('button', { clase: 'boton boton-secundario', type: 'button', texto: 'Cerrar sesión', onclick: P.cerrarSesion })])
      ]));
      }
      if (!S.evals.length) {
        contenido.appendChild(el('p', { clase: 'mensaje info', texto: 'Esta materia y grupo todavía no tienen apreciaciones semanales. Se crean desde la planificación.' }));
        return;
      }
      var sel = el('select', { id: 'ap-eval', 'aria-label': 'Apreciación' }, S.evals.map(function (e) { return el('option', { value: e.id, texto: e.opcion }); }));
      sel.addEventListener('change', function () { elegirEvaluacion(sel.value); });
      contenido.appendChild(el('div', { clase: 'ap-selector' }, [el('label', null, ['Apreciación', sel])]));
      ['pct', 'tarjetas', 'parte', 'final'].forEach(function (k) { zonas[k] = el('div'); contenido.appendChild(zonas[k]); });

      var pedida = qs.get('evaluacion'), parte = qs.get('parte');
      if (PARTES.some(function (p) { return p.k === parte; })) { S.parte = parte; }
      soloParte = qs.get('solo') === '1';
      contenido.classList.toggle('ap-solo', soloParte);
      var inicial = S.evals.filter(function (e) { return e.id === pedida; })[0] || S.evals[0];
      sel.value = inicial.id;
      await elegirEvaluacion(inicial.id);
    } catch (e) { errorPantalla('No se pudo abrir la apreciación. ' + P.traducirError(e)); }
  }
  iniciar();
})();
