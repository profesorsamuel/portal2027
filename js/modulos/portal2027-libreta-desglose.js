/* portal2027-libreta-desglose.js — registros semanales y ventana de descuentos.
   Bloque extraído sin cambiar sus reglas, RPC, eventos ni cálculos existentes. */
(function () {
  'use strict';
  var P = window.portal2027;
  function crear(contexto) {
    var S = contexto.estado;
    var db = contexto.db;
    var textoError = contexto.textoError;
    var conDialogo = contexto.conDialogo;
    var recargar = contexto.recargar;
    var nombreEst = contexto.nombreEst;
    var clave = contexto.clave;
    var document = contexto.documento;

  // Identificador para una columna nueva de registros (dos «Tarea» sin descripción son columnas distintas).
  function nuevoGrupoId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') { return window.crypto.randomUUID(); }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  // Ventana para cambiar los descuentos de conducta de esta asignación (portal2027_guardar_config_conducta).
  async function abrirDescuentos() {
    var POR_DEFECTO = { base: 5, descuento_mal: 0.5, descuento_ausencia: 0.5, descuento_tardanza: 0.25, bono_bien: 0, minimo: 1 };
    var CAMPOS = [
      ['base', 'Puntaje base (máximo 5)'],
      ['descuento_mal', 'Baja por cada «Mal»'],
      ['descuento_ausencia', 'Baja por cada ausencia'],
      ['descuento_tardanza', 'Baja por cada tardanza'],
      ['bono_bien', 'Sube por cada «Bien» (0 = no sube)'],
      ['minimo', 'Puntaje mínimo']
    ];
    var actual = {};
    Object.keys(POR_DEFECTO).forEach(function (k) { actual[k] = POR_DEFECTO[k]; });
    try {
      var c = await db.from('portal2027_config_conducta_semanal').select('*').eq('asignacion_id', S.asig.id).maybeSingle();
      if (c.error) { throw c.error; }
      if (c.data) { Object.keys(POR_DEFECTO).forEach(function (k) { actual[k] = Number(c.data[k]); }); }
    } catch (e) { P.aviso('No se pudieron cargar los descuentos. ' + textoError(e), 'error'); return; }

    // Cada campo: [clave, título, explicación corta, grupo]
    var GRUPOS = [
      { titulo: 'Lo que baja la nota', campos: [
        ['descuento_mal', 'Cada «Mal»', 'Puntos que se restan por cada registro de conducta «Mal»'],
        ['descuento_ausencia', 'Cada ausencia', 'La ausencia justificada no descuenta'],
        ['descuento_tardanza', 'Cada tardanza', 'Puntos que se restan por llegar tarde']
      ] },
      { titulo: 'Límites y bono', campos: [
        ['base', 'Puntaje base', 'Nota de partida de la semana (máximo 5)'],
        ['minimo', 'Puntaje mínimo', 'La nota semanal nunca baja de este valor'],
        ['bono_bien', 'Cada «Bien»', 'Puntos que suben por cada «Bien» (0 = no sube)']
      ] }
    ];
    function el(tag, clase, texto) { var e = document.createElement(tag); if (clase) { e.className = clase; } if (texto) { e.textContent = texto; } return e; }

    var v = el('dialog', 'portal2027-descuentos');
    v.setAttribute('aria-labelledby', 'desc-titulo');

    var cab = el('header', 'desc-cabecera');
    var h = el('h3', '', 'Descuentos de conducta'); h.id = 'desc-titulo';
    var sub = el('p', '', 'Defina cuántos puntos suma o resta cada registro en la nota semanal de conducta.');
    cab.append(h, sub);

    var cuerpo = el('div', 'desc-cuerpo');
    var cajas = {};
    GRUPOS.forEach(function (g) {
      var sec = el('section', 'desc-grupo');
      sec.appendChild(el('h4', '', g.titulo));
      g.campos.forEach(function (par) {
        var fila = el('label', 'desc-fila');
        var txt = el('span', 'desc-texto');
        txt.append(el('strong', '', par[1]), el('small', '', par[2]));
        var caja = el('span', 'desc-caja');
        var inp = document.createElement('input');
        inp.type = 'text'; inp.setAttribute('inputmode', 'decimal'); inp.setAttribute('autocomplete', 'off'); inp.maxLength = 5;
        inp.value = String(actual[par[0]]);
        caja.append(inp, el('span', 'desc-unidad', 'pts'));
        cajas[par[0]] = inp; fila.append(txt, caja); sec.appendChild(fila);
      });
      cuerpo.appendChild(sec);
    });

    // Vista previa: calcula un caso de ejemplo con los valores escritos.
    var previa = el('div', 'desc-previa');
    previa.setAttribute('aria-live', 'polite');
    function leer(k) { var x = Number(String(cajas[k].value).replace(',', '.')); return (cajas[k].value.trim() === '' || !isFinite(x) || x < 0) ? null : x; }
    function actualizarPrevia() {
      var d = {}, ok = true;
      Object.keys(POR_DEFECTO).forEach(function (k) { d[k] = leer(k); if (d[k] === null) { ok = false; } });
      previa.textContent = '';
      var t = el('span', 'desc-previa-titulo', 'Ejemplo');
      var f = el('span', 'desc-previa-texto');
      if (!ok) { f.textContent = 'Escriba números válidos para ver el ejemplo.'; previa.append(t, f); return; }
      var r = Math.min(d.base, Math.max(d.minimo, d.base - 2 * d.descuento_mal - d.descuento_ausencia - d.descuento_tardanza + d.bono_bien));
      r = Math.round(r * 100) / 100;
      f.textContent = '2 «Mal», 1 ausencia, 1 tardanza y 1 «Bien» dan ';
      f.appendChild(el('b', '', String(r) + ' de ' + d.base));
      previa.append(t, f);
    }
    Object.keys(cajas).forEach(function (k) { cajas[k].addEventListener('input', actualizarPrevia); });
    actualizarPrevia();
    cuerpo.appendChild(previa);
    cuerpo.appendChild(el('p', 'desc-nota', 'Al guardar se recalculan automáticamente las notas de conducta de todas las semanas editables con fechas definidas.'));

    var pie = el('footer', 'desc-pie');
    var msg = el('p', 'desc-msg'); msg.setAttribute('role', 'alert');
    var botones = el('div', 'desc-botones');
    var restablecer = el('button', 'desc-btn desc-btn-texto', 'Restablecer valores'); restablecer.type = 'button';
    var cancelar = el('button', 'desc-btn desc-btn-sec', 'Cancelar'); cancelar.type = 'button';
    var guardar = el('button', 'desc-btn desc-btn-prin', 'Guardar cambios'); guardar.type = 'button';
    botones.append(restablecer, cancelar, guardar);
    pie.append(msg, botones);
    v.append(cab, cuerpo, pie);

    function aviso(texto, tipo) { msg.textContent = texto; msg.className = 'desc-msg' + (tipo ? ' ' + tipo : ''); }
    restablecer.onclick = function () { Object.keys(POR_DEFECTO).forEach(function (k) { cajas[k].value = String(POR_DEFECTO[k]); }); actualizarPrevia(); aviso('Valores por defecto puestos. Pulse «Guardar cambios» para aplicarlos.', ''); };
    cancelar.onclick = function () { v.close(); };
    guardar.onclick = async function () {
      var n = {}, nombres = {};
      GRUPOS.forEach(function (g) { g.campos.forEach(function (c) { nombres[c[0]] = c[1]; }); });
      var claves = Object.keys(POR_DEFECTO);
      for (var i = 0; i < claves.length; i++) {
        var k = claves[i], x = Number(String(cajas[k].value).replace(',', '.'));
        if (cajas[k].value.trim() === '' || !isFinite(x) || x < 0) { aviso('Revise «' + nombres[k] + '»: escriba un número desde 0.', 'error'); cajas[k].focus(); return; }
        n[k] = x;
      }
      if (n.base <= 0 || n.base > 5) { aviso('El puntaje base debe ser mayor que 0 y no pasar de 5.', 'error'); cajas.base.focus(); return; }
      if (n.minimo > n.base) { aviso('El mínimo no puede ser mayor que la base.', 'error'); cajas.minimo.focus(); return; }
      guardar.disabled = true; aviso('Guardando…', '');
      var r = await db.rpc('portal2027_guardar_config_conducta', {
        p_asignacion: S.asig.id, p_base: n.base, p_mal: n.descuento_mal, p_ausencia: n.descuento_ausencia,
        p_tardanza: n.descuento_tardanza, p_bono: n.bono_bien, p_minimo: n.minimo
      });
      if (r.error) { aviso('No se guardó. ' + P.traducirError(r.error), 'error'); guardar.disabled = false; return; }
      var semanas = (S.evals || []).filter(function (e) {
        return e.categoria === 'apreciacion' && e.semana_inicio && e.semana_fin && !e.bloqueada && !e.eliminada_en;
      });
      var actualizadas = 0, errores = [];
      for (var j = 0; j < semanas.length; j++) {
        var q = await db.rpc('portal2027_aplicar_conducta_semana', { p_evaluacion: semanas[j].id });
        if (q.error) { errores.push('Semana ' + semanas[j].semana + ': ' + P.traducirError(q.error)); }
        else { actualizadas++; }
      }
      try { await recargar(); } catch (e) { errores.push('No se pudo refrescar la libreta: ' + textoError(e)); }
      aviso(errores.length ? 'Configuración guardada; ' + actualizadas + ' semana(s) recalculada(s). ' + errores.join(' · ') :
        'Cambios aplicados automáticamente en ' + actualizadas + ' semana(s). Las notas ya están actualizadas.', errores.length ? 'error' : 'ok');
      guardar.hidden = true; restablecer.hidden = true; cancelar.textContent = 'Cerrar';
    };
    v.addEventListener('close', function () { v.remove(); });
    document.body.appendChild(v);
    v.showModal();
  }

  // Gancho de la semana activa: hoy cae entre el inicio y el fin de la semana (fechas que fija la Planificación).
  function semanaActiva(ev) {
    if (!ev.semana_inicio || !ev.semana_fin) { return false; }
    var d = P.fechaAcademica(), h = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return h >= ev.semana_inicio && h <= ev.semana_fin;
  }

  function pedirActividad(tipo) {
    return new Promise(function (resolver) {
      var dialogo = window.document.createElement('dialog'); dialogo.className = 'desglose-dialogo-actividad';
      var formulario = window.document.createElement('form'); formulario.method = 'dialog';
      var titulo = window.document.createElement('h3'); titulo.textContent = 'Nueva actividad · ' + tipo;
      var fechaLabel = window.document.createElement('label'); fechaLabel.textContent = 'Fecha de la actividad';
      var fecha = window.document.createElement('input'); fecha.type = 'date'; fecha.required = true;
      var hoy = P.fechaAcademica(); fecha.value = hoy.getFullYear() + '-' + String(hoy.getMonth()+1).padStart(2,'0') + '-' + String(hoy.getDate()).padStart(2,'0');
      fechaLabel.appendChild(fecha);
      var descripcionLabel = window.document.createElement('label'); descripcionLabel.textContent = '¿Qué se hizo en esta actividad?';
      var descripcion = window.document.createElement('textarea'); descripcion.required = true; descripcion.maxLength = 105; descripcion.rows = 3;
      descripcion.placeholder = 'Ejemplo: resolvimos ejercicios sobre la célula'; descripcionLabel.appendChild(descripcion);
      var acciones = window.document.createElement('div'); acciones.className = 'desglose-dialogo-botones';
      var cancelar = window.document.createElement('button'); cancelar.type = 'button'; cancelar.textContent = 'Cancelar'; cancelar.onclick = function () { dialogo.close(); };
      var aceptar = window.document.createElement('button'); aceptar.type = 'submit'; aceptar.textContent = 'Agregar actividad';
      acciones.append(cancelar, aceptar); formulario.append(titulo, fechaLabel, descripcionLabel, acciones); dialogo.appendChild(formulario);
      dialogo.addEventListener('close', function () { var resultado = dialogo.returnValue === 'guardar' ? fecha.value + ' · ' + descripcion.value.trim() : null; dialogo.remove(); resolver(resultado); });
      formulario.addEventListener('submit', function (e) { if (!descripcion.value.trim()) { e.preventDefault(); descripcion.focus(); return; } dialogo.close('guardar'); });
      window.document.body.appendChild(dialogo); dialogo.showModal();
    });
  }

  async function abrirDesglose(ev) {
    var ventana = document.createElement('dialog');
    ventana.className = 'portal2027-desglose';
    var bloqueado = S.cerrado || ev.bloqueada;
    var claveVista = 'portal2027-columnas-ocultas-' + ev.id;
    var ocultas = new Set();
    try { ocultas = new Set(JSON.parse(window.localStorage.getItem(claveVista) || '[]')); } catch (_) {}
    function guardarVista() { try { window.localStorage.setItem(claveVista, JSON.stringify(Array.from(ocultas))); } catch (_) {} }
    var claveFilas = 'portal2027-filas-ocultas-' + ev.id;
    var filasOcultas = new Set();
    try { filasOcultas = new Set(JSON.parse(window.localStorage.getItem(claveFilas) || '[]')); } catch (_) {}
    function guardarFilas() { try { window.localStorage.setItem(claveFilas, JSON.stringify(Array.from(filasOcultas))); } catch (_) {} }
    function actualizarResumen(elemento, titulo, cantidad) {
      elemento.textContent = titulo + (cantidad ? ' (' + cantidad + ' ocultas)' : '');
    }


    var encabezado = document.createElement('header'); encabezado.className = 'desglose-encabezado';
    var bloqueTitulo = document.createElement('div'); bloqueTitulo.className = 'desglose-titulos';
    var titulo = document.createElement('h3');
    titulo.textContent = 'Desglose · Apreciación ' + ev.semana;
    var info = document.createElement('p'); info.className = 'desglose-info';
    info.textContent = 'Cada registro tiene una nota de 0 a 5; vacío no cuenta. La nota semanal es su promedio. Enter: abajo · Tab: al lado · Flechas: moverse.';
    bloqueTitulo.append(titulo, info);
    var acciones = document.createElement('div'); acciones.className = 'desglose-acciones';
    var cerrar = document.createElement('button');
    cerrar.type = 'button'; cerrar.textContent = 'Cerrar y actualizar libreta'; cerrar.className = 'desglose-cerrar';
    cerrar.onclick = function () { ventana.close(); };
    // El botón «+ Agregar registro» se coloca aquí cuando se pinta la tabla.
    var zonaAgregar = document.createElement('div'); zonaAgregar.className = 'desglose-agregar';
    acciones.append(zonaAgregar, cerrar);
    encabezado.append(bloqueTitulo, acciones);
    var contenido = document.createElement('div'); contenido.className = 'desglose-cuerpo';
    ventana.append(encabezado, contenido);

    // Se cierre con el botón, con la tecla Esc o de cualquier otra forma: siempre se quita el diálogo y se actualiza la libreta.
    ventana.addEventListener('close', function () { ventana.remove(); recargar(); });
    document.body.appendChild(ventana);
    ventana.showModal();

    // Seguridad extra: si por cualquier motivo una casilla fuera numérica, la rueda del mouse no debe cambiarle el valor.
    ventana.addEventListener('wheel', function () {
      var a = document.activeElement;
      if (a && a.tagName === 'INPUT' && a.type === 'number') { a.blur(); }
    }, { passive: true });

    // Guardados en orden (uno tras otro) y una sola recarga de la libreta cuando la cola queda vacía.
    var cola = Promise.resolve(), pendientes = 0, celdasPromedio = {};
    function encolar(tarea) {
      pendientes++;
      cola = cola.then(tarea).catch(function () {}).then(function () {
        pendientes--;
        if (pendientes === 0) { return recargar(); }
      });
      return cola;
    }
    function textoPromedio(matId) {
      var n = S.notas[clave(ev.id, matId)];
      return n && n.valor !== null && n.valor !== undefined ? String(n.valor) : '—';
    }
    // Devuelve la casilla (fila = estudiante, col = registro) si existe, está habilitada y se ve.
    function casilla(f, c) {
      var x = contenido.querySelector('input[data-fila="' + f + '"][data-col="' + c + '"]');
      return x && !x.disabled && !x.closest('tr').hidden ? x : null;
    }
    function totalColumnas() {
      return Array.from(contenido.querySelectorAll('input[data-col]')).reduce(function (m, x) { return Math.max(m, Number(x.dataset.col) + 1); }, 0);
    }
    // Flechas: avanza en una dirección saltando columnas sin casilla (circuito u oculta), filas ocultas y casillas bloqueadas.
    function moverCelda(inp, df, dc) {
      var f = Number(inp.dataset.fila) + df, c = Number(inp.dataset.col) + dc, columnas = totalColumnas();
      while (f >= 0 && f < S.mats.length && c >= 0 && c < columnas) {
        var dest = casilla(f, c);
        if (dest) { dest.focus(); return true; }
        f += df; c += dc;
      }
      return false;
    }
    // Enter: baja al siguiente estudiante; al final de la columna pasa al inicio de la siguiente (Shift+Enter: al revés).
    function enterCelda(inp, paso) {
      if (moverCelda(inp, paso, 0)) { return true; }
      var columnas = totalColumnas(), filas = S.mats.length;
      for (var c = Number(inp.dataset.col) + paso; c >= 0 && c < columnas; c += paso) {
        for (var f = paso > 0 ? 0 : filas - 1; f >= 0 && f < filas; f += paso) {
          var dest = casilla(f, c);
          if (dest) { dest.focus(); return true; }
        }
      }
      return false;
    }
    // Tab: casilla de al lado y luego la fila siguiente.
    function avanzarCelda(inp, paso) {
      var celdas = Array.from(contenido.querySelectorAll('input[data-fila][data-col]:not(:disabled)')).filter(function (x) { return !x.closest('tr').hidden; });
      var destino = celdas[celdas.indexOf(inp) + paso];
      if (destino) { destino.focus(); return true; }
      return false;
    }

    async function pintar() {
      contenido.textContent = ''; zonaAgregar.textContent = '';
      try {
        var r = await db.from('portal2027_registros_semana')
          .select('id,evaluacion_id,matricula_id,tipo,descripcion,valor,version,grupo').eq('evaluacion_id', ev.id);
        if (r.error) { throw r.error; }

        // Numeración de tareas vinculadas (Tarea 1, Tarea 2…) por orden de creación; requiere la migración 0056.
        var infoTarea = {};
        var rt = await db.rpc('portal2027_tareas_de_semana', { p_evaluacion: ev.id });
        if (!rt.error) { (rt.data || []).forEach(function (t) { infoTarea[t.grupo] = t; }); }

        // Cargar entregas de las tareas de esta apreciación con las políticas RLS existentes.
        var entregasPorGrupo = {};
        var entregaError = null;
        try {
          var re = Object.keys(infoTarea).length ? await db.rpc('portal2027_entregas_desglose', {p_evaluacion: ev.id}) : {data: []};
          if (re.error) throw re.error;
          (re.data || []).forEach(function(e) {
            (entregasPorGrupo[e.grupo] ||= {})[e.matricula_id] = e;
          });
        } catch(e) { entregaError = e; }
        if (entregaError) {
          var avisoEnt = document.createElement('p'); avisoEnt.textContent = 'No se pudieron cargar las entregas: ' + textoError(entregaError); contenido.appendChild(avisoEnt);
        }

        // Una columna por grupo (no por tipo + descripción): así dos registros iguales se ven por separado.
        var grupos = [], porGrupo = {};
        (r.data || []).forEach(function (x) {
          if (!porGrupo[x.grupo]) {
            var it = infoTarea[x.grupo];
            porGrupo[x.grupo] = { grupo: x.grupo, tipo: x.tipo, descripcion: x.descripcion, porMat: {},
              entregas: entregasPorGrupo[x.grupo] || {}, numero: it ? it.numero : null, etiqueta: it ? 'Tarea ' + it.numero : null, subtitulo: it ? it.titulo : null };
            grupos.push(porGrupo[x.grupo]);
          }
          porGrupo[x.grupo].porMat[x.matricula_id] = x;
        });
        grupos.sort(function (a, b) {
          if (a.numero !== null || b.numero !== null) {
            if (a.numero === null) { return 1; }
            if (b.numero === null) { return -1; }
            return Number(a.numero) - Number(b.numero) || String(a.subtitulo || '').localeCompare(String(b.subtitulo || ''), 'es') || String(a.grupo).localeCompare(String(b.grupo));
          }
          return a.tipo.localeCompare(b.tipo, 'es') || a.descripcion.localeCompare(b.descripcion, 'es') || (a.grupo < b.grupo ? -1 : 1);
        });

        // La misma convención de títulos de los circuitos en Clases y tareas.
        // Se conservan los registros originales: la columna consolidada es solo de lectura.
        var circuitos = new Map();
        grupos = grupos.filter(function(g) {
          var m = g.etiqueta && /^(.*) · (\d+)\. (.+)$/.exec(g.subtitulo || '');
          if (!m) return true;
          var k = g.tipo + '|' + m[1];
          var c = circuitos.get(k);
          if (!c) {
            c = Object.assign({}, g, {subtitulo:m[1], etapas:[], porMat:{}, entregas:{}});
            circuitos.set(k,c);
          }
          c.etapas.push(g);
          return false;
        });
        circuitos.forEach(function(c){
          S.mats.forEach(function(mat){
            var notas = c.etapas.map(function(e){return e.porMat[mat.id];});
            if(notas.every(function(n){return n && n.valor != null;})) {
              c.porMat[mat.id] = {valor:Math.round(notas.reduce(function(a,n){return a+Number(n.valor);},0)/notas.length*100)/100};
            }
          });
          grupos.push(c);
        });
        grupos.sort(function(a,b){return (a.numero == null ? Infinity : Number(a.numero)) - (b.numero == null ? Infinity : Number(b.numero)) || 0;});

        var botonAgregar = document.createElement('button');
        botonAgregar.type = 'button'; botonAgregar.className = 'desglose-agregar-btn'; botonAgregar.textContent = '+ Agregar registro'; botonAgregar.disabled = bloqueado;
        botonAgregar.onclick = async function () {
          return conDialogo('registro-nuevo|' + ev.id, async function () {
            var tipo = await P.pedirTexto('Agregar registro semanal', 'Tipo de registro (ejemplo: Tarea, Laboratorio):', 'Tarea');
            if (tipo === null || tipo.trim() === '') { return; }
            var descripcion = await pedirActividad(tipo.trim());
            if (descripcion === null) { return; }
            tipo = tipo.trim();
            if (tipo.length > 40 || descripcion.length > 120) { P.aviso('Texto demasiado largo (tipo: máx. 40; descripción: máx. 120).', 'error'); return; }
            botonAgregar.disabled = true;
            var grupoId = nuevoGrupoId();
            // Una sola llamada: la base crea la columna completa (una celda vacía por estudiante) o no crea nada.
            var g = await db.rpc('portal2027_crear_columna_registro_semana', {
              p_evaluacion: ev.id, p_tipo: tipo, p_descripcion: descripcion, p_grupo: grupoId
            });
            if (g.error) { P.aviso(P.traducirError(g.error), 'error'); }
            pintar();
          });
        };
        zonaAgregar.appendChild(botonAgregar);
        ['Participación en clase', 'Pregunta', 'Tarea en salón', 'Tarea en casa'].forEach(function(tipo) {
          var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'desglose-agregar-btn'; btn.textContent = '+ ' + tipo; btn.disabled = bloqueado;
          btn.onclick = async function () {
            var descripcion = await pedirActividad(tipo);
            if (descripcion === null || descripcion.length > 120) return;
            btn.disabled = true;
            try {
              var q = await db.rpc('portal2027_crear_columna_registro_semana', {p_evaluacion: ev.id, p_tipo: tipo, p_descripcion: descripcion, p_grupo: nuevoGrupoId()});
              if (q.error) throw q.error;
              await pintar();
            } catch(e) { P.aviso(P.traducirError(e), 'error'); btn.disabled = false; }
          };
          zonaAgregar.appendChild(btn);
        });

        // Conducta de la semana: suma asistencia y comportamiento entre las fechas de la semana y la agrega como registro «Conducta».
        var botonConducta = document.createElement('button');
        botonConducta.type = 'button'; botonConducta.className = 'desglose-agregar-btn'; botonConducta.textContent = 'Traer asistencia y comportamiento';
        botonConducta.disabled = bloqueado || !ev.semana_inicio || !ev.semana_fin;
        botonConducta.title = (ev.semana_inicio && ev.semana_fin)
          ? 'Calcula la conducta de ' + ev.semana_inicio + ' a ' + ev.semana_fin + ' y la agrega como registro «Conducta». Puede repetirlo cuando cambie la asistencia.'
          : 'Esta semana no tiene fechas de inicio y fin.';
        botonConducta.onclick = async function () {
          botonConducta.disabled = true;
          try {
            var q = await db.rpc('portal2027_aplicar_conducta_semana', { p_evaluacion: ev.id });
            if (q.error) { throw q.error; }
            var d = q.data || {};
            P.aviso('Conducta actualizada. Nuevos: ' + (d.creados || 0) + ' · Cambiados: ' + (d.actualizados || 0) + ' · Sin cambio: ' + (d.sin_cambio || 0) + '.', 'ok');
            await recargar();
          } catch (e) {
            P.aviso(P.traducirError(e), 'error');
          }
          pintar();
        };
        zonaAgregar.appendChild(botonConducta);

        // Descuentos de la conducta (por materia y grupo): cuánto baja cada «Mal», ausencia o tardanza.
        var botonDescuentos = document.createElement('button');
        botonDescuentos.type = 'button'; botonDescuentos.className = 'desglose-agregar-btn'; botonDescuentos.textContent = 'Ajustar descuentos';
        botonDescuentos.title = 'Cuántos puntos baja cada «Mal», ausencia o tardanza en la conducta de la semana';
        botonDescuentos.disabled = S.cerrado;
        botonDescuentos.onclick = function () { abrirDescuentos(); };
        zonaAgregar.appendChild(botonDescuentos);

        if (grupos.length === 0) {
          var vacio = document.createElement('p');
          vacio.className = 'desglose-vacio';
          vacio.textContent = 'Esta semana todavía no tiene registros. Use «+ Agregar registro».';
          contenido.appendChild(vacio);
          return;
        }

        // El circuito agrupa varias etapas: numerar después de agrupar y ordenar.
        var numeroTarea = 0;
        grupos.forEach(function (g) { if (g.etiqueta) g.etiqueta = 'Tarea ' + (++numeroTarea); });
        var selector = document.createElement('details'); selector.className = 'desglose-selector';
        var summary = document.createElement('summary');
        summary.textContent = 'Columnas' + (ocultas.size ? ' (' + ocultas.size + ' ocultas)' : '');
        selector.appendChild(summary);
        var opciones = document.createElement('div'); opciones.className = 'desglose-selector-opciones';
        var pendientesVista = new Set(ocultas);
        grupos.forEach(function (g) {
          var label = document.createElement('label'), check = document.createElement('input'); check.type = 'checkbox';
          check.checked = !pendientesVista.has(g.grupo);
          check.onchange = function () { if (check.checked) pendientesVista.delete(g.grupo); else pendientesVista.add(g.grupo); };
          var nombre = g.etiqueta ? g.etiqueta + ' · ' + g.subtitulo : g.tipo + (g.descripcion ? ' · ' + g.descripcion : '');
          var texto = document.createElement('span'); texto.textContent = nombre; label.append(check, texto); opciones.appendChild(label);
        });
        var aplicar = document.createElement('button'); aplicar.type = 'button'; aplicar.className = 'desglose-aplicar-vista';
        aplicar.textContent = 'Aplicar selección'; aplicar.onclick = function () { ocultas = pendientesVista; guardarVista(); pintar(); };
        opciones.appendChild(aplicar); selector.appendChild(opciones); contenido.appendChild(selector);
        var visibles = grupos.filter(function (g) { return !ocultas.has(g.grupo); });
        var tabla = document.createElement('table'); tabla.className = 'tabla-desglose';
        var thead = document.createElement('thead'), fila = document.createElement('tr');
        var thEst = document.createElement('th'); thEst.textContent = 'Estudiante'; thEst.className = 'col-est'; fila.appendChild(thEst);
        visibles.forEach(function (g) {
          var th = document.createElement('th'); th.className = 'col-registro';
          var nombreCol = g.etiqueta ? g.etiqueta + ' · ' + g.subtitulo : g.tipo + (g.descripcion ? ' · ' + g.descripcion : '');
          var rotulo = document.createElement('span'); rotulo.className = 'col-registro-titulo';
          rotulo.textContent = g.etiqueta ? g.etiqueta : nombreCol;
          if (g.etiqueta) { rotulo.title = g.subtitulo; }
          var ocultar = document.createElement('label'); ocultar.className = 'desglose-ocultar-columna';
          var gancho = document.createElement('input'); gancho.type = 'checkbox'; gancho.checked = true;
          gancho.setAttribute('aria-label', 'Mostrar ' + nombreCol);
          gancho.onchange = function () {
            var indice = Array.prototype.indexOf.call(fila.children, th);
            Array.prototype.forEach.call(tabla.rows, function (r) { if (r.children[indice]) r.children[indice].remove(); });
            ocultas.add(g.grupo); pendientesVista.add(g.grupo); guardarVista();
            Array.prototype.forEach.call(opciones.querySelectorAll('input'), function (item, n) {
              if (grupos[n] && grupos[n].grupo === g.grupo) item.checked = false;
            });
            actualizarResumen(summary, 'Columnas', ocultas.size);
          };
          ocultar.title = 'Quitar el gancho para ocultar esta columna';
          ocultar.appendChild(gancho); rotulo.prepend(ocultar);
          var btnCol = document.createElement('button');
          btnCol.type = 'button'; btnCol.className = 'desglose-col-borrar'; btnCol.textContent = 'Eliminar columna';
          btnCol.title = 'Borra esta columna completa (los registros de todos los estudiantes)';
          btnCol.setAttribute('aria-label', 'Eliminar la columna ' + nombreCol);
          btnCol.disabled = bloqueado;
          btnCol.onclick = async function () {
            if (g.etiqueta || infoTarea[g.grupo]) return;
            return conDialogo('borrar-columna|' + ev.id + '|' + g.grupo, async function () {
              var regs = Object.keys(g.porMat).map(function (k) { return g.porMat[k]; }).filter(Boolean);
              if (regs.length === 0) { P.aviso('Esta columna no tiene registros.', 'info'); return; }
              if (!(await P.confirmar('Eliminar columna semanal', '¿Eliminar la columna «' + nombreCol + '» completa?\n\nSe borrarán ' + regs.length + ' registro(s) de todos los estudiantes y el promedio semanal se recalculará.', 'Eliminar columna'))) { return; }
              btnCol.disabled = true; btnCol.textContent = 'Eliminando…';
              await cola; // primero terminan las notas que aún se estén guardando
              var fallos = 0, ultimoError = null;
              for (var i = 0; i < regs.length; i++) {
                var q = await db.rpc('portal2027_eliminar_registro_semana', { p_id: regs[i].id, p_version: regs[i].version });
                if (q.error) { fallos++; ultimoError = q.error; }
              }
              if (fallos > 0) { P.aviso('No se pudieron eliminar ' + fallos + ' de ' + regs.length + ' registros. ' + P.traducirError(ultimoError), 'error'); }
              await recargar(); pintar();
            });
          };
          if (g.etiqueta) {
            var sub = document.createElement('span'); sub.className = 'col-registro-subtitulo'; sub.textContent = g.subtitulo;
            sub.style.display = 'block'; sub.style.fontWeight = 'normal'; sub.style.fontSize = '.8em';
            th.append(rotulo, sub);
            if (g.etapas) {
              var leyenda = document.createElement('span'); leyenda.className = 'desglose-resumen-entregas';
              leyenda.textContent = g.etapas.length + ' etapas · nota automática'; th.appendChild(leyenda);
              fila.appendChild(th); return;
            }
            if (!entregaError) {
              var recibidas = S.mats.filter(function(m){return !!g.entregas[m.id];});
              var sinRevisar = recibidas.filter(function(m){return g.entregas[m.id].estado !== 'revisada';});
              var revisar = document.createElement('button'); revisar.type = 'button'; revisar.className = 'desglose-revisar-pendientes';
              revisar.textContent = sinRevisar.length ? 'Revisar pendientes' : 'Ver entregas';
              revisar.disabled = !recibidas.length;
              revisar.onclick = function(){ abrirEntrega(g, (sinRevisar[0] || recibidas[0]), !!sinRevisar.length); };
              th.appendChild(revisar);
            }
            // Las tareas vinculadas se eliminan únicamente desde Clases y tareas.
          } else { th.append(rotulo, btnCol); }
          fila.appendChild(th);
        });
        var thProm = document.createElement('th'); thProm.textContent = 'Promedio semanal'; thProm.className = 'col-prom-sem'; fila.appendChild(thProm);
        thead.appendChild(fila); tabla.appendChild(thead);

        var selectorFilas = document.createElement('details'); selectorFilas.className = 'desglose-selector desglose-selector-filas';
        var resumenFilas = document.createElement('summary'); actualizarResumen(resumenFilas, 'Estudiantes', filasOcultas.size);
        selectorFilas.appendChild(resumenFilas);
        var opcionesFilas = document.createElement('div'); opcionesFilas.className = 'desglose-selector-opciones';
        var filasPendientes = new Set(filasOcultas);
        S.mats.forEach(function (mat) {
          var etiqueta = document.createElement('label'), casilla = document.createElement('input'); casilla.type = 'checkbox';
          casilla.checked = !filasPendientes.has(String(mat.id));
          casilla.onchange = function () { if (casilla.checked) filasPendientes.delete(String(mat.id)); else filasPendientes.add(String(mat.id)); };
          var nombre = document.createElement('span'); nombre.textContent = nombreEst(mat.estudiante);
          etiqueta.append(casilla, nombre); opcionesFilas.appendChild(etiqueta);
        });
        var aplicarFilas = document.createElement('button'); aplicarFilas.type = 'button'; aplicarFilas.className = 'desglose-aplicar-vista';
        aplicarFilas.textContent = 'Aplicar selección';
        aplicarFilas.onclick = function () {
          filasOcultas = filasPendientes; guardarFilas();
          Array.prototype.forEach.call(body.children, function (r, i) {
            r.hidden = filasOcultas.has(String(S.mats[i].id));
          });
          actualizarResumen(resumenFilas, 'Estudiantes', filasOcultas.size);
        };
        opcionesFilas.appendChild(aplicarFilas); selectorFilas.appendChild(opcionesFilas); contenido.appendChild(selectorFilas);
        var body = document.createElement('tbody');
        celdasPromedio = {};
        S.mats.forEach(function (mat, i) {
          var tr = document.createElement('tr'), nom = document.createElement('th');
          nom.className = 'col-est';
          var nombreFila = document.createElement('span'); nombreFila.textContent = nombreEst(mat.estudiante);
          var etiquetaFila = document.createElement('label'); etiquetaFila.className = 'desglose-ocultar-fila';
          var ganchoFila = document.createElement('input'); ganchoFila.type = 'checkbox'; ganchoFila.checked = true;
          ganchoFila.setAttribute('aria-label', 'Mostrar estudiante ' + nombreEst(mat.estudiante));
          ganchoFila.onchange = function () {
            tr.hidden = true; filasOcultas.add(String(mat.id)); filasPendientes.add(String(mat.id)); guardarFilas();
            Array.prototype.forEach.call(opcionesFilas.querySelectorAll('input'), function (item, n) {
              if (S.mats[n] && S.mats[n].id === mat.id) item.checked = false;
            });
            actualizarResumen(resumenFilas, 'Estudiantes', filasOcultas.size);
          };
          etiquetaFila.appendChild(ganchoFila); nom.append(etiquetaFila, nombreFila); tr.appendChild(nom);
          tr.hidden = filasOcultas.has(String(mat.id));
          visibles.forEach(function (g, j) { tr.appendChild(celdaRegistro(g, mat, i, j)); });
          var tdProm = document.createElement('td'); tdProm.className = 'col-prom-sem';
          tdProm.textContent = textoPromedio(mat.id); celdasPromedio[mat.id] = tdProm; tr.appendChild(tdProm);
          body.appendChild(tr);
        });
        tabla.appendChild(body); contenido.appendChild(tabla);
      } catch (e) {
        var p = document.createElement('p'); p.textContent = 'Error al cargar el desglose: ' + textoError(e);
        contenido.appendChild(p);
      }
    }

    async function abrirEntrega(g, mat, soloPendientes) {
      await cola;
      var lista = S.mats.filter(function(m) { return g.entregas[m.id] && (!soloPendientes || g.entregas[m.id].estado !== 'revisada'); });
      var indice = lista.findIndex(function(m) { return m.id === mat.id; });
      if (indice < 0) return;
      var dlg = document.createElement('dialog'); dlg.className = 'libreta-revision-entrega';
      document.body.appendChild(dlg);
      var ocupado = false, turno = 0;
      function crear(tag, texto) { var x = document.createElement(tag); if (texto) x.textContent = texto; return x; }
      function boton(texto, fn) { var b = crear('button', texto); b.type = 'button'; b.onclick = fn; return b; }
      function pintarEntrega() {
        var actual = ++turno; dlg.replaceChildren();
        var m = lista[indice], e = g.entregas[m.id], reg = g.porMat[m.id];
        dlg.append(crear('h3', nombreEst(m.estudiante) + ' · ' + g.subtitulo), crear('p', (soloPendientes ? 'Pendiente ' : 'Entrega ') + (indice+1) + ' de ' + lista.length));
        var zona = crear('div'); zona.className = 'libreta-revision-fotos'; dlg.append(zona);
        var archivos = Array.isArray(e.archivos) && e.archivos.length ? e.archivos : [{ruta:e.archivo_ruta,nombre:e.archivo_nombre}];
        archivos.filter(function(a){return a && a.ruta && a.nombre !== 'Lectura automática' && a.nombre !== 'Práctica automática';}).forEach(async function(a) {
          var bloque = crear('section'); bloque.append(crear('p', a.nombre)); zona.append(bloque);
          try {
            var u = await db.storage.from('portal2027-entregas').createSignedUrl(a.ruta, 600);
            if (actual !== turno || !dlg.open) return;
            if (u.error) throw u.error;
            var url = u.data.signedUrl;
            if (/\.(jpe?g|png|webp|gif|bmp)$/i.test(a.nombre || a.ruta)) {
              var img = crear('img'); img.src = url; img.alt = a.nombre || 'Foto entregada'; bloque.append(img);
              var rot = 0; bloque.append(boton('Girar foto', function(){rot=(rot+90)%360; img.style.transform='rotate('+rot+'deg)';}));
            }
            var link = crear('a', 'Abrir archivo / ampliar'); link.href=url; link.target='_blank'; link.rel='noopener noreferrer'; bloque.append(link);
          } catch(err) { bloque.append(crear('p', 'No se pudo abrir: '+textoError(err))); }
        });
        if (!zona.children.length) zona.append(crear('p','No hay archivos visuales en esta entrega.'));
        var nota = crear('input'); nota.type='text'; nota.inputMode='decimal'; nota.value=reg && reg.valor != null ? reg.valor : ''; nota.disabled=bloqueado;
        var comentario = crear('textarea'); comentario.value=e.comentario_profesor || ''; comentario.maxLength=2000; comentario.disabled=bloqueado;
        var motivo=crear('input'); motivo.placeholder='Motivo si cambia una nota'; motivo.disabled=bloqueado;
        function campo(t, x){var l=crear('label',t); l.append(x); dlg.append(l);}
        campo('Nota de 0 a 5',nota); campo('Comentario',comentario); campo('Motivo del cambio',motivo);
        var estado=crear('p'); dlg.append(estado);
        var acciones=crear('div'); acciones.className='libreta-revision-acciones'; dlg.append(acciones);
        async function guardar(paso) {
          if (ocupado || bloqueado) return;
          var v=Number(nota.value.trim().replace(',','.'));
          if (!nota.value.trim() || !Number.isFinite(v) || v<0 || v>5) {estado.textContent='Escriba una nota de 0 a 5.';return;}
          ocupado=true; acciones.querySelectorAll('button').forEach(function(b){b.disabled=true;});
          try {
            var r=await db.rpc('portal2027_revisar_entrega',{p_entrega:e.id,p_version:e.version,p_comentario:comentario.value,p_nota:v,p_motivo:motivo.value || null});
            if(r.error) throw r.error;
            e.version=r.data && r.data.version || e.version+1; e.estado='revisada'; e.comentario_profesor=comentario.value;
            if(reg) reg.valor=v; else g.porMat[m.id]={valor:v};
            estado.textContent='Nota guardada.';
            if(paso && indice+paso<lista.length){indice+=paso; pintarEntrega();}
            else if(paso) dlg.close();
          } catch(err){estado.textContent='No se guardó: '+textoError(err);}
          finally{ocupado=false; if(dlg.open) habilitar();}
        }
        var ant=boton('← Anterior',function(){if(!ocupado && indice>0){indice--;pintarEntrega();}});
        var sig=boton('Siguiente →',function(){if(!ocupado && indice<lista.length-1){indice++;pintarEntrega();}});
        var guardarSolo=boton('Guardar nota',function(){guardar(0);});
        var guardarSig=boton('Guardar y siguiente',function(){guardar(1);});
        var cerrar=boton('Cerrar',function(){if(!ocupado)dlg.close();});
        acciones.append(ant,sig,guardarSolo,guardarSig,cerrar);
        function habilitar(){ant.disabled=indice===0;sig.disabled=indice===lista.length-1;guardarSolo.disabled=bloqueado;guardarSig.disabled=bloqueado;cerrar.disabled=false;}
        habilitar();
      }
      dlg.addEventListener('cancel',function(e){if(ocupado)e.preventDefault();});
      dlg.addEventListener('close',async function(){++turno;dlg.remove();await recargar();await pintar();});
      dlg.showModal(); pintarEntrega();
    }

    // Celda de un estudiante en una columna de registros. Si el estudiante aún no tiene su registro, se crea al escribir la nota.
    function celdaRegistro(g, mat, fila, col) {
      var td = document.createElement('td');
      var caja = document.createElement('div'); caja.className = 'desglose-celda'; td.appendChild(caja);
      if (g.etapas) {
        var nota = g.porMat[mat.id];
        var resultado = document.createElement('span');
        resultado.textContent = nota ? Number(nota.valor).toFixed(2) : 'Pendiente';
        caja.appendChild(resultado);
        return td;
      }
      var inp = document.createElement('input');
      // Texto con teclado decimal (no «number»): así la rueda del mouse y las flechas nunca cambian la nota.
      inp.type = 'text'; inp.setAttribute('inputmode', 'decimal'); inp.setAttribute('autocomplete', 'off'); inp.maxLength = 4;
      inp.className = 'nota-input'; inp.disabled = bloqueado || g.tipo === 'Conducta';
      if (g.tipo === 'Conducta') { inp.title = 'Automática: use «Traer asistencia y comportamiento»'; }
      inp.dataset.fila = String(fila); inp.dataset.col = String(col);
      inp.setAttribute('aria-label', 'Nota de ' + nombreEst(mat.estudiante) + ' en ' + (g.etiqueta ? g.etiqueta + ' ' + g.subtitulo : g.tipo + (g.descripcion ? ' ' + g.descripcion : '')));
      var reg = g.porMat[mat.id] || null;
      inp.value = reg && reg.valor !== null ? reg.valor : '';
      caja.appendChild(inp);
      if (g.etiqueta) {
        var entrega = g.entregas[mat.id];
        if (entrega) {
          var ver = document.createElement('button'); ver.type = 'button';
          ver.className = 'desglose-ver-entrega-compacta ' + (entrega.estado === 'revisada' ? 'entrega-revisada' : 'entrega-pendiente');
          ver.textContent = entrega.estado === 'revisada' ? '✓' : '📷';
          ver.title = entrega.estado === 'revisada' ? 'Entrega revisada · abrir' : 'Entrega pendiente de revisión · abrir';
          ver.setAttribute('aria-label', ver.title + ' de ' + nombreEst(mat.estudiante));
          ver.onclick = function () { abrirEntrega(g, mat); };
          caja.appendChild(ver);
        }
      }
      if (g.tipo === 'Pregunta') {
        inp.readOnly = true;
        [[ '✓', '5'], ['✗', '0'], ['—', '']].forEach(function(op) {
          var b = document.createElement('button'); b.type = 'button'; b.textContent = op[0]; b.disabled = bloqueado;
          b.setAttribute('aria-label', op[0] === '✓' ? 'Correcta' : op[0] === '✗' ? 'Incorrecta' : 'Sin evaluar');
          b.onclick = function () { inp.value = op[1]; guardar(); };
          caja.appendChild(b);
        });
      }

      var borrar = null;
      if (reg) { caja.appendChild(botonBorrar()); }

      function botonBorrar() {
        borrar = document.createElement('button');
        borrar.type = 'button'; borrar.className = 'desglose-borrar'; borrar.setAttribute('aria-label', 'Eliminar registro'); borrar.textContent = '×'; borrar.title = 'Eliminar este registro'; borrar.disabled = bloqueado;
        borrar.onclick = async function () {
          return conDialogo('borrar-registro|' + reg.id, async function () {
            if (!(await P.confirmar('Eliminar registro semanal', '¿Eliminar este registro de ' + nombreEst(mat.estudiante) + '?', 'Eliminar registro'))) { return; }
            var q = await db.rpc('portal2027_eliminar_registro_semana', { p_id: reg.id, p_version: reg.version });
            if (q.error) { P.aviso(P.traducirError(q.error), 'error'); } else { await recargar(); pintar(); }
          });
        };
        return borrar;
      }

      function valorActual() { return reg && reg.valor !== null ? reg.valor : null; }
      // Último valor ya enviado al servidor: evita guardar dos veces (Enter + salida de la casilla).
      var enviado = valorActual();

      // Lee y valida lo escrito. Devuelve {ok, v}; si no es válido avisa y devuelve la casilla a su valor anterior.
      function leer() {
        var texto = inp.value.trim();
        var v = texto === '' ? null : Number(texto.replace(',', '.'));
        if (v !== null && (!Number.isFinite(v) || v < 0 || v > 5)) {
          P.aviso('La nota debe estar entre 0 y 5.', 'error');
          var ant = valorActual(); inp.value = ant === null ? '' : ant;
          return { ok: false };
        }
        return { ok: true, v: v };
      }

      function guardar() {
        var l = leer();
        if (!l.ok) { return Promise.resolve(false); }
        var v = l.v;
        // Sin cambios (o casilla vacía de un estudiante sin registro): no hay nada que guardar.
        if (v === enviado || (!reg && v === null)) { return Promise.resolve(true); }
        enviado = v;
        return encolar(async function () {
          var anterior = valorActual();
          td.classList.add('celda-guardando');
          var q = await db.rpc('portal2027_guardar_registro_semana', {
            p_id: reg ? reg.id : null, p_evaluacion: ev.id, p_matricula: mat.id, p_tipo: g.tipo, p_descripcion: g.descripcion,
            p_valor: v, p_version: reg ? reg.version : 0, p_grupo: g.grupo
          });
          td.classList.remove('celda-guardando');
          if (q.error) { P.aviso(P.traducirError(q.error), 'error'); inp.value = anterior === null ? '' : anterior; enviado = anterior; return; }
          if (reg) { reg.version = q.data.version; reg.valor = v; }
          else {
            reg = { id: q.data.id, version: q.data.version, valor: v };
            g.porMat[mat.id] = reg;
            caja.appendChild(botonBorrar());
          }
          // El servidor recalcula la apreciación semanal al guardar: se muestra enseguida, sin pulsar ningún botón.
          var nuevaNota = await db.from('portal2027_notas').select('valor,version,nota_manual').eq('evaluacion_id', ev.id).eq('matricula_id', mat.id).maybeSingle();
          if (!nuevaNota.error) {
            var dato = nuevaNota.data;
            S.notas[clave(ev.id, mat.id)] = dato ? { valor: dato.valor === null ? null : Number(dato.valor), version: dato.version, nota_manual: false } : { valor: null, version: 0, nota_manual: false };
            if (celdasPromedio[mat.id]) { celdasPromedio[mat.id].textContent = textoPromedio(mat.id); }
          }
        });
      }

      // Al salir de la casilla por cualquier medio (clic, Tab) también se guarda.
      inp.addEventListener('change', guardar);
      inp.addEventListener('focus', function () { setTimeout(function () { if (document.activeElement === inp) { inp.select(); } }, 0); });
      inp.addEventListener('keydown', function (k) {
        if (k.key === 'Enter' || k.key === 'Tab') {
          k.preventDefault();
          var l = leer();
          if (!l.ok) { return; }
          guardar();
          var avanzar = k.key === 'Enter' ? enterCelda : avanzarCelda;
          if (!avanzar(inp, k.shiftKey ? -1 : 1)) { inp.blur(); cerrar.focus(); }
        }
        else if (k.key === 'ArrowDown') { k.preventDefault(); moverCelda(inp, 1, 0); }
        else if (k.key === 'ArrowUp') { k.preventDefault(); moverCelda(inp, -1, 0); }
        else if (k.key === 'ArrowRight') { k.preventDefault(); moverCelda(inp, 0, 1); }
        else if (k.key === 'ArrowLeft') { k.preventDefault(); moverCelda(inp, 0, -1); }
      });

      // Pegar notas copiadas de Excel: una columna (o varias) hacia abajo desde esta casilla; cada nota se guarda como si se hubiera escrito a mano.
      inp.addEventListener('paste', async function (k) {
        var txt = ((k.clipboardData && k.clipboardData.getData('text')) || '').replace(/[\r\n]+$/, '');
        if (!/[\r\n\t]/.test(txt)) { return; } // una sola nota: se pega normal
        k.preventDefault();
        return conDialogo('pegar|' + ev.id, async function () {
          if (bloqueado) { return; }
          var f0 = Number(inp.dataset.fila), c0 = Number(inp.dataset.col);
          var destinos = [], invalidas = [], sinCasilla = 0;
          txt.split(/\r?\n/).forEach(function (linea, a) {
            linea.split('\t').forEach(function (t, b) {
              t = t.trim();
              if (t === '') { return; } // celda vacía: no se toca
              var v = Number(t.replace(',', '.'));
              var est = S.mats[f0 + a];
              if (!Number.isFinite(v) || v < 0 || v > 5) { invalidas.push('«' + t + '»' + (est ? ' (' + nombreEst(est.estudiante) + ')' : '')); return; }
              var dest = contenido.querySelector('input[data-fila="' + (f0 + a) + '"][data-col="' + (c0 + b) + '"]');
              if (!dest || dest.disabled) { sinCasilla++; return; }
              destinos.push({ dest: dest, v: Math.round(v * 100) / 100, est: est });
            });
          });
          if (invalidas.length > 0) {
            P.aviso('No se pegó nada. Estos valores no son notas de 0 a 5:\n\n' + invalidas.slice(0, 8).join('\n') + (invalidas.length > 8 ? '\n…' : ''), 'error');
            return;
          }
          if (destinos.length === 0) { P.aviso('No hay notas para pegar en esta posición.', 'info'); return; }
          var primero = destinos[0].est, ultimo = destinos[destinos.length - 1].est;
          var msg = 'Se pegarán ' + destinos.length + ' nota(s)' + (primero && ultimo ? ', de ' + nombreEst(primero.estudiante) + ' a ' + nombreEst(ultimo.estudiante) : '') + '.';
          if (sinCasilla > 0) { msg += '\n\n' + sinCasilla + ' valor(es) sobraban (no hay más estudiantes o columnas) y se omitirán.'; }
          if (!(await P.confirmar('Pegar notas desde Excel', msg + '\n\n¿Continuar?', 'Pegar notas'))) { return; }
          destinos.forEach(function (d) {
            d.dest.value = String(d.v);
            d.dest.dispatchEvent(new Event('change')); // usa el mismo guardado de una nota escrita a mano
          });
        });
      });
      return td;
    }

    pintar();
  }

    return Object.freeze({ abrirDescuentos: abrirDescuentos, abrirDesglose: abrirDesglose, semanaActiva: semanaActiva });
  }
  P.libretaDesglose = Object.freeze({ crear: crear });
})();
