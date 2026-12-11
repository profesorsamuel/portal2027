/* portal2027-clases.js — clases y tareas (guía, etapa 5, parte B): pantalla del profesor y administración.
   Materiales, tareas con plazo, entregas y revisión por asignación y trimestre.
   Todo cambio pasa por funciones de la base (permisos, versión); aquí solo se muestra el resultado real. */
(function () {
  'use strict';

  var P = window.portal2027;
  var el = P.el;
  var db = P.db;
  var C = P.clases;
  var F = P.archivos;
  var M = P.evaluacion;
  var contenido = document.getElementById('contenido');

  var S = {
    plan: [], claseId: null, tipoMaterial: null, asig: null, trimestres: [], trimestreId: null,
    materiales: [], tareas: [], evals: [], mats: [], entregas: [], adjuntos: [], notas: {},   // notas: evalId|matId -> {valor}
    verPapelera: false, nuevaTarea: false, editando: null, abierta: null, revisando: null, calificando: null, notasTarea: {}, plantillasRubrica: null, adjuntosDisponibles: true,
    filtroSemana: null, filtroDe: undefined, panelTarea: null, plantillasTarea: null, borrador: null, promSemana: {}, autoToque: true   // etapa 4   // abierta = tareaId; revisando = matriculaId
  };
  var estado = null;
  var zona = null;

  /* ---------- utilidades ---------- */
  async function consultar(q) { var r = await q; if (r.error) { throw r.error; } return r.data; }
  var temporizadorAviso;
  function aviso(texto, tipo) {
    clearTimeout(temporizadorAviso);
    estado.textContent = texto;
    estado.className = 'mensaje estado-panel ' + (tipo || 'info');
    estado.hidden = !texto;
    if (tipo === "ok" && texto) { estado.textContent = "✓ " + texto; temporizadorAviso = setTimeout(function () { estado.hidden = true; }, 4000); }
  }
  function errorPantalla(texto) {
    contenido.textContent = '';
    contenido.appendChild(el('p', { clase: 'mensaje error', role: 'alert', texto: texto }));
    contenido.appendChild(el('a', { clase: 'boton boton-secundario', href: P.rutaInicio(), texto: 'Volver al inicio' }));
  }
  function nombreEst(m) {
    var e = m.estudiante || {};
    return ((e.apellidos || '') + ', ' + (e.nombres || '')).replace(/^, |, $/g, '');
  }
  function tareaPorId(id) { return S.tareas.filter(function (t) { return t.id === id; })[0]; }
  function entregaDe(tareaId, matId) {
    return S.entregas.filter(function (e) { return e.tarea_id === tareaId && e.matricula_id === matId; })[0];
  }
  function evalPorId(id) { return S.evals.filter(function (e) { return e.id === id; })[0]; }
  function etiquetaEval(e) {
    return (M && M.ETIQUETAS && M.ETIQUETAS[e.categoria] ? M.ETIQUETAS[e.categoria] : e.categoria) + (e.tema ? ' — ' + e.tema : '');
  }
  function boton(texto, fn, extra) {
    return el('button', { clase: 'boton boton-secundario boton-chico' + (extra ? ' ' + extra : ''), type: 'button', texto: texto, onclick: fn });
  }
  function menuUX(texto, hijos, extra) {
    return el('details', { clase: 'ux-menu ' + (extra || '') }, [
      el('summary', { texto: texto }), el('div', { clase: 'ux-menu-cuerpo' }, hijos)
    ]);
  }
  function visibilidadUX(publicado, fn) {
    return el('button', { clase: 'ux-visibilidad', type: 'button', role: 'switch', 'aria-checked': String(!!publicado), 'aria-label': 'Los estudiantes lo ven', texto: 'Los estudiantes lo ven: ' + (publicado ? 'Sí' : 'No'), onclick: fn });
  }
  function chip(texto, tipo) { return el('span', { clase: 'chip' + (tipo ? ' chip-' + tipo : ''), texto: texto }); }
  function campo(texto, control) { return el('label', null, [texto, control]); }

  // Ejecuta una acción de escritura y muestra el resultado real (nunca «guardado» si falló).
  // Separa «no se guardó» de «se guardó pero no se pudo recargar»: si la escritura ya ocurrió,
  // no se debe decir que falló, porque el usuario volvería a crear el mismo registro.
  async function accion(textoOcupado, textoOk, fn) {
    aviso(textoOcupado, 'info');
    try { await fn(); }
    catch (e) { aviso('No se guardó. ' + C.textoError(e), 'error'); return false; }
    try {
      await cargar();
      dibujar();
      aviso(textoOk, 'ok');
    } catch (e) {
      console.error('Recargar clases después de guardar', e);
      aviso('Se guardó, pero no se pudo actualizar la pantalla. Pulse «Recargar» antes de seguir.', 'info');
    }
    return true;
  }

  /* ---------- carga ---------- */
  async function cargar() {
    var a = S.asig.id, t = S.trimestreId;
    var r = await Promise.all([
      // La migración 0131 replica materiales por asignación; consultar solo el salón actual.
      consultar(db.from('portal2027_materiales').select('*').eq('asignacion_id', a).eq('trimestre_id', t).order('creado_en', { ascending: false })),
      consultar(db.from('portal2027_tareas').select('*').eq('asignacion_id', a).eq('trimestre_id', t).order('creado_en')),
      consultar(db.from('portal2027_evaluaciones').select('id,categoria,tema,orden,semana').eq('asignacion_id', a).eq('trimestre_id', t).is('eliminada_en', null).order('orden')),
      consultar(db.from('portal2027_matriculas').select('id,estudiante:portal2027_estudiantes(codigo,nombres,apellidos)').eq('salon_id', S.asig.salon.id))
    ]);
    // Compatibilidad: permite abrir la pantalla aunque aún no se haya ejecutado la migración 0069.
    var consultaPlan = function (campos) { return db.from('portal2027_plan_clases').select(campos).eq('asignacion_id', a).eq('trimestre_id', t).is('eliminada_en', null).order('numero'); };
    var respuestaPlan = await consultaPlan('id,numero,tema,fecha_inicio,fecha_fin,visible_estudiantes');
    S.visibilidadDisponible = true;
    if (respuestaPlan.error && /visible_estudiantes|schema cache|column .* does not exist/i.test(String(respuestaPlan.error.message || ''))) {
      S.visibilidadDisponible = false;
      respuestaPlan = await consultaPlan('id,numero,tema,fecha_inicio,fecha_fin');
    }
    if (respuestaPlan.error) throw respuestaPlan.error;
    S.plan = respuestaPlan.data || [];
    if (S.claseId && !S.plan.some(function(c) { return c.id === S.claseId; })) S.claseId = null;
    S.materiales = r[0]; S.tareas = r[1]; S.evals = r[2];
    S.mats = r[3].sort(function (x, y) { return nombreEst(x).localeCompare(nombreEst(y), 'es'); });
    S.entregas = []; S.adjuntos = []; S.notas = {}; S.notasFicha = {};
    for (var ft of S.tareas.filter(function(t){return /^FICHA2027:/.test(t.instrucciones || "");})) { S.notasFicha[ft.id] = await consultar(db.rpc("portal2027_notas_ficha_docente", {p_tarea:ft.id})); }
    var ids = S.tareas.map(function (x) { return x.id; });
    if (ids.length) {
      S.entregas = await consultar(db.from('portal2027_entregas').select('*').in('tarea_id', ids));
      try {
        S.adjuntos = await consultar(db.from('portal2027_tareas_adjuntos').select('*').in('tarea_id', ids).order('orden'));
        S.adjuntosDisponibles = true;
      } catch (e) {
        // Normalmente significa que falta ejecutar la migración 0050 en Supabase.
        console.error('Adjuntos de tareas no disponibles', e);
        S.adjuntos = []; S.adjuntosDisponibles = false;
      }
    }
    var evIds = S.tareas.filter(function (x) { return x.evaluacion_id; }).map(function (x) { return x.evaluacion_id; });
    if (evIds.length) {
      var ns = await consultar(db.from('portal2027_notas').select('evaluacion_id,matricula_id,valor').in('evaluacion_id', evIds));
      ns.forEach(function (n) { S.notas[n.evaluacion_id + '|' + n.matricula_id] = n; });
    }
  }

  function selectorMover(item, tipo) {
    var sel = el('select', { 'aria-label': 'Mover a clase' }, [el('option', { value: '', texto: 'Sin clase asignada', selected: !item.clase_id })].concat(S.plan.map(function(c) { return el('option', { value: c.id, texto: 'Clase ' + c.numero + ' · ' + c.tema, selected: item.clase_id === c.id }); })));
    sel.addEventListener('change', function() {
      accion('Moviendo…', 'Recurso ubicado en la clase.', async function() {
        var r = await db.rpc('portal2027_ubicar_recurso_clase', { p_id: item.id, p_tipo: tipo, p_clase: sel.value || null, p_version: tipo === 'tarea' ? item.version : null });
        if (r.error) throw r.error;
      });
    });
    return sel;
  }
  function planPorBloques() {
    return S.plan.length === 13 && S.plan.every(function(c,i){ return c.numero === i+1; });
  }
  function nombreBloque(n) {
    if (!planPorBloques()) return 'Clase ' + n;
    return n === 1 ? 'Introducción' : n === 12 ? 'Repaso general' : n === 13 ? 'Examen trimestral' : 'Clase ' + Math.floor(n/2);
  }
  function abrirSemana(id) {
    S.claseId=id; S.vistaClase=true; S.tipoMaterial=null; S.editando=null; S.nuevaTarea=false; S.abierta=null; S.revisando=null; dibujar(); window.scrollTo(0,0);
  }
  function tarjetasBloques() {
    var grupos=[[1],[2,3],[4,5],[6,7],[8,9],[10,11],[12],[13]];
    return el('div',{clase:'clases-cuadricula'},grupos.map(function(nums){
      var cs=S.plan.filter(function(c){return nums.indexOf(c.numero)>=0;});
      var n=nums[0], ids=cs.map(function(c){return c.id;});
      var nt=S.tareas.filter(function(t){return ids.indexOf(t.clase_id)>=0 && !t.eliminada_en;}).length;
      var nm=S.materiales.filter(function(m){return ids.indexOf(m.clase_id)>=0 && !m.eliminado_en;}).length;
      var etiqueta=n===1?'Apreciación 1':n===12?'Repaso · aplicación E5':n===13?'Examen trimestral':'Apreciación '+(n/2+1)+' · Ejercicio '+(n/2);
      return el('div',{clase:'clase-control-visibilidad'},[
        el('button',{type:'button',clase:'clase-selector',onclick:function(){abrirSemana(cs[0].id);}},[
          el('span',{clase:'clase-num',texto:nombreBloque(n)}),el('strong',{texto:'Semana'+(nums.length>1?'s ':' ')+nums.join(' y ')}),
          el('small',{texto:cs.map(function(c){return c.tema;}).join(' / ')}),el('small',{texto:cs[0].fecha_inicio+' → '+cs[cs.length-1].fecha_fin}),el('strong',{texto:etiqueta}),el('span',{texto:'📎 '+nm+' · ✏️ '+nt})]),
        el('div',{clase:'clase-cabecera-nav'},cs.map(function(c){return boton('Semana '+c.numero,function(){abrirSemana(c.id);});}))]);
    }).concat([boton('Sin clase asignada',function(){abrirSemana(null);})]));
  }
  function navegacionClases() {
    var sec = el('section', { clase: 'bloque clases-navegacion' }, [el('h2', { texto: '📚 Clases del trimestre' }), el('p', { clase: 'bloque-ayuda', texto: 'Seleccione una clase para agregar su PDF, imágenes, enlaces y tareas.' })]);
    if (planPorBloques()) { sec.appendChild(tarjetasBloques()); return sec; }
    var opciones = S.plan.concat([{ id: null, numero: null, tema: 'Sin clase asignada' }]);
    sec.appendChild(el('div', { clase: 'clases-cuadricula' }, opciones.map(function(c) {
      var nm = S.materiales.filter(function(m) { return (m.clase_id || null) === c.id && !m.eliminado_en; }).length;
      var nt = S.tareas.filter(function(t) { return (t.clase_id || null) === c.id && !t.eliminada_en; }).length;
      var esSin = c.numero === null;
      var selector = el('button', { type: 'button', clase: 'clase-selector' + (S.claseId === c.id ? ' activa' : ''), 'aria-pressed': S.claseId === c.id ? 'true' : 'false', onclick: function() { S.claseId = c.id; S.vistaClase = true; S.ventana = null; S.tipoMaterial = null; S.editando = null; S.nuevaTarea = false; S.abierta = null; S.revisando = null; dibujar(); window.scrollTo(0, 0); } }, [
        el('span', { clase: 'clase-num', texto: esSin ? '·' : 'Clase ' + c.numero }),
        el('strong', { texto: esSin ? c.tema : c.tema }),
        c.fecha_inicio ? el('small', { clase: 'clase-fechas', texto: '📅 ' + c.fecha_inicio + ' → ' + c.fecha_fin }) : null,
        el('span', { clase: 'clase-conteo' }, [chip('📎 ' + nm, nm ? 'azul' : ''), chip('✏️ ' + nt, nt ? 'ambar' : '')])
      ]);
      if (esSin) return selector;
      var check = el('input', { type: 'checkbox', checked: c.visible_estudiantes !== false, disabled: !S.visibilidadDisponible, title: S.visibilidadDisponible ? 'Publicar u ocultar clase' : 'Ejecute la migración 0069 en Supabase para activar este control' });
      check.addEventListener('change', async function () {
        var nuevo = check.checked; check.disabled = true;
        var ok = await accion('Actualizando visibilidad…', nuevo ? 'Clase publicada para los estudiantes.' : 'Clase oculta para los estudiantes.', async function () {
          var r = await db.rpc('portal2027_visibilidad_clase', { p_clase: c.id, p_visible: nuevo });
          if (r.error) throw r.error;
        });
        if (!ok) { check.checked = !nuevo; check.disabled = false; }
      });
      return el('div', { clase: 'clase-control-visibilidad' }, [selector, el('label', { clase: 'clase-publicacion' }, [check, el('span', { texto: !S.visibilidadDisponible ? 'Pendiente de activar en Supabase' : (c.visible_estudiantes !== false ? 'Visible a estudiantes' : 'Oculta a estudiantes') })])]);
    })));
    if (!S.plan.length) sec.appendChild(el('p', { clase: 'mensaje info', texto: 'Agregue las clases en Planificación para organizar sus recursos.' }));
    sec.appendChild(el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-planificacion.html?asignacion=' + encodeURIComponent(S.asig.id), texto: 'Ir a Planificación' }));
    return sec;
  }

  // Cabecera de la clase abierta: volver, anterior y siguiente.
  function cabeceraClase() {
    var i = -1;
    S.plan.forEach(function(c, k) { if (c.id === S.claseId) { i = k; } });
    var actual = i >= 0 ? S.plan[i] : null;
    function ir(id) { S.claseId = id; S.vistaClase = true; S.ventana = null; S.tipoMaterial = null; S.editando = null; S.nuevaTarea = false; S.abierta = null; S.revisando = null; dibujar(); window.scrollTo(0, 0); }
    var ant = boton('← Anterior', function() { ir(S.plan[i - 1].id); });
    var sig = boton('Siguiente →', function() { ir(S.plan[i + 1].id); });
    ant.disabled = i <= 0; sig.disabled = i < 0 || i >= S.plan.length - 1;
    var volver = boton('← Todas las clases', function() { S.vistaClase = false; S.ventana = null; S.tipoMaterial = null; S.editando = null; S.nuevaTarea = false; S.abierta = null; S.revisando = null; dibujar(); window.scrollTo(0, 0); });
    return el('section', { clase: 'bloque clase-cabecera' }, [
      el('div', { clase: 'clase-cabecera-fila' }, [volver, el('div', { clase: 'clase-cabecera-nav' }, [ant, sig])]),
      el('h2', { clase: 'clase-actual', texto: actual ? nombreBloque(actual.numero) + ' · Semana ' + actual.numero + ' · ' + actual.tema : 'Sin clase asignada' }),
      actual && actual.fecha_inicio ? el('p', { clase: 'bloque-ayuda', texto: '📅 Semana del ' + actual.fecha_inicio + ' al ' + actual.fecha_fin }) : el('p', { clase: 'bloque-ayuda', texto: 'Recursos y tareas sin clase. Use «Mover a clase» en cada uno para ubicarlos.' }),
      actual && planPorBloques() && actual.numero >= 2 && actual.numero <= 11 ? el('div', {clase:'clase-cabecera-nav'}, S.plan.filter(function(c){return Math.floor(c.numero/2)===Math.floor(actual.numero/2);}).map(function(c){var btn = boton('Semana '+c.numero,function(){ir(c.id);}, c.id === actual.id ? 'ux-semana-activa' : ''); btn.setAttribute('aria-current', c.id === actual.id ? 'true' : 'false'); return btn;})) : null,
      actual ? el('div', { clase: 'ux-accesos' }, [
        el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-asistencia.html?asignacion=' + encodeURIComponent(S.asig.id) + '&trimestre=' + encodeURIComponent(S.trimestreId) + '&clase=' + encodeURIComponent(actual.id), texto: '📋 Asistencia · Registrar conducta' }),
        el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-libreta.html?asignacion=' + encodeURIComponent(S.asig.id) + '&trimestre=' + encodeURIComponent(S.trimestreId) + '&semana=' + (planPorBloques() && actual.numero >= 2 && actual.numero <= 11 ? Math.floor(actual.numero/2)*2 : actual.numero), texto: '📝 Participación y notas' })
      ]) : null
    ]);
  }

  function habilitarArrastre(formulario, entrada, recibir) {
    var zonaDrop = el('div', { clase: 'zona-soltar', role: 'note', texto: 'Arrastre y suelte aquí sus archivos, o selecciónelos arriba.' });
    if (entrada.parentNode) entrada.parentNode.appendChild(zonaDrop); else formulario.appendChild(zonaDrop);
    ['dragenter', 'dragover'].forEach(function(t) { zonaDrop.addEventListener(t, function(e) { e.preventDefault(); zonaDrop.classList.add('sobre'); }); });
    ['dragleave', 'drop'].forEach(function(t) { zonaDrop.addEventListener(t, function(e) { e.preventDefault(); zonaDrop.classList.remove('sobre'); }); });
    zonaDrop.addEventListener('drop', function(e) { if (e.dataTransfer && e.dataTransfer.files.length) recibir(e.dataTransfer.files); });
  }

  /* ---------- materiales ---------- */
  // Una tanda conserva sus resultados y títulos para reintentar solo fallidas.
  function formImagenes() {
    var items = [], ocupado = false, preparando = false, contexto = null;
    var titulo = el('input', { type: 'text', maxlength: '110' });
    var desc = el('textarea', { rows: '2', maxlength: '2000' });
    var archivo = el('input', { type: 'file', accept: '.jpg,.jpeg,.png,.webp', multiple: true });
    var pub = el('input', { type: 'checkbox', checked: true });
    var lista = el('ul', { clase: 'fotos-previas' });
    var resumen = el('div', { role: 'status', 'aria-live': 'polite' });
    var progreso = el('progress', { max: '1', value: '0', hidden: true, 'aria-label': 'Fotos procesadas' });
    var textoProgreso = el('p', { texto: '', 'aria-live': 'polite' });
    var enviar = el('button', { type: 'submit', clase: 'boton boton-principal-chico', texto: 'Subir fotos' });
    var reintentar = boton('Reintentar las fallidas', function () { subir(true); });
    reintentar.hidden = true;
    var f = el('form', { clase: 'formulario-clases' }, [
      campo('Título (opcional; se numerará si hay varias fotos)', titulo), campo('Descripción (opcional)', desc),
      campo('Fotos JPG o PNG (máximo 40 por tanda)', archivo), lista,
      el('label', { clase: 'etiqueta-check' }, [pub, 'Visible para los estudiantes']),
      enviar, progreso, textoProgreso, resumen, reintentar
    ]);
    function peso(a) { return F.peso(a.size); }
    function dibujarPrevias() {
      lista.textContent = '';
      items.forEach(function (it) {
        var imagen = el('img', { clase: 'foto-previa-miniatura', alt: 'Vista previa de ' + it.original.name });
        var url = URL.createObjectURL(it.final || it.original);
        imagen.onload = imagen.onerror = function () { URL.revokeObjectURL(url); };
        imagen.src = url;
        var quitar = boton('Quitar', function () { items = items.filter(function (x) { return x !== it; }); dibujarPrevias(); });
        quitar.disabled = preparando || ocupado || !!contexto;
        lista.appendChild(el('li', null, [imagen, el('div', null, [
          el('strong', { texto: it.original.name }),
          el('small', { texto: 'Original: ' + peso(it.original) + ' · Final: ' + (it.final ? peso(it.final) : 'Sin preparar') }),
          el('small', { texto: it.error || (it.ok ? 'Subida' : 'Lista para subir') })
        ]), quitar]));
      });
    }
    archivo.addEventListener('change', function () { agregarFotos(Array.prototype.slice.call(archivo.files || [])); archivo.value = ''; });
    async function agregarFotos(elegidas) {
      if (ocupado || preparando) { return; }
      if (items.length + elegidas.length > 40) { aviso('Puede elegir hasta 40 fotos por tanda. Quite algunas antes de agregar más.', 'error'); return; }
      preparando = true; archivo.disabled = true; enviar.disabled = true;
      // Empezar una nueva tanda después de terminar la anterior.
      contexto = null; resumen.textContent = ''; reintentar.hidden = true;
      for (var i = 0; i < elegidas.length; i++) {
        var it = { original: elegidas[i], final: null, ok: false, error: '' };
        items.push(it);
        try {
          if (!/\.(jpe?g|png|webp)$/i.test(it.original.name)) { throw new Error('Elija una foto JPG, PNG o WEBP.'); }
          it.final = await C.reducirImagen(it.original);
          var validacion = C.validar(it.final);
          if (validacion.error) { throw new Error(validacion.error); }
        } catch (e) { console.error('Preparación de foto', it.original.name, e); it.error = F.errorTamano(it.final || it.original, 'materiales') || 'No se pudo preparar esta foto. Quite el archivo y elija otra imagen JPG, PNG o WEBP.'; }
        dibujarPrevias();
      }
      preparando = false; archivo.disabled = false; enviar.disabled = false; dibujarPrevias();
    }
    async function subir(esReintento) {
      if (ocupado || preparando) { return; }
      if (!items.length) { aviso('Elija al menos una foto.', 'error'); return; }
      if (!esReintento) {
        contexto = { asignacion: S.asig.id, trimestre: S.trimestreId, clase: S.claseId, descripcion: desc.value, publicado: pub.checked };
        var base = titulo.value.trim();
        items.forEach(function (it, i) { it.titulo = base ? base + (items.length > 1 ? ' ' + (i + 1) : '') : it.original.name.slice(0, 120); });
      }
      var tanda = items.filter(function (it) { return !it.ok; });
      if (!tanda.length) { return; }
      ocupado = true; enviar.disabled = true; reintentar.disabled = true;
      // Evita cambiar de clase o reconstruir el formulario mientras sube.
      var controles = Array.prototype.slice.call(zona.querySelectorAll('button,input,select,textarea'));
      var anteriores = controles.map(function (c) { var d = c.disabled; c.disabled = true; return d; });
      progreso.hidden = false; progreso.max = tanda.length; progreso.value = 0;
      for (var i = 0; i < tanda.length; i++) {
        var it = tanda[i];
        textoProgreso.textContent = (i + 1) + ' de ' + tanda.length + ': ' + it.original.name;
        try {
          if (it.rutaPendiente) {
            var limpieza = await db.storage.from(C.BUCKET_MATERIALES).remove([it.rutaPendiente]);
            if (limpieza.error) { throw limpieza.error; }
            it.rutaPendiente = null;
          }
          if (!/\.(jpe?g|png|webp)$/i.test(it.original.name)) { throw new Error('Elija una foto JPG, PNG o WEBP.'); }
          if (!it.final) { it.final = await C.reducirImagen(it.original); }
          var v = C.validar(it.final);
          if (v.error) { throw new Error(v.error); }
          var ruta = contexto.asignacion + '/' + Date.now() + '-' + (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : Math.random().toString(36).slice(2)) + '-' + C.nombreSeguro(it.final.name);
          var s = await db.storage.from(C.BUCKET_MATERIALES).upload(ruta, it.final, { contentType: v.tipo, cacheControl: '0', upsert: false });
          if (s.error) { throw s.error; }
          it.rutaPendiente = ruta;
          var g = await db.rpc('portal2027_crear_material_clase', {
            p_asignacion: contexto.asignacion, p_trimestre: contexto.trimestre, p_clase: contexto.clase,
            p_titulo: it.titulo, p_descripcion: contexto.descripcion, p_ruta: ruta,
            p_nombre: it.final.name, p_publicado: contexto.publicado, p_enlace: null
          });
          if (g.error) { throw g.error; }
          it.rutaPendiente = null; it.ok = true; it.error = '';
        } catch (e) {
          console.error('Subida de foto', it.original.name, e);
          it.error = 'No se pudo guardar. Revise su conexión y reintente.';
          if (it.rutaPendiente) {
            try {
              var borrado = await db.storage.from(C.BUCKET_MATERIALES).remove([it.rutaPendiente]);
              if (borrado.error) { throw borrado.error; }
              it.rutaPendiente = null;
            } catch (errorBorrado) {
              console.error('Limpieza de foto sin registro', it.rutaPendiente, errorBorrado);
              it.error = 'No se guardó y falta retirar la copia subida. Reintente para limpiar esa copia antes de subirla otra vez.';
            }
          }
        }
        progreso.value = i + 1; dibujarPrevias();
      }
      ocupado = false;
      controles.forEach(function (c, i) { c.disabled = anteriores[i]; });
      titulo.disabled = desc.disabled = pub.disabled = true;
      archivo.disabled = true; enviar.disabled = true; reintentar.disabled = false;
      var fallidas = items.filter(function (it) { return !it.ok; });
      resumen.textContent = '';
      resumen.appendChild(el('p', { texto: 'Subidas: ' + (items.length - fallidas.length) + ' · No subidas: ' + fallidas.length }));
      resumen.appendChild(el('ul', null, items.map(function (it) { return el('li', { texto: it.original.name + ': ' + (it.ok ? 'Subida' : it.error) }); })));
      reintentar.hidden = !fallidas.length;
      if (!fallidas.length) { resumen.appendChild(boton('Elegir otra tanda', function () { dibujar(); })); }
      textoProgreso.textContent = 'Tanda terminada.';
      dibujarPrevias();
      try {
        await cargar();
        var seccion = f.parentNode;
        var anterior = seccion.querySelector('.materiales-lista');
        if (anterior) { anterior.remove(); }
        var vacio = seccion.querySelector('.vacio-texto');
        if (vacio) { vacio.remove(); }
        seccion.appendChild(listaMateriales(S.materiales.filter(function (m) {
          return (m.clase_id || null) === contexto.clase && (S.verPapelera || !m.eliminado_en);
        })));
      } catch (e) { console.error('Actualizar materiales', e); aviso('La tanda terminó, pero no se pudo actualizar la lista. Pulse «Recargar».', 'error'); }
    }
    habilitarArrastre(f, archivo, function(files) { agregarFotos(files); });
    f.addEventListener('submit', function (ev) { ev.preventDefault(); subir(false); });
    return f;
  }

  function formMaterial() {
    if (S.tipoMaterial === 'imagen') { return formImagenes(); }
    var titulo = el('input', { type: 'text', maxlength: '120', required: true });
    var desc = el('textarea', { rows: '2', maxlength: '2000' });
    var archivo = el('input', { type: 'file', accept: S.tipoMaterial === 'pdf' ? '.pdf' : S.tipoMaterial === 'imagen' ? '.jpg,.jpeg,.png,.webp' : C.ACEPTAR, required: S.tipoMaterial === 'pdf' || S.tipoMaterial === 'imagen' });
    var enlace = el('input', { type: 'url', placeholder: 'https://…', required: S.tipoMaterial === 'enlace' });
    var pub = el('input', { type: 'checkbox', checked: true });
    var enviar = el('button', { clase: 'boton boton-principal-chico', type: 'submit', texto: 'Agregar material' });
    var f = el('form', { clase: 'formulario-clases' }, [
      campo('Título', titulo), campo('Descripción (opcional)', desc), S.tipoMaterial === 'enlace' ? campo('Enlace de tarea o recurso', enlace) : campo('Archivo (hasta ' + F.maxMB('materiales') + ' MB)', archivo),
      S.tipoMaterial === 'enlace' ? null : F.vincularPeso(archivo, 'materiales'),
      el('p', { clase: 'material-auto-ayuda', texto: 'Al elegir o arrastrar un archivo se guarda y publica automáticamente.' })
    ]);
    var guardando = false;
    if (S.tipoMaterial === 'pdf') habilitarArrastre(f, archivo, function(files) { if (files.length) { archivo.files = files; archivo.dispatchEvent(new Event('change')); } });
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (guardando) return;
      if (!titulo.value.trim() && archivo.files[0]) { titulo.value = archivo.files[0].name.replace(/\.[^.]+$/, '').slice(0, 120); }
      if (!titulo.value.trim()) { aviso('Escriba el título del material.', 'error'); return; }
      var arch = S.tipoMaterial === 'enlace' ? null : archivo.files[0] || null, ruta = null, nombre = null;
      if (enlace.value && !C.urlSegura(enlace.value)) { aviso('Use un enlace que empiece con https:// o http://.', 'error'); return; }
      if (arch && S.tipoMaterial === 'pdf' && !/\.pdf$/i.test(arch.name) || arch && S.tipoMaterial === 'imagen' && !/\.(png|jpe?g|webp)$/i.test(arch.name)) { aviso('El archivo no corresponde al tipo elegido.', 'error'); return; }
      if (arch && /\.webp$/i.test(arch.name)) {
        try { arch = await C.reducirImagen(arch); } catch (e) { console.error('Convertir WEBP', e); aviso('No se pudo preparar la imagen WEBP. Elija otra foto.', 'error'); return; }
      }
      if (arch) {
        var v = C.validar(arch);
        if (v.error) { aviso(v.error, 'error'); return; }
        ruta = S.asig.id + '/' + Date.now() + '-' + C.nombreSeguro(arch.name);
        nombre = arch.name;
      }
      guardando = true; archivo.disabled = true;
      var subido = false;
      await accion('Guardando material…', 'Material guardado.', async function () {
        if (arch) {
          var s = await db.storage.from(C.BUCKET_MATERIALES).upload(ruta, arch, { contentType: C.validar(arch).tipo, cacheControl: '0', upsert: false });
          if (s.error) { throw s.error; }
          subido = true;
        }
        var g = await db.rpc('portal2027_crear_material_clase', {
          p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_titulo: titulo.value, p_descripcion: desc.value,
          p_ruta: ruta, p_nombre: nombre, p_publicado: true, p_clase: S.claseId, p_enlace: enlace.value || null
        });
        if (g.error) {
          if (subido) { await db.storage.from(C.BUCKET_MATERIALES).remove([ruta]); }   // no deja archivos sueltos
          throw g.error;
        }
      });
      guardando = false; archivo.disabled = false;
    });
    archivo.addEventListener('change', function () {
      if (archivo.files && archivo.files.length && !guardando) {
        f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    });
    return f;
  }

  function filaMaterial(m) {
    var enPapelera = !!m.eliminado_en;
    var acciones = [];
    if (m.archivo_ruta && !enPapelera) {
      acciones.push(boton('Abrir archivo', function () { abrirMaterial(m); }));
    }
    if (C.urlSegura(m.enlace)) acciones.push(C.enlace(m.enlace, 'Abrir enlace'));
    if (!enPapelera) acciones.push(visibilidadUX(m.publicado, function () { alternarVisible(m); }));
    acciones.push(menuUX('⋯ Más opciones', [campo('Mover a clase', selectorMover(m, 'material')), botonQuitar(m, enPapelera)]));
    return el('li', { clase: 'tarjeta-clase tarjeta-material tarjeta-material-fila' }, [
      el('div', { clase: 'material-info' }, [
        el('div', { clase: 'material-titulo-fila' }, [
          el('strong', { texto: (/\.pdf$/i.test(m.archivo_nombre || '') ? '📕 ' : (m.archivo_ruta ? '🖼️ ' : '🔗 ')) + m.titulo }),
          chip(enPapelera ? 'En papelera' : (m.publicado ? 'Visible' : 'Oculto'), enPapelera ? 'rojo' : (m.publicado ? 'verde' : 'gris'))
        ]),
        m.descripcion ? el('p', { clase: 'bloque-ayuda', texto: m.descripcion }) : null,
        m.archivo_nombre ? el('p', { clase: 'bloque-ayuda', texto: m.archivo_nombre }) : null
      ]),
      el('div', { clase: 'material-acciones' }, acciones)
    ]);
  }

  /* ---------- ayudas de materiales (fila y foto) ---------- */
  function esFoto(m) { return !!m.archivo_ruta && /\.(jpe?g|png)$/i.test(m.archivo_nombre || ''); }
  function fotosDeLaClase(m) { return ordenarFotos(S.materiales.filter(function (x) { return esFoto(x) && (x.clase_id || null) === (m.clase_id || null) && !x.eliminado_en; })); }
  function grupoFoto(m) { return C.grupoFoto(m); }
  function ordenarFotos(lista) { return C.ordenarFotos(lista); }
  var guardandoOrden = false;
  function gruposActuales() { return gruposDeFotos(S.materiales.filter(function(m) { return esFoto(m) && !m.eliminado_en && (m.clase_id||null) === S.claseId; })); }
  async function persistirOrden(grupos) {
    if (guardandoOrden) return;
    guardandoOrden = true;
    var y=window.scrollY;
    try {
      await accion('Guardando orden…', 'Orden guardado para los estudiantes y salones relacionados.', async function() {
        var ids = grupos.flatMap(function(g) { return g.fotos.map(function(m) { return m.id; }); });
        var r = await db.rpc('portal2027_ordenar_materiales', {p_asignacion:S.asig.id,p_trimestre:S.trimestreId,p_clase:S.claseId,p_ids:ids});
        if (r.error) throw r.error;
      });
      window.scrollTo(0,y);
    } finally { guardandoOrden=false; }
  }
  function guardarOrdenImagen(g, origen, destino) {
    if (guardandoOrden || origen === destino || origen < 0 || destino < 0 || origen >= g.fotos.length || destino >= g.fotos.length) return;
    var grupos=gruposActuales();
    var actual=grupos.find(function(x) {return x.estado===g.estado && x.nombre===g.nombre;});
    if (!actual || actual.fotos[origen].id!==g.fotos[origen].id) return;
    actual.fotos.splice(destino,0,actual.fotos.splice(origen,1)[0]);
    persistirOrden(grupos);
  }
  function gruposDeFotos(fotos) {
    var grupos = [];
    ordenarFotos(fotos).forEach(function (m) {
      var g = grupoFoto(m), estado = m.eliminado_en ? 2 : m.publicado ? 0 : 1;
      var ult = grupos[grupos.length - 1];
      if (ult && ult.nombre === g && ult.estado === estado) { ult.fotos.push(m); }
      else { grupos.push({ nombre: g, estado: estado, fotos: [m] }); }
    });
    return grupos;
  }
  function moverGrupoFotos(nombre, paso, grupos) {
    if (guardandoOrden || !grupos.length) return;
    var todos=gruposActuales(), estado=grupos[0].estado;
    var i=todos.findIndex(function(g){return g.estado===estado && g.nombre===nombre;}), j=i+paso;
    if(i<0 || j<0 || j>=todos.length || todos[j].estado!==estado) return;
    var aux=todos[i]; todos[i]=todos[j]; todos[j]=aux;
    persistirOrden(todos);
  }
  async function abrirMaterial(m) {
    try { await C.abrir(C.BUCKET_MATERIALES, m.archivo_ruta); } catch (e) { aviso('No se pudo abrir el archivo. ' + C.textoError(e), 'error'); }
  }
  function alternarVisible(m) {
    accion('Guardando…', m.publicado ? 'Material oculto.' : 'Material visible.', async function () {
      var g = await db.rpc('portal2027_actualizar_material', { p_id: m.id, p_publicado: !m.publicado, p_a_papelera: null });
      if (g.error) { throw g.error; }
    });
  }
  function cambiarPapelera(m, aPapelera) {
    return accion('Guardando…', aPapelera ? 'Quitado. Puede recuperarlo con «Mostrar papelera».' : 'Material restaurado.', async function () {
      var g = await db.rpc('portal2027_actualizar_material', { p_id: m.id, p_publicado: null, p_a_papelera: aPapelera });
      if (g.error) { throw g.error; }
    });
  }
  // Botón ✕ (a la papelera) o «Restaurar» si ya está en la papelera.
  function botonQuitar(m, enPapelera) {
    if (enPapelera) { return boton('↩ Restaurar', function () { cambiarPapelera(m, false); }); }
    return el('button', { clase: 'boton-quitar', type: 'button', texto: 'Quitar material', title: 'Enviar a la papelera', 'aria-label': 'Quitar ' + (m.titulo || 'material'), onclick: function () { if (window.confirm("¿Quitar este material? Podrá recuperarlo desde la papelera.")) cambiarPapelera(m, true); } });
  }

  // Foto en cuadrícula compacta: miniatura que abre la presentación, ✕ para quitarla y acciones mínimas.
  // Pointer Events: mismo control para ratón, dedo y lápiz. Solo el asa captura el gesto.
  function asaOrdenFoto(g, i) {
    var asa = el('button', { type: 'button', clase: 'mat-arrastrar-foto', texto: '⠿ ' + (i+1) + ' · Arrastrar', 'aria-label': 'Mover imagen ' + (i+1) + '. Use las flechas del teclado o arrastre.' });
    asa.addEventListener('keydown', function(e) {
      var paso = ({ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1})[e.key];
      if (!paso) return; e.preventDefault(); guardarOrdenImagen(g, i, i+paso);
    });
    asa.addEventListener('pointerdown', function(e) {
      if (!e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      var tarjeta = asa.closest('.mat-foto'), lista = tarjeta.parentElement;
      var tarjetas = Array.from(lista.children), destino = -1, id = e.pointerId, frame = 0, x = e.clientX, y = e.clientY;
      asa.setPointerCapture(id); tarjeta.classList.add('mat-arrastrando');
      function marcar() {
        tarjetas.forEach(function(t) { t.classList.remove('mat-destino'); });
        var t = document.elementFromPoint(x,y); t = t && t.closest('.mat-foto');
        destino = tarjetas.indexOf(t);
        if (destino >= 0 && destino !== i) tarjetas[destino].classList.add('mat-destino');
      }
      function desplazar() {
        var dy = y < 65 ? -12 : y > window.innerHeight-65 ? 12 : 0;
        if (dy) { window.scrollBy(0,dy); marcar(); }
        frame = requestAnimationFrame(desplazar);
      }
      function mover(ev) { if (ev.pointerId !== id) return; x=ev.clientX; y=ev.clientY; marcar(); }
      function terminar(ev) {
        if (ev.pointerId !== id) return;
        if (ev.type === 'pointerup') mover(ev);
        cancelAnimationFrame(frame);
        asa.removeEventListener('pointermove', mover); asa.removeEventListener('pointerup', terminar); asa.removeEventListener('pointercancel', terminar); asa.removeEventListener('lostpointercapture', terminar);
        tarjeta.classList.remove('mat-arrastrando'); tarjetas.forEach(function(t) { t.classList.remove('mat-destino'); });
        if (asa.hasPointerCapture(id)) asa.releasePointerCapture(id);
        if (ev.type === 'pointerup') guardarOrdenImagen(g, i, destino);
      }
      asa.addEventListener('pointermove', mover); asa.addEventListener('pointerup', terminar); asa.addEventListener('pointercancel', terminar); asa.addEventListener('lostpointercapture', terminar);
      frame = requestAnimationFrame(desplazar);
    });
    return asa;
  }
  function tarjetaFoto(m, g, i) {
    var enPapelera = !!m.eliminado_en;
    var miniatura = C.miniatura(m);
    var marco = enPapelera
      ? el('div', { clase: 'mat-foto-marco' }, [miniatura])
      : el('button', { clase: 'mat-foto-marco', type: 'button', title: 'Ver foto', 'aria-label': 'Presentar imágenes desde ' + (m.titulo || 'esta foto'), onclick: function () { C.visorImagenes(fotosDeLaClase(m), m); } }, [miniatura]);
    var pie = [];
    if (enPapelera) { pie.push(chip('En papelera', 'rojo')); }
    else {
      pie.push(visibilidadUX(m.publicado, function () { alternarVisible(m); }));
      pie.push(el('button', { clase: 'boton-quitar mat-eliminar-visible', type: 'button', texto: '🗑 Eliminar imagen', 'aria-label': 'Eliminar imagen ' + (m.titulo || m.archivo_nombre || ''), onclick: async function (ev) {
        if (!window.confirm('¿Enviar esta imagen a la papelera?\n' + (m.titulo || m.archivo_nombre || '') + '\nSi está sincronizada, se quitará también de los salones relacionados. Puede restaurarla desde la papelera.')) return;
        var b = ev.currentTarget; b.disabled = true;
        try { await cambiarPapelera(m, true); } finally { b.disabled = false; }
      } }));
      pie.push(menuUX('⋯ Más opciones', [boton('Abrir archivo', function () { abrirMaterial(m); }), campo('Mover a clase', selectorMover(m, 'material'))]));
    }
    return el('li', { clase: 'mat-foto' + (enPapelera ? ' mat-foto-papelera' : '') }, [
      !enPapelera && g && g.fotos.length > 1 ? el('div', { clase: 'mat-orden-imagen' }, [asaOrdenFoto(g, i),
        el('button', { type: 'button', texto: '←', title: 'Mover antes', 'aria-label': 'Mover imagen antes', disabled: i === 0, onclick: function() { guardarOrdenImagen(g, i, i-1); } }),
        el('button', { type: 'button', texto: '→', title: 'Mover después', 'aria-label': 'Mover imagen después', disabled: i === g.fotos.length-1, onclick: function() { guardarOrdenImagen(g, i, i+1); } })]) : null,
      marco,
      enPapelera ? boton('↩ Restaurar', function () { cambiarPapelera(m, false); }) : null,
      el('p', { clase: 'mat-foto-nombre', texto: m.titulo || m.archivo_nombre || 'Foto', title: m.archivo_nombre || m.titulo || '' }),
      el('div', { clase: 'mat-foto-pie' }, pie)
    ]);
  }

  // PDF y enlaces en filas delgadas; las fotos juntas en una cuadrícula.
  function listaMateriales(lista) {
    var fotos = lista.filter(esFoto);
    var otros = lista.filter(function (m) { return !esFoto(m); });
    var grupos = gruposDeFotos(fotos);
    var partes = [el('p', { clase: 'bloque-ayuda mat-foto-cuenta', texto: 'Arrastre el control ⠿ de cada imagen con el ratón o el dedo, o use las flechas. Las visibles aparecen primero. El orden se guarda para todos los estudiantes y salones relacionados.' })];
    ['✓ Imágenes visibles', 'Temas por presentar', 'Papelera'].forEach(function(titulo, estado) {
      var filas = grupos.filter(function(g) { return g.estado === estado; });
      if (!filas.length) return;
      partes.push(el('h3', { clase: 'mat-orden-seccion', texto: titulo }));
      filas.forEach(function(g, i) {
        var controles = [];
        if (estado !== 2) {
          [-1, 1].forEach(function(paso) {
            var b = boton(paso < 0 ? '↑ Subir' : '↓ Bajar', function() { moverGrupoFotos(g.nombre, paso, filas); });
            b.disabled = i + paso < 0 || i + paso >= filas.length;
            b.setAttribute('aria-label', (paso < 0 ? 'Subir tema ' : 'Bajar tema ') + g.nombre);
            controles.push(b);
          });
        }
        partes.push(el('div', { clase: 'mat-foto-grupo' }, [
          el('div', { clase: 'mat-orden-cabecera' }, [el('h3', { clase: 'mat-foto-grupo-titulo', texto: (estado === 1 ? (i+1) + '. ' : '') + g.nombre + ' (' + g.fotos.length + ')' }), el('div', { clase: 'mat-orden-controles' }, controles)]),
          el('ul', { clase: 'fotos-cuadricula' }, g.fotos.map(function(m, i) { return tarjetaFoto(m, g, i); }))
        ]));
      });
    });
    if (otros.length) partes.push(el('ul', { clase: 'lista-clases lista-materiales-filas' }, otros.map(filaMaterial)));
    return el('div', { clase: 'materiales-lista' }, partes);
  }

  function seccionMateriales() {
    var lista = S.materiales.filter(function (m) { return (m.clase_id || null) === S.claseId && (S.verPapelera || !m.eliminado_en); });
    var sec = el('section', { clase: 'bloque bloque-materiales' }, [el('h2', { texto: '📎 Material de la clase' }), menuUX('＋ Subir material', ['pdf', 'imagen'].map(function(tipo, i) { return boton(['📕 PDF', '🖼️ Imagen'][i], function() { S.tipoMaterial = tipo; dibujar(); }); }), 'ux-principal'), S.tipoMaterial ? boton('Cancelar subida', function () { S.tipoMaterial = null; dibujar(); }) : null, S.tipoMaterial ? formMaterial() : null]);
    if (lista.length === 0) { sec.appendChild(el('p', { clase: 'vacio-texto', texto: 'Aún no hay material. Sube el PDF de la clase para empezar.' })); }
    else { sec.appendChild(listaMateriales(lista)); }
    return sec;
  }

  /* ---------- tareas ---------- */
  var MAX_ADJUNTOS = 10;
  var ETIQUETA_TIPO = { pdf: 'PDF', imagen: 'Imagen', enlace: 'Enlace' };

  function adjuntosDeTarea(tareaId) {
    return S.adjuntos.filter(function (a) { return a.tarea_id === tareaId; });
  }

  // Lista de alumnos del salón: «1. Apellidos, Nombres», una línea por estudiante.
  function listaAlumnosTexto() {
    return S.mats.map(function (m, i) { return (i + 1) + '. ' + nombreEst(m); }).join('\n');
  }

  async function copiarTexto(texto) {
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(texto); return true; } catch (e) { /* alternativa abajo */ }
    }
    var area = el('textarea', { readonly: true, clase: 'texto-oculto', 'aria-hidden': 'true' });
    area.value = texto;
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }

  async function copiarAlumnos() {
    if (!S.mats.length) { aviso('Este salón no tiene estudiantes matriculados.', 'error'); return false; }
    var ok = await copiarTexto(listaAlumnosTexto());
    if (ok) { aviso(S.mats.length + ' alumnos copiados. Péguelos donde los necesite.', 'ok'); }
    else { aviso('El navegador no permitió copiar. Intente de nuevo o use Chrome o Edge.', 'error'); }
    return ok;
  }

  // Botón que copia la lista del salón y confirma en el propio botón.
  function botonCopiar(texto) {
    var b = boton(texto, null);
    b.addEventListener('click', async function () {
      if (await copiarAlumnos()) {
        b.textContent = '¡Lista copiada!';
        window.setTimeout(function () { b.textContent = texto; }, 2000);
      }
    });
    return b;
  }

  // Sube un adjunto (PDF, imagen o enlace) a una tarea ya creada y lo registra en la base.
  async function registrarAdjunto(tareaId, it) {
    if (it.tipo === 'enlace') {
      var g = await db.rpc('portal2027_agregar_adjunto_tarea', {
        p_tarea: tareaId, p_tipo: 'enlace', p_titulo: it.titulo, p_ruta: null, p_nombre: null, p_enlace: it.enlace
      });
      if (g.error) { throw g.error; }
      return;
    }
    var archivo = it.tipo === 'imagen' ? await C.reducirImagen(it.archivo) : it.archivo;
    var v = C.validar(archivo);
    if (v.error) { throw new Error(v.error); }
    var ruta = S.asig.id + '/tareas/' + tareaId + '/' + Date.now() + '-' + C.nombreSeguro(archivo.name);
    var s = await db.storage.from(C.BUCKET_MATERIALES).upload(ruta, archivo, { contentType: v.tipo, cacheControl: '0', upsert: false });
    if (s.error) { throw s.error; }
    var r = await db.rpc('portal2027_agregar_adjunto_tarea', {
      p_tarea: tareaId, p_tipo: it.tipo, p_titulo: it.titulo, p_ruta: ruta, p_nombre: archivo.name, p_enlace: null
    });
    if (r.error) {
      await db.storage.from(C.BUCKET_MATERIALES).remove([ruta]);   // no deja archivos sin registro
      throw r.error;
    }
  }

  async function abrirAdjunto(a) {
    try { await C.abrir(C.BUCKET_MATERIALES, a.archivo_ruta); }
    catch (e) { aviso('No se pudo abrir el archivo. ' + C.textoError(e), 'error'); }
  }

  async function quitarAdjunto(a) {
    if (!(await P.confirmar('Quitar adjunto', '¿Quitar «' + a.titulo + '» de esta tarea? Si la tarea está compartida, también se quitará de los otros salones. Si es un archivo, se borrará del servidor.', 'Quitar'))) { return; }
    await accion('Quitando…', 'Adjunto quitado.', async function () {
      var r = await db.rpc('portal2027_quitar_adjunto_tarea', { p_id: a.id });
      if (r.error) { throw r.error; }
      if (r.data) {
        var s = await db.storage.from(C.BUCKET_MATERIALES).remove([r.data]);
        if (s.error) { console.error('Archivo de adjunto no borrado', r.data, s.error); }
      }
    });
  }

  // Bloque de adjuntos del formulario. Permite elegir varios PDF o imágenes a la vez y agregar
  // varios enlaces seguidos (el panel queda abierto). Con tarea existente cada adjunto se guarda
  // al agregarlo; con tarea nueva se guardan al crear la tarea.
  function bloqueAdjuntos(t, pendientes) {
    var tipo = null;
    var titulo = el('input', { type: 'text', maxlength: '120', 'aria-label': 'Título del adjunto' });
    var archivo = el('input', { type: 'file', multiple: true, accept: '.pdf,.jpg,.jpeg,.png,.webp' });
    var enlace = el('input', { type: 'url', placeholder: 'https://…', 'aria-label': 'Enlace' });
    var etiqueta = el('p', { clase: 'bloque-ayuda' });
    var estadoPanel = el('p', { clase: 'mensaje', role: 'status', 'aria-live': 'polite', hidden: true });
    var aceptarBtn = boton('Añadir', null);
    var cerrarBtn = boton('Cerrar', null);
    var panel = el('div', { clase: 'adjuntos-panel', hidden: true }, [
      etiqueta,
      campo('Título (opcional; con varios archivos se numeran)', titulo),
      archivo, enlace, estadoPanel,
      el('div', { clase: 'cabecera-acciones' }, [aceptarBtn, cerrarBtn])
    ]);
    var lista = el('ul', { clase: 'lista-adjuntos' });
    var zonaSoltar = el('div', { clase: 'zona-soltar-adjuntos', role: 'button', tabindex: '0', 'aria-label': 'Arrastre PDF o imágenes aquí, o pulse para elegir archivos', texto: '📂 Arrastre y suelte aquí sus PDF o imágenes, o haga clic para elegir archivos.' });
    var contador = el('p', { clase: 'bloque-ayuda' });
    var resumen = el('p', { clase: 'bloque-ayuda', role: 'status', 'aria-live': 'polite' });
    var botones = { pdf: boton('Agregar PDF', null), imagen: boton('Agregar imágenes', null), enlace: boton('Agregar enlaces', null), audio: boton('🎵 Agregar audio MP3', null) };

    function cantidad() { return t ? adjuntosDeTarea(t.id).length : pendientes.length; }
    function mostrarEstado(texto, clase) { estadoPanel.textContent = texto; estadoPanel.className = 'mensaje ' + (clase || 'info'); estadoPanel.hidden = !texto; }
    function cerrarPanel() { tipo = null; panel.hidden = true; mostrarEstado('', 'info'); }
    function abrirPanel(k) {
      tipo = k;
      titulo.value = ''; archivo.value = ''; enlace.value = '';
      var esUrl = k === 'enlace' || k === 'audio';
      archivo.hidden = esUrl; enlace.hidden = !esUrl;
      aceptarBtn.hidden = !esUrl;
      archivo.accept = k === 'pdf' ? '.pdf' : '.jpg,.jpeg,.png,.webp';
      etiqueta.textContent = k === 'audio' ? 'Pegue el enlace del MP3 público de Google Drive (permiso Lector) o un enlace HTTPS directo a un MP3.' : k === 'enlace' ? 'Escriba un enlace y presione Añadir. Puede agregar varios seguidos (https://…).'
        : k === 'pdf' ? 'Elija uno o varios PDF (hasta ' + F.maxMB('materiales') + ' MB cada uno).'
        : 'Elija una o varias imágenes JPG o PNG (las grandes se reducen automáticamente).';
      mostrarEstado('', 'info');
      panel.hidden = false;
      (esUrl ? enlace : titulo).focus();
    }

    // Convierte lo elegido en una lista de adjuntos. Valida antes de subir nada.
    function leerItems(archivosElegidos) {
      if (tipo === 'enlace' || tipo === 'audio') {
        var url = enlace.value.trim();
        if (tipo === 'audio') {
          url = C.audioDescarga(url);
          if (!url) { mostrarEstado('Pegue un enlace válido de un archivo de Drive o un MP3 HTTPS.', 'error'); return null; }
          return [{ tipo: 'enlace', titulo: ('🎵 ' + (titulo.value.trim() || 'Audio MP3')).slice(0,120), enlace: url }];
        }
        if (!C.urlSegura(url)) { mostrarEstado('Use un enlace que empiece con https:// o http://.', 'error'); return null; }
        var nombre = titulo.value.trim() || new URL(url).hostname;
        return [{ tipo: 'enlace', titulo: nombre.slice(0, 120), enlace: url }];
      }
      var archivos = archivosElegidos || Array.prototype.slice.call(archivo.files || []);
      if (!archivos.length) { mostrarEstado('Elija al menos un archivo.', 'error'); return null; }
      var patron = tipo === 'pdf' ? /\.pdf$/i : tipo === 'imagen' ? /\.(jpe?g|png|webp)$/i : /\.(pdf|jpe?g|png|webp)$/i;
      var malos = archivos.filter(function (a) { return !patron.test(a.name); });
      if (malos.length) {
        mostrarEstado((tipo === 'pdf' ? 'Solo se aceptan PDF: ' : 'Solo se aceptan JPG, PNG o WEBP: ') + malos.map(function (a) { return a.name; }).join(', '), 'error');
        return null;
      }
      for (var i = 0; i < archivos.length; i++) {
        var problema = F.errorTamano(archivos[i], 'materiales');
        if (problema) { mostrarEstado(archivos[i].name + ': ' + problema, 'error'); return null; }
      }
      var base = titulo.value.trim();
      return archivos.map(function (f, n) {
        var sinExtension = f.name.replace(/\.[^.]+$/, '');
        var tit = base ? (archivos.length > 1 ? base + ' ' + (n + 1) : base) : sinExtension;
        return { tipo: tipo === 'mixto' ? (/\.pdf$/i.test(f.name) ? 'pdf' : 'imagen') : tipo, titulo: tit.slice(0, 120), archivo: f };
      });
    }

    function dibujarLista() {
      lista.textContent = '';
      var filas = t ? adjuntosDeTarea(t.id) : pendientes;
      filas.forEach(function (a, i) {
        var quitar = boton('Quitar', t ? function () { quitarAdjunto(a); } : function () { pendientes.splice(i, 1); dibujarLista(); });
        var contenido;
        if (a.tipo === 'enlace') {
          contenido = [el('span', { clase: 'etiqueta-chica', texto: C.esAudioEnlace(a) ? 'Audio MP3' : 'Enlace' }), C.enlace(a.enlace, a.titulo)];
        } else {
          var acciones = t ? [boton('Abrir', function () { abrirAdjunto(a); })] : [];
          contenido = [el('span', { clase: 'etiqueta-chica', texto: ETIQUETA_TIPO[a.tipo] }), el('strong', { texto: a.titulo }),
            el('small', { texto: a.archivo_nombre || (a.archivo && a.archivo.name) || '' })].concat(acciones);
        }
        lista.appendChild(el('li', null, [el('div', { clase: 'lista-adjuntos-fila' }, contenido.concat([quitar]))]));
      });
      contador.textContent = filas.length + ' de ' + MAX_ADJUNTOS + ' adjuntos' + (t ? '' : ' (se guardarán al crear la tarea)');
      Object.keys(botones).forEach(function (k) { botones[k].disabled = !S.adjuntosDisponibles || filas.length >= MAX_ADJUNTOS; });
    }

    // Guarda varios adjuntos de una tarea existente. Informa cuáles sí y cuáles no se guardaron.
    async function guardarLote(tareaId, items) {
      aceptarBtn.disabled = true; cerrarBtn.disabled = true;
      var fallos = [], guardados = 0;
      resumen.textContent = 'Subiendo ' + items.length + ' adjunto(s)…';
      try {
        for (var i = 0; i < items.length; i++) {
          try { await registrarAdjunto(tareaId, items[i]); guardados++; }
          catch (e) { console.error('Adjunto', items[i].titulo, e); fallos.push(items[i].titulo + ' (' + C.textoError(e) + ')'); }
        }
        await cargar();
        dibujarLista();
        resumen.textContent = fallos.length
          ? guardados + ' guardado(s). No se guardaron: ' + fallos.join('; ') + '.'
          : (guardados === 1 ? 'Adjunto agregado.' : guardados + ' adjuntos agregados.');
      } catch (e) {
        console.error('Actualizar adjuntos', e);
        resumen.textContent = 'Los adjuntos se procesaron, pero no se pudo actualizar la lista. Pulse «Recargar».';
        fallos.push('actualizar');
      } finally { aceptarBtn.disabled = false; cerrarBtn.disabled = false; }
      return fallos;
    }

    if (!S.adjuntosDisponibles) {
      Object.keys(botones).forEach(function (k) { botones[k].disabled = true; });
      resumen.textContent = 'Los adjuntos no están activos todavía en la base de datos. Ejecute la migración 0050 en Supabase y recargue la página.';
    }

    botones.pdf.addEventListener('click', function () { abrirPanel('pdf'); });
    botones.imagen.addEventListener('click', function () { abrirPanel('imagen'); });
    botones.enlace.addEventListener('click', function () { abrirPanel('enlace'); });
    botones.audio.addEventListener('click', function () { abrirPanel('audio'); });
    cerrarBtn.addEventListener('click', cerrarPanel);
    // Enter en estos campos no debe enviar la tarea completa.
    [titulo, enlace].forEach(function (c) {
      c.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); aceptarBtn.click(); } });
    });

    var procesando = false;
    async function agregarSeleccion(archivosElegidos) {
      if (procesando) { return; }
      var items = leerItems(archivosElegidos);
      if (!items) { return; }
      var libres = MAX_ADJUNTOS - cantidad();
      if (items.length > libres) {
        mostrarEstado(libres > 0 ? 'Solo caben ' + libres + ' adjuntos más en esta tarea.' : 'Esta tarea ya tiene ' + MAX_ADJUNTOS + ' adjuntos.', 'error');
        return;
      }
      procesando = true;
      var fallos = [];
      try {
        if (!t) {
          pendientes.push.apply(pendientes, items);
          dibujarLista();
          resumen.textContent = items.length === 1 ? 'Archivo listo. Se guardará al crear la tarea.' : items.length + ' archivos listos. Se guardarán al crear la tarea.';
        } else {
          fallos = await guardarLote(t.id, items);
        }
        if (fallos.length) { mostrarEstado('Revise lo que no se guardó.', 'error'); return; }
        if (tipo === 'enlace' || tipo === 'audio') { enlace.value = ''; titulo.value = ''; mostrarEstado('Enlace añadido. Puede agregar otro.', 'ok'); enlace.focus(); }
        else { archivo.value = ''; titulo.value = ''; cerrarPanel(); }
      } finally { procesando = false; }
    }
    aceptarBtn.addEventListener('click', function () { agregarSeleccion(); });
    archivo.addEventListener('change', function () {
      if (archivo.files && archivo.files.length) { agregarSeleccion(); }
    });
    zonaSoltar.addEventListener('click', function () { if (S.adjuntosDisponibles) { abrirPanel('pdf'); archivo.accept = '.pdf,.jpg,.jpeg,.png,.webp'; tipo = 'mixto'; archivo.click(); } });
    zonaSoltar.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zonaSoltar.click(); } });
    ['dragenter', 'dragover'].forEach(function (nombre) { zonaSoltar.addEventListener(nombre, function (e) { e.preventDefault(); zonaSoltar.classList.add('arrastrando'); }); });
    ['dragleave', 'drop'].forEach(function (nombre) { zonaSoltar.addEventListener(nombre, function (e) { e.preventDefault(); zonaSoltar.classList.remove('arrastrando'); }); });
    zonaSoltar.addEventListener('drop', function (e) {
      if (!S.adjuntosDisponibles || !e.dataTransfer || !e.dataTransfer.files.length) { return; }
      var archivos = Array.prototype.slice.call(e.dataTransfer.files);
      tipo = 'mixto';
      agregarSeleccion(archivos);
    });

    dibujarLista();
    return el('fieldset', { clase: 'adjuntos-tarea' }, [
      el('legend', { texto: 'Archivos y enlaces de la tarea' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Agregue PDF, imágenes o enlaces. Puede elegir varias imágenes a la vez y agregar varios enlaces.' }),
      el('div', { clase: 'cabecera-acciones' }, [botones.pdf, botones.imagen, botones.enlace, botones.audio]),
      zonaSoltar, panel, lista, contador, resumen
    ]);
  }

  function formTarea(t) {
    var pendientes = [];
    var b = (!t && S.borrador && (S.nuevaTarea === 'salon' || S.nuevaTarea === 'casa')) ? S.borrador : null;   // plantilla de tarea (etapa 4)
    var titulo = el('input', { type: 'text', maxlength: '120', required: true, value: t ? t.titulo : (b ? b.titulo : '') });
    var instr = el('textarea', { rows: '3', maxlength: '4000', value: t ? t.instrucciones : (b ? b.instrucciones : '') });
    var lectura = t ? /^LECTURA:\d+\n/.test(t.instrucciones || '') : S.nuevaTarea === 'lectura';
    // Práctica con chatbot: tarea en casa evaluada sola (PRACTICA:<meta>\n<indicaciones>), con el PDF de la clase.
    var practica = t ? /^PRACTICA:\d+\n/.test(t.instrucciones || '') : S.nuevaTarea === 'practica';
    var auto = lectura || practica;
    var TEXTO_PRACTICA = 'Practica con el chatbot usando el PDF de la clase.';
    var meta = el('input', {type:'number',min: practica ? '10' : '30',max: practica ? '100' : '300',required:auto,value: auto && t ? t.instrucciones.split('\n')[0].split(':')[1] : (practica ? '30' : '120')});
    if (auto && t) instr.value = t.instrucciones.split('\n').slice(1).join('\n');
    if (practica && instr.value.trim() === TEXTO_PRACTICA) { instr.value = ''; }
    var plazo = el('input', { type: 'datetime-local', value: t ? C.aInputFecha(t.fecha_limite) : '' });
    var usados = {};
    S.tareas.forEach(function (x) { if (x.evaluacion_id && (!t || x.id !== t.id)) { usados[x.evaluacion_id] = true; } });
    var opciones = [el('option', { value: '', texto: 'Sin nota (solo se revisa y se comenta)' })];
    S.evals.filter(function (e) { return !usados[e.id]; }).forEach(function (e) {
      opciones.push(el('option', { value: e.id, texto: etiquetaEval(e), selected: !!(t && t.evaluacion_id === e.id) }));
    });
    if (t && t.evaluacion_id && !evalPorId(t.evaluacion_id)) {
      opciones.push(el('option', { value: t.evaluacion_id, texto: 'Columna en la papelera de la libreta (se conserva el vínculo)', selected: true }));
    }
    // Cada tarea nueva tiene una columna de calificación independiente.
    if (!t) {
      opciones = [
        el('option', { value: '__crear_apreciacion__', texto: 'Apreciación — entra al promedio de la semana', selected: true }),
        el('option', { value: '__crear_escrito__', texto: 'Ejercicio escrito — nota propia de esta tarea' }),
        el('option', { value: '', texto: 'Sin nota' })
      ];
    } else {
      opciones.push(el('option', { value: '__crear_apreciacion__', texto: 'Apreciación — crear nota propia' }));
      opciones.push(el('option', { value: '__crear_escrito__', texto: 'Ejercicio escrito — crear nota propia' }));
    }
    var vinculo = el('select', null, opciones);
    if (b) { vinculo.value = b.tipo_nota === 'ejercicio_escrito' ? '__crear_escrito__' : (b.tipo_nota === 'sin_nota' ? '' : '__crear_apreciacion__'); }
    var ambito = t ? (t.ambito === 'casa' ? 'casa' : 'salon') : (S.nuevaTarea === 'casa' ? 'casa' : 'salon');
    var ambitoOriginal = ambito;
    if (auto) { ambito = 'casa'; if (!t) vinculo.value = '__crear_apreciacion__'; }
    var btnSalon = el('button', { type: 'button', texto: '🏫 En el salón' });
    var btnCasa = el('button', { type: 'button', texto: '🏠 En casa' });
    function pintarAmbito() {
      [[btnSalon, 'salon', '#1d4ed8;background:#dbeafe;color:#1e3a8a'], [btnCasa, 'casa', '#b45309;background:#fef3c7;color:#78350f']].forEach(function (x) {
        var activo = ambito === x[1];
        ('flex:1;min-width:130px;padding:12px;border-radius:10px;cursor:pointer;font-weight:700;border:2px solid ' + (activo ? x[2] : '#cbd5e1;background:white;color:#334155')).split(';').forEach(function (regla) { var i = regla.indexOf(':'); if (i > 0) x[0].style.setProperty(regla.slice(0,i), regla.slice(i+1)); });
        x[0].setAttribute('aria-pressed', String(activo));
      });
    }
    btnSalon.addEventListener('click', function () { ambito = 'salon'; pintarAmbito(); });
    btnCasa.addEventListener('click', function () { ambito = 'casa'; pintarAmbito(); });
    pintarAmbito();
    var controlAmbito = el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;' }, [btnSalon, btnCasa]);
    var bloqueaVinculo = t && (auto || !!t.tarea_compartida || S.entregas.some(function (e) { return e.tarea_id === t.id && e.estado === 'revisada'; }));
    if (bloqueaVinculo) { vinculo.disabled = true; }
    var enviar = el('button', { clase: 'boton boton-principal-chico', type: 'submit', texto: t ? 'Guardar cambios' : (practica ? 'Guardar práctica' : lectura ? 'Guardar lectura' : (ambito === 'casa' ? 'Guardar tarea en casa' : 'Guardar tarea en el salón')) });
    var controlNota = vinculo;
    if (!t && !auto) {
      // Mantener el select como fuente del valor que usa el guardado, pero mostrar botones de un clic.
      vinculo.style.display = 'none';
      var botonesNota = [
        ['__crear_apreciacion__', '⭐ Apreciación (promedio de la semana)', '#15803d;background:#dcfce7;color:#166534'],
        ['__crear_escrito__', '✏️ Ejercicio escrito', '#1d4ed8;background:#dbeafe;color:#1e3a8a'],
        ['', '○ Sin nota', '#475569;background:#e2e8f0;color:#334155']
      ].map(function (x) {
        var b = el('button', { type: 'button', texto: x[1] });
        b.addEventListener('click', function () { vinculo.value = x[0]; actualizarBotonesNota(); });
        return { boton: b, valor: x[0], estilo: x[2] };
      });
      function actualizarBotonesNota() {
        botonesNota.forEach(function (x) {
          var activo = vinculo.value === x.valor;
          ('flex:1;min-width:130px;padding:12px;border-radius:10px;cursor:pointer;font-weight:700;border:2px solid ' + (activo ? x.estilo : '#cbd5e1;background:white;color:#334155')).split(';').forEach(function (regla) { var i = regla.indexOf(':'); if (i > 0) x.boton.style.setProperty(regla.slice(0,i), regla.slice(i+1)); });
          x.boton.setAttribute('aria-pressed', String(activo));
        });
      }
      controlNota = el('div', null, [
        el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;' }, botonesNota.map(function (x) { return x.boton; })),
        vinculo
      ]);
      actualizarBotonesNota();
    }
    var hijos = [auto ? el('p', {texto: 'Clase: ' + ((S.plan.find(function(c){return c.id === (t ? t.clase_id : S.claseId);}) || {}).tema || 'Sin clase asignada — seleccione una clase arriba')}) : null, campo('Título', titulo), auto ? el('p', {texto: practica ? 'Tarea en casa · Apreciación de la semana · nota automática de 1 a 5' : 'Tarea 1 en casa · Apreciación de la semana'}) : t ? campo('Dónde se hace', controlAmbito) : el('h3', { clase: 'tipo-tarea-nueva', texto: lectura ? 'Nueva lectura evaluada' : (ambito === 'casa' ? 'Nueva tarea en casa' : 'Nueva tarea en el salón') }), campo(practica ? 'Enfoque para el chatbot (opcional): temas o tipo de preguntas' : lectura ? 'Texto para leer en voz alta' : 'Instrucciones', instr), practica ? campo('Preguntas bien contestadas necesarias (mínimo 10, recomendado 30)',meta) : lectura ? campo('Meta de palabras por minuto',meta) : null, practica ? el('p', {clase:'bloque-ayuda', texto:'El chatbot usa el PDF que subió en «Material de la clase». Al llegar a la meta, el estudiante recibe una nota de 1 a 5 según su precisión y entra a la apreciación de la semana.'}) : null, campo('Plazo (opcional)', plazo),
      auto ? null : campo('¿Qué tipo de nota es? (apreciación o ejercicio escrito)', controlNota)];
    if (bloqueaVinculo) { hijos.push(el('p', { clase: 'bloque-ayuda', texto: 'Se conserva el vínculo con la libreta de esta tarea automática, compartida o revisada.' })); }
    var rub = null;
    if (!auto) { rub = bloqueRubrica(t, b ? b.rubrica : null); hijos.push(rub.nodo); }
    if (!auto) { hijos.push(bloqueAdjuntos(t, pendientes)); }
    var acciones = [enviar];
    if (t) { acciones.push(boton('Cancelar', function () { S.editando = null; dibujar(); })); }
    hijos.push(el('div', { clase: 'cabecera-acciones' }, acciones));
    var f = el('form', { clase: 'formulario-clases' + (t ? ' formulario-edicion' : ' formulario-nueva') }, hijos);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (!titulo.value.trim()) { aviso('Escriba el título de la tarea.', 'error'); return; }
      if (lectura && !instr.value.trim()) { aviso('Escriba el texto de lectura.', 'error'); return; }
      if (lectura && instr.value.length > 3980) { aviso('La lectura supera 3980 caracteres.', 'error'); return; }
      if (practica && !(t ? t.clase_id : S.claseId)) { aviso('Seleccione una clase arriba. El chatbot usa el PDF de esa clase.', 'error'); return; }
      if (practica && (Number(meta.value) < 10 || Number(meta.value) > 100)) { aviso('La meta debe estar entre 10 y 100 preguntas.', 'error'); return; }
      if (practica && instr.value.length > 900) { aviso('El enfoque no puede superar 900 caracteres.', 'error'); return; }
      if (lectura && !(t ? t.clase_id : S.claseId)) { aviso('Seleccione una clase arriba. Si no existe, créela en Planificación.', 'error'); return; }
      if (!t && auto && !vinculo.value) { aviso('Seleccione Con nota.', 'error'); return; }
      var rubricaLeida = rub ? rub.leer() : null;
      if (rubricaLeida && rubricaLeida.error) { aviso(rubricaLeida.error, 'error'); return; }
      var rubricaFinal = rubricaLeida ? rubricaLeida.niveles : [];
      var rubricaCambio = !!rub && rub.cambio(rubricaFinal);
      var falloRubrica = null;
      var contenido = practica ? 'PRACTICA:' + Math.round(Number(meta.value)) + '\n' + (instr.value.trim() || TEXTO_PRACTICA) : lectura ? 'LECTURA:' + meta.value + '\n' + instr.value.trim() : instr.value;
      var iso = C.deInputFecha(plazo.value);
      // Una tarea de una clase (semana) con nota de apreciación NO crea columna propia: su nota entra al
      // desglose de esa semana y la libreta muestra una sola nota semanal (el promedio de sus actividades).
      var tieneClase = !!(t ? t.clase_id : S.claseId);
      var notaSemanal = vinculo.value === '__crear_apreciacion__' && tieneClase;
      var categoriaNueva = (vinculo.value === '__crear_apreciacion__' && !notaSemanal) ? 'apreciacion' : (vinculo.value === '__crear_escrito__' ? 'ejercicio_escrito' : null);
      var adjuntosNuevos = auto ? [] : pendientes.slice();
      function evalElegida() { return (!vinculo.value || vinculo.value.indexOf('__') === 0) ? null : vinculo.value; }
      var nuevaId = null;
      enviar.disabled = true;
      var ambitoElegido = auto ? 'casa' : ambito;
      var borradorUsado = S.borrador;
      if (!t) { S.nuevaTarea = false; S.borrador = null; }
      var guardada = await accion('Guardando tarea…', t ? 'Tarea actualizada.' : 'Tarea creada.', async function () {
        var g;
        if (categoriaNueva) {
          var clase = S.plan.find(function (c) { return c.id === (t ? t.clase_id : S.claseId); });
          var temaColumna = (clase ? 'Semana ' + clase.numero + ' · ' : '') + titulo.value.trim();
          var creada = await db.rpc('portal2027_crear_evaluacion', {
            p_asignacion: S.asig.id, p_trimestre: S.trimestreId,
            p_categoria: categoriaNueva, p_tema: temaColumna.slice(0, 120),
            p_tipo: categoriaNueva === 'apreciacion' ? 'Tarea' : ''
          });
          if (creada.error) { throw creada.error; }
          vinculo.appendChild(el('option', {value: creada.data, texto: 'Nota creada'}));
          vinculo.value = creada.data;
          // La columna nueva queda disponible aun si después falla guardar la tarea.
        }
        if (t) {
          g = await db.rpc('portal2027_actualizar_tarea', {
            p_id: t.id, p_version: t.version, p_titulo: titulo.value, p_instrucciones: contenido,
            p_fecha_limite: iso, p_limpiar_plazo: !iso,
            p_evaluacion: bloqueaVinculo ? null : evalElegida(), p_limpiar_evaluacion: !vinculo.value && !bloqueaVinculo,
            p_publicada: null, p_a_papelera: null
          });
        } else {
          g = await db.rpc('portal2027_crear_tarea_clase', {
            p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_titulo: titulo.value, p_instrucciones: contenido,
            p_fecha_limite: iso, p_evaluacion: evalElegida(), p_publicada: true, p_clase: S.claseId
          });
          if (!g.error) { nuevaId = g.data; }
        }
        if (g.error) { throw g.error; }
        var idTarea = t ? t.id : nuevaId;
        if (idTarea && (t ? ambitoElegido !== ambitoOriginal : ambitoElegido !== 'salon')) {
          var ra = await db.rpc('portal2027_definir_ambito_tarea', { p_id: idTarea, p_ambito: ambitoElegido });
          if (ra.error) { throw ra.error; }
        }
        if (idTarea && rubricaCambio) {
          var rr = await db.rpc('portal2027_guardar_rubrica', { p_tarea: idTarea, p_rubrica: rubricaFinal.length ? rubricaFinal : null });
          if (rr.error) { console.error('Guardar rúbrica', rr.error); falloRubrica = rr.error; }
        }
        S.editando = null;
      });
      if (falloRubrica) { aviso('La tarea se guardó, pero NO la rúbrica. ' + C.textoError(falloRubrica) + ' Si es la primera vez, falta ejecutar la migración 0119 en Supabase. Edite la tarea para volver a intentarlo.', 'error'); }
      if (!t && guardada === false) { S.nuevaTarea = practica ? 'practica' : lectura ? 'lectura' : ambitoElegido; S.borrador = borradorUsado; }   // si falló, el formulario sigue abierto con lo escrito
      // Tarea nueva: los adjuntos se suben después de crearla y se informa el resultado real.
      if (!t && nuevaId && adjuntosNuevos.length) {
        var fallidos = [];
        aviso('Subiendo ' + adjuntosNuevos.length + ' adjunto(s)…', 'info');
        for (var i = 0; i < adjuntosNuevos.length; i++) {
          try { await registrarAdjunto(nuevaId, adjuntosNuevos[i]); }
          catch (e) { console.error('Adjunto de tarea nueva', e); fallidos.push(adjuntosNuevos[i].titulo + ' (' + C.textoError(e) + ')'); }
        }
        try { await cargar(); dibujar(); }
        catch (e) { console.error('Actualizar tareas', e); aviso('La tarea se creó, pero no se pudo actualizar la pantalla. Pulse «Recargar».', 'error'); return; }
        if (fallidos.length) { aviso('La tarea se creó, pero no se guardaron: ' + fallidos.join('; ') + '. Agréguelos desde Editar.', 'error'); }
        else { aviso('Tarea creada con ' + adjuntosNuevos.length + ' adjunto(s).', 'ok'); }
      }
      enviar.disabled = false;
    });
    return f;
  }

  function cambiarTarea(t, cambios, ok) {
    accion('Guardando…', ok, async function () {
      var args = { p_id: t.id, p_version: t.version, p_titulo: null, p_instrucciones: null, p_fecha_limite: null, p_limpiar_plazo: false,
        p_evaluacion: null, p_limpiar_evaluacion: false, p_publicada: null, p_a_papelera: null };
      Object.keys(cambios).forEach(function (k) { args[k] = cambios[k]; });
      var g = await db.rpc('portal2027_actualizar_tarea', args);
      if (g.error) { throw g.error; }
    });
  }

  function resumenEntregas(t) {
    var hechas = S.entregas.filter(function (e) { return e.tarea_id === t.id; });
    var rev = hechas.filter(function (e) { return e.estado === 'revisada'; }).length;
    return hechas.length + ' de ' + S.mats.length + ' entregadas · ' + rev + ' revisadas';
  }
  // Barra de avance de entregas (elemento nativo <progress>, sin estilos en línea).
  function progresoEntregas(t) {
    var hechas = S.entregas.filter(function (e) { return e.tarea_id === t.id; }).length;
    return el('div', { clase: 'entregas-progreso' }, [
      el('progress', { max: String(Math.max(S.mats.length, 1)), value: String(hechas), 'aria-label': 'Entregas recibidas' }),
      el('span', { texto: resumenEntregas(t) })
    ]);
  }

  function resumenAdjuntosProfesor(t) {
    var archivos = adjuntosDeTarea(t.id);
    var bloque = el('div', { clase: 'tarea-materiales-profesor' }, [
      el('strong', { clase: 'tarea-materiales-titulo', texto: '📎 Materiales adjuntos (' + archivos.length + ')' })
    ]);
    if (!archivos.length) {
      bloque.appendChild(el('p', { clase: 'tarea-materiales-vacio', texto: 'Esta tarea no tiene PDF, imágenes ni enlaces adjuntos.' }));
      return bloque;
    }
    var lista = el('ul', { clase: 'tarea-materiales-lista' });
    archivos.forEach(function (a) {
      var tipo = a.tipo === 'pdf' ? '📕 PDF' : (a.tipo === 'imagen' ? '🖼️ Imagen' : '🔗 Enlace');
      var titulo = a.titulo || a.archivo_nombre || 'Archivo sin título';
      var detalle = a.archivo_nombre && a.archivo_nombre !== titulo ? a.archivo_nombre : '';
      var accion = a.tipo === 'enlace'
        ? C.enlace(a.enlace, C.esAudioEnlace(a) ? 'Descargar audio MP3' : 'Abrir enlace')
        : boton('Abrir archivo', function () { abrirAdjunto(a); });
      lista.appendChild(el('li', { clase: 'tarea-materiales-item' }, [
        el('span', { clase: 'tarea-materiales-tipo', texto: tipo }),
        el('span', { clase: 'tarea-materiales-nombre' }, [
          el('strong', { texto: titulo }),
          detalle ? el('small', { texto: detalle }) : null
        ]),
        accion
      ]));
    });
    bloque.appendChild(lista);
    return bloque;
  }

  function agruparJuegos(lista) {
    var grupos = new Map(), salida = [];
    lista.forEach(function(t) {
      var m = /^DUELO2027:/.test(t.instrucciones || '') && /^(.*) · (\d+)\. (.+)$/.exec(t.titulo);
      if (!m) { salida.push(t); return; }
      var k = [t.clase_id,t.ambito,m[1],!!t.eliminada_en].join('|');
      if (!grupos.has(k)) { var g={titulo:m[1],etapas:[]}; grupos.set(k,g); salida.push(g); }
      grupos.get(k).etapas.push(t);
    });
    return salida.map(function(g){ if(!g.etapas)return g; g.etapas.sort(function(a,b){return Number(/ · (\d+)\./.exec(a.titulo)[1])-Number(/ · (\d+)\./.exec(b.titulo)[1]);}); return Object.assign({},g.etapas[0],{titulo:g.titulo,etapas:g.etapas}); });
  }
  function panelJuego(t) {
    var etapas=t.etapas||[t], ids=etapas.map(x=>x.id), panel=el('div'), estadoJuego=el('p',{texto:'Cargando códigos y participación…'}), detalle=el('div');
    panel.append(estadoJuego,detalle);
    var btnCodigo=boton('Consultar código',()=>cargarJuego(false));
    async function cargarJuego(mostrar) {
      try {
        var r=await consultar(db.rpc('duelo_panel_profesor',{p_tareas:ids}));
        // Las prácticas autónomas no son sesiones de evaluación.
        var evaluadas = [...new Map((r.salas || []).filter(x=>x.code && !x.state?.practica).map(x=>[x.code,x])).values()];
        var vigentes = evaluadas.filter(x=>!x.state?.finished);
        var sala = vigentes[0] || evaluadas[0];
        btnCodigo.hidden = !sala;
        estadoJuego.textContent=(sala?'Código: '+sala.code+(sala.state?.finished?' (cerrado)':''):'Práctica libre sin código · Sin evaluación activa')+' · '+r.alumnos.filter(x=>x.estado==='Finalizado').length+' finalizados de '+r.alumnos.length;
        detalle.replaceChildren();
        if(vigentes.length>1) {
          detalle.appendChild(el('p',{texto:'Hay '+vigentes.length+' códigos de evaluación registrados como abiertos. No son ventanas del navegador. Seleccione únicamente los códigos que ya no utiliza.'}));
          vigentes.forEach(function(anterior){
            detalle.appendChild(boton('Cerrar código '+anterior.code,async function(){
              if(!window.confirm('¿Cerrar la evaluación '+anterior.code+'? Los estudiantes que estén jugando podrían perder su intento en curso. No se borrarán las notas guardadas.')) return;
              try {
                var actual=await consultar(db.from('duelo_salas').select('state,updated_at').eq('code',anterior.code).single());
                if(actual.state?.practica || actual.state?.finished){await cargarJuego(mostrar);return;}
                var cambio=db.from('duelo_salas').update({state:Object.assign({},actual.state,{finished:true}),updated_at:new Date().toISOString()}).eq('code',anterior.code);
                cambio=actual.updated_at==null?cambio.is('updated_at',null):cambio.eq('updated_at',actual.updated_at);
                var filas=await consultar(cambio.select('code'));
                if(!filas.length)throw Error('La sesión cambió o no tiene permiso para cerrarla. Vuelva a consultar.');
                await cargarJuego(mostrar);
              } catch(e){aviso(C.textoError(e),'error');}
            }));
          });
        }
        if(mostrar){ r.alumnos.forEach(x=>detalle.appendChild(el('p',{texto:x.nombre+' · '+x.estado+' · '+(x.puntos==null?'—':x.puntos+' puntos')+' · '+(x.nota==null?'—':Number(x.nota).toFixed(1))+(x.fecha?' · '+C.fechaHora(x.fecha):'') }))); }
      } catch(e){estadoJuego.textContent='No se pudo consultar: '+C.textoError(e);}
    }
    panel.appendChild(boton('Ver resultados y pendientes',()=>cargarJuego(true)));
    panel.appendChild(btnCodigo);
    panel.appendChild(boton('Editar preguntas',async function(){
      detalle.replaceChildren();
      for(var etapa of etapas){
        const id=etapa.id; const banco=await consultar(db.rpc('duelo_banco',{p_tarea:id}));
        const area=el('textarea',{rows:'8',clase:'ux-banco'}); area.value=banco.map(q=>[q.text,q.correct,...q.options.filter(o=>o!==q.correct)].join(' | ')).join('\n');
        detalle.append(el('h3',{texto:etapa.titulo}),area,boton('Guardar preguntas de esta etapa',async()=>{try{await consultar(db.rpc('duelo_editar_banco',{p_tarea:id,p_preguntas:area.value.split(/\r?\n/).filter(l=>l.trim()).map(l=>{const a=l.split('|').map(x=>x.trim()); if(a.length<2||a.some(x=>!x))throw Error('Revise las líneas'); const base=banco.find(q=>q.text===a[0])||banco[0]; if(a.length!==base.options.length+1||new Set(a.slice(1)).size!==a.length-1)throw Error('Revise cantidad de opciones y duplicados'); return {...base,text:a[0],correct:a[1],options:a.slice(1)};})})); aviso('Banco actualizado. Se aplica a nuevas sesiones.','ok');}catch(e){aviso(C.textoError(e),'error');}}));
      }
    }));
    cargarJuego(false); return panel;
  }
  function enfocarEdicion() {
    var f = zona.querySelector('.formulario-edicion');
    if (f) { f.scrollIntoView({block:'nearest'}); var campo = f.querySelector('input:not([disabled]), textarea'); if (campo) campo.focus({preventScroll:true}); }
  }
  // Edición de actividades automáticas: no alterar sus identificadores ni vínculos.
  function editorEspecial(t, ficha) {
    var partes = !ficha && /^(.* · \d+\. )(.+)$/.exec(t.titulo);
    var prefijo = ficha ? 'FICHA2027:' : (/^DUELO2027:\s*PRACTICA/i.test(t.instrucciones || '') ? 'DUELO2027: PRACTICA' : 'DUELO2027:');
    var titulo = el('input',{type:'text',required:true,maxlength:String(120-(partes ? partes[1].length : 0)),value:partes ? partes[2] : t.titulo,disabled:ficha});
    var texto = el('textarea',{rows:'4',maxlength:String(4000-prefijo.length-1),value:(t.instrucciones || '').slice(prefijo.length).trim()});
    var guardar = el('button',{type:'submit',clase:'boton boton-principal-chico',texto:'Guardar cambios'});
    var f = el('form',{clase:'formulario-clases formulario-edicion'},[
      el('h3',{texto:ficha ? 'Editar ficha automática' : 'Editar actividad: '+t.titulo}),
      campo('Título'+(partes ? ' de la etapa' : ''),titulo),campo('Instrucciones',texto),
      el('p',{clase:'bloque-ayuda',texto:ficha ? 'El título fijo identifica la ficha y conserva su nota automática.' : 'Se conserva el nombre del circuito, el número de etapa, el modo de juego y sus notas.'}),
      el('div',{clase:'cabecera-acciones'},[guardar,boton('Cancelar',function(){S.editando=null;dibujar();})])]);
    f.addEventListener('submit',async function(e){e.preventDefault(); if(!titulo.value.trim())return; guardar.disabled=true;
      await accion('Guardando cambios…','Actividad actualizada.',async function(){
        await consultar(db.rpc('portal2027_actualizar_tarea',{p_id:t.id,p_version:t.version,p_titulo:ficha ? null : (partes ? partes[1] : '')+titulo.value.trim(),p_instrucciones:prefijo+' '+texto.value.trim(),p_fecha_limite:null,p_limpiar_plazo:false,p_evaluacion:null,p_limpiar_evaluacion:false,p_publicada:null,p_a_papelera:null})); S.editando=null;
      }); guardar.disabled=false;
    }); return f;
  }
  function tarjetaTarea(t, numero, selectorJuego) {
    if (/^DUELO2027:/.test(t.instrucciones || '')) {
      var eliminado = !!t.eliminada_en;
      var etapas = t.etapas || [t];
      function cambiarGrupo(cambios, mensaje){ accion('Guardando…',mensaje,async()=>{for(const x of etapas){await consultar(db.rpc('portal2027_actualizar_tarea',Object.assign({p_id:x.id,p_version:x.version,p_titulo:null,p_instrucciones:null,p_fecha_limite:null,p_limpiar_plazo:false,p_evaluacion:null,p_limpiar_evaluacion:false,p_publicada:null,p_a_papelera:null},cambios)));}}); }
      var opcionesJuego = [];
      if (!eliminado) {
        opcionesJuego.push(boton(S.editando === t.id ? 'Cerrar edición' : '✏️ Editar tarea', function(){S.editando=S.editando===t.id?null:t.id;dibujar();enfocarEdicion();},'boton-relleno editar-tarea-visible'));
        opcionesJuego.push(el('a', {texto:'🎮 Abrir juego', href:P.raiz+'duelo-cientifico.html?tarea='+encodeURIComponent(t.id), target:'_blank', rel:'noopener'}));
        opcionesJuego.push(boton(t.publicada ? 'Ocultar' : 'Publicar', function () {
          cambiarGrupo({p_publicada: !t.publicada}, t.publicada ? 'Juego oculto.' : 'Juego publicado.');
        }));
      }
      opcionesJuego.push(boton(eliminado ? 'Restaurar' : '🗑 Eliminar juego', function () {
        if (!eliminado && !window.confirm('¿Enviar este juego a la papelera? Se quitará de los salones vinculados. Si tiene calificaciones, el sistema impedirá eliminarlo.')) return;
        cambiarGrupo({p_a_papelera: !eliminado}, eliminado ? 'Juego restaurado sin notas anteriores.' : 'Juego enviado a la papelera.');
      }, eliminado ? '' : 'boton-peligro'));
      return el('li', {clase:'tarjeta-clase tarjeta-columna tarjeta-tarea'}, [
        selectorJuego || null,
        el('h3', {texto:'Tarea '+(numero||'—')+' · '+t.titulo+(t.etapas?' · '+etapas.length+' etapas':'')}),
        !eliminado ? panelJuego(t) : null,
        chip(eliminado ? 'En papelera' : (t.publicada ? 'Visible' : 'Oculto'), eliminado ? 'rojo' : (t.publicada ? 'verde' : 'gris')),
        el('div', {clase:'cabecera-acciones tarea-acciones'}, opcionesJuego),
        !eliminado && S.editando === t.id ? el('div',null,etapas.map(function(x){return editorEspecial(x,false);})) : null
      ]);
    }
    if (/^FICHA2027:/.test(t.instrucciones || '')) {
      var notas = S.notasFicha[t.id] || [];
      return el('li',{clase:'tarjeta-clase tarjeta-columna tarjeta-tarea'},[
        el('h3',{texto:'Tarea '+numero+' · '+t.titulo}),
        chip('Apreciación 1 · automática','verde'),
        !t.eliminada_en ? boton(S.editando===t.id?'Cerrar edición':'✏️ Editar tarea',function(){S.editando=S.editando===t.id?null:t.id;dibujar();enfocarEdicion();},'boton-relleno editar-tarea-visible') : null,
        !t.eliminada_en && S.editando===t.id ? editorEspecial(t,true) : null,
        el('p',{texto:t.instrucciones.replace(/^FICHA2027: /,'')}),
        el('p',{texto:'No requiere archivos. La nota se actualiza al guardar la ficha.'}),
        el('ul',null,S.mats.map(function(m){var n=notas.find(function(x){return x.matricula_id===m.id;});return el('li',{texto:nombreEst(m)+' · '+(n && n.valor!=null ? Number(n.valor).toFixed(1)+' / 5'+(Number(n.valor)===5?' · Completa':' · Calificada (puede completar datos)'):'Pendiente')});}))
      ]);
    }
    var enPapelera = !!t.eliminada_en;
    var ev = t.evaluacion_id ? evalPorId(t.evaluacion_id) : null;
    var nAdj = adjuntosDeTarea(t.id).length;
    var chips = [
      t.ambito === 'casa' ? chip('🏠 En casa', 'ambar') : chip('🏫 En el salón', 'azul'),
      chip(enPapelera ? 'En papelera' : (t.publicada ? '👁️ Visible' : '📝 Borrador'), enPapelera ? 'rojo' : (t.publicada ? 'verde' : 'gris')),
      t.fecha_limite ? chip('📅 Plazo: ' + C.fechaHora(t.fecha_limite), 'azul') : chip('Sin plazo', 'gris'),
      t.tarea_compartida ? chip('Compartida con otros salones','verde') : null,
      t.evaluacion_id ? chip('⭐ ' + (ev ? etiquetaEval(ev) : 'columna en papelera'), 'ambar') : null,
      nAdj ? chip('📎 ' + nAdj + (nAdj === 1 ? ' adjunto' : ' adjuntos'), 'gris') : null,
      tieneRubrica(t) ? chip('📋 Con rúbrica', 'verde') : null,
      S.filtroSemana === 'todas' ? chip(claseDeTarea(t) ? 'Clase ' + claseDeTarea(t).numero : 'Sin clase', 'azul') : null
    ];
    var acciones = [selectorMover(t, 'tarea')];
    if (!enPapelera) {
      acciones.unshift(boton(S.abierta === t.id ? '✖ Cerrar entregas' : '📥 Ver entregas', function () {
        S.abierta = S.abierta === t.id ? null : t.id; S.revisando = null; dibujar();
      }, 'boton-relleno'));
      if (!/^(LECTURA|PRACTICA):\d+\n/.test(t.instrucciones || '')) {
        acciones.unshift(boton(S.calificando === t.id ? '✖ Cerrar notas' : '📝 Poner notas', function () { abrirCalificar(t); }, 'boton-relleno'));
      }
      acciones.unshift(boton(S.editando === t.id ? '✖ Cerrar edición' : '✏️ Editar tarea', function () { S.editando = S.editando === t.id ? null : t.id; dibujar(); enfocarEdicion(); }, 'boton-relleno editar-tarea-visible'));
      acciones.push(boton(t.publicada ? 'Ocultar' : 'Publicar', function () {
        cambiarTarea(t, { p_publicada: !t.publicada }, t.publicada ? 'Tarea oculta.' : 'Tarea publicada.');
      }));
      acciones.push(botonCopiar('Copiar alumnos'));
      if (C.tareaDuplicable(t)) {
        acciones.push(boton('⧉ Duplicar', function () { S.panelTarea = S.panelTarea && S.panelTarea.id === t.id && S.panelTarea.tipo === 'duplicar' ? null : { id: t.id, tipo: 'duplicar' }; dibujar(); }));
        acciones.push(boton('💾 Guardar como plantilla', function () { S.panelTarea = S.panelTarea && S.panelTarea.id === t.id && S.panelTarea.tipo === 'plantilla' ? null : { id: t.id, tipo: 'plantilla' }; dibujar(); }));
      }
    }
    var tieneNota = S.entregas.some(function(e){return e.tarea_id===t.id && e.nota_profesor!=null;});
    if (!enPapelera && tieneNota) { acciones.push(chip('🔒 Tarea calificada · protegida','verde')); }
    else acciones.push(boton(enPapelera ? 'Restaurar' : 'A la papelera', async function () {
      if (!enPapelera) {
        try { if (await consultar(db.rpc('portal2027_tarea_tiene_notas',{p_tarea:t.id}))) { window.alert('No se puede eliminar: ya tiene notas en este u otro salón.'); return; } }
        catch(e){window.alert('No se pudo verificar la protección: '+C.textoError(e));return;}
      }
      if (!enPapelera && !window.confirm('¿Enviar esta tarea a la papelera? Si está compartida, se enviará a la papelera en los salones del mismo grado, materia y profesor. Solo se permite eliminar tareas sin calificaciones.')) { return; }
      cambiarTarea(t, { p_a_papelera: !enPapelera }, enPapelera ? 'Tarea restaurada sin calificaciones anteriores.' : 'Tarea sin calificaciones enviada a la papelera.');
    }, enPapelera ? '' : 'boton-peligro'));

    var hijos = [
      el('div', { clase: 'tarea-titulo-fila' }, [el('span', { clase: 'tarea-numero-prof', texto: (numero ? 'Tarea ' + numero : 'En papelera') }), el('strong', { clase: 'tarea-titulo-prof', texto: t.titulo })]),
      el('div', { clase: 'tarea-chips' }, chips),
      t.instrucciones ? el('details', { clase: 'tarea-instrucciones' }, [el('summary', { texto: 'Ver instrucciones' }), el('p', { clase: 'tarea-texto', texto: t.instrucciones.replace(/^(LECTURA|PRACTICA):\d+\n/, '') })]) : null,
      tieneRubrica(t) ? el('details', { clase: 'tarea-instrucciones' }, [el('summary', { texto: 'Ver rúbrica' }), tablaRubrica(t.rubrica)]) : null,
      /^(LECTURA|PRACTICA):\d+\n/.test(t.instrucciones || '') && !nAdj ? null : resumenAdjuntosProfesor(t),
      progresoEntregas(t),
      el('div', { clase: 'cabecera-acciones tarea-acciones' }, acciones.filter(function (a) { return a.classList.contains('boton-relleno'); }).concat([menuUX('⋯ Más opciones', acciones.filter(function (a) { return !a.classList.contains('boton-relleno'); }))]))
    ];
    if (S.editando === t.id) { hijos.push(formTarea(t)); }
    if (S.panelTarea && S.panelTarea.id === t.id && !enPapelera) { hijos.push(panelAccionTarea(t)); }
    if (S.calificando === t.id && !enPapelera) { hijos.push(panelCalificar(t)); }
    if (S.abierta === t.id && !enPapelera) { hijos.push(tablaEntregas(t)); }
    return el('li', { clase: 'tarjeta-clase tarjeta-columna tarjeta-tarea' }, hijos);
  }

  /* ---------- etapa 4: duplicar tarea y plantillas de tarea ---------- */
  function claseDeTarea(t) { return S.plan.filter(function (c) { return c.id === t.clase_id; })[0] || null; }
  function errorPlantillaTarea(e) {
    var base = C.textoError(e);
    return /does not exist|schema cache|Could not find the function/i.test(String((e && e.message) || '')) ? base + ' (Si es la primera vez, falta ejecutar la migración 0121 en Supabase.)' : base;
  }

  // Panel que se abre dentro de la tarjeta: «Duplicar» o «Guardar como plantilla».
  function panelAccionTarea(t) {
    var cerrar = boton('Cancelar', function () { S.panelTarea = null; dibujar(); });
    if (S.panelTarea.tipo === 'duplicar') {
      var destino = el('select', { 'aria-label': 'Clase de destino' }, [el('option', { value: '', texto: 'Sin clase asignada', selected: !t.clase_id })].concat(S.plan.map(function (c) {
        return el('option', { value: c.id, texto: nombreBloque(c.numero) + ' · Semana ' + c.numero + ' · ' + c.tema, selected: t.clase_id === c.id });
      })));
      var crear = el('button', { clase: 'boton boton-principal-chico', type: 'button', texto: 'Crear copia' });
      crear.addEventListener('click', async function () {
        var claseDestino = destino.value || null;
        var clase = S.plan.filter(function (c) { return c.id === claseDestino; })[0] || null;
        var categoria = C.columnaParaCopia(C.tipoNotaTarea(t, t.evaluacion_id ? evalPorId(t.evaluacion_id) : null), !!claseDestino);
        var titulo = C.tituloCopia(t.titulo, claseDestino === (t.clase_id || null));
        var donde = clase ? 'Clase ' + clase.numero : 'Sin clase asignada';
        var falloRubrica = null;
        crear.disabled = true;
        var ok = await accion('Duplicando…', 'Copia creada como borrador en «' + donde + '». Revísela, agregue sus archivos y publíquela cuando esté lista.', async function () {
          var evalId = null;
          if (categoria) {
            var creada = await db.rpc('portal2027_crear_evaluacion', {
              p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_categoria: categoria,
              p_tema: ((clase ? 'Semana ' + clase.numero + ' · ' : '') + titulo).slice(0, 120),
              p_tipo: categoria === 'apreciacion' ? 'Tarea' : ''
            });
            if (creada.error) { throw creada.error; }
            evalId = creada.data;
          }
          var g = await db.rpc('portal2027_crear_tarea_clase', {
            p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_titulo: titulo, p_instrucciones: t.instrucciones || '',
            p_fecha_limite: null, p_evaluacion: evalId, p_publicada: false, p_clase: claseDestino
          });
          if (g.error) { throw g.error; }
          if (t.ambito === 'casa') {
            var ra = await db.rpc('portal2027_definir_ambito_tarea', { p_id: g.data, p_ambito: 'casa' });
            if (ra.error) { throw ra.error; }
          }
          if (tieneRubrica(t)) {
            var rr = await db.rpc('portal2027_guardar_rubrica', { p_tarea: g.data, p_rubrica: copiarNiveles(t.rubrica) });
            if (rr.error) { console.error('Copiar rúbrica', rr.error); falloRubrica = rr.error; }
          }
        });
        if (ok) { S.panelTarea = null; dibujar(); }
        if (ok && falloRubrica) { aviso('La copia se creó, pero NO la rúbrica. ' + C.textoError(falloRubrica) + ' Edite la copia para agregarla.', 'error'); }
        crear.disabled = false;
      });
      return el('div', { clase: 'panel-tarea-accion' }, [
        el('h3', { texto: 'Duplicar «' + t.titulo + '»' }),
        el('p', { clase: 'bloque-ayuda', texto: 'Se copian el título, las instrucciones, el ámbito, el tipo de nota y la rúbrica. La copia queda como borrador, sin plazo y sin archivos adjuntos (agréguelos con «Editar»). No se copian entregas ni notas.' }),
        campo('Copiar a la clase', destino),
        el('div', { clase: 'cabecera-acciones' }, [crear, cerrar])
      ]);
    }
    var nombre = el('input', { type: 'text', maxlength: '80', value: String(t.titulo || '').slice(0, 80) });
    var guardarPl = el('button', { clase: 'boton boton-principal-chico', type: 'button', texto: 'Guardar plantilla' });
    guardarPl.addEventListener('click', async function () {
      var nom = nombre.value.trim();
      if (!nom) { aviso('Escriba un nombre para la plantilla.', 'error'); nombre.focus(); return; }
      var tipo = C.tipoNotaTarea(t, t.evaluacion_id ? evalPorId(t.evaluacion_id) : null);
      var datos = { nombre: nom, titulo: t.titulo, instrucciones: t.instrucciones || '', ambito: t.ambito === 'casa' ? 'casa' : 'salon', tipo_nota: tipo, rubrica: tieneRubrica(t) ? copiarNiveles(t.rubrica) : null };
      guardarPl.disabled = true;
      aviso('Guardando plantilla…', 'info');
      try {
        var r = await db.rpc('portal2027_guardar_plantilla_tarea', { p_nombre: datos.nombre, p_titulo: datos.titulo, p_instrucciones: datos.instrucciones, p_ambito: datos.ambito, p_tipo_nota: datos.tipo_nota, p_rubrica: datos.rubrica });
        if (r.error) { throw r.error; }
        if (S.plantillasTarea) { S.plantillasTarea = [Object.assign({ id: r.data }, datos)].concat(S.plantillasTarea); }
        S.panelTarea = null; dibujar();
        aviso('Plantilla «' + nom + '» guardada. Búsquela en «➕ Tarea…» > «Empezar desde una plantilla».', 'ok');
      } catch (e) { console.error('Guardar plantilla de tarea', e); aviso('No se guardó la plantilla. ' + errorPlantillaTarea(e), 'error'); guardarPl.disabled = false; }
    });
    return el('div', { clase: 'panel-tarea-accion' }, [
      el('h3', { texto: 'Guardar «' + t.titulo + '» como plantilla' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Guarda el título, las instrucciones, el ámbito, el tipo de nota y la rúbrica para crear otras tareas parecidas. Los archivos adjuntos y el plazo no se guardan.' }),
      campo('Nombre de la plantilla', nombre),
      el('div', { clase: 'cabecera-acciones' }, [guardarPl, cerrar])
    ]);
  }

  // Selector «Empezar desde una plantilla» sobre el formulario de tarea nueva (salón o casa).
  function selectorPlantillaTarea() {
    var sel = el('select', { 'aria-label': 'Plantilla de tarea' });
    var mensaje = el('p', { clase: 'bloque-ayuda', role: 'status' });
    var usar = boton('Usar plantilla', function () {
      var p = (S.plantillasTarea || []).filter(function (x) { return x.id === sel.value; })[0];
      if (!p) { return; }
      S.borrador = p; S.nuevaTarea = p.ambito === 'casa' ? 'casa' : 'salon'; dibujar();
    }, 'boton-relleno');
    var borrar = boton('🗑 Borrar plantilla', async function () {
      var p = (S.plantillasTarea || []).filter(function (x) { return x.id === sel.value; })[0];
      if (!p || !window.confirm('¿Borrar la plantilla «' + p.nombre + '»? Las tareas ya creadas no cambian.')) { return; }
      try {
        var r = await db.rpc('portal2027_borrar_plantilla_tarea', { p_id: p.id });
        if (r.error) { throw r.error; }
        S.plantillasTarea = S.plantillasTarea.filter(function (x) { return x.id !== p.id; });
        llenar(); mensaje.textContent = 'Plantilla borrada.';
      } catch (e) { console.error('Borrar plantilla de tarea', e); mensaje.textContent = 'No se borró. ' + errorPlantillaTarea(e); }
    }, 'boton-peligro');
    function llenar() {
      sel.textContent = '';
      sel.appendChild(el('option', { value: '', texto: S.plantillasTarea ? (S.plantillasTarea.length ? 'Elegir una plantilla…' : 'Aún no tiene plantillas guardadas') : 'Cargando plantillas…' }));
      (S.plantillasTarea || []).forEach(function (p) { sel.appendChild(el('option', { value: p.id, texto: '⭐ ' + p.nombre + (p.ambito === 'casa' ? ' · en casa' : ' · en el salón') })); });
      usar.disabled = borrar.disabled = !sel.value;
    }
    sel.addEventListener('change', function () { usar.disabled = borrar.disabled = !sel.value; });
    llenar();
    if (!S.plantillasTarea) {
      Promise.resolve(db.rpc('portal2027_mis_plantillas_tarea')).then(function (r) {
        if (r.error) { throw r.error; }
        S.plantillasTarea = r.data || []; llenar();
      }).catch(function (e) {
        console.error('Plantillas de tarea', e);
        mensaje.textContent = 'No se pudieron cargar sus plantillas. ' + errorPlantillaTarea(e);
      });
    }
    if (S.borrador) {
      mensaje.textContent = 'Plantilla «' + S.borrador.nombre + '» aplicada. Cambie lo que necesite antes de crear la tarea.';
    }
    var fila = [campo('Empezar desde una plantilla (opcional; elíjala antes de escribir)', sel), usar, borrar];
    if (S.borrador) { fila.push(boton('Quitar plantilla', function () { S.borrador = null; dibujar(); })); }
    return el('div', { clase: 'plantilla-tarea' }, [el('div', { clase: 'plantilla-tarea-fila' }, fila), mensaje]);
  }

  /* ---------- rúbrica por tarea (etapa 2) ---------- */
  var PLANTILLAS_RUBRICA = [
    { id: 'b0', nombre: 'Esquema en el cuaderno (MEDUCA 1–5)', niveles: [
      { nota: '5.0', nombre: 'Excelente', descripcion: 'Esquema completo (títulos, 8 pasos y vocabulario), respeta recuadros, flechas y colores, letra legible, sin errores ortográficos, limpio y entregado a tiempo.' },
      { nota: '4.0–4.9', nombre: 'Bueno', descripcion: 'Esquema completo y ordenado con uso de colores y recuadros, pero presenta detalles menores (alguna falta de ortografía, poco color o leve desorden).' },
      { nota: '3.0–3.9', nombre: 'Satisfactorio', descripcion: 'Esquema copiado casi completo, pero le falta estructura visual (sin recuadros, flechas o colores), letra poco cuidada o entrega fuera de tiempo.' },
      { nota: '2.0–2.9', nombre: 'Por mejorar', descripcion: 'Esquema incompleto (faltan pasos del método científico o el vocabulario), desordenado o muy descuidado en presentación.' },
      { nota: '1.0–1.9', nombre: 'Insuficiente', descripcion: 'No entregó la tarea, copió solo el título o presentó un trabajo ilegible e incompleto.' }
    ] },
    { id: 'b1', nombre: 'Genérica MEDUCA 1–5', niveles: [
      { nota: '5.0', nombre: 'Excelente', descripcion: 'Cumple todo lo pedido, con orden y limpieza, sin errores y entregado a tiempo.' },
      { nota: '4.0–4.9', nombre: 'Bueno', descripcion: 'Cumple lo pedido con detalles menores (ortografía, orden o presentación).' },
      { nota: '3.0–3.9', nombre: 'Satisfactorio', descripcion: 'Cumple lo básico, pero le faltan partes o cuidado en la presentación.' },
      { nota: '2.0–2.9', nombre: 'Por mejorar', descripcion: 'Trabajo incompleto o desordenado; faltan partes importantes.' },
      { nota: '1.0–1.9', nombre: 'Insuficiente', descripcion: 'No entregó, o el trabajo es ilegible o casi vacío.' }
    ] }
  ];
  var MAX_NIVELES_RUBRICA = 6;

  function copiarNiveles(lista) {
    return (Array.isArray(lista) ? lista : []).map(function (x) {
      return { nota: String(x.nota || ''), nombre: String(x.nombre || ''), descripcion: String(x.descripcion || '') };
    });
  }
  function tieneRubrica(t) { return !!t && Array.isArray(t.rubrica) && t.rubrica.length > 0; }
  // Tabla de solo lectura: la ve el profesor en la tarea y en el panel de notas.
  function tablaRubrica(niveles) {
    return el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos tabla-rubrica' }, [
      el('thead', null, [el('tr', null, ['Nota', 'Nivel', 'Qué se revisará'].map(function (h) { return el('th', { scope: 'col', texto: h }); }))]),
      el('tbody', null, niveles.map(function (n) {
        return el('tr', null, [el('td', { clase: 'rubrica-nota', texto: n.nota }), el('td', { clase: 'rubrica-nivel-nombre', texto: n.nombre }), el('td', { texto: n.descripcion })]);
      }))
    ])]);
  }

  // Editor de rúbrica dentro del formulario de la tarea. leer() valida; cambio() dice si hay que guardar.
  function bloqueRubrica(t, precargada) {
    var niveles = copiarNiveles(precargada || (t ? t.rubrica : []));
    var inicial = JSON.stringify(copiarNiveles(t ? t.rubrica : []));
    var lista = el('div', { clase: 'rubrica-niveles' });
    var mensaje = el('p', { clase: 'bloque-ayuda', role: 'status' });
    var selPlantilla = el('select', { 'aria-label': 'Plantilla de rúbrica' });
    var nombrePlantilla = el('input', { type: 'text', maxlength: '80', placeholder: 'Nombre para guardar esta rúbrica' });
    var btnAgregar = boton('➕ Agregar nivel', function () { niveles.push({ nota: '', nombre: '', descripcion: '' }); dibujarNiveles(); });
    var btnQuitarTodo = boton('Quitar rúbrica', function () { niveles = []; dibujarNiveles(); });
    var btnBorrar = boton('🗑 Borrar plantilla elegida', borrarPlantilla, 'boton-peligro');
    var btnGuardarPl = boton('💾 Guardar como plantilla', guardarPlantilla);
    var cargando = false;

    function limpias() {
      return niveles.filter(function (n) { return (n.nota + n.nombre + n.descripcion).trim() !== ''; }).map(function (n) {
        return { nota: n.nota.trim(), nombre: n.nombre.trim(), descripcion: n.descripcion.trim() };
      });
    }
    function validar() {
      var l = limpias();
      if (l.length > MAX_NIVELES_RUBRICA) { return { error: 'La rúbrica puede tener hasta ' + MAX_NIVELES_RUBRICA + ' niveles.' }; }
      for (var i = 0; i < l.length; i++) {
        if (!l[i].nombre || !l[i].descripcion) { return { error: 'En la rúbrica, el nivel ' + (i + 1) + ' necesita nombre y descripción (o quítelo).' }; }
      }
      return { niveles: l };
    }
    function dibujarNiveles() {
      lista.textContent = '';
      niveles.forEach(function (n, i) {
        var nota = el('input', { type: 'text', maxlength: '12', value: n.nota, placeholder: '4.0–4.9', 'aria-label': 'Nota del nivel ' + (i + 1) });
        var nombre = el('input', { type: 'text', maxlength: '40', value: n.nombre, placeholder: 'Bueno', 'aria-label': 'Nombre del nivel ' + (i + 1) });
        var desc = el('textarea', { rows: '3', maxlength: '400', value: n.descripcion, 'aria-label': 'Qué se revisará en el nivel ' + (i + 1) });
        nota.addEventListener('input', function () { n.nota = nota.value; });
        nombre.addEventListener('input', function () { n.nombre = nombre.value; });
        desc.addEventListener('input', function () { n.descripcion = desc.value; });
        var quitar = el('button', { clase: 'boton-quitar', type: 'button', texto: '✕', title: 'Quitar este nivel', 'aria-label': 'Quitar el nivel ' + (i + 1), onclick: function () { niveles.splice(i, 1); dibujarNiveles(); } });
        lista.appendChild(el('div', { clase: 'rubrica-nivel' }, [
          el('div', { clase: 'rubrica-nivel-cab' }, [campo('Nota', nota), campo('Nivel', nombre), quitar]),
          campo('Qué revisará el profesor', desc)
        ]));
      });
      if (!niveles.length) { lista.appendChild(el('p', { clase: 'vacio-texto', texto: 'Sin rúbrica. Elija una plantilla o agregue niveles.' })); }
      btnAgregar.disabled = niveles.length >= MAX_NIVELES_RUBRICA;
      btnQuitarTodo.disabled = !niveles.length;
    }
    function dibujarPlantillas() {
      var actual = selPlantilla.value;
      selPlantilla.textContent = '';
      selPlantilla.appendChild(el('option', { value: '', texto: 'Elegir una plantilla…' }));
      PLANTILLAS_RUBRICA.forEach(function (p) { selPlantilla.appendChild(el('option', { value: p.id, texto: p.nombre })); });
      (S.plantillasRubrica || []).forEach(function (p) { selPlantilla.appendChild(el('option', { value: 's:' + p.id, texto: '⭐ ' + p.nombre })); });
      selPlantilla.value = actual;
      if (selPlantilla.value !== actual) { selPlantilla.value = ''; }
      btnBorrar.disabled = selPlantilla.value.indexOf('s:') !== 0;
    }
    function plantillaElegida() {
      var v = selPlantilla.value;
      var lista2 = PLANTILLAS_RUBRICA.concat((S.plantillasRubrica || []).map(function (p) { return { id: 's:' + p.id, nombre: p.nombre, niveles: p.niveles }; }));
      return lista2.filter(function (p) { return p.id === v; })[0] || null;
    }
    async function cargarPlantillas() {
      if (S.plantillasRubrica || cargando) { return; }
      cargando = true;
      try {
        var r = await db.rpc('portal2027_mis_plantillas_rubrica');
        if (r.error) { throw r.error; }
        S.plantillasRubrica = r.data || [];
        dibujarPlantillas();
      } catch (e) {
        console.error('Plantillas de rúbrica', e);
        mensaje.textContent = 'No se pudieron cargar sus plantillas guardadas. Las plantillas MEDUCA sí funcionan.';
      } finally { cargando = false; }
    }
    selPlantilla.addEventListener('change', function () {
      var p = plantillaElegida();
      btnBorrar.disabled = selPlantilla.value.indexOf('s:') !== 0;
      if (!p) { return; }
      if (limpias().length && !window.confirm('¿Reemplazar los niveles actuales por «' + p.nombre + '»?')) { selPlantilla.value = ''; btnBorrar.disabled = true; return; }
      niveles = copiarNiveles(p.niveles);
      mensaje.textContent = 'Plantilla cargada. Puede cambiar cualquier texto antes de guardar la tarea.';
      dibujarNiveles();
    });
    async function guardarPlantilla() {
      var v = validar();
      if (v.error) { mensaje.textContent = v.error; return; }
      if (!v.niveles.length) { mensaje.textContent = 'Escriba al menos un nivel antes de guardar la plantilla.'; return; }
      var nom = nombrePlantilla.value.trim();
      if (!nom) { mensaje.textContent = 'Escriba un nombre para la plantilla.'; nombrePlantilla.focus(); return; }
      btnGuardarPl.disabled = true;
      try {
        var r = await db.rpc('portal2027_guardar_plantilla_rubrica', { p_nombre: nom, p_niveles: v.niveles });
        if (r.error) { throw r.error; }
        S.plantillasRubrica = [{ id: r.data, nombre: nom, niveles: v.niveles }].concat(S.plantillasRubrica || []);
        nombrePlantilla.value = '';
        dibujarPlantillas();
        mensaje.textContent = 'Plantilla «' + nom + '» guardada. Ya puede usarla en otras tareas.';
      } catch (e) { console.error('Guardar plantilla', e); mensaje.textContent = 'No se guardó la plantilla. ' + C.textoError(e); }
      finally { btnGuardarPl.disabled = false; }
    }
    async function borrarPlantilla() {
      var v = selPlantilla.value;
      if (v.indexOf('s:') !== 0) { return; }
      var id = v.slice(2);
      var p = (S.plantillasRubrica || []).filter(function (x) { return x.id === id; })[0];
      if (!window.confirm('¿Borrar la plantilla «' + (p ? p.nombre : '') + '»? Las tareas que ya la usan no cambian.')) { return; }
      try {
        var r = await db.rpc('portal2027_borrar_plantilla_rubrica', { p_id: id });
        if (r.error) { throw r.error; }
        S.plantillasRubrica = (S.plantillasRubrica || []).filter(function (x) { return x.id !== id; });
        selPlantilla.value = '';
        dibujarPlantillas();
        mensaje.textContent = 'Plantilla borrada.';
      } catch (e) { console.error('Borrar plantilla', e); mensaje.textContent = 'No se borró. ' + C.textoError(e); }
    }

    var detalles = el('details', { clase: 'bloque-rubrica' }, [
      el('summary', { texto: '📋 Rúbrica (opcional): qué se evaluará' + (tieneRubrica(t) ? ' · tiene ' + t.rubrica.length + ' niveles' : '') }),
      el('p', { clase: 'bloque-ayuda', texto: 'Los estudiantes verán esta rúbrica en la tarea para saber cómo se les calificará.' }),
      el('div', { clase: 'rubrica-herramientas' }, [campo('Plantilla', selPlantilla), btnBorrar]),
      lista,
      el('div', { clase: 'cabecera-acciones' }, [btnAgregar, btnQuitarTodo]),
      el('div', { clase: 'rubrica-guardar-plantilla' }, [campo('Guardar esta rúbrica para reutilizarla', nombrePlantilla), btnGuardarPl]),
      mensaje
    ]);
    detalles.open = niveles.length > 0;
    detalles.addEventListener('toggle', function () { if (detalles.open) { cargarPlantillas(); } });
    dibujarPlantillas();
    dibujarNiveles();
    if (detalles.open) { cargarPlantillas(); }
    return {
      nodo: detalles,
      leer: validar,
      cambio: function (nuevos) { return JSON.stringify(nuevos) !== inicial; }
    };
  }

  /* ---------- notas por tarea (etapa 1) ---------- */
  // Abre o cierra la lista de estudiantes con una casilla de nota por tarea, haya entregado o no.
  async function abrirCalificar(t) {
    if (S.calificando === t.id) { S.calificando = null; dibujar(); return; }
    aviso('Cargando notas…', 'info');
    try {
      var r = await db.rpc('portal2027_notas_de_tarea', { p_tarea: t.id });
      if (r.error) { throw r.error; }
      S.notasTarea[t.id] = r.data || { modo: 'sin_nota', notas: [] };
      await cargarPromedioSemana(t);
      S.calificando = t.id;
      dibujar();
      aviso('', 'info');
    } catch (e) {
      console.error('Cargar notas de la tarea', e);
      aviso('No se pudieron cargar las notas. ' + C.textoError(e) + ' (Si es la primera vez, falta ejecutar la migración 0118 en Supabase.)', 'error');
    }
  }

  // Nota semanal (promedio de las actividades): la calcula la base de datos al guardar cada nota de la tarea.
  // Aquí solo se lee la nota de la apreciación de esa semana para mostrarla; no se recalcula en el navegador.
  async function cargarPromedioSemana(t) {
    var datos = S.notasTarea[t.id];
    var clase = claseDeTarea(t);
    var ev = datos && datos.modo === 'desglose' && clase ? S.evals.filter(function (e) { return e.categoria === 'apreciacion' && Number(e.semana) === Number(clase.numero); })[0] : null;
    if (!ev) { delete S.promSemana[t.id]; return; }
    try {
      var filas = await consultar(db.from('portal2027_notas').select('matricula_id,valor').eq('evaluacion_id', ev.id));
      var valores = {};
      filas.forEach(function (n) { if (n.valor !== null && n.valor !== undefined) { valores[n.matricula_id] = Number(n.valor); } });
      S.promSemana[t.id] = { semana: clase.numero, valores: valores };
    } catch (e) { console.error('Promedio de la semana', e); }
  }

  function panelCalificar(t) {
    var datos = S.notasTarea[t.id] || { modo: 'sin_nota', notas: [] };
    if (datos.modo === 'sin_nota') {
      return el('div', { clase: 'panel-calificar' }, [
        el('p', { clase: 'mensaje info', texto: 'Esta tarea no tiene nota. Pulse «Editar» y elija Apreciación o Ejercicio escrito para poder calificarla.' })
      ]);
    }
    if (S.mats.length === 0) { return el('p', { clase: 'vacio-texto', texto: 'Este grupo no tiene estudiantes matriculados.' }); }
    var previas = {};
    (datos.notas || []).forEach(function (n) { if (n.valor !== null && n.valor !== undefined) { previas[n.matricula_id] = Number(n.valor); } });
    var entradas = [];
    var conEntrega = t.ambito === 'casa';
    var conNivel = tieneRubrica(t);
    var conPromedio = datos.modo === 'desglose';
    var resumen = el('p', { clase: 'bloque-ayuda calificar-resumen', role: 'status' });
    var campoMotivo = el('input', { type: 'text', maxlength: '200', placeholder: 'Ej.: error al copiar la nota' });
    var bloqueMotivo = campo('Motivo del cambio (obligatorio al cambiar una nota ya puesta)', campoMotivo);
    bloqueMotivo.hidden = true;
    var guardar = el('button', { clase: 'boton boton-principal-chico', type: 'submit', texto: 'Guardar notas' });
    var autoToque = el('input', { type: 'checkbox', checked: S.autoToque !== false });
    autoToque.addEventListener('change', function () { S.autoToque = autoToque.checked; });

    function leer(input) {
      var txt = input.value.trim().replace(',', '.');
      if (txt === '') { return null; }
      var v = Number(txt);
      return isFinite(v) ? v : NaN;
    }
    function actualizar() {
      var cambios = 0, malas = 0, cambiaPrevia = false, puestas = 0;
      entradas.forEach(function (x) {
        var v = leer(x.input), prev = previas[x.m.id];
        var mala = v !== null && (isNaN(v) || v < 0 || v > 5);
        x.input.classList.toggle('nota-invalida', mala);
        if (x.nivel) {
          var k = !mala && v !== null ? C.nivelRubrica(t.rubrica, v) : -1;
          x.nivel.textContent = k >= 0 ? t.rubrica[k].nombre : '—';
        }
        if (mala) { malas++; return; }
        if (v !== null || prev !== undefined) { puestas++; }
        if (v !== null && v !== prev) { cambios++; if (prev !== undefined) { cambiaPrevia = true; } }
      });
      bloqueMotivo.hidden = !cambiaPrevia;
      guardar.disabled = cambios === 0 || malas > 0;
      resumen.textContent = malas ? 'Hay ' + malas + ' nota(s) fuera de 0 a 5. Corríjalas para guardar.'
        : puestas + ' de ' + S.mats.length + ' estudiantes con nota' + (cambios ? ' · ' + cambios + ' cambio(s) sin guardar' : '') + '.';
    }
    function pintarPromedios() {
      var p = S.promSemana[t.id];
      entradas.forEach(function (x) {
        if (!x.prom) { return; }
        var v = p ? p.valores[x.m.id] : undefined;
        x.prom.textContent = v === undefined ? '—' : v.toFixed(2);
      });
    }
    // Deja anotada en pantalla una nota ya guardada, sin recargar toda la clase.
    function recordarNota(matId, valor) {
      previas[matId] = valor;
      var lista = datos.notas = datos.notas || [];
      var hay = lista.filter(function (n) { return n.matricula_id === matId; })[0];
      if (hay) { hay.valor = valor; } else { lista.push({ matricula_id: matId, valor: valor }); }
      if (t.evaluacion_id) { S.notas[t.evaluacion_id + '|' + matId] = { evaluacion_id: t.evaluacion_id, matricula_id: matId, valor: valor }; }
    }
    // Un toque: guarda al instante si el estudiante aún no tiene nota; si ya la tenía, queda pendiente (pide motivo).
    async function tocar(x, n) {
      x.input.value = String(n);
      actualizar();
      if (!C.puedeGuardarAlTocar(previas[x.m.id], autoToque.checked)) { x.input.focus(); return; }
      x.botones.forEach(function (b) { b.disabled = true; });
      x.estado.textContent = 'Guardando…'; x.estado.className = 'nota-estado';
      try {
        var g = await db.rpc('portal2027_calificar_tarea', { p_tarea: t.id, p_matricula: x.m.id, p_nota: n, p_motivo: null });
        if (g.error) { throw g.error; }
        recordarNota(x.m.id, n);
        x.estado.textContent = '✓ Guardada'; x.estado.className = 'nota-estado nota-estado-ok';
        await cargarPromedioSemana(t);
        pintarPromedios();
      } catch (e) {
        console.error('Calificar con un toque', e);
        x.input.value = '';
        x.estado.textContent = 'No se guardó. ' + C.textoError(e); x.estado.className = 'nota-estado nota-estado-error';
      } finally {
        x.botones.forEach(function (b) { b.disabled = false; });
        actualizar();
      }
    }

    var filas = S.mats.map(function (m, i) {
      var prev = previas[m.id];
      var input = el('input', { type: 'text', inputmode: 'decimal', clase: 'nota-entrada', maxlength: '4', 'aria-label': 'Nota de ' + nombreEst(m), value: prev === undefined ? '' : String(prev) });
      input.addEventListener('input', actualizar);
      input.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') { return; }
        ev.preventDefault();
        var siguiente = entradas[i + 1];
        if (siguiente) { siguiente.input.focus(); siguiente.input.select(); } else { guardar.focus(); }
      });
      var x = { m: m, input: input, botones: [], estado: el('span', { clase: 'nota-estado', 'aria-live': 'polite' }), nivel: conNivel ? el('span', { clase: 'nota-nivel' }) : null, prom: conPromedio ? el('span', { clase: 'nota-promedio' }) : null };
      entradas.push(x);
      x.botones = [5, 4, 3, 2, 1].map(function (n) {
        return el('button', { clase: 'nota-rapida', type: 'button', texto: String(n), 'aria-label': 'Poner ' + n + ' a ' + nombreEst(m), onclick: function () { tocar(x, n); } });
      });
      var celdas = [
        el('td', { texto: String(i + 1) }),
        el('td', { texto: nombreEst(m) })
      ];
      if (conEntrega) { var en = entregaDe(t.id, m.id); celdas.push(el('td', null, [chip(etiquetaEstado(en), !en ? 'gris' : (en.estado === 'revisada' ? 'azul' : (en.tardia ? 'ambar' : 'verde')))])); }
      celdas.push(el('td', null, [input, x.estado]));
      celdas.push(el('td', { clase: 'celda-rapidas' }, x.botones));
      if (conNivel) { celdas.push(el('td', null, [x.nivel])); }
      if (conPromedio) { celdas.push(el('td', null, [x.prom])); }
      return el('tr', null, celdas);
    });
    var promedio0 = S.promSemana[t.id];
    var encabezados = ['N.º', 'Estudiante'].concat(conEntrega ? ['Entrega'] : []).concat(['Nota (0 a 5)', 'Un toque'])
      .concat(conNivel ? ['Nivel'] : []).concat(conPromedio ? ['Promedio de la semana' + (promedio0 ? ' ' + promedio0.semana : '')] : []);
    var tabla = el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos tabla-calificar' }, [
      el('thead', null, [el('tr', null, encabezados.map(function (h) { return el('th', { scope: 'col', texto: h }); }))]),
      el('tbody', null, filas)
    ])]);

    var f = el('form', { clase: 'formulario-clases panel-calificar' }, [
      el('h3', { texto: 'Notas de «' + t.titulo + '»' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Escriba la nota o pulse un número. Enter pasa al siguiente estudiante. ' + (datos.modo === 'desglose' ? 'Cada nota entra al promedio de la semana en la libreta: la libreta calcula la nota semanal con las notas de las tareas y aquí se muestra en «Promedio de la semana» al guardar.' : 'Cada nota queda en su columna de la libreta.') + ' Una casilla vacía no borra una nota ya puesta.' }),
      el('label', { clase: 'etiqueta-check calificar-auto' }, [autoToque, ' ⚡ Guardar al tocar un número (solo si el estudiante aún no tiene nota; cambiar una nota ya puesta pide motivo)']),
      conNivel ? el('details', { clase: 'tarea-instrucciones' }, [el('summary', { texto: 'Ver rúbrica de esta tarea' }), tablaRubrica(t.rubrica)]) : null,
      tabla, resumen, bloqueMotivo,
      el('div', { clase: 'cabecera-acciones' }, [guardar])
    ]);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var pendientes = [];
      entradas.forEach(function (x) {
        var v = leer(x.input), prev = previas[x.m.id];
        if (v !== null && !isNaN(v) && v !== prev) { pendientes.push({ m: x.m, v: v, prev: prev }); }
      });
      if (!pendientes.length) { return; }
      var motivo = campoMotivo.value.trim();
      if (pendientes.some(function (p) { return p.prev !== undefined; }) && !motivo) {
        aviso('Escriba el motivo del cambio de las notas ya puestas.', 'error');
        campoMotivo.focus();
        return;
      }
      guardar.disabled = true;
      var hechos = 0, fallos = [];
      aviso('Guardando ' + pendientes.length + ' nota(s)…', 'info');
      for (var i = 0; i < pendientes.length; i++) {
        var p = pendientes[i];
        try {
          var g = await db.rpc('portal2027_calificar_tarea', { p_tarea: t.id, p_matricula: p.m.id, p_nota: p.v, p_motivo: p.prev !== undefined ? motivo : null });
          if (g.error) { throw g.error; }
          hechos++;
        } catch (e) { console.error('Calificar tarea', e); fallos.push(nombreEst(p.m) + ': ' + C.textoError(e)); }
      }
      try {
        await cargar();
        var r = await db.rpc('portal2027_notas_de_tarea', { p_tarea: t.id });
        if (!r.error && r.data) { S.notasTarea[t.id] = r.data; }
        await cargarPromedioSemana(t);
        dibujar();
      } catch (e) {
        console.error('Recargar después de calificar', e);
        aviso(hechos + ' nota(s) guardada(s), pero no se pudo actualizar la pantalla. Pulse «Recargar».', 'info');
        return;
      }
      aviso(hechos + ' nota(s) guardada(s).' + (fallos.length ? ' No se guardaron: ' + fallos.join('; ') : ''), fallos.length ? 'error' : 'ok');
    });
    actualizar();
    pintarPromedios();
    return f;
  }

  // Filtro por semana: ver las tareas de otra clase o de todo el trimestre sin salir de esta pantalla.
  function filtroSemanaUI() {
    var actual = S.filtroSemana === null ? '' : S.filtroSemana;
    var opciones = [el('option', { value: '', texto: 'Solo esta clase', selected: actual === '' }), el('option', { value: 'todas', texto: 'Todas las semanas', selected: actual === 'todas' })]
      .concat(S.plan.map(function (c) { return el('option', { value: c.id, texto: nombreBloque(c.numero) + ' · Semana ' + c.numero + ' · ' + c.tema, selected: actual === c.id }); }))
      .concat([el('option', { value: '__sin__', texto: 'Sin clase asignada', selected: actual === '__sin__' })]);
    var sel = el('select', { 'aria-label': 'Mostrar tareas' }, opciones);
    sel.addEventListener('change', function () {
      S.filtroSemana = sel.value === '' ? null : sel.value;
      S.abierta = null; S.revisando = null; S.calificando = null; S.editando = null; S.panelTarea = null;
      dibujar();
    });
    return el('div', { clase: 'filtro-semana' }, [campo('Mostrar tareas', sel), S.filtroSemana !== null ? el('p', { clase: 'bloque-ayuda', texto: 'Las tareas nuevas se siguen creando en la clase que tiene abierta.' }) : null]);
  }

  // Vista semanal conjunta: usa las mismas RPC y permisos de la calificación existente.
  async function abrirLibretaSemanal(tareas, numeros) {
    var dialog = el('dialog', {clase:'semana-matriz-dialog'});
    var cuerpo = el('div', {clase:'semana-matriz-cuerpo'});
    var mensaje = el('p', {role:'status', 'aria-live':'polite', texto:'Cargando calificaciones…'});
    var ocupada = false, celdas = [];
    var cerrar = boton('Cerrar', function(){ if (!ocupada && (!celdas.some(c=>c.input.value.trim()!==c.inicial) || confirm('¿Cerrar sin guardar los cambios pendientes?'))) dialog.close(); });
    dialog.append(el('div',{clase:'semana-matriz-barra'},[el('h2',{texto:'Calificar tareas · '+S.asig.salon.nombre}),cerrar]),mensaje,cuerpo);
    dialog.addEventListener('cancel',function(e){e.preventDefault();cerrar.click();});
    dialog.addEventListener('close',function(){dialog.remove();});
    document.body.appendChild(dialog); dialog.showModal();
    var alumnos = S.mats.slice();
    var columnas = await Promise.all(tareas.map(async function(t){
      try {
        if (/^DUELO2027:/.test(t.instrucciones || '')) {
          var etapas = t.etapas || [t];
          var resultados = await Promise.all(etapas.map(x=>consultar(db.rpc('portal2027_notas_de_tarea',{p_tarea:x.id}))));
          var notas = alumnos.map(function(m){var valores=resultados.map(d=>(d.notas||[]).find(n=>n.matricula_id===m.id));return {matricula_id:m.id,valor:valores.every(n=>n&&n.valor!=null)?Math.round(valores.reduce((a,n)=>a+Number(n.valor),0)/valores.length*100)/100:null};});
          return {t:t,d:{modo:'circuito',notas:notas}};
        }
        return {t:t,d:await consultar(db.rpc('portal2027_notas_de_tarea',{p_tarea:t.id}))};
      }
      catch(e){return {t:t,error:C.textoError(e)};}
    }));
    if (!dialog.open) return;
    mensaje.textContent='Escriba notas de 0 a 5. Enter baja al siguiente estudiante; las flechas de navegación permiten cambiar de celda. Las casillas vacías no borran notas.';
    var motivo=el('input',{type:'text',maxlength:'200',placeholder:'Motivo si modifica una nota existente'});
    var guardar=boton('Guardar todas las notas',function(){guardarCeldas(celdas);},'boton-relleno');
    var cab=el('tr',null,[el('th',{scope:'col',texto:'Estudiante'})].concat(columnas.map(function(col,i){
      var semana=claseDeTarea(col.t);
      return el('th',{scope:'col'},[el('strong',{texto:'Tarea '+(numeros[col.t.id] || i+1)+' · '+col.t.titulo}),el('small',{texto:(semana?'Semana '+semana.numero+' · ':'')+(col.t.ambito==='casa'?'En casa':'En el salón')}),col.error?el('small',{texto:'Error: '+col.error}):col.d.modo==='sin_nota'?el('small',{texto:'Sin nota vinculada'}):col.d.modo==='circuito'?el('small',{texto:'Circuito · nota automática'}):null]);
    })));
    var filas=alumnos.map(function(m,i){return el('tr',null,[el('th',{scope:'row',texto:nombreEst(m)})].concat(columnas.map(function(col,j){
      var t=col.t,en=entregaDe(t.id,m.id), n=col.d&&(col.d.notas||[]).find(x=>x.matricula_id===m.id);
      var v=n&&n.valor!=null?String(n.valor):(en&&en.nota_profesor!=null?String(en.nota_profesor):'');
      var estadoCelda=el('small',{texto:en?(en.estado==='revisada'?'Revisada':'Por revisar'):(v!==''?'Nota registrada':'Sin entrega')});
      var input=el('input',{type:'text',inputmode:'decimal',maxlength:'5',value:v,'aria-label':nombreEst(m)+' · '+t.titulo});
      input.disabled=!!col.error||!col.d||col.d.modo==='sin_nota'||col.d.modo==='circuito';
      if(col.d&&col.d.modo==='circuito')estadoCelda.textContent=v===''?'Pendiente':'Nota automática';
      var c={t:t,m:m,en:en,input:input,inicial:v,estado:estadoCelda,i:i,j:j};celdas.push(c);
      input.addEventListener('keydown',function(e){var di=0,dj=0;if(e.key==='Enter'||e.key==='ArrowDown')di=1;else if(e.key==='ArrowUp')di=-1;else if(e.altKey&&e.key==='ArrowRight')dj=1;else if(e.altKey&&e.key==='ArrowLeft')dj=-1;else return;e.preventDefault();var next=celdas.find(x=>x.i===i+di&&x.j===j+dj&&!x.input.disabled);if(next){next.input.focus();next.input.select();}});
      var archivos=en?archivosEntrega(en).filter(a=>a&&a.ruta):[];
      return el('td',null,[input,estadoCelda,archivos.length?boton('📷 Ver entrega',function(){verEntrega(c);}):null]);
    })));});
    var tabla=el('div',{clase:'semana-matriz-scroll'},[el('table',{clase:'semana-matriz-tabla'},[el('thead',null,[cab]),el('tbody',null,filas)])]);
    cuerpo.append(el('div',{clase:'semana-matriz-barra'},[motivo,guardar]),tabla);
    function numero(c){var s=c.input.value.trim().replace(',','.');return s===''?null:Number(s);}
    async function guardarCeldas(lista, revisar){
      if(ocupada)return false;
      var cambios=lista.filter(c=>!c.input.disabled&&numero(c)!==null&&(numero(c)!==Number(c.inicial)||c.inicial===''||(revisar&&c.en&&c.en.estado!=='revisada')));
      if(cambios.some(c=>!Number.isFinite(numero(c))||numero(c)<0||numero(c)>5)){mensaje.textContent='Corrija las notas: deben estar entre 0 y 5.';return false;}
      if(cambios.some(c=>c.inicial!==''&&Number(c.inicial)!==numero(c))&&!motivo.value.trim()){mensaje.textContent='Indique el motivo para cambiar notas existentes.';motivo.focus();return false;}
      if(!cambios.length){mensaje.textContent='No hay cambios pendientes para guardar.';return true;}
      mensaje.textContent='Guardando calificaciones…';ocupada=true;guardar.disabled=true;cerrar.disabled=true;var errores=[];var hechos=0;
      var bloqueados=celdas.filter(c=>!c.input.disabled);bloqueados.forEach(c=>c.input.disabled=true);
      try {
        for(var c of cambios){try{var val=numero(c);if(c.en){var r=await consultar(db.rpc('portal2027_revisar_entrega',{p_entrega:c.en.id,p_version:c.en.version,p_comentario:c.en.comentario_profesor||'',p_nota:val,p_motivo:motivo.value.trim()||null}));c.en.version=r.version;c.en.estado='revisada';c.en.nota_profesor=val;}else{await consultar(db.rpc('portal2027_calificar_tarea',{p_tarea:c.t.id,p_matricula:c.m.id,p_nota:val,p_motivo:motivo.value.trim()||null}));}c.inicial=String(val);c.input.value=c.inicial;c.estado.textContent=c.en?'✓ Revisada':'✓ Nota guardada';hechos++;}catch(e){errores.push(nombreEst(c.m)+' / '+c.t.titulo+': '+C.textoError(e));}}
        mensaje.textContent=hechos+' nota(s) guardada(s). '+errores.join(' · '); mensaje.className=errores.length?'mensaje error':'mensaje ok';
        if(hechos){try{await cargar();dibujar();}catch(e){mensaje.textContent+=' No se pudo refrescar la página principal.';}}
      }finally{bloqueados.forEach(c=>c.input.disabled=false);ocupada=false;guardar.disabled=false;cerrar.disabled=false;}
      return errores.length===0;
    }
    function verEntrega(c){
      var visor=el('dialog',{clase:'semana-matriz-visor'}), contenidoFoto=el('div'), estadoFoto=el('p',{role:'status'});
      var nota=el('input',{type:'text',inputmode:'decimal',value:c.input.value,'aria-label':'Nota de 0 a 5'});nota.disabled=c.input.disabled;
      var razon=el('input',{type:'text',maxlength:'200',placeholder:'Motivo si cambia una nota'});
      var rot=0;var imagenes=archivosEntrega(c.en).filter(a=>a&&a.ruta);
      imagenes.forEach(function(a){var abrir=boton('Abrir '+a.nombre,async function(){try{await C.abrir(C.BUCKET_ENTREGAS,a.ruta);}catch(e){estadoFoto.textContent=C.textoError(e);}});contenidoFoto.append(abrir);if(/\.(jpe?g|png|gif|webp)$/i.test(a.nombre||'')){var img=el('img',{alt:a.nombre,clase:'semana-matriz-foto'});contenidoFoto.append(img);contenidoFoto.append(boton('Girar foto',function(){rot+=90;img.style.transform='rotate('+rot+'deg)';}));db.storage.from(C.BUCKET_ENTREGAS).createSignedUrl(a.ruta,600).then(r=>{if(r.error)estadoFoto.textContent='No se pudo cargar la foto; use Abrir archivo.';else img.src=r.data.signedUrl;}).catch(e=>estadoFoto.textContent=C.textoError(e));}});
      var salir=boton('Cerrar foto',()=>visor.close());
      var g=boton('Guardar y siguiente',async function(){if(nota.disabled||nota.value.trim()===''){estadoFoto.textContent='Ingrese una nota válida en una tarea vinculada.';return;}c.input.value=nota.value;if(razon.value.trim())motivo.value=razon.value;g.disabled=true;salir.disabled=true;var ok=await guardarCeldas([c],true);if(!ok){estadoFoto.textContent=mensaje.textContent;g.disabled=false;salir.disabled=false;return;}visor.close();var sig=celdas.find(x=>x.j===c.j&&x.i>c.i&&x.en&&x.en.estado!=='revisada'&&archivosEntrega(x.en).some(a=>a&&a.ruta));if(sig)verEntrega(sig);},'boton-relleno');
      visor.append(el('h3',{texto:nombreEst(c.m)+' · '+c.t.titulo}),contenidoFoto,campo('Nota (0 a 5)',nota),razon,estadoFoto,el('div',{clase:'semana-matriz-barra'},[salir,g]));visor.addEventListener('cancel',e=>{if(g.disabled)e.preventDefault();});visor.addEventListener('close',()=>visor.remove());document.body.append(visor);visor.showModal();
    }
  }

  function seccionTareas(soloAmbito) {
    // Numerar solo las tareas activas de la clase. Las tareas en papelera
    // no consumen números; al restaurarlas se recalcula el orden visible.
    if (S.filtroDe !== S.claseId) { S.filtroDe = S.claseId; S.filtroSemana = null; }   // al cambiar de clase vuelve a «Esta clase»
    var vistaTodas = S.filtroSemana === 'todas';
    var todas = S.tareas.filter(function (t) { return C.tareaEnFiltro(t, S.filtroSemana, S.claseId); }).slice().sort(function (x, y) {
      return x.creado_en < y.creado_en ? -1 : (x.creado_en > y.creado_en ? 1 : (x.id < y.id ? -1 : 1));
    });
    todas = agruparJuegos(todas);
    if (soloAmbito) todas = todas.filter(function(t) { return (t.ambito === 'casa' ? 'casa' : 'salon') === soloAmbito; });
    var activas = todas.filter(function (t) { return !t.eliminada_en; });
    var numeros = {};
    var clasesVisibles = {};
    activas.forEach(function (t) { clasesVisibles[t.clase_id || ''] = true; });
    Object.keys(clasesVisibles).forEach(function (claveClase) { ['salon','casa'].forEach(function(a) { activas.filter(function(t){return (t.clase_id || '') === claveClase && (t.ambito === 'casa' ? 'casa' : 'salon') === a;}).sort(function(x,y){return Number(/^LECTURA:\d+\n/.test(y.instrucciones || ''))-Number(/^LECTURA:\d+\n/.test(x.instrucciones || ''));}).forEach(function(t,i){numeros[t.id]=i+1;}); }); });
    todas.sort(function(x,y){return Number(/^LECTURA:\d+\n/.test(y.instrucciones || ''))-Number(/^LECTURA:\d+\n/.test(x.instrucciones || ''));});
    if (vistaTodas) {   // en «Todas las semanas» se ordena por clase (el orden anterior se conserva dentro de cada clase)
      var ordenClase = {};
      S.plan.forEach(function (c) { ordenClase[c.id] = c.numero; });
      todas.sort(function (x, y) { return (ordenClase[x.clase_id] || 999) - (ordenClase[y.clase_id] || 999); });
    }
    activas = todas.filter(function(t){return !t.eliminada_en;});
    var lista = S.verPapelera ? todas : activas;
    var sec = el('section', { clase: 'bloque bloque-tareas' }, [
      el('h2', { texto: soloAmbito === 'salon' ? '✏️ Tareas en el salón' : soloAmbito === 'casa' ? '✏️ Tareas en casa' : '✏️ Tareas de la clase' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Las actividades de apreciación semanal se comparten con los salones del mismo grado, materia y profesor. Las notas y entregas son individuales.' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Tienes ' + S.mats.length + (S.mats.length === 1 ? ' estudiante' : ' estudiantes') + ' en este salón.' }),
      filtroSemanaUI(),

      S.nuevaTarea ? boton('Cancelar tarea', function () { S.nuevaTarea = false; S.borrador = null; dibujar(); }) : soloAmbito ? boton(soloAmbito === 'salon' ? '＋ Nueva tarea en el salón' : '＋ Nueva tarea en casa', function () { S.nuevaTarea = soloAmbito; S.borrador = null; dibujar(); }, 'boton-relleno') : menuUX('＋ Nueva tarea', [
        boton('🏫 En el salón', function () { S.nuevaTarea = 'salon'; S.borrador = null; dibujar(); }),
        boton('🏠 Para la casa', function () { S.nuevaTarea = 'casa'; S.borrador = null; dibujar(); })
      ], 'ux-principal'),
      (S.nuevaTarea === 'casa' || S.nuevaTarea === 'lectura' || S.nuevaTarea === 'practica') ? el('div', { clase: 'formulario-clases' }, [
        el('h3', { texto: 'Nueva tarea en casa' }),
        el('p', { texto: 'Seleccione el tipo de actividad antes de completar el formulario.' }),
        el('div', { clase: 'cabecera-acciones' }, [
          boton('📝 Tarea normal', function () { if (S.nuevaTarea !== 'casa' && window.confirm('¿Cambiar el tipo de tarea? Se perderán los datos sin guardar.')) { S.nuevaTarea = 'casa'; dibujar(); } }, S.nuevaTarea === 'casa' ? 'boton-relleno' : ''),
          boton('🎤 Lectura evaluada', function () { if (S.nuevaTarea !== 'lectura' && window.confirm('¿Cambiar el tipo de tarea? Se perderán los datos sin guardar.')) { S.nuevaTarea = 'lectura'; dibujar(); } }, S.nuevaTarea === 'lectura' ? 'boton-relleno' : ''),
          boton('🤖 Práctica con chatbot', function () { if (S.nuevaTarea !== 'practica' && window.confirm('¿Cambiar el tipo de tarea? Se perderán los datos sin guardar.')) { S.nuevaTarea = 'practica'; dibujar(); } }, S.nuevaTarea === 'practica' ? 'boton-relleno' : '')
        ])
      ]) : null,
      (S.nuevaTarea === 'salon' || S.nuevaTarea === 'casa') ? selectorPlantillaTarea() : null,
      S.nuevaTarea ? formTarea(null) : null
    ]);
    sec.appendChild(menuUX('⋯ Más opciones', [botonCopiar('📋 Copiar lista de alumnos'), boton('🎮 Crear actividad interactiva', function () { window.open(new URL('duelo-cientifico.html?clase='+encodeURIComponent(S.claseId), new URL(P.raiz || './', location.href)), '_blank', 'noopener'); })]));
    var calificables = activas.slice();
    var accesoNotas = boton(soloAmbito === 'salon' ? '📊 Calificar tareas del salón' : soloAmbito === 'casa' ? '📊 Calificar tareas en casa' : '📊 Calificar todas las tareas de la semana', function () {
      abrirLibretaSemanal(calificables, numeros).catch(function(e){ aviso('No se pudo abrir la tabla: '+C.textoError(e), 'error'); });
    }, 'boton-relleno acceso-notas-semana');
    sec.appendChild(el('div', {clase:'acceso-notas-panel'}, [accesoNotas, el('p',{texto:calificables.length+' tareas · '+S.mats.length+' estudiantes · '+(soloAmbito === 'salon' ? 'En el salón' : soloAmbito === 'casa' ? 'En casa' : 'En casa y en el salón')})]));
    if (lista.length === 0) { sec.appendChild(el('p', { clase: 'vacio-texto', texto: S.filtroSemana === null ? 'Aún no hay tareas. Pulsa Nueva tarea para empezar.' : 'No hay tareas para este filtro.' })); }
    else {
      [['salon', '🏫 Tareas en el salón'], ['casa', '🏠 Tareas en casa']].filter(function (g) { return !soloAmbito || g[0] === soloAmbito; }).forEach(function (g) {
        var grupo = lista.filter(function (t) { return (t.ambito === 'casa' ? 'casa' : 'salon') === g[0]; });
        sec.appendChild(el('h3', { clase: 'seccion-titulo', texto: g[1] + ' (' + grupo.length + ')' }));

        if (!grupo.length) { sec.appendChild(el('p', { clase: 'vacio-texto', texto: g[0] === 'casa' ? 'No hay tareas para casa en esta clase.' : 'No hay tareas para el salón en esta clase.' })); }
        else {
          var juegos = grupo.filter(function(t) { return !t.eliminada_en && /^DUELO2027:/.test(t.instrucciones || ''); });
          var casillas = new Map();
          var contador = el('span', { role: 'status', texto: '0 seleccionados' });
          var todos = boton('Seleccionar todos', function() { casillas.forEach(function(c) { c.checked = true; }); actualizarSeleccion(); });
          var ninguno = boton('Quitar selección', function() { casillas.forEach(function(c) { c.checked = false; }); actualizarSeleccion(); });
          var borrar = boton('Eliminar seleccionados', async function() {
            var elegidos = juegos.filter(function(t) { return casillas.get(t.id).checked; }).flatMap(t=>t.etapas||[t]);
            if (!elegidos.length || !window.confirm('¿Enviar ' + elegidos.length + ' juego(s) de esta clase a la papelera? Se quitarán de los salones vinculados. Los juegos con calificaciones están protegidos.')) return;
            var controles = Array.from(sec.querySelectorAll('button,input,select,textarea'));
            var previos = controles.map(function(c) { return c.disabled; });
            controles.forEach(function(c) { c.disabled = true; });
            var fallos = [], hechos = 0;
            aviso('Eliminando juegos…', 'info');
            for (var t of elegidos) {
              try {
                var res = await db.rpc('portal2027_actualizar_tarea', {p_id:t.id,p_version:t.version,p_titulo:null,p_instrucciones:null,p_fecha_limite:null,p_limpiar_plazo:false,p_evaluacion:null,p_limpiar_evaluacion:false,p_publicada:null,p_a_papelera:true});
                if (res.error) throw res.error;
                hechos++;
              } catch(e) { fallos.push(t.titulo + ': ' + C.textoError(e)); }
            }
            var mensaje = hechos + ' juego(s) enviados a la papelera.' + (fallos.length ? ' No eliminados: ' + fallos.join('; ') : '');
            try { await cargar(); dibujar(); aviso(mensaje, fallos.length ? 'error' : 'ok'); }
            catch(e) { aviso(mensaje + ' No se pudo recargar. Pulse Recargar antes de continuar.', 'error'); }
            finally { controles.forEach(function(c,i) { c.disabled = previos[i]; }); }
          }, 'boton-peligro');
          function actualizarSeleccion() {
            var n = 0; casillas.forEach(function(c) { if(c.checked) n++; });
            contador.textContent = n + ' de ' + juegos.length + ' seleccionados';
            borrar.disabled = ninguno.disabled = n === 0;
            todos.disabled = n === juegos.length;
          }
          if (juegos.length) sec.appendChild(el('div', {clase:'cabecera-acciones', style:'flex-wrap:wrap;gap:8px;'}, [todos, ninguno, borrar, contador]));
          sec.appendChild(el('ul', { clase: 'lista-clases' }, grupo.map(function(t) {
            var selector = null;
            if (juegos.indexOf(t) !== -1) {
              var c = el('input', {type:'checkbox', 'aria-label':'Seleccionar ' + t.titulo});
              casillas.set(t.id,c); c.addEventListener('change', actualizarSeleccion);
              selector = el('label', {style:'display:flex;align-items:center;gap:8px;cursor:pointer;'}, [c, 'Seleccionar juego']);
            }
            return tarjetaTarea(t, numeros[t.id], selector);
          })));
          actualizarSeleccion();
        }
      });
    }
    return sec;
  }

  /* ---------- entregas y revisión ---------- */
  function etiquetaEstado(en) {
    if (!en) { return 'Sin entrega'; }
    if (en.estado === 'revisada') { return 'Revisada'; }
    return en.tardia ? 'Entregada (tardía)' : 'Entregada';
  }

  function tablaEntregas(t) {
    if (S.mats.length === 0) { return el('p', { clase: 'vacio-texto', texto: 'Este grupo no tiene estudiantes matriculados.' }); }
    var filas = S.mats.map(function (m) {
      var en = entregaDe(t.id, m.id);
      return el('tr', { clase: en ? '' : 'fila-sin-entrega' }, [
        el('td', { texto: nombreEst(m) + (en && videosDe(en).length ? ' 🎬' : '') }),
        el('td', null, [chip(etiquetaEstado(en), !en ? 'gris' : (en.estado === 'revisada' ? 'azul' : (en.tardia ? 'ambar' : 'verde')))]),
        el('td', { texto: en ? C.fechaHora(en.entregada_en) : '—' }),
        el('td', { texto: (function () {
          if (!en) { return '—'; }
          var oficial = t.evaluacion_id ? S.notas[t.evaluacion_id + '|' + m.id] : null;
          var valor = oficial && oficial.valor != null ? oficial.valor : en.nota_profesor;
          return valor == null || valor === '' ? '—' : Number(valor).toFixed(1);
        })() }),
        el('td', { clase: 'celda-accion' }, [en ? boton(S.revisando === m.id ? '✖ Cerrar' : '🔍 Revisar', function () {
          S.revisando = S.revisando === m.id ? null : m.id; dibujar();
        }, 'boton-relleno') : null])
      ]);
    });
    var todosVideos = [];
    S.mats.forEach(function (m) { var en = entregaDe(t.id, m.id); if (en) { todosVideos = todosVideos.concat(archivoParaPC(t, m, en)); } });
    var barraVideos = null;
    if (todosVideos.length) {
      var sinNota = S.mats.filter(function (m) { var en = entregaDe(t.id, m.id); return en && videosDe(en).length && en.estado !== 'revisada'; }).length;
      barraVideos = el('div', { clase: 'barra-videos' }, [
        el('p', { clase: 'bloque-ayuda', texto: '🎬 ' + todosVideos.length + ' video(s) recibido(s)' + (sinNota ? ' · ' + sinNota + ' sin revisar (falta su nota)' : ' · todos revisados con nota') + '.' }),
        boton(C.puedeElegirCarpeta() ? '💾 Guardar todos los videos en una carpeta de mi PC' : '⬇ Descargar todos los videos', function () { return guardarLista(todosVideos); }, 'boton-relleno')
      ]);
    }
    var cont = el('div', { clase: 'detalle-ficha' }, [
      barraVideos,
      el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos' }, [
        el('thead', null, [el('tr', null, ['Estudiante', 'Estado', 'Entregada', 'Nota', ''].map(function (x) { return el('th', { scope: 'col', texto: x }); }))]),
        el('tbody', null, filas)])])
    ]);
    if (S.revisando) {
      var m = S.mats.filter(function (x) { return x.id === S.revisando; })[0];
      var en = m ? entregaDe(t.id, m.id) : null;
      // El panel va ARRIBA de la lista para verlo sin bajar hasta el final de los 25 estudiantes.
      if (m && en) {
        var panel = formRevision(t, m, en);
        cont.insertBefore(panel, cont.firstChild);
        setTimeout(function () { if (panel.scrollIntoView) { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 0);
      }
    }
    return cont;
  }

  function formRevision(t, m, en) {
    var notaActual = t.evaluacion_id ? S.notas[t.evaluacion_id + '|' + m.id] : null;
    // Las tareas vinculadas usan la nota oficial de la libreta; las demás guardan su nota en la entrega.
    var valorGuardado = t.evaluacion_id && notaActual && notaActual.valor != null ? notaActual.valor : en.nota_profesor;
    var valorActual = valorGuardado !== null && valorGuardado !== undefined ? String(Number(valorGuardado)) : '';
    var coment = el('textarea', { rows: '3', maxlength: '2000', value: en.comentario_profesor || '' });
    var nota = el('input', { type: 'text', inputmode: 'decimal', value: valorActual, 'aria-label': 'Nota de 0 a 5' });
    var motivo = el('input', { type: 'text', maxlength: '200', placeholder: 'Motivo si cambia una nota ya guardada' });
    var guardar = el('button', { clase: 'boton boton-principal-chico', type: 'submit', texto: 'Guardar revisión' });
    var revisables = S.mats.filter(function (al) { return !!entregaDe(t.id, al.id); });
    var posicion = revisables.findIndex(function (al) { return al.id === m.id; });
    var navegando = false;
    var indicador = el('p', { clase: 'bloque-ayuda revision-indicador', texto: 'Entrega ' + (posicion + 1) + ' de ' + revisables.length + ' recibidas · Al avanzar se guardan nota y comentario.' });

    var hijos = [
      el('h3', { texto: 'Entrega de ' + nombreEst(m) }),
      indicador,
      el('p', { clase: 'bloque-ayuda revision-fecha', texto: 'Entregada el ' + C.fechaHora(en.entregada_en) + (en.tardia ? ' (después del plazo)' : '') + ' · ' + (Array.isArray(en.archivos) ? en.archivos.length + ' archivo(s)' : en.archivo_nombre) }),
      en.comentario ? el('p', { clase: 'bloque-ayuda', texto: 'Comentario del estudiante: ' + en.comentario }) : null,
      vistaEntrega(archivosEntrega(en), t, m),
      el('div', { clase: 'cabecera-acciones' }, archivosEntrega(en).map(function (a) {
        return boton('Abrir ' + a.nombre, async function () {
          try { await C.abrir(C.BUCKET_ENTREGAS, a.ruta); }
          catch (e) { console.error('Abrir adjunto del estudiante', e); aviso('No se pudo abrir el archivo. Inténtelo de nuevo.', 'error'); }
        });
      })),
      campo('Comentario para el estudiante', coment)
    ];
    hijos.push(campo('Nota de 0 a 5 (vinculada con la libreta)', nota));
    var campoMotivo = campo('Motivo (obligatorio si cambia una nota ya guardada)', motivo);
    campoMotivo.classList.add('revision-motivo');
    function actualizarMotivo() {
      var escrito = nota.value.trim().replace(',', '.');
      var nuevo = escrito === '' ? null : Number(escrito);
      var previo = valorGuardado == null ? null : Number(valorGuardado);
      campoMotivo.hidden = !(previo !== null && nuevo !== previo);
    }
    nota.addEventListener('input', actualizarMotivo);
    actualizarMotivo();
    hijos.push(campoMotivo);
    hijos.push(el('p', { clase: 'bloque-ayuda', texto: 'La nota se registra en el desglose semanal de la libreta cuando la tarea está vinculada.' }));
    var acciones = [guardar];
    if (en.estado === 'revisada') {
      acciones.push(boton('Devolver para corregir', function () {
        accion('Guardando…', 'Entrega devuelta al estudiante.', async function () {
          var g = await db.rpc('portal2027_reabrir_entrega', { p_entrega: en.id, p_version: en.version });
          if (g.error) { throw g.error; }
        });
      }));
    }
    var anterior = boton('← Anterior estudiante', function () { avanzar(-1); });
    var siguiente = boton('Siguiente estudiante →', function () { avanzar(1); }, 'boton-relleno');
    anterior.disabled = posicion <= 0;
    siguiente.disabled = posicion >= revisables.length - 1;
    hijos.push(el('div', { clase: 'cabecera-acciones' }, acciones));
    hijos.push(el('div', { clase: 'cabecera-acciones revision-navegacion' }, [anterior, siguiente]));
    var f = el('form', { clase: 'formulario-clases formulario-revision' }, hijos);
    async function guardarDatos() {
      var valor = null;
      if (nota.value.trim() !== '') {
        valor = Number(nota.value.trim().replace(',', '.'));
        if (!isFinite(valor) || valor < 0 || valor > 5) { aviso('La nota debe estar entre 0 y 5.', 'error'); return false; }
      }
      var comentarioNuevo = coment.value;
      var comentarioAnterior = en.comentario_profesor || '';
      var cambioNota = (valor === null ? null : Number(valor)) !== (valorGuardado == null ? null : Number(valorGuardado));
      var cambioComentario = comentarioNuevo !== comentarioAnterior;
      if (!cambioNota && !cambioComentario && en.estado === 'revisada') { return true; }
      guardar.disabled = true;
      anterior.disabled = true;
      siguiente.disabled = true;
      aviso('Guardando nota y comentario…', 'info');
      try {
        var g = await db.rpc('portal2027_revisar_entrega', {
          p_entrega: en.id, p_version: en.version, p_comentario: comentarioNuevo,
          p_nota: valor, p_motivo: motivo.value || null
        });
        if (g.error) { throw g.error; }
      } catch (e) {
        aviso('No se guardó. ' + C.textoError(e), 'error');
        guardar.disabled = false;
        anterior.disabled = posicion <= 0;
        siguiente.disabled = posicion >= revisables.length - 1;
        return false;
      }
      try { await cargar(); }
      catch (e) {
        aviso('Se guardó, pero no se pudo recargar. Pulse «Recargar» antes de continuar.', 'info');
        return false;
      }
      return true;
    }
    async function avanzar(direccion) {
      if (navegando) { return; }
      var destino = revisables[posicion + direccion];
      if (!destino) { return; }
      navegando = true;
      var ok = await guardarDatos();
      if (ok) {
        S.revisando = destino.id;
        dibujar();
        aviso('Revisión guardada. Mostrando siguiente entrega.', 'ok');
      }
      navegando = false;
    }
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (navegando) { return; }
      navegando = true;
      var ok = await guardarDatos();
      if (ok) { dibujar(); aviso('Revisión guardada.', 'ok'); }
      navegando = false;
    });
    return f;
  }

  function archivosEntrega(en) {
    return en.archivo_nombre === 'Lectura automática' || en.archivo_nombre === 'Práctica automática' ? [] : Array.isArray(en.archivos) && en.archivos.length ? en.archivos : [{ ruta: en.archivo_ruta, nombre: en.archivo_nombre }];
  }

  /* ---------- videos entregados ---------- */
  function videosDe(en) { return archivosEntrega(en).filter(function (a) { return a && a.ruta && C.esVideo(a.nombre); }); }

  // «9B - Apellido Nombre - Tarea.mp4»; si hubiera más de un video se numeran.
  function nombrePC(t, m, a, posicion, total) {
    var e = m.estudiante || {};
    var quien = ((e.apellidos || '') + ' ' + (e.nombres || '')).trim();
    return C.nombreParaPC([S.asig.salon.nombre, quien, t.titulo, total > 1 ? 'parte ' + (posicion + 1) : ''], a.nombre);
  }
  function archivoParaPC(t, m, en) {
    var vs = videosDe(en);
    return vs.map(function (a, i) { return { bucket: C.BUCKET_ENTREGAS, ruta: a.ruta, nombre: nombrePC(t, m, a, i, vs.length) }; });
  }

  async function guardarLista(lista) {
    if (!lista.length) { aviso('No hay videos para guardar.', 'info'); return; }
    if (C.puedeElegirCarpeta()) {
      try {
        var r = await C.guardarEnCarpeta(lista, function (n, total, nombre) { aviso('Guardando ' + n + ' de ' + total + ': ' + nombre, 'info'); });
        aviso('Listo: ' + r.guardados + ' video(s) guardado(s) en tu carpeta' + (r.omitidos ? ', ' + r.omitidos + ' ya estaban' : '') +
          (r.fallidos.length ? '. No se pudieron guardar: ' + r.fallidos.join(', ') : '.'), r.fallidos.length ? 'error' : 'ok');
      } catch (e) {
        if (e && e.name === 'AbortError') { aviso('', 'info'); return; }   // cerró el selector de carpeta
        console.error('Guardar videos en la PC', e); aviso('No se pudo guardar en la carpeta. Pruebe el botón Descargar.', 'error');
      }
      return;
    }
    // Firefox/Safari: no permiten elegir carpeta; los archivos van a la carpeta Descargas.
    for (var i = 0; i < lista.length; i++) {
      aviso('Descargando ' + (i + 1) + ' de ' + lista.length + ': ' + lista[i].nombre, 'info');
      try { await C.descargar(lista[i].bucket, lista[i].ruta, lista[i].nombre); }
      catch (e) { console.error('Descargar video', e); aviso('No se pudo descargar ' + lista[i].nombre + '.', 'error'); return; }
      await new Promise(function (ok) { setTimeout(ok, 700); });
    }
    aviso('Descargas iniciadas: búsquelas en la carpeta Descargas de su navegador.', 'ok');
  }

  function botonesVideo(t, m, en) {
    var lista = archivoParaPC(t, m, en);
    var acciones = [boton('⬇ Descargar video', function () { return guardarLista(lista.length ? [lista[0]] : []).then(function () {}); }, 'boton-relleno')];
    if (C.puedeElegirCarpeta()) { acciones.unshift(boton('💾 Guardar en mi PC', function () { return guardarLista(lista); }, 'boton-relleno')); }
    return el('div', { clase: 'cabecera-acciones acciones-video' }, acciones);
  }

  // Muestra las fotos y los videos entregados directamente en la pantalla (clic en una foto = tamaño completo).
  function vistaEntrega(archivos, t, m) {
    var imagenes = archivos.filter(function (a) { return /\.(jpe?g|png|gif|webp)$/i.test(a.nombre || ''); });
    var videos = archivos.filter(function (a) { return a && a.ruta && C.esVideo(a.nombre); });
    if (!imagenes.length && !videos.length) { return null; }
    var partes = [];
    if (imagenes.length) {
      partes.push(el('div', { clase: 'entrega-vista' }, imagenes.map(function (a) {
        var img = el('img', { alt: 'Entrega: ' + a.nombre, loading: 'lazy', clase: 'entrega-imagen', hidden: true });
        var marco = el('button', { type: 'button', clase: 'entrega-marco', title: 'Abrir ' + a.nombre, onclick: async function () {
          try { await C.abrir(C.BUCKET_ENTREGAS, a.ruta); }
          catch (e) { console.error('Abrir imagen de la entrega', e); aviso('No se pudo abrir el archivo. Inténtelo de nuevo.', 'error'); }
        } }, [img, el('small', { texto: a.nombre })]);
        try {
          Promise.resolve(db.storage.from(C.BUCKET_ENTREGAS).createSignedUrl(a.ruta, 600)).then(function (r) {
            if (!r.error && r.data) { img.src = r.data.signedUrl; img.hidden = false; }
          }).catch(function () {});
        } catch (e) { console.error('Vista previa de la entrega', e); }
        return marco;
      })));
    }
    videos.forEach(function (a) {
      partes.push(el('div', { clase: 'entrega-video-bloque' }, [
        el('p', { clase: 'bloque-ayuda', texto: '🎬 ' + a.nombre }),
        C.reproductor(C.BUCKET_ENTREGAS, a.ruta, a.nombre)
      ]));
    });
    if (videos.length && t && m) { partes.push(botonesVideo(t, m, { archivos: archivos })); }
    return el('div', { clase: 'entrega-multimedia' }, partes);
  }

  /* ---------- pantalla ---------- */
  function dibujar() {
    zona.textContent = '';
    var selTr = el('select', { 'aria-label': 'Trimestre' }, S.trimestres.map(function (t) {
      return el('option', { value: t.id, texto: 'Trimestre ' + t.numero, selected: t.id === S.trimestreId });
    }));
    selTr.addEventListener('change', async function () {
      S.trimestreId = selTr.value; S.claseId = null; S.vistaClase = false; S.ventana = null; S.tipoMaterial = null; S.abierta = null; S.revisando = null; S.editando = null;
      aviso('Cargando…', 'info');
      try { await cargar(); dibujar(); aviso('', 'info'); } catch (e) { aviso('No se pudo cargar. ' + C.textoError(e), 'error'); }
    });
    var papelera = el('input', { type: 'checkbox', checked: S.verPapelera });
    papelera.addEventListener('change', function () { S.verPapelera = papelera.checked; dibujar(); });
    zona.appendChild(menuUX('⋯ Más · Trimestre ' + ((S.trimestres.find(function(t) { return t.id === S.trimestreId; }) || {}).numero || '') + (S.verPapelera ? ' · Papelera activa' : ''), [
      campo('Trimestre', selTr),
      el('label', { clase: 'etiqueta-check' }, [papelera, 'Mostrar papelera']),
      boton('Recargar', async function () {
        aviso('Recargando…', 'info');
        try { await cargar(); dibujar(); aviso('Datos al día.', 'ok'); } catch (e) { aviso('No se pudo recargar. ' + C.textoError(e), 'error'); }
      })
    ], 'ux-ajustes'));
    if (!S.vistaClase) { zona.appendChild(navegacionClases()); return; }
    if (S.ventana) { zona.appendChild(ventanaClase()); return; }
    zona.appendChild(cabeceraClase());
    zona.appendChild(tableroClase());
  }

  /* ---------- ventanas de la clase ----------
     La clase se muestra como un tablero con tres botones; cada uno abre su
     propia ventana para no tener todo el material en una sola pantalla. */
  var VENTANAS = { salon: '🏫 Tareas en el salón', casa: '🏠 Tareas en casa', material: '📎 Material de la clase' };
  function abrirVentana(clave) {
    if (!Object.prototype.hasOwnProperty.call(VENTANAS, clave)) return;
    S.ventana = clave; S.tipoMaterial = null; S.nuevaTarea = false; S.borrador = null; S.editando = null; S.abierta = null; S.revisando = null;
    S.filtroDe = S.claseId; S.filtroSemana = null;
    try { dibujar(); window.scrollTo(0, 0); var barra = zona.querySelector('.ventana-clase-barra'); if (barra) barra.scrollIntoView({block:'start', behavior:'instant'}); }
    catch(e) { S.ventana = null; dibujar(); aviso('No se pudo abrir la sección. ' + C.textoError(e), 'error'); }
  }
  function cerrarVentana() { S.ventana = null; S.tipoMaterial = null; S.nuevaTarea = false; S.borrador = null; dibujar(); window.scrollTo(0, 0); }
  function contarTareas(ambito) {
    if (S.filtroDe !== S.claseId) { S.filtroDe = S.claseId; S.filtroSemana = null; }
    return agruparJuegos(S.tareas.filter(function (t) { return !t.eliminada_en && C.tareaEnFiltro(t, S.filtroSemana, S.claseId); }))
      .filter(function (t) { return (t.ambito === 'casa' ? 'casa' : 'salon') === ambito; }).length;
  }
  function tableroClase() {
    var cuentas = {
      salon: contarTareas('salon'),
      casa: contarTareas('casa'),
      material: S.materiales.filter(function (m) { return (m.clase_id || null) === S.claseId && !m.eliminado_en; }).length
    };
    var detalle = { salon: ' tareas', casa: ' tareas', material: ' archivos' };
    return el('section', { clase: 'bloque tablero-clase' }, [
      el('p', { clase: 'bloque-ayuda', texto: 'Toque una opción para abrirla.' }),
      el('div', { clase: 'tablero-clase-botones' }, Object.keys(VENTANAS).map(function (k) {
        var tarjeta = el('button', { type: 'button', clase: 'tablero-clase-boton', 'aria-label': VENTANAS[k] }, [
          el('strong', { texto: VENTANAS[k] }), el('span', { texto: cuentas[k] + detalle[k] })
        ]);
        tarjeta.addEventListener('click', function (ev) { ev.preventDefault(); abrirVentana(k); });
        return tarjeta;
      }))
    ]);
  }
  function ventanaClase() {
    var cuerpo = S.ventana === 'material' ? seccionMateriales() : seccionTareas(S.ventana);
    return el('div', { clase: 'ventana-clase' }, [
      el('div', { clase: 'ventana-clase-barra' }, [
        boton('← Volver', cerrarVentana, 'boton-relleno'),
        el('strong', { texto: VENTANAS[S.ventana] || '' })
      ]),
      cuerpo
    ]);
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape' || !S.ventana || document.querySelector('dialog[open], .visor-clases:not([hidden])')) return;
    cerrarVentana();
  });

  async function iniciar() {
    if (!db) { errorPantalla(P.errorCarga); return; }
    var info;
    try { info = await P.cargarSesion(); } catch (e) { errorPantalla(P.traducirError(e)); return; }
    var rolPanel = info && (info.roles.indexOf('profesor') !== -1 ? 'profesor' : (info.roles.indexOf('administrador') !== -1 ? 'administrador' : null));
    if (!info || !rolPanel) { window.location.replace(P.rutaInicio()); return; }
    db.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') { window.location.replace(P.rutaInicio()); } });

    var params = new URLSearchParams(window.location.search);
    var asigId = params.get('asignacion');
    document.body.classList.add('pagina-clases');
    contenido.textContent = '';
    estado = el('p', { clase: 'mensaje estado-panel', role: 'status', 'aria-live': 'polite', hidden: true });
    try {
      S.asig = asigId ? await consultar(db.from('portal2027_asignaciones')
        .select('id, salon:portal2027_salones(id,nombre,anio_id,anio:portal2027_anios(anio)), materia:portal2027_materias(nombre)')
        .eq('id', asigId).maybeSingle()) : null;
      if (!S.asig) { errorPantalla('No se encontró esta clase o no tiene acceso a ella.'); return; }
      S.trimestres = await consultar(db.from('portal2027_trimestres').select('id,numero').eq('anio_id', S.asig.salon.anio_id).order('numero'));
      S.trimestreId = S.trimestres[0] ? S.trimestres[0].id : null;
      var trimPedido = params.get('trimestre');
      if (trimPedido && S.trimestres.some(function (t) { return t.id === trimPedido; })) { S.trimestreId = trimPedido; }
      if (!S.trimestreId) { errorPantalla('Este año no tiene trimestres.'); return; }

      contenido.appendChild(el('header', { clase: 'panel-cabecera' }, [
        el('div', null, [
          el('p', { clase: 'panel-centro', texto: 'C.E.B.G. El Jiral · Clases y tareas' }),
          el('h1', { texto: S.asig.materia.nombre + ' · ' + S.asig.salon.nombre }),
          el('p', { clase: 'panel-datos', texto: '📅 Año lectivo ' + S.asig.salon.anio.anio })
        ]),
        el('div', { clase: 'cabecera-acciones' }, [
          el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-libreta.html?asignacion=' + encodeURIComponent(S.asig.id), texto: '📒 Libreta' }),
          el('a', { clase: 'boton boton-secundario', href: P.rutaPanel(rolPanel), texto: '← Volver al panel' }),
          el('button', { clase: 'boton boton-secundario', type: 'button', texto: 'Cerrar sesión', onclick: P.cerrarSesion })
        ])
      ]));
      contenido.appendChild(estado);
      zona = el('div', { clase: 'secciones' });
      contenido.appendChild(zona);
      await cargar();
      S.claseId = S.plan[0] ? S.plan[0].id : null;
      S.vistaClase = false;
      // Si llega desde el calendario de Planificación, abrir esa clase directamente.
      var clasePedida = params.get('clase');
      if (clasePedida && S.plan.some(function (c) { return c.id === clasePedida; })) { S.claseId = clasePedida; S.vistaClase = true; }
      dibujar();
    } catch (e) {
      errorPantalla('No se pudo abrir la pantalla. ' + C.textoError(e));
    }
  }

  iniciar();
})();
