/* portal2027-asistencia.js — etapa 4, parte A: asistencia por sesión.
   Aquí solo se registra y se cuenta (conteo por estado). NO se calcula ningún porcentaje, peso ni
   estado pendiente/exento: eso se define en la parte B. Todo cambio se guarda con funciones de la base
   (permisos, bloqueo, versión e historial); la pantalla solo muestra el resultado real. */
(function () {
  'use strict';

  var P = window.portal2027;
  var el = P.el;
  var db = P.db;
  var contenido = document.getElementById('contenido');

  var S = {
    info: null, asig: null, trimestres: [], trimestreId: null,
    estados: [], sesiones: [], mats: [], asist: {},   // asist: sesionId|matId -> {estado, version}
    buscar: '', plan: [], semanasPlan: [], claseSel: null, horarioDias: [], horarioAviso: '', calendarioSemana: null
  };
  var barra = null;
  var zonaTabla = null;
  var guardadosRapidos = 0;
  var selectorSesionRapida = null;
  var filasEst = {};                                   // matId -> { celdas: {codigo: td}, sin: td }
  var resumenes = {};                                  // sesionId -> span

  /* ---------- utilidades ---------- */
  async function consultar(q) {
    var r = await q;
    if (r.error) { throw r.error; }
    return r.data;
  }
  async function todas(fabrica) {
    var salida = [], desde = 0;
    for (;;) {
      var lote = await consultar(fabrica().range(desde, desde + 999));
      salida = salida.concat(lote);
      if (lote.length < 1000) { return salida; }
      desde += 1000;
    }
  }
  function aviso(texto, tipo) {
    barra.textContent = texto;
    barra.className = 'mensaje estado-panel ' + (tipo || 'info');
    barra.hidden = !texto;
  }
  function textoError(e) {
    var m = (e && e.message) || '';
    if (/^CONFLICTO/.test(m)) { return m.replace(/^CONFLICTO:\s*/, 'Conflicto: ') + ' Pulse «Recargar».'; }
    if (/^(No tiene permiso|La sesión|El estudiante|El estado|Ya existe|Elija|La fecha|El trimestre)/.test(m)) {
      return m.replace(/\s*\(row-level security\)/, '');
    }
    return P.traducirError(e);
  }
  function clave(s, m) { return s + '|' + m; }
  // Apellido y nombre; si falta el apellido se toma la última palabra del nombre (corregir en Administración > Estudiantes).
  function partesNombre(e) {
    var ap = String(e.apellidos || '').trim(), no = String(e.nombres || '').trim();
    if (!ap && no.indexOf(' ') !== -1) { var w = no.split(/\s+/); ap = w.pop(); no = w.join(' '); }
    return { ap: ap, no: no };
  }
  function nombreEst(e) { var p = partesNombre(e); return (p.ap + ', ' + p.no).replace(/^, |, $/g, ''); }
  function comparaEst(a, b) {
    var x = partesNombre(a), y = partesNombre(b);
    return x.ap.localeCompare(y.ap, 'es', { sensitivity: 'base' }) || x.no.localeCompare(y.no, 'es', { sensitivity: 'base' });
  }
  function sesionPorId(id) { return S.sesiones.filter(function (s) { return s.id === id; })[0]; }
  function estadoPorCodigo(c) { return S.estados.filter(function (e) { return e.codigo === c; })[0]; }
  // Con una clase de la planificación elegida solo cuentan las sesiones cuya fecha cae dentro de sus fechas.
  function agruparPlan(semanas) {
    var completo = semanas.length === 13 && semanas.every(function(c,i){return Number(c.numero)===i+1;});
    if (!completo) return semanas.map(function(c){return Object.assign({},c,{etiqueta:'Semana '+c.numero,semanas:[c]});});
    return [[1],[2,3],[4,5],[6,7],[8,9],[10,11],[12],[13]].map(function(nums,i){
      var filas=nums.map(function(n){return semanas[n-1];}), primero=filas[0];
      return Object.assign({},primero,{semanas:filas,fecha_fin:filas[filas.length-1].fecha_fin,
        etiqueta:i<6?'Apreciación '+(i+1)+' · Semana'+(nums.length>1?'s ':' ')+nums.join(' y '):i===6?'Repaso general · Semana 12':'Examen trimestral · Semana 13',
        tema:filas.map(function(c){return c.tema;}).join(' / '), sinApreciacion:i>=6});
    });
  }
  function claseDePlan(id) { return S.plan.find(function(c){return c.id===id || c.semanas.some(function(w){return w.id===id;});}) || null; }
  function claseSeleccionada() { return claseDePlan(S.claseSel); }
  function claseDeHoy() { var h = hoy(); return S.plan.filter(function (c) { return h >= c.fecha_inicio && h <= c.fecha_fin; })[0] || null; }
  function activas() {
    var c = claseSeleccionada();
    return S.sesiones.filter(function (s) { return !s.eliminada_en && (!c || (s.fecha >= c.fecha_inicio && s.fecha <= c.fecha_fin)); });
  }
  function fechaTexto(f) {          // 'AAAA-MM-DD' sin pasar por zonas horarias
    var p = String(f).split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  function diaSemana(f) {
    var p = String(f).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('es-PA', { weekday: 'short' });
  }
  function hoy() {
    var d = P.fechaAcademica();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ---------- carga ---------- */
  async function cargarAsignacion(id) {
    return consultar(db.from('portal2027_asignaciones')
      .select('id, salon:portal2027_salones(id,nombre,anio_id,anio:portal2027_anios(anio)), materia:portal2027_materias(nombre)')
      .eq('id', id).maybeSingle());
  }

  async function cargarAsistencia() {
    var asigId = S.asig.id, trId = S.trimestreId;
    var r = await Promise.all([
      consultar(db.from('portal2027_estados_asistencia').select('codigo,etiqueta,abreviatura,orden,activo').order('orden').order('codigo')),
      todas(function () {
        return db.from('portal2027_sesiones_asistencia')
          .select('id,fecha,bloque,descripcion,bloqueada,eliminada_en,version')
          .eq('asignacion_id', asigId).eq('trimestre_id', trId).order('fecha').order('bloque').order('id');
      }),
      todas(function () {
        return db.from('portal2027_matriculas')
          .select('id,estado,estudiante:portal2027_estudiantes(codigo,nombres,apellidos)')
          .eq('salon_id', S.asig.salon.id).eq('anio_id', S.asig.salon.anio_id).order('id');
      }),
      todas(function () {
        return db.from('portal2027_asistencia')
          .select('sesion_id,matricula_id,estado,version,sesion:portal2027_sesiones_asistencia!inner(asignacion_id,trimestre_id)')
          .eq('sesion.asignacion_id', asigId).eq('sesion.trimestre_id', trId).order('id');
      })
    ]);
    S.estados = r[0];
    S.sesiones = r[1];
    S.mats = r[2].filter(function (m) { return m.estudiante; }).sort(function (a, b) { return comparaEst(a.estudiante, b.estudiante); });
    S.asist = {};
    r[3].forEach(function (a) { S.asist[clave(a.sesion_id, a.matricula_id)] = { estado: a.estado, version: a.version }; });
    await cargarComportamiento();
    await cargarPlan();
    await cargarDiasHorario();
  }

  /* ---------- planificación: la clase activa se abre sola (migración 0029) ---------- */
  async function cargarPlan() {
    S.plan = [];
    try {
      S.plan = await consultar(db.from('portal2027_plan_clases').select('id,numero,tema,fecha_inicio,fecha_fin')
        .eq('asignacion_id', S.asig.id).eq('trimestre_id', S.trimestreId).is('eliminada_en', null).order('fecha_inicio').order('numero'));
    } catch (e) { S.plan = []; }   // sin la migración 0029 la asistencia funciona completa, sin filtro por clase
    S.semanasPlan = S.plan;
    S.plan = agruparPlan(S.semanasPlan);
    if (S.inicioPedido) {
      var destino = S.plan.find(function(c){ return c.fecha_inicio <= S.inicioPedido && c.fecha_fin >= S.inicioPedido; });
      if (destino) { S.claseSel = destino.id; S.calendarioSemana = lunesDe(S.inicioPedido); }
      S.inicioPedido = null;
    }
    if (S.claseSel !== 'todo' && !claseDePlan(S.claseSel)) S.claseSel = 'todo';
  }

  async function cargarDiasHorario() {
    S.horarioDias = []; S.horarioAviso = '';
    try {
      var filas = await consultar(db.from('portal2027_horario').select('dia,hora_inicio,asignacion_id')
        .eq('anio_id', S.asig.salon.anio_id).eq('asignacion_id', S.asig.id).eq('tipo', 'clase').order('dia').order('hora_inicio'));
      S.horarioDias = filas;
      if (!filas.length) S.horarioAviso = 'No hay días asignados a esta materia y grupo en el horario. Revise Horario.';
    } catch (e) { S.horarioAviso = 'No se pudo consultar el horario; la asistencia sigue disponible.'; }
  }
  // ¿Esa fecha cae en un día con clase de esta materia y grupo según el horario? Sin horario no se puede juzgar: se acepta.
  var NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  function numeroDia(fecha) { var p = fecha.split('-').map(Number); return (new Date(p[0], p[1] - 1, p[2]).getDay() + 6) % 7 + 1; }
  function fechaEnHorario(fecha) {
    if (!S.horarioDias.length) return true;
    var n = numeroDia(fecha);
    return S.horarioDias.some(function (h) { return Number(h.dia) === n; });
  }
  function sesionFueraHorario(ses) { return !ses.eliminada_en && !fechaEnHorario(ses.fecha); }
  function textoSinClase(fecha) {
    return 'El ' + NOMBRES_DIA[numeroDia(fecha) - 1] + ' ' + fechaTexto(fecha) + ' no tiene clase de esta materia y grupo en el horario. ' +
      'Si realmente hubo clase ese día, agréguela primero en Horario.';
  }
  function sumarDias(fecha, dias) {
    var p = fecha.split('-').map(Number), d = new Date(p[0], p[1]-1, p[2]+dias);
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  function lunesDe(fecha) { var p=fecha.split('-').map(Number), d=new Date(p[0],p[1]-1,p[2]); return sumarDias(fecha,-((d.getDay()+6)%7)); }
  function crearCalendarioAsistencia(inputFecha, clase, abrirDia) {
    var caja = el('section', { clase:'asis-calendario' });
    var titulo = el('strong', { texto:'Calendario semanal' });
    var subtitulo = el('p', { clase:'asis-cal-ayuda', texto:S.horarioAviso || 'Toque un día para abrir su asistencia. Si no existe sesión, se creará sin marcar estudiantes.' });
    var semana = S.calendarioSemana || lunesDe(inputFecha.value || hoy());
    if (clase && (sumarDias(semana,4)<clase.fecha_inicio || semana>clase.fecha_fin)) semana=lunesDe(clase.fecha_inicio);
    var dias = el('div', { clase:'asis-cal-dias' });
    var rango = el('span');
    var anterior = el('button',{type:'button',clase:'boton boton-secundario boton-chico',texto:'← Anterior',onclick:function(){semana=sumarDias(semana,-7);S.calendarioSemana=semana;pintar();}});
    var siguiente = el('button',{type:'button',clase:'boton boton-secundario boton-chico',texto:'Siguiente →',onclick:function(){semana=sumarDias(semana,7);S.calendarioSemana=semana;pintar();}});
    var botonHoy = el('button',{type:'button',clase:'boton boton-secundario boton-chico',texto:'Hoy',onclick:function(){semana=lunesDe(hoy());S.calendarioSemana=semana;pintar();}});
    function pintar() {
      anterior.disabled=!!clase && sumarDias(semana,-3)<clase.fecha_inicio;
      siguiente.disabled=!!clase && sumarDias(semana,7)>clase.fecha_fin;
      botonHoy.disabled=!!clase && (hoy()<clase.fecha_inicio || hoy()>clase.fecha_fin);
      dias.textContent=''; rango.textContent=fechaTexto(semana)+' al '+fechaTexto(sumarDias(semana,4));
      ['Lunes','Martes','Miércoles','Jueves','Viernes'].forEach(function(nombre,i){
        var fecha=sumarDias(semana,i), bloques=S.horarioDias.filter(function(h){return Number(h.dia)===i+1;});
        var sesiones=S.sesiones.filter(function(s){return !s.eliminada_en && s.fecha===fecha;});
        var enClase=!clase || (fecha>=clase.fecha_inicio && fecha<=clase.fecha_fin);
        var estado=!bloques.length?'libre':sesiones.length?'registrada':fecha===hoy()?'hoy':fecha<hoy()?'atrasada':'pendiente';
        var btn=el('button',{type:'button',clase:'asis-cal-dia asis-cal-'+estado,disabled:(!bloques.length && S.horarioDias.length>0 && !sesiones.length)||!enClase,
          title:!enClase?'Fuera de las fechas de la clase':nombre+' '+fechaTexto(fecha),
          onclick:function(){inputFecha.value=fecha;inputFecha.dispatchEvent(new Event('change'));dias.querySelectorAll('.asis-cal-elegida').forEach(function(x){x.classList.remove('asis-cal-elegida');x.setAttribute('aria-pressed','false');});btn.classList.add('asis-cal-elegida');btn.setAttribute('aria-pressed','true');abrirDia(fecha);}});
        btn.setAttribute('aria-pressed',String(inputFecha.value===fecha)); if(fecha===hoy()){btn.classList.add('asis-cal-es-hoy');btn.setAttribute('aria-current','date');} if(bloques.length)btn.classList.add('asis-cal-con-clase'); btn.appendChild(el('span',{texto:nombre.slice(0,3)}));btn.appendChild(el('strong',{texto:fechaTexto(fecha).slice(0,5)}));
        btn.appendChild(el('small',{texto:!bloques.length&&!S.horarioDias.length&&!sesiones.length?'Sin horario':!bloques.length&&!sesiones.length?'Sin clase':sesiones.length?sesiones.length+' registrada(s)':fecha===hoy()?'Hoy · pendiente':fecha<hoy()?'Sin registrar':bloques.length+' bloque(s)'}));
        if(inputFecha.value===fecha)btn.classList.add('asis-cal-elegida');
        dias.appendChild(btn);
      });
    }
    caja.appendChild(el('div',{clase:'asis-cal-cabecera'},[titulo,anterior,botonHoy,siguiente,rango]));
    caja.appendChild(dias); caja.appendChild(el('details',{clase:'asis-ayuda'},[el('summary',{texto:'ⓘ Ayuda del calendario'}),subtitulo,el('p',{clase:'asis-cal-ayuda',texto:'Verde: registrada · Azul: hoy · Rojo: fecha anterior sin registrar · Gris: sin materia. Los registros se verifican por fecha.'})]));
    pintar(); return caja;
  }

  /* ---------- comportamiento diario (Bien / Mal por cada sesión de clase) ---------- */
  var filasComp = {}, resumenesComp = {};
  async function cargarComportamiento() {
    S.comp = {}; S.compError = '';
    try {
      var d = await todas(function () {
        return db.from('portal2027_comportamiento')
          .select('sesion_id,matricula_id,estado,version,sesion:portal2027_sesiones_asistencia!inner(asignacion_id,trimestre_id)')
          .eq('sesion.asignacion_id', S.asig.id).eq('sesion.trimestre_id', S.trimestreId).order('id');
      });
      d.forEach(function (c) { S.comp[clave(c.sesion_id, c.matricula_id)] = { estado: c.estado, version: c.version }; });
    } catch (e) {
      S.compError = 'No se pudo cargar el comportamiento. ' + textoError(e) + ' (Verifique que la migración 0024 esté instalada.)';
    }
  }
  function contarComp(matId) {
    var bien = 0, mal = 0, ses = activas();
    ses.forEach(function (x) {
      var c = S.comp[clave(x.id, matId)];
      if (c && c.estado === 'bien') { bien++; } else if (c && c.estado === 'mal') { mal++; }
    });
    return { bien: bien, mal: mal, sin: ses.length - bien - mal };
  }
  function actualizarFilaComp(matId) {
    var f = filasComp[matId];
    if (!f) { return; }
    var c = contarComp(matId);
    f.bien.textContent = String(c.bien); f.mal.textContent = String(c.mal); f.sin.textContent = String(c.sin);
  }
  // La apreciación semanal se mantiene al día: tras marcar asistencia o conducta, se recalcula sola
  // la semana afectada (con una breve espera para agrupar varias marcas seguidas).
  var syncTimer = null, syncFechas = {};
  function programarSincronizacion(ses) {
    if (!ses || !ses.fecha) { return; }
    syncFechas[ses.fecha] = true;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sincronizarApreciaciones, 1200);
  }
  async function sincronizarApreciaciones() {
    var fechas = Object.keys(syncFechas); syncFechas = {};
    if (!fechas.length) { return; }
    try {
      var evs = await consultar(db.from('portal2027_evaluaciones').select('id,semana_inicio,semana_fin,bloqueada')
        .eq('asignacion_id', S.asig.id).eq('trimestre_id', S.trimestreId).eq('categoria', 'apreciacion').is('eliminada_en', null));
      var ids = evs.filter(function (e) {
        return !e.bloqueada && e.semana_inicio && e.semana_fin && fechas.some(function (f) { return f >= e.semana_inicio && f <= e.semana_fin; });
      }).map(function (e) { return e.id; });
      for (var i = 0; i < ids.length; i++) {
        await consultar(db.rpc('portal2027_aplicar_asistencia_comportamiento', { p_evaluacion: ids[i] }));
      }
    } catch (e) {
      aviso('Se guardó la marca, pero la apreciación no se actualizó sola: ' + textoError(e) + ' Abra la libreta o use «Actualizar nota».', 'error');
    }
  }
  function actualizarResumenComp(sesId) {
    var span = resumenesComp[sesId];
    if (!span) { return; }
    var n = S.mats.filter(function (m) { var c = S.comp[clave(sesId, m.id)]; return c && c.estado; }).length;
    span.textContent = n + ' de ' + S.mats.length + ' evaluados';
  }
  // Guarda el comportamiento elegido. Devuelve { ok, estado }: el estado que quedó guardado (el anterior si falló).
  async function guardarComp(ses, mat, nuevo, marca) {
    var k = clave(ses.id, mat.id);
    var previa = S.comp[k] || { estado: null, version: 0 };
    if (nuevo === previa.estado) { return { ok: true, estado: previa.estado }; }
    marca('guardando');
    try {
      var r = await db.rpc('portal2027_guardar_comportamiento', { p_sesion: ses.id, p_matricula: mat.id, p_estado: nuevo, p_version: previa.version });
      if (r.error) { throw r.error; }
      S.comp[k] = { estado: r.data.estado, version: r.data.version };
      marca('ok');
      actualizarFilaComp(mat.id); actualizarResumenComp(ses.id);
      programarSincronizacion(ses);
      aviso('Comportamiento guardado.', 'ok');
      return { ok: true, estado: r.data.estado };
    } catch (e) {
      marca('error');
      aviso('NO se guardó el comportamiento de ' + nombreEst(mat.estudiante) + '. ' + textoError(e), 'error');
      return { ok: false, estado: previa.estado };
    }
  }
  function moverComp(boton, df, dc) {
    var f = Number(boton.dataset.fila) + df, c = Number(boton.dataset.col) + dc;
    var dest = zonaTabla.querySelector('button[data-fila="' + f + '"][data-col="' + c + '"]');
    if (!dest || dest.disabled) { return false; }
    dest.focus();
    return true;
  }
  // Casilla de comportamiento: toque o teclado. Toque: — → Bien → Mal → —. Teclas: B = Bien, M = Mal, Supr = vaciar;
  // Enter baja al siguiente estudiante; flechas se mueven entre casillas. Se guarda sola a los instantes.
  function celdaComp(ses, mat, fila, col) {
    var previa = S.comp[clave(ses.id, mat.id)] || { estado: null, version: 0 };
    var deseado = previa.estado, temporizador = null, ocupado = false;
    var boton = el('button', { type: 'button', clase: 'asis-toque', disabled: ses.bloqueada });
    boton.dataset.fila = String(fila); boton.dataset.col = String(col);
    var td = el('div', { clase: 'celda-asis' }, [boton]);
    function marca(tipo) { td.className = 'celda-asis' + (tipo ? ' asis-' + tipo : ''); }
    function pintar() {
      var texto = deseado === 'bien' ? 'Bien' : (deseado === 'mal' ? 'Mal' : null);
      boton.textContent = deseado === 'bien' ? '5' : deseado === 'mal' ? '1' : '—';
      boton.className = 'asis-toque ' + (deseado ? 'est-' + deseado : 'est-vacio');
      boton.title = texto || 'Sin evaluar';
      boton.setAttribute('aria-label', 'Comportamiento de ' + nombreEst(mat.estudiante) + ' el ' + fechaTexto(ses.fecha) + ': ' + (texto || 'sin evaluar') + '.');
    }
    async function enviar() {
      if (ocupado) { return; }
      ocupado = true;
      var r = await guardarComp(ses, mat, deseado, marca);
      ocupado = false;
      if (!r.ok) { deseado = r.estado; pintar(); return; }
      if (deseado !== r.estado && temporizador === null) { enviar(); }
    }
    function poner(e) {
      deseado = e; pintar();
      if (temporizador) { clearTimeout(temporizador); }
      temporizador = setTimeout(function () { temporizador = null; enviar(); }, 450);
    }
    boton.addEventListener('click', function () { poner(deseado === null ? 'bien' : (deseado === 'bien' ? 'mal' : null)); });
    boton.addEventListener('keydown', function (k) {
      var t = k.key;
      if (t === 'b' || t === 'B') { k.preventDefault(); poner('bien'); moverComp(boton, 1, 0); }
      else if (t === 'm' || t === 'M') { k.preventDefault(); poner('mal'); moverComp(boton, 1, 0); }
      else if (t === 'Delete' || t === 'Backspace') { k.preventDefault(); poner(null); }
      else if (t === 'Enter') { k.preventDefault(); moverComp(boton, k.shiftKey ? -1 : 1, 0); }
      else if (t === 'ArrowDown') { k.preventDefault(); moverComp(boton, 1, 0); }
      else if (t === 'ArrowUp') { k.preventDefault(); moverComp(boton, -1, 0); }
      else if (t === 'ArrowRight') { k.preventDefault(); moverComp(boton, 0, 1); }
      else if (t === 'ArrowLeft') { k.preventDefault(); moverComp(boton, 0, -1); }
    });
    pintar();
    return td;
  }
  async function recargar(mensaje) {
    aviso('Cargando asistencia…', 'info');
    try {
      await cargarAsistencia();
      dibujar();
      aviso(mensaje || '', mensaje ? 'ok' : 'info');
    } catch (e) { aviso('No se pudo cargar la asistencia. ' + textoError(e), 'error'); }
  }

  /* ---------- acciones sobre sesiones ---------- */
  async function llamar(nombre, args, textoOk) {
    aviso('Guardando…', 'info');
    try {
      var r = await db.rpc(nombre, args);
      if (r.error) { throw r.error; }
      await cargarAsistencia();
      dibujar();
      aviso(typeof textoOk === 'function' ? textoOk(r.data) : textoOk, 'ok');
    } catch (e) {
      aviso('No se guardó. ' + textoError(e), 'error');
    }
  }
  function cambiarDescripcion(s, input) {
    if (input.value.trim() === (s.descripcion || '')) { return; }
    llamar('portal2027_actualizar_sesion', { p_id: s.id, p_version: s.version, p_descripcion: input.value, p_bloqueada: null }, 'Descripción guardada.');
  }
  function alternarBloqueo(s) {
    llamar('portal2027_actualizar_sesion', { p_id: s.id, p_version: s.version, p_descripcion: null, p_bloqueada: !s.bloqueada },
      s.bloqueada ? 'Sesión desbloqueada.' : 'Sesión bloqueada: ya no se puede cambiar la asistencia.');
  }
  var confirmacionesSesion = new Set();
  async function confirmarAccionSesion(llave, titulo, mensaje, textoBoton, nombre, args, textoOk) {
    if (guardadosRapidos) { aviso('Hay cambios guardándose. Intente nuevamente al terminar.', 'info'); return; }
    if (confirmacionesSesion.has(llave)) { return; }
    confirmacionesSesion.add(llave);
    try {
      if (!(await P.confirmar(titulo, mensaje, textoBoton))) { return; }
      await llamar(nombre, args, textoOk);
    } catch (e) {
      aviso('No se guardó. ' + textoError(e), 'error');
    } finally {
      confirmacionesSesion.delete(llave);
    }
  }
  async function aPapelera(s, si) {
    var args = { p_id: s.id, p_version: s.version, p_a_papelera: si };
    if (si) {
      await confirmarAccionSesion('papelera|' + s.id, 'Enviar sesión a la papelera',
        '¿Enviar esta sesión a la papelera? Sus marcas se conservan y podrá restaurarla.', 'Enviar a la papelera',
        'portal2027_papelera_sesion', args, 'Sesión enviada a la papelera.');
    } else {
      await llamar('portal2027_papelera_sesion', args, 'Sesión restaurada.');
    }
  }
  // Al abrir una fecha nueva se asume que todos llegaron: quedan en «Presente» y el profesor solo toca a quien faltó.
  async function crearSesionConPresentes(args) {
    aviso('Guardando…', 'info');
    try {
      var r = await db.rpc('portal2027_crear_sesion', args);
      if (r.error) { throw r.error; }
      var texto = 'Sesión agregada. Marque los estudiantes o complete los pendientes con los botones.', tipo = 'ok';
      S.sesionRapidaId=r.data;S.fechaRapida=args.p_fecha;S.vistaResumen=false;S.diaAbierto=true;S.errorDia='';
      await cargarAsistencia();
      dibujar();
      aviso(texto, tipo);
    } catch (e) {
      aviso('No se guardó. ' + textoError(e), 'error');
    }
  }

  async function marcarPendientes(sesionId, codigo) {
    var s = sesionPorId(sesionId), e = estadoPorCodigo(codigo);
    if (!s || !e) { aviso('Elija la sesión y el estado.', 'error'); return; }
    await confirmarAccionSesion('asistencia|' + sesionId, 'Marcar asistencia sin registro',
      'Se marcará «' + e.etiqueta + '» a todos los estudiantes sin registro de la sesión del ' + fechaTexto(s.fecha) +
      '. Los ya marcados no cambian. ¿Continuar?', 'Marcar sin registro',
      'portal2027_marcar_pendientes', { p_sesion: sesionId, p_estado: codigo }, function (n) {
        return n + (n === 1 ? ' estudiante marcado.' : ' estudiantes marcados.');
      });
  }

  /* ---------- guardar una marca ---------- */
  // Guarda el estado elegido. Devuelve { ok, estado }: el estado que quedó guardado (el anterior si falló).
  async function guardarMarca(ses, mat, nuevo, marca) {
    var k = clave(ses.id, mat.id);
    var previa = S.asist[k] || { estado: null, version: 0 };
    if (nuevo === previa.estado) { return { ok: true, estado: previa.estado }; }
    marca('guardando');
    try {
      var r = await db.rpc('portal2027_guardar_asistencia', { p_sesion: ses.id, p_matricula: mat.id, p_estado: nuevo, p_version: previa.version });
      if (r.error) { throw r.error; }
      S.asist[k] = { estado: r.data.estado, version: r.data.version };
      marca('ok');
      actualizarFila(mat.id);
      actualizarResumen(ses.id);
      programarSincronizacion(ses);
      aviso('Asistencia guardada.', 'ok');
      return { ok: true, estado: r.data.estado };
    } catch (e) {
      marca('error');
      aviso('NO se guardó la asistencia de ' + nombreEst(mat.estudiante) + '. ' + textoError(e), 'error');
      return { ok: false, estado: previa.estado };
    }
  }

  function estadosColumnas() {
    var usados = {};
    Object.keys(S.asist).forEach(function (k) { if (S.asist[k].estado) { usados[S.asist[k].estado] = true; } });
    return S.estados.filter(function (e) { return e.activo || usados[e.codigo]; });
  }

  function contar(matId) {
    var cuenta = {}, marcadas = 0, ses = activas();
    ses.forEach(function (s) {
      var a = S.asist[clave(s.id, matId)];
      if (a && a.estado) { cuenta[a.estado] = (cuenta[a.estado] || 0) + 1; marcadas += 1; }
    });
    return { cuenta: cuenta, sin: ses.length - marcadas };
  }

  function actualizarFila(matId) {
    var f = filasEst[matId];
    if (!f) { return; }
    var c = contar(matId);
    Object.keys(f.celdas).forEach(function (cod) { f.celdas[cod].textContent = String(c.cuenta[cod] || 0); });
    f.sin.textContent = String(c.sin);
  }

  function actualizarResumen(sesId) {
    var span = resumenes[sesId];
    if (!span) { return; }
    var marcadas = S.mats.filter(function (m) { var a = S.asist[clave(sesId, m.id)]; return a && a.estado; }).length;
    span.textContent = marcadas + ' de ' + S.mats.length + ' marcados';
  }

  // Casilla de toque: cada toque pasa al siguiente estado (P -> A -> T -> J -> P…). Se guarda al dejar de tocar.
  function celdaAsistencia(ses, mat) {
    var k = clave(ses.id, mat.id);
    var reg = S.asist[k];
    var deseado = reg ? reg.estado : null;
    var ciclo = ['presente','ausente','tardanza','justificada'].filter(function(c){return S.estados.some(function(e){return e.activo && e.codigo===c;});}); ciclo.push(null);
    var boton = el('button', { type: 'button', clase: 'asis-toque', disabled: ses.bloqueada });
    var td = el('div', { clase: 'celda-asis' }, [boton]);
    var temporizador = null, ocupado = false;
    function marca(tipo) { td.className = 'celda-asis' + (tipo ? ' asis-' + tipo : ''); }
    function pintar() {
      var e = deseado ? estadoPorCodigo(deseado) : null;
      boton.textContent = e ? e.abreviatura : '—';
      boton.className = 'asis-toque ' + (deseado ? 'est-' + deseado : 'est-vacio');
      boton.title = e ? e.etiqueta : 'Sin marcar';
      boton.setAttribute('aria-label', 'Asistencia de ' + nombreEst(mat.estudiante) + ' el ' + fechaTexto(ses.fecha) + ': ' + (e ? e.etiqueta : 'sin marcar') + '. Toque para cambiar.');
    }
    function siguiente(c) {
      var i = ciclo.indexOf(c);
      return ciclo.length === 0 ? c : ciclo[(i + 1) % ciclo.length];   // sin marcar (i = -1) pasa al primero
    }
    async function enviar() {
      if (ocupado) { return; }
      ocupado = true;
      var r = await guardarMarca(ses, mat, deseado, marca);
      ocupado = false;
      if (!r.ok) { deseado = r.estado; pintar(); return; }      // falló: vuelve a lo que estaba guardado
      if (deseado !== r.estado && temporizador === null) { enviar(); }   // hubo toques mientras guardaba: guarda el último
    }
    boton.addEventListener('click', function () {
      deseado = siguiente(deseado);
      pintar();
      if (temporizador) { clearTimeout(temporizador); }
      temporizador = setTimeout(function () { temporizador = null; enviar(); }, 450);
    });
    pintar();
    return td;
  }

  function cabeceraSesion(ses) {
    var desc = el('input', { type: 'text', clase: 'tema-input', value: ses.descripcion || '', placeholder: 'Descripción', maxlength: '120', disabled: ses.bloqueada, 'aria-label': 'Descripción de la sesión' });
    desc.addEventListener('change', function () { cambiarDescripcion(ses, desc); });
    function boton(texto, titulo, fn) { return el('button', { clase: 'mini', type: 'button', texto: texto, title: titulo, 'aria-label': titulo, onclick: fn }); }
    var resumen = el('span', { clase: 'sesion-meta' });
    resumenes[ses.id] = resumen;
    var resumenC = el('span', { clase: 'sesion-meta' });
    resumenesComp[ses.id] = resumenC;
    return el('th', { scope: 'col', clase: 'col-sesion' }, [
      el('div', { clase: 'sesion-fecha', texto: diaSemana(ses.fecha) + ' ' + fechaTexto(ses.fecha) }),
      el('span', { clase: 'sesion-meta', texto: 'Bloque ' + ses.bloque }),
      desc, resumen,
      S.compError ? null : resumenC,
      S.compError ? null : el('div', { clase: 'sub-doble' }, [el('span', { texto: 'Asistencia' }), el('span', { texto: 'Conducta' })]),
      el('div', { clase: 'col-acciones' }, [
        ses.bloqueada ? null : boton('✓', 'Todos presentes (a quienes no tienen marca)', function () { return marcarPendientes(ses.id, 'presente'); }),
        boton(ses.bloqueada ? '🔒' : '🔓', ses.bloqueada ? 'Desbloquear sesión' : 'Bloquear sesión', function () { alternarBloqueo(ses); }),
        boton('🗑', 'Enviar a la papelera', function () { return aPapelera(ses, true); })
      ])
    ]);
  }

  function sesionRapida() {
    var lista = activas();
    if(S.fechaRapida) return lista.find(function(x){return x.id===S.sesionRapidaId && x.fecha===S.fechaRapida;}) || lista.find(function(x){return x.fecha===S.fechaRapida;}) || null;
    return lista.find(function(s){return s.id === S.sesionRapidaId;}) || lista.slice().reverse().find(function(s){return s.fecha <= hoy();}) || lista[0] || null;
  }
  function dibujarRapido() {
    var ses = sesionRapida();
    zonaTabla.textContent = '';
    filasEst = {}; filasComp = {}; resumenes = {}; resumenesComp = {};
    var fecha=S.fechaRapida || (ses&&ses.fecha) || hoy();
    if(!ses) zonaTabla.appendChild(el('div',{clase:'asis-vacio'},[el('span',{texto:fecha>hoy()?'ⓘ Fecha futura: solo consulta.':'ⓘ Sin sesión para esta fecha.'}),el('button',{type:'button',clase:'boton',texto:fecha===hoy()?'Agregar sesión de hoy':'Agregar sesión de la fecha',onclick:function(){if(fecha<=hoy()&&S.abrirDia){S.abrirDia(fecha);return;}var f=contenido.querySelector('.asis-form-nueva');if(f)f.requestSubmit();}})]));
    if(ses&&sesionFueraHorario(ses))zonaTabla.appendChild(el('div',{clase:'mensaje error asis-sin-clase',role:'alert'},[el('span',{texto:'⚠ '+textoSinClase(ses.fecha)+' Esta sesión no se puede marcar; si fue un error, elimínela.'}),el('button',{type:'button',clase:'boton boton-chico',texto:'Eliminar esta sesión',onclick:function(){return aPapelera(ses,true);}})]));
    if(!ses&&S.errorDia)zonaTabla.appendChild(el('p',{clase:'mensaje error',role:'alert',texto:S.errorDia}));
    var q = S.buscar.trim().toLowerCase();
    var progreso = el('p',{clase:'rapido-progreso',role:'status'});
    function actualizarProgreso(){
      var a=0,c=0;
      S.mats.forEach(function(m){if(!ses)return;var k=clave(ses.id,m.id);if(S.asist[k]&&S.asist[k].estado)a++;if(S.comp[k]&&S.comp[k].estado)c++;});
      progreso.textContent=S.pestana==='comportamiento'?'Conducta: '+(S.compError?'no disponible':c+'/'+S.mats.length):'Asistencia: '+a+'/'+S.mats.length;
    }
    function control(m, conducta){
      var k=ses?clave(ses.id,m.id):'', datos=conducta?S.comp:S.asist;
      var opciones=conducta?[{codigo:'bien',etiqueta:'Bien',abreviatura:'Bien'},{codigo:'mal',etiqueta:'Mal',abreviatura:'Mal'}]:S.estados.filter(function(e){return e.activo || (datos[k]&&datos[k].estado===e.codigo);});
      var grupo=el('div',{clase:'rapido-opciones',role:'group','aria-label':(conducta?'Conducta de ':'Asistencia de ')+nombreEst(m.estudiante)});
      var estadoGuardado=el('span',{clase:'asis-guardado',role:'status'}); var ocupado=false, bloqueado=!ses||ses.bloqueada||ses.fecha>hoy()||sesionFueraHorario(ses)||(conducta&&!!S.compError);
      var botones=opciones.concat([{codigo:'',etiqueta:'Sin evaluar',abreviatura:'—'}]).map(function(e){
        var btn=el('button',{type:'button',clase:'rapido-marca est-'+(e.codigo||'vacio'),texto:e.abreviatura||e.etiqueta,title:e.etiqueta,'aria-label':e.etiqueta+' · '+nombreEst(m.estudiante)});
        btn.addEventListener('click',async function(){
          if(bloqueado||ocupado)return;
          ocupado=true;guardadosRapidos++;pintar();estadoGuardado.textContent='Guardando…';
          try{var resultado=await (conducta?guardarComp:guardarMarca)(ses,m,e.codigo||null,function(){});estadoGuardado.textContent=resultado.ok?'Guardado ✓':'No guardado';}
          finally{ocupado=false;guardadosRapidos--;pintar();actualizarProgreso();}
        });
        grupo.appendChild(btn);return {btn:btn,codigo:e.codigo};
      });
      function pintar(){var actual=(datos[k]&&datos[k].estado)||'';botones.forEach(function(x){x.btn.disabled=bloqueado||ocupado;x.btn.setAttribute('aria-pressed',String(x.codigo===actual));});}
      pintar();return el('div',{clase:'asis-control'},[grupo,estadoGuardado]);
    }
    var filas=S.mats.map(function(m,i){
      if(q && (m.estudiante.codigo+' '+nombreEst(m.estudiante)).toLowerCase().indexOf(q)===-1)return null;
      var esComp=S.pestana==='comportamiento';
      return el('tr',null,[el('td',{clase:'rapido-num',texto:String(i+1)}),el('th',{scope:'row',texto:nombreEst(m.estudiante)}),esComp?el('td',{clase:'asis-celda-conducta','data-etiqueta':'Conducta'},[S.compError?el('span',{texto:'No disponible'}):control(m,true)]):el('td',{clase:'asis-celda-asistencia','data-etiqueta':'Asistencia'},[control(m,false)])]);
    }).filter(Boolean);
    zonaTabla.appendChild(el('div',{clase:'rapido-cabecera'},[S.diaAbierto?el('button',{type:'button',clase:'boton boton-secundario asis-volver',texto:'← Calendario',onclick:function(){S.diaAbierto=false;S.errorDia='';dibujar();}}):null,el('strong',{texto:fechaTexto(fecha)+(ses?' · Bloque '+ses.bloque+(ses.bloqueada?' · Bloqueada':''):' · Sin sesión')}),progreso]));
    zonaTabla.appendChild(el('div',{clase:'rapido-scroll'},[el('table',{clase:'rapido-tabla'},[el('thead',null,[el('tr',null,['N.º','Estudiante',(S.pestana==='comportamiento'?'Conducta · ':'Asistencia · ')+fechaTexto(fecha)].map(function(t){return el('th',{scope:'col',texto:t});}))]),el('tbody',null,filas)])]));
    if(S.compError&&S.pestana==='comportamiento')zonaTabla.appendChild(el('p',{clase:'mensaje error',texto:S.compError}));
    actualizarProgreso();
  }
  function dibujarTabla() {
    if (!S.vistaResumen) { dibujarRapido(); return; }
    dibujarTrimestre();
    return;
    zonaTabla.textContent = '';
    filasEst = {};
    resumenes = {};
    filasComp = {}; resumenesComp = {};
    var ses = activas();
    var cols = estadosColumnas();

    var cab = [el('th', { scope: 'col', clase: 'col-nombre', texto: 'Estudiante' })];
    ses.forEach(function (s) { cab.push(cabeceraSesion(s)); });
    cols.forEach(function (e) { cab.push(el('th', { scope: 'col', clase: 'col-conteo', title: e.etiqueta, texto: e.abreviatura })); });
    cab.push(el('th', { scope: 'col', clase: 'col-conteo', title: 'Sesiones sin marcar', texto: 'Sin' }));
    if (!S.compError) {
      cab.push(el('th', { scope: 'col', clase: 'col-conteo col-comp', title: 'Sesiones con comportamiento Bien', texto: 'Bien' }));
      cab.push(el('th', { scope: 'col', clase: 'col-conteo col-comp', title: 'Sesiones con comportamiento Mal', texto: 'Mal' }));
      cab.push(el('th', { scope: 'col', clase: 'col-conteo col-comp', title: 'Sesiones sin evaluar el comportamiento', texto: 'Sin ev.' }));
    }

    var q = S.buscar.trim().toLowerCase();
    var mats = S.mats.filter(function (m) {
      return !q || (m.estudiante.codigo + ' ' + nombreEst(m.estudiante)).toLowerCase().indexOf(q) !== -1;
    });

    var cuerpo = mats.map(function (m, i) {
      var celdas = [el('th', { scope: 'row', clase: 'col-nombre' }, [nombreEst(m.estudiante), m.estado && m.estado !== 'activo' ? el('small', { texto: ' (' + m.estado + ')' }) : null])];
      ses.forEach(function (s, j) {
        var partes = [celdaAsistencia(s, m)];
        if (!S.compError) { partes.push(celdaComp(s, m, i, j)); }
        celdas.push(el('td', { clase: 'celda-doble' }, partes));
      });
      var f = { celdas: {}, sin: null };
      cols.forEach(function (e) { var td = el('td', { clase: 'col-conteo' }); f.celdas[e.codigo] = td; celdas.push(td); });
      f.sin = el('td', { clase: 'col-conteo' });
      celdas.push(f.sin);
      if (!S.compError) {
        var fc = { bien: el('td', { clase: 'col-conteo col-comp' }), mal: el('td', { clase: 'col-conteo col-comp' }), sin: el('td', { clase: 'col-conteo col-comp' }) };
        celdas.push(fc.bien, fc.mal, fc.sin);
        filasComp[m.id] = fc;
      }
      filasEst[m.id] = f;
      return el('tr', null, celdas);
    });

    zonaTabla.appendChild(el('div', { clase: 'libreta-scroll' }, [el('table', { clase: 'tabla-libreta' }, [
      el('thead', null, [el('tr', null, cab)]),
      el('tbody', null, cuerpo)
    ])]));
    S.mats.forEach(function (m) { actualizarFila(m.id); actualizarFilaComp(m.id); });
    ses.forEach(function (s) { actualizarResumen(s.id); actualizarResumenComp(s.id); });
    if (S.compError) { zonaTabla.appendChild(el('p', { clase: 'mensaje error', role: 'alert', texto: S.compError })); }
    if (S.mats.length === 0) {
      zonaTabla.appendChild(el('p', { clase: 'vacio-texto', texto: 'Este grupo todavía no tiene estudiantes matriculados en el año.' }));
    }
    if (ses.length === 0) {
      zonaTabla.appendChild(el('p', { clase: 'vacio-texto', texto: 'Aún no hay sesiones en este trimestre. Agregue la primera con el formulario de arriba.' }));
    }
  }

  // Una columna por fecha del horario; las fechas sin sesión quedan pendientes, nunca ausentes.
  function fechasTrimestre() {
    var tr = S.trimestres.find(function (x) { return x.id === S.trimestreId; });
    var sesiones = S.sesiones.filter(function (x) { return !x.eliminada_en; });
    var fechas = new Map();
    sesiones.forEach(function (s) {
      if (tr && tr.fecha_inicio && s.fecha < tr.fecha_inicio) return;
      if (tr && tr.fecha_fin && s.fecha > tr.fecha_fin) return;
      if (!fechas.has(s.fecha)) fechas.set(s.fecha, []);
      fechas.get(s.fecha).push(s);
    });
    if (tr && tr.fecha_inicio && tr.fecha_fin && S.horarioDias.length) {
      var dias = new Set(S.horarioDias.map(function (h) { return Number(h.dia); }));
      var fecha = tr.fecha_inicio, limite = 0;
      while (fecha <= tr.fecha_fin && limite++ < 370) {
        var p = fecha.split('-').map(Number);
        var dia = (new Date(p[0], p[1] - 1, p[2]).getDay() + 6) % 7 + 1;
        if (dias.has(dia) && !fechas.has(fecha)) fechas.set(fecha, []);
        fecha = sumarDias(fecha, 1);
      }
    }
    return Array.from(fechas, function (par) { return { fecha: par[0], sesiones: par[1] }; })
      .sort(function (a, b) { return a.fecha.localeCompare(b.fecha); });
  }
  function dibujarTrimestre() {
    zonaTabla.textContent = '';
    var comp = S.pestana === 'comportamiento';
    var tr0 = S.trimestres.find(function (x) { return x.id === S.trimestreId; });
    var fechas = fechasTrimestre();
    var fechasPasadas = fechas.filter(function (d) { return d.fecha <= hoy(); });
    var registradas = fechas.filter(function (d) { return d.sesiones.length > 0 && fechaEnHorario(d.fecha); }).length;
    var avisoTrimestre = el('p', { clase: 'bloque-ayuda', texto: comp
      ? 'Comportamiento del trimestre · ' + fechas.length + ' fechas de clase · ' + registradas + ' con sesión. Una casilla sin evaluar no cuenta como mal comportamiento.'
      : 'Trimestre completo · ' + fechas.length + ' fechas de clase · ' + registradas + ' con sesión · ' +
      fechasPasadas.filter(function (d) { return !d.sesiones.length; }).length +
      ' fechas anteriores sin registrar. Una casilla pendiente no es una ausencia.' });
    if (comp && S.compError) zonaTabla.appendChild(el('p', { clase: 'mensaje error', role: 'alert', texto: S.compError }));
    zonaTabla.appendChild(avisoTrimestre);
    var erroneas = S.sesiones.filter(function (x) {
      return sesionFueraHorario(x) && (!tr0 || ((!tr0.fecha_inicio || x.fecha >= tr0.fecha_inicio) && (!tr0.fecha_fin || x.fecha <= tr0.fecha_fin)));
    }).sort(function (a, b) { return a.fecha.localeCompare(b.fecha); });
    if (erroneas.length) {
      zonaTabla.appendChild(el('div', { clase: 'mensaje error asis-sin-clase', role: 'alert' }, [
        el('strong', { texto: '⚠ ' + erroneas.length + ' sesión(es) en días sin clase según el horario. No cuentan en los totales; elimínelas si fueron un error.' }),
        el('ul', null, erroneas.map(function (x) {
          return el('li', null, [el('span', { texto: diaSemana(x.fecha) + ' ' + fechaTexto(x.fecha) + ' · bloque ' + x.bloque + ' ' 
            }), el('button', { type: 'button', clase: 'boton boton-secundario boton-chico', texto: 'Eliminar',
            onclick: function () { return aPapelera(x, true); } })]);
        }))
      ]));
    }
    if (!S.horarioDias.length) zonaTabla.appendChild(el('p', { clase: 'mensaje info', texto:
      S.horarioAviso || 'No hay horario configurado. Se muestran solamente las sesiones registradas.' }));
    var encabezado = [el('th', { scope: 'col', clase: 'asis-trimestre-nombre', texto: 'Estudiante' })];
    fechas.forEach(function (d) {
      var fuera = d.sesiones.length > 0 && !fechaEnHorario(d.fecha);
      encabezado.push(el('th', { scope: 'col', clase: 'asis-trimestre-fecha' + (fuera ? ' asis-trimestre-error' : ''),
        title: fuera ? 'Sin clase en el horario: revise o elimine esta sesión' : fechaTexto(d.fecha) }, [
        el('span', { texto: (fuera ? '⚠ ' : '') + diaSemana(d.fecha) + ' ' + fechaTexto(d.fecha).slice(0, 5) }),
        el('small', { texto: fuera ? 'Sin clase' : d.sesiones.length ? d.sesiones.length + ' sesión(es)' : 'Sin registrar' })
      ]));
    });
    var claves = comp ? ['bien', 'mal', 'sin'] : ['presente', 'ausente', 'tardanza', 'justificada', 'sin'];
    (comp ? ['Bien', 'Mal', 'Sin evaluar'] : ['P', 'A', 'T', 'J', 'Sin marcar']).forEach(function (t) {
      encabezado.push(el('th', { scope: 'col', texto: t }));
    });
    var q = S.buscar.trim().toLowerCase();
    var filas = S.mats.filter(function (m) {
      return !q || (m.estudiante.codigo + ' ' + nombreEst(m.estudiante)).toLowerCase().includes(q);
    }).map(function (m) {
      var conteo = {}; claves.forEach(function (k) { conteo[k] = 0; });
      var celdas = [el('th', { scope: 'row', clase: 'asis-trimestre-nombre', texto: nombreEst(m.estudiante) })];
      fechas.forEach(function (d) {
        var marcas = d.sesiones.map(function (ses) {
          var registro = (comp ? S.comp : S.asist)[clave(ses.id, m.id)];
          var estado = registro && registro.estado;
          if (!fechaEnHorario(d.fecha)) { /* día sin clase: no cuenta */ }
          else if (estado && Object.prototype.hasOwnProperty.call(conteo, estado)) conteo[estado]++;
          else conteo.sin++;
          var etiqueta = comp ? (estado === 'bien' ? 'Bien' : estado === 'mal' ? 'Mal' : '—') : (estado ? (estadoPorCodigo(estado) || {}).abreviatura || estado : '—');
          return (d.sesiones.length > 1 ? 'B' + ses.bloque + ': ' : '') + etiqueta;
        });
        celdas.push(el('td', { clase: d.sesiones.length ? (fechaEnHorario(d.fecha) ? 'asis-trimestre-registrada' : 'asis-trimestre-registrada asis-trimestre-error') : 'asis-trimestre-pendiente',
          title: fechaTexto(d.fecha) + (d.sesiones.length ? '' : ' · Sin sesión registrada'),
          texto: marcas.length ? marcas.join(' · ') : '—' }));
      });
      claves.forEach(function (k) {
        celdas.push(el('td', { texto: String(conteo[k]) }));
      });
      return el('tr', null, celdas);
    });
    zonaTabla.appendChild(el('div', { clase: 'asis-trimestre-scroll', tabindex: '0', role: 'region',
      'aria-label': (comp ? 'Comportamiento' : 'Asistencia') + ' de todo el trimestre; deslice horizontalmente para ver más fechas' }, [
      el('table', { clase: 'asis-trimestre-tabla' }, [el('thead', null, [el('tr', null, encabezado)]),
        el('tbody', null, filas)])
    ]));
    if (!fechas.length) zonaTabla.appendChild(el('p', { clase: 'vacio-texto', texto:
      'No hay fechas de clase en el horario ni sesiones registradas para este trimestre.' }));
  }

  function dibujarPapelera() {
    var lista = S.sesiones.filter(function (s) { return s.eliminada_en; });
    var sec = el('section', { clase: 'bloque' }, [el('h3', { texto: 'Papelera (' + lista.length + ')' })]);
    if (lista.length === 0) { sec.appendChild(el('p', { clase: 'vacio-texto', texto: 'La papelera está vacía.' })); return sec; }
    sec.appendChild(el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos' }, [
      el('thead', null, [el('tr', null, ['Fecha', 'Bloque', 'Descripción', ''].map(function (t) { return el('th', { scope: 'col', texto: t }); }))]),
      el('tbody', null, lista.map(function (s) {
        return el('tr', null, [el('td', { texto: fechaTexto(s.fecha) }), el('td', { texto: String(s.bloque) }), el('td', { texto: s.descripcion || '(sin descripción)' }),
          el('td', null, [el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Restaurar', onclick: function () { return aPapelera(s, false); } })])]);
      }))
    ])]));
    return sec;
  }

  async function dibujarHistorial(contenedor) {
    contenedor.textContent = '';
    contenedor.appendChild(el('p', { clase: 'texto-estado', texto: 'Cargando historial…' }));
    try {
      var h = await consultar(db.from('portal2027_historial_asistencia')
        .select('matricula_id,sesion_id,estado_anterior,estado_nuevo,version,creado_en,sesion:portal2027_sesiones_asistencia!inner(asignacion_id,trimestre_id,fecha,bloque)')
        .eq('sesion.asignacion_id', S.asig.id).eq('sesion.trimestre_id', S.trimestreId)
        .order('creado_en', { ascending: false }).limit(100));
      contenedor.textContent = '';
      if (h.length === 0) { contenedor.appendChild(el('p', { clase: 'vacio-texto', texto: 'Todavía no hay cambios de asistencia en este trimestre.' })); return; }
      var porMat = {};
      S.mats.forEach(function (m) { porMat[m.id] = m; });
      function etiqueta(c) { var e = c ? estadoPorCodigo(c) : null; return c ? (e ? e.etiqueta : c) : '(sin marcar)'; }
      contenedor.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Últimos ' + h.length + ' cambios (máximo 100).' }));
      contenedor.appendChild(el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos' }, [
        el('thead', null, [el('tr', null, ['Cuándo', 'Estudiante', 'Sesión', 'Antes', 'Ahora', 'Versión'].map(function (t) { return el('th', { scope: 'col', texto: t }); }))]),
        el('tbody', null, h.map(function (x) {
          var m = porMat[x.matricula_id];
          return el('tr', null, [
            el('td', { texto: new Date(x.creado_en).toLocaleString('es-PA') }),
            el('td', { texto: m ? nombreEst(m.estudiante) : '' }),
            el('td', { texto: fechaTexto(x.sesion.fecha) + ' · bloque ' + x.sesion.bloque }),
            el('td', { texto: etiqueta(x.estado_anterior) }), el('td', { texto: etiqueta(x.estado_nuevo) }), el('td', { texto: String(x.version) })
          ]);
        }))
      ])]));
    } catch (e) {
      contenedor.textContent = '';
      contenedor.appendChild(el('p', { clase: 'mensaje error', texto: 'No se pudo cargar el historial. ' + textoError(e) }));
    }
  }

  function dibujar() {
    var previo = contenido.querySelector('.asistencia-cuerpo');
    if (previo) { previo.remove(); }

    var selTrim = el('select', { 'aria-label': 'Trimestre' }, S.trimestres.map(function (t) {
      return el('option', { value: t.id, texto: 'Trimestre ' + t.numero, selected: t.id === S.trimestreId });
    }));
    selTrim.addEventListener('change', function () { S.trimestreId = selTrim.value; S.claseSel = null; S.calendarioSemana = null; S.fechaRapida=null; S.sesionRapidaId=null; recargar(); });
    var trimestreActual = S.trimestres.find(function (t) { return t.id === S.trimestreId; });
    var textoPeriodo = trimestreActual && trimestreActual.fecha_inicio && trimestreActual.fecha_fin
      ? 'Trimestre ' + trimestreActual.numero + ' · Comienza: ' + fechaTexto(trimestreActual.fecha_inicio) + ' · Termina: ' + fechaTexto(trimestreActual.fecha_fin)
      : 'Este trimestre todavía no tiene fechas de inicio y finalización configuradas.';
    var avisoPeriodo = el('div', { clase: 'asistencia-periodo-trimestre', role: 'status' }, [
      el('strong', { texto: '📅 Fechas del trimestre' }),
      el('span', { texto: textoPeriodo })
    ]);


    var buscar = el('input', { type: 'search', placeholder: 'Buscar estudiante', value: S.buscar, 'aria-label': 'Buscar estudiante' });
    buscar.addEventListener('input', function () { S.buscar = buscar.value; dibujarTabla(); });

    // Clase de la planificación (filtra las sesiones por sus fechas)
    var cSel = claseSeleccionada();
    var hoyTxt = hoy();
    var selClase = el('select', { 'aria-label': 'Apreciación o período' }, [el('option', { value: 'todo', texto: 'Todo el trimestre', selected: !cSel })].concat(S.plan.map(function (c) {
      var act = hoyTxt >= c.fecha_inicio && hoyTxt <= c.fecha_fin;
      return el('option', { value: c.id, selected: !!cSel && cSel.id === c.id,
        texto: (act ? '✓ ' : '') + c.etiqueta + ' (' + fechaTexto(c.fecha_inicio).slice(0, 5) + ' al ' + fechaTexto(c.fecha_fin).slice(0, 5) + ')' });
    })));
    selClase.addEventListener('change', function () { S.claseSel = selClase.value; S.calendarioSemana = null; S.fechaRapida=null; S.sesionRapidaId=null; if (S.claseSel !== 'todo') S.vistaResumen = false; dibujar(); });
    var banner = null;
    if (cSel) {
      var esActiva = hoyTxt >= cSel.fecha_inicio && hoyTxt <= cSel.fecha_fin;
      var totalSes = S.sesiones.filter(function (s) { return !s.eliminada_en; }).length;
      banner = el('p', { clase: 'mensaje ok' }, [
        (esActiva ? '✓ ' : '') + cSel.etiqueta + ' · ' + cSel.tema + ' · del ' + fechaTexto(cSel.fecha_inicio) + ' al ' + fechaTexto(cSel.fecha_fin) +
          '. Se muestran ' + activas().length + ' de ' + totalSes + ' sesiones y los conteos son solo de este período. ',
        cSel.sinApreciacion ? null : el('a', { href: P.raiz + 'pages/portal2027-libreta.html?asignacion=' + encodeURIComponent(S.asig.id) + '&trimestre=' + encodeURIComponent(S.trimestreId) + '&semana=' + cSel.numero, texto: 'Apreciación del bloque' }),
        ' · ',
        el('a', { href: P.raiz + 'pages/portal2027-planificacion.html?asignacion=' + encodeURIComponent(S.asig.id) + '&trimestre=' + encodeURIComponent(S.trimestreId), texto: 'Planificación' })
      ]);
    } else if (S.plan.length) {
      banner = el('p', { clase: 'mensaje info', texto: 'Se muestran todas las sesiones del trimestre. Elija una apreciación o período para filtrar las sesiones.' });
    }

    // Nueva sesión
    var fechaIni = hoyTxt;
    if (cSel && !(hoyTxt >= cSel.fecha_inicio && hoyTxt <= cSel.fecha_fin)) { fechaIni = cSel.fecha_inicio; }
    if(cSel && S.calendarioSemana){var wActual=cSel.semanas.find(function(w){return sumarDias(S.calendarioSemana,4)>=w.fecha_inicio && S.calendarioSemana<=w.fecha_fin;}); if(wActual) fechaIni=wActual.fecha_inicio;}
    if(S.fechaRapida) fechaIni=S.fechaRapida;
    else if(!sesionRapida()) S.fechaRapida=fechaIni;
    var inFecha = el('input', { type: 'date', value: fechaIni, min: cSel && cSel.fecha_inicio, max: cSel && cSel.fecha_fin, required: true });
    var selSemana = el('select', {'aria-label':'Semana'}, (cSel ? cSel.semanas : []).map(function(w){return el('option',{value:w.id,texto:'Semana '+w.numero+' · '+w.tema,selected:fechaIni>=w.fecha_inicio && fechaIni<=w.fecha_fin});}));
    selSemana.addEventListener('change',function(){var w=cSel.semanas.find(function(x){return x.id===selSemana.value;}); if(w){S.calendarioSemana=lunesDe(w.fecha_inicio); S.fechaRapida=w.fecha_inicio; S.sesionRapidaId=null; dibujar();}});
    var inBloque = el('input', { type: 'number', min: '1', max: '12', value: '1', 'aria-label': 'Bloque' });
    var inDesc = el('input', { type: 'text', maxlength: '120', placeholder: 'Descripción (opcional)', value: cSel ? (cSel.semanas.find(function(w){return fechaIni>=w.fecha_inicio && fechaIni<=w.fecha_fin;}) || cSel).tema.slice(0,120) : '' });
    var formNueva = el('form', { clase: 'formulario-fila asis-form-nueva', novalidate: true }, [
      el('label', null, ['Fecha', inFecha]), el('label', null, ['Bloque', inBloque]), el('label', null, ['Descripción', inDesc]),
      el('button', { clase: 'boton', type: 'submit', texto: 'Agregar sesión' })
    ]);
    formNueva.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var bloque = Number(inBloque.value);
      if (!inFecha.value) { aviso('Elija la fecha de la sesión.', 'error'); return; }
      if (cSel && (inFecha.value < cSel.fecha_inicio || inFecha.value > cSel.fecha_fin)) {
        aviso('La fecha debe estar dentro de ' + cSel.etiqueta + ' (' + fechaTexto(cSel.fecha_inicio) + ' al ' + fechaTexto(cSel.fecha_fin) + '). Para otras fechas elija «Todo el trimestre».', 'error'); return;
      }
      if (!(bloque >= 1 && bloque <= 12) || Math.floor(bloque) !== bloque) { aviso('El bloque debe ser un número de 1 a 12.', 'error'); return; }
      if (!fechaEnHorario(inFecha.value)) { aviso(textoSinClase(inFecha.value), 'error'); return; }
      crearSesionConPresentes({ p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_fecha: inFecha.value, p_bloque: bloque, p_descripcion: inDesc.value });
    });

    // Marcar pendientes
    var abiertas = activas();
    var elegida = sesionRapida();
    S.sesionRapidaId = elegida ? elegida.id : null;
    var selSes = el('select', { 'aria-label': 'Sesión' }, [el('option',{value:'',texto:'Sin sesión',selected:!elegida})].concat(abiertas.map(function (s) {
      return el('option', { value: s.id, texto: (sesionFueraHorario(s) ? '⚠ ' : '') + fechaTexto(s.fecha) + ' · bloque ' + s.bloque + (sesionFueraHorario(s) ? ' · sin clase en horario' : ''), selected: s.id === S.sesionRapidaId });
    })));
    var selEst = el('select', { 'aria-label': 'Estado' }, S.estados.filter(function (e) { return e.activo; }).map(function (e) {
      return el('option', { value: e.codigo, texto: e.etiqueta });
    }));
    var btnMarcar = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Aplicar a los pendientes', disabled: abiertas.length === 0 || S.estados.length === 0,
      onclick: function () { return marcarPendientes(selSes.value, selEst.value); } });

    var btnBien = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Bien a los pendientes', disabled: abiertas.length === 0,
      title: 'Pone «Bien» en el comportamiento de quienes aún no tienen Bien ni Mal en la sesión elegida',
      onclick: async function () {
        var s = sesionPorId(selSes.value);
        if (!s) { aviso('Elija la sesión.', 'error'); return; }
        await confirmarAccionSesion('conducta|' + s.id, 'Marcar comportamiento pendiente',
          'Se pondrá «Bien» a quienes no tienen comportamiento en la sesión del ' + fechaTexto(s.fecha) + '. Los que ya tienen Bien o Mal no cambian. ¿Continuar?', 'Marcar Bien',
          'portal2027_marcar_bien_pendientes', { p_sesion: s.id }, function (n) {
            return n + (n === 1 ? ' estudiante quedó en «Bien».' : ' estudiantes quedaron en «Bien».');
          });
      } });

    function actualizarAcciones(){var x=sesionPorId(selSes.value);btnMarcar.disabled=btnBien.disabled=!x||x.bloqueada||x.fecha>hoy();if(S.compError)btnBien.disabled=true;}
    selSes.addEventListener('change',function(){S.sesionRapidaId=selSes.value;var eleg=sesionPorId(selSes.value);if(eleg){S.fechaRapida=eleg.fecha;inFecha.value=eleg.fecha;}actualizarAcciones();dibujarTabla();});
    actualizarAcciones();
    var btnVista=el('button',{type:'button',clase:'boton boton-secundario boton-chico',texto:S.vistaResumen?'Ver asistencia del día':'Ver trimestre completo',onclick:function(){S.vistaResumen=!S.vistaResumen;S.diaAbierto=false;dibujar();}});
    var btnHist = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Historial' });
    var btnPap = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Papelera' });
    var btnRec = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Recargar', onclick: function () { recargar('Asistencia recargada.'); } });

    zonaTabla = el('div');
    inFecha.addEventListener('change',function(){S.fechaRapida=inFecha.value;S.sesionRapidaId=null;S.vistaResumen=false;var x=sesionRapida();selSes.value=x?x.id:'';actualizarAcciones();dibujarTabla();});
    var zonaExtra = el('div');
    btnHist.addEventListener('click', function () { zonaExtra.textContent = ''; var c = el('div'); zonaExtra.appendChild(el('section', { clase: 'bloque' }, [el('h3', { texto: 'Historial de asistencia' }), c])); dibujarHistorial(c); });
    btnPap.addEventListener('click', function () { zonaExtra.textContent = ''; zonaExtra.appendChild(dibujarPapelera()); });

    var leyenda = el('p', { clase: 'leyenda-asis' }, S.estados.filter(function (e) { return e.activo; }).map(function (e) {
      return el('span', null, [el('strong', { texto: e.abreviatura }), ' = ' + e.etiqueta]);
    }));


    var btnEnviar = el('button', {type:'button', clase:'boton', texto:'Actualizar nota de conducta en la apreciación', disabled: !cSel || !!cSel.sinApreciacion || !!S.compError,
      onclick: async function(){
        if(guardadosRapidos){aviso('Hay cambios guardándose. Intente nuevamente al terminar.','info');return;}
        btnEnviar.disabled=true;
        try {
          var evaluaciones=await consultar(db.from('portal2027_evaluaciones').select('id').eq('asignacion_id',S.asig.id).eq('trimestre_id',S.trimestreId).eq('categoria','apreciacion').eq('semana_inicio',cSel.fecha_inicio).eq('semana_fin',cSel.fecha_fin).is('eliminada_en',null));
          if(evaluaciones.length!==1) throw new Error('No se encontró una apreciación única con las fechas de este período. Revise la libreta.');
          var r=await db.rpc('portal2027_aplicar_conducta_semana',{p_evaluacion:evaluaciones[0].id});
          if(r.error) throw r.error;
          aviso('Nota de conducta actualizada en la apreciación.','ok');
        } catch(e){aviso('No se actualizó la nota: '+(e.message || textoError(e)),'error');}
        finally{btnEnviar.disabled=false;}
      }});
    var sesionesPeriodo=activas().length;
    var resumenConducta=el('p',{clase:'bloque-ayuda',texto:'Sesiones registradas en este período: '+sesionesPeriodo+'. Agregue una sesión por cada clase impartida. Los registros se guardan por fecha y bloque; pulse Actualizar nota al terminar.'});

    var masivas=el('details',{clase:'asis-masivas'},[el('summary',{texto:'Acciones masivas y nota de conducta'}),el('div',{clase:'formulario-fila asis-masivas-fila'},[el('label',null,['Estado',selEst]),btnMarcar,btnBien,btnEnviar]),resumenConducta]);
    var datosCabecera=contenido.querySelector('.panel-datos');if(datosCabecera)datosCabecera.textContent='Año lectivo '+S.asig.salon.anio.anio+(trimestreActual?' · Trimestre '+trimestreActual.numero:'');
    // Abre un día: si ya hay sesión la muestra; si no, la crea sin marcar estudiantes. Los errores se ven junto a la lista.
    var abrirDiaFn = async function (fecha) {
      if (S.abriendoDia) return;
      S.errorDia = ''; S.fechaRapida = fecha; S.sesionRapidaId = null; S.vistaResumen = false; S.diaAbierto = true;
      var existe = S.sesiones.find(function (s) { return !s.eliminada_en && s.fecha === fecha; });
      if (existe) { S.sesionRapidaId = existe.id; dibujar(); contenido.scrollIntoView({ block: 'start' }); return; }
      if (!fechaEnHorario(fecha)) { S.errorDia = textoSinClase(fecha); dibujar(); aviso(S.errorDia, 'error'); return; }
      if (fecha > hoy()) { dibujar(); aviso('Fecha futura: puede preparar la sesión con Agregar sesión, pero no registrar asistencia todavía.', 'info'); return; }
      S.abriendoDia = true;
      try {
        var w = cSel && cSel.semanas.find(function (x) { return fecha >= x.fecha_inicio && fecha <= x.fecha_fin; });
        var r = await db.rpc('portal2027_crear_sesion', { p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_fecha: fecha, p_bloque: 1, p_descripcion: w ? w.tema.slice(0, 120) : '' });
        if (r.error) throw r.error;
        S.sesionRapidaId = r.data; S.vistaResumen = false; await cargarAsistencia(); dibujar(); contenido.scrollIntoView({ block: 'start' });
      } catch (e) { S.errorDia = 'No se pudo abrir el día. ' + textoError(e); dibujar(); aviso(S.errorDia, 'error'); }
      finally { S.abriendoDia = false; }
    };
    S.abrirDia = abrirDiaFn;

    var cuerpo = el('div', { clase: 'asistencia-cuerpo secciones' + (S.diaAbierto ? ' asis-modo-dia' : '') }, [
      el('section', { clase: 'bloque asis-config' }, [
        el('div', { clase: 'formulario-fila asis-filtros' }, [el('label', null, ['Trimestre', selTrim]), el('label', null, ['Apreciación o período', selClase]), cSel ? el('label', null, ['Semana', selSemana]) : null, el('label', null, ['Estudiante', buscar])]),
        el('div',{clase:'asis-herramientas'},[
          btnRec,
          el('details',{clase:'asis-desplegable'},[el('summary',{texto:'Calendario'}),crearCalendarioAsistencia(inFecha, cSel, abrirDiaFn)]),
          el('details',{clase:'asis-desplegable'},[el('summary',{texto:'Agregar sesión'}),formNueva]),
          el('details',{clase:'asis-desplegable'},[el('summary',{texto:'Más opciones'}),el('div',{clase:'asis-opciones'},[btnHist,btnPap])])
        ]),
        cSel ? el('details',{clase:'asis-ayuda'},[el('summary',{texto:'Detalles del período'}),banner]) : null
      ]),
      el('section', { clase: 'bloque asis-lista' }, [
        el('div', { clase: 'asis-pestanas', role: 'tablist', 'aria-label': 'Tipo de registro' }, [
          ['asistencia', 'Asistencia'], ['comportamiento', 'Comportamiento']].map(function (t) {
          var activa = S.pestana === t[0];
          return el('button', { type: 'button', role: 'tab', 'aria-selected': String(activa),
            clase: 'asis-pestana' + (activa ? ' asis-pestana-activa' : ''), texto: t[1],
            onclick: function () { if (S.pestana !== t[0]) { S.pestana = t[0]; dibujar(); } } });
        })),
        el('div', { clase: 'formulario-fila asis-sesion' }, [el('label', null, ['Sesión', selSes]), btnVista]),
        masivas,
        S.vistaResumen && S.pestana === 'asistencia' ? leyenda : null,
        zonaTabla
      ]),
      zonaExtra
    ]);
    contenido.appendChild(cuerpo);
    dibujarTabla();
  }

  /* ---------- inicio ---------- */
  function errorPantalla(texto) {
    contenido.textContent = '';
    contenido.appendChild(el('p', { clase: 'mensaje error', role: 'alert', texto: texto }));
    contenido.appendChild(el('a', { clase: 'boton boton-secundario', href: P.rutaInicio(), texto: 'Volver al inicio' }));
  }

  async function iniciar() {
    if (!db) { errorPantalla(P.errorCarga); return; }
    var info;
    try { info = await P.cargarSesion(); } catch (e) { errorPantalla(P.traducirError(e)); return; }
    var rolPanel = info && (info.roles.indexOf('profesor') !== -1 ? 'profesor' : (info.roles.indexOf('administrador') !== -1 ? 'administrador' : null));
    if (!info || !rolPanel) { window.location.replace(P.rutaInicio()); return; }
    db.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') { window.location.replace(P.rutaInicio()); } });
    S.info = info;
    S.vistaResumen = true;
    S.pestana = 'asistencia';

    var params = new URLSearchParams(window.location.search);
    var asigId = params.get('asignacion');
    S.claseSel = params.get('clase');
    S.inicioPedido = params.get('inicio');
    contenido.textContent = '';
    barra = el('p', { clase: 'mensaje estado-panel', role: 'status', 'aria-live': 'polite', hidden: true });

    try {
      S.asig = asigId ? await cargarAsignacion(asigId) : null;
      if (!S.asig) { errorPantalla('No se encontró esta asistencia o no tiene acceso a ella.'); return; }
      S.trimestres = await consultar(db.from('portal2027_trimestres').select('id,numero,fecha_inicio,fecha_fin').eq('anio_id', S.asig.salon.anio_id).order('numero'));
      var pedido = params.get('trimestre');
      S.trimestreId = (pedido && S.trimestres.some(function (t) { return t.id === pedido; })) ? pedido : (S.trimestres[0] ? S.trimestres[0].id : null);
      if (!S.trimestreId) { errorPantalla('Este año no tiene trimestres.'); return; }

      contenido.appendChild(el('header', { clase: 'panel-cabecera' }, [
        el('div', null, [
          el('p', { clase: 'panel-centro', texto: 'C.E.B.G. El Jiral · Asistencia y apreciación' }),
          el('h1', { texto: S.asig.materia.nombre + ' · ' + S.asig.salon.nombre }),
          el('p', { clase: 'panel-datos', texto: 'Año lectivo ' + S.asig.salon.anio.anio })
        ]),
        el('div', { clase: 'cabecera-acciones' }, [
          el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-libreta.html?asignacion=' + encodeURIComponent(S.asig.id), texto: 'Ir a la libreta' }),
          el('a', { clase: 'boton boton-secundario', href: P.rutaPanel(rolPanel), texto: 'Volver al panel' }),
          el('details',{clase:'asis-menu'},[el('summary',{texto:'⋯ Más'}),el('div',{clase:'asis-menu-contenido'},[el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-planificacion.html?asignacion=' + encodeURIComponent(S.asig.id) + '&trimestre=' + encodeURIComponent(S.trimestreId), texto: 'Planificación' }),el('button', { clase: 'boton boton-secundario', type: 'button', texto: 'Cerrar sesión', onclick: P.cerrarSesion })])])
        ])
      ]));
      if (window.portal2027Vistas) { contenido.appendChild(window.portal2027Vistas.barra); }
      contenido.appendChild(barra);
      await cargarAsistencia();
      dibujar();
    } catch (e) {
      errorPantalla('No se pudo abrir la asistencia. ' + textoError(e));
    }
  }

  iniciar();
})();
