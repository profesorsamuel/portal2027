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
  function guardarRuta() {
    if (!S.asig || !S.trimestreId) return;
    var url = new URL(window.location.href);
    url.searchParams.set('trimestre', S.trimestreId);
    if (S.vistaClase && S.claseId) url.searchParams.set('clase', S.claseId);
    else url.searchParams.delete('clase');
    if (S.vistaClase && S.ventana) url.searchParams.set('seccion', S.ventana);
    else url.searchParams.delete('seccion');
    if (S.vistaClase && S.ventana === 'material' && S.tipoMaterial) url.searchParams.set('formato', S.tipoMaterial);
    else url.searchParams.delete('formato');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url.href);
  }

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
  function chip(texto, tipo) { return el('span', { clase: 'chip' + (tipo ? ' chip-' + tipo : ''), texto: texto }); }
  function campo(texto, control) { return el('label', null, [texto, control]); }

  // Ejecuta una acción de escritura y muestra el resultado real (nunca «guardado» si falló).
  // Separa «no se guardó» de «se guardó pero no se pudo recargar»: si la escritura ya ocurrió,
  // no se debe decir que falló, porque el usuario volvería a crear el mismo registro.
  async function accion(textoOcupado, textoOk, fn) {
    if (textoOcupado) { aviso(textoOcupado, 'info'); }
    try { await fn(); }
    catch (e) { aviso('No se guardó. ' + C.textoError(e), 'error'); return false; }
    try {
      await cargar();
      dibujar();
      if (textoOk) { aviso(textoOk, 'ok'); } else { aviso(''); }
    } catch (e) {
      console.error('Recargar clases después de guardar', e);
      aviso('Se guardó, pero no se pudo actualizar la pantalla. Pulse «Recargar» antes de seguir.', 'info');
    }
    return true;
  }

  /* ---------- carga ---------- */
  async function cargar() {
    var a = S.asig.id, t = S.trimestreId;
    try {
      var revision = await consultar(db.rpc('portal2027_revisar_plazos', {p_asignacion:a,p_trimestre:t}));
      S.revisionPlazos = revision;
      var avisos = revision && revision.avisos || [];
      if (avisos.length || revision.calificadas) {
        aviso((revision.calificadas ? revision.calificadas + ' tarea(s) vencida(s) recibieron 1. ' : '') +
          avisos.map(function(x){return x.estudiante + ' · ' + x.tarea + ': ' + x.problema;}).join(' | '), 'info');
      }
    } catch (revisionError) {
      S.revisionPlazos = {avisos:[{problema:'No se pudo revisar los vencimientos: ' + C.textoError(revisionError)}]};
      aviso('No se pudo revisar plazos y notas. Instale la migración 0166 o revise el error: ' + C.textoError(revisionError), 'info');
    }
    try { S.auditoria = await consultar(db.rpc('portal2027_auditar_salon',{p_asignacion:a,p_trimestre:t})); }
    catch (errorAuditoria) { S.auditoria = {avisos:[{tipo:'Revisión',detalle:'No se pudo verificar asistencia y notas: ' + C.textoError(errorAuditoria)}]}; }
    var r = await Promise.all([
      // La migración 0131 replica materiales por asignación; consultar solo el salón actual.
      consultar(db.from('portal2027_materiales').select('*').eq('asignacion_id', a).eq('trimestre_id', t).order('creado_en', { ascending: false })),
      consultar(db.from('portal2027_tareas').select('*').eq('asignacion_id', a).eq('trimestre_id', t).order('creado_en')),
      consultar(db.from('portal2027_evaluaciones').select('id,categoria,tema,orden,semana,fecha_limite').eq('asignacion_id', a).eq('trimestre_id', t).is('eliminada_en', null).order('orden')),
      consultar(db.from('portal2027_matriculas').select('id,estudiante:portal2027_estudiantes(id,codigo,nombres,apellidos)').eq('salon_id', S.asig.salon.id))
    ]);

    var consultaPlan = function (campos) { return db.from('portal2027_plan_clases').select(campos).eq('asignacion_id', a).eq('trimestre_id', t).is('eliminada_en', null).order('numero'); };
    const camposPlan='id,numero,tema,fecha_inicio,fecha_fin,visible_estudiantes,evaluacion_id,inicio_unidad,fin_unidad,rubrica_clase';
    let respuestaPlan=await consultaPlan(camposPlan+',objetivo,inicio_actividad,desarrollo_actividad,cierre_actividad,recursos,observaciones');
    S.detalleDisponible=!respuestaPlan.error;
    if(respuestaPlan.error)respuestaPlan=await consultaPlan(camposPlan);
    if(respuestaPlan.error)throw respuestaPlan.error;
    S.visibilidadDisponible=true;
    S.plan=C.unidades(respuestaPlan.data||[]);
    for(const x of r[0].concat(r[1])){
      const unidad=S.plan.find(c=>c.ids.includes(x.clase_id));
      if(unidad)x.clase_id=unidad.id;
    }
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
    // Notas de las columnas de Examen (examen escrito + proyecto final): se editan en Ciencia en Escena.
    S.exNotas = {};
    var exIds = S.evals.filter(function (e) { return e.categoria === 'examen'; }).map(function (e) { return e.id; });
    if (exIds.length) {
      var nx = await consultar(db.from('portal2027_notas').select('evaluacion_id,matricula_id,valor,version').in('evaluacion_id', exIds));
      nx.forEach(function (n) { S.exNotas[n.evaluacion_id + '|' + n.matricula_id] = n; });
      var bl = await consultar(db.from('portal2027_evaluaciones').select('id,bloqueada').in('id', exIds));
      bl.forEach(function (b) { var ev = S.evals.filter(function (e) { return e.id === b.id; })[0]; if (ev) { ev.bloqueada = !!b.bloqueada; } });
    }
    var evIds = S.tareas.filter(function (x) { return x.evaluacion_id; }).map(function (x) { return x.evaluacion_id; });
    if (evIds.length) {
      var ns = await consultar(db.from('portal2027_notas').select('evaluacion_id,matricula_id,valor').in('evaluacion_id', evIds));
      ns.forEach(function (n) { S.notas[n.evaluacion_id + '|' + n.matricula_id] = n; });
    }
  }

  function selectorMover(item, tipo) {
    var sel = el('select', { 'aria-label': 'Mover a clase' }, [el('option', { value: '', texto: 'Sin clase asignada', selected: !item.clase_id })].concat(S.plan.map(function(c) { return el('option', { value: c.id, texto: C.nombreUnidad(c.numero) + ' · ' + c.tema, selected: item.clase_id === c.id }); })));
    sel.addEventListener('change', function() {
      accion('Moviendo…', 'Recurso ubicado en la clase.', async function() {
        var r = await db.rpc('portal2027_ubicar_recurso_clase', { p_id: item.id, p_tipo: tipo, p_clase: sel.value || null, p_version: tipo === 'tarea' ? item.version : null });
        if (r.error) throw r.error;
      });
    });
    return sel;
  }
  function fechasEscritosClase(c){
    if(!c || c.numero<2 || c.numero>10)return null;
    const numero=Math.floor(c.numero/2);
    const escritos=S.evals.filter(e=>e.categoria==='ejercicio_escrito');
    const existente=escritos.find(e=>(M.bloqueSemana(e.semana)||{}).ejercicio===numero)
      ||escritos.find(e=>new RegExp('^Ejercicio\\s+'+numero+'\\s*[·-]').test(e.tema||''))
      ||escritos.filter(e=>!e.semana)[numero-1];
    const fecha=el('input',{type:'date',value:existente?.fecha_limite||'','aria-label':'Fecha límite del ejercicio escrito de Clase '+numero});
    const estadoFecha=el('small',{texto:existente?'Fecha del ejercicio escrito':'Escribe una fecha para crear el ejercicio escrito de esta clase.'});
    fecha.addEventListener('change',async()=>{
      if(!fecha.value&&!existente)return;
      fecha.disabled=true;
      const valor=fecha.value||null;
      const ok=await accion('Guardando ejercicio escrito…','Ejercicio escrito de Clase '+numero+' actualizado. El estudiante verá su fecha.',async()=>{
        let id=existente?.id;
        if(!id){id=await consultar(db.rpc('portal2027_crear_evaluacion',{p_asignacion:S.asig.id,p_trimestre:S.trimestreId,p_categoria:'ejercicio_escrito',p_tema:'Ejercicio '+numero+' · '+c.tema,p_tipo:'Ejercicio escrito'}));}
        await consultar(db.rpc('portal2027_fecha_ejercicio_escrito',{p_evaluacion:id,p_fecha:valor}));
      });
      if(!ok)fecha.value=existente?.fecha_limite||'';
      fecha.disabled=false;
    });
    return el('div',{clase:'fechas-escritos-clase'},[
      el('strong',{texto:'✏️ Ejercicio escrito · Clase '+numero}),
      campo('Fecha límite',fecha),estadoFecha
    ]);
  }
  function areaTexto(valor,max,filas,ayuda){return el('textarea',{rows:String(filas||3),maxlength:String(max),placeholder:ayuda||'',value:valor||''});}
  function editorUnidad(c){
    const tema=el('input',{value:c.tema,required:true,maxlength:120});
    const inicio=el('input',{type:'date',value:c.inicio,required:true});
    const fin=el('input',{type:'date',value:c.fin,required:true});
    const det=!!S.detalleDisponible;
    const objetivo=areaTexto(c.objetivo,600,2,'¿Qué debe lograr el estudiante en esta clase?');
    const act1=areaTexto(c.inicio_actividad,2000,3,'Motivación o pregunta inicial · tiempo');
    const act2=areaTexto(c.desarrollo_actividad,2000,4,'Actividad principal · tiempo');
    const act3=areaTexto(c.cierre_actividad,2000,3,'Síntesis o evaluación · tiempo');
    const recursos=areaTexto(c.recursos,1000,2,'Materiales, láminas, guías, laboratorio…');
    const obs=areaTexto(c.observaciones,2000,3,'Notas solo para usted: ajustes, qué funcionó, pendientes.');
    const guardar=boton('Guardar cambios',async()=>{
      if(!tema.value.trim()||!inicio.value||!fin.value||fin.value<inicio.value)return aviso('Revise el tema y las fechas.','error');
      guardar.disabled=true;
      await accion('Guardando…','Clase actualizada en los salones vinculados.',async()=>{
        await consultar(db.rpc('portal2027_editar_unidad',{p_clase:c.id,p_tema:tema.value,p_inicio:inicio.value,p_fin:fin.value}));
        if(det)await consultar(db.rpc('portal2027_editar_detalle_unidad',{p_clase:c.id,p_objetivo:objetivo.value,p_inicio:act1.value,p_desarrollo:act2.value,p_cierre:act3.value,p_recursos:recursos.value,p_observaciones:obs.value}));
      });
      guardar.disabled=false;
    },'boton-principal-chico');
    const hijos=[el('summary',{texto:'✏️ Editar clase y planificación'}),campo('Tema',tema),campo('Inicio',inicio),campo('Finalización',fin)];
    if(det){
      hijos.push(el('h3',{clase:'editor27-titulo',texto:'Planificación de la clase'}),campo('🎯 Objetivo',objetivo),campo('▶ Inicio',act1),campo('🧩 Desarrollo',act2),campo('🏁 Cierre',act3),campo('📦 Recursos',recursos),
        campo('🔒 Observaciones privadas (los estudiantes no las ven)',obs));
    }else{
      hijos.push(el('p',{clase:'mensaje info',texto:'Para agregar objetivo, inicio, desarrollo, cierre y recursos, ejecute la migración 0169 en Supabase.'}));
    }
    hijos.push(guardar);
    return el('details',{clase:'editor27'},hijos);
  }
  // Interruptor publicar / ocultar, usado en la lista de clases y dentro de la clase abierta.
  function conmutadorVisibilidad(c){
    var check = el('input', { type: 'checkbox', checked: c.visible_estudiantes !== false, disabled: !S.visibilidadDisponible, title: S.visibilidadDisponible ? 'Publicar u ocultar clase' : 'Ejecute la migración 0069 en Supabase para activar este control' });
    check.addEventListener('change', async function () {
      var nuevo = check.checked; check.disabled = true;
      var ok = await accion('Actualizando visibilidad…', nuevo ? 'Clase publicada para los estudiantes.' : 'Clase oculta para los estudiantes.', async function () {
        var r = await db.rpc('portal2027_visibilidad_clase', { p_clase: c.id, p_visible: nuevo });
        if (r.error) throw r.error;
      });
      if (!ok) { check.checked = !nuevo; check.disabled = false; }
    });
    return el('label', { clase: 'clase-publicacion' }, [check, el('span', { texto: !S.visibilidadDisponible ? 'Pendiente de activar en Supabase' : (c.visible_estudiantes !== false ? 'Visible a estudiantes' : 'Oculta a estudiantes') })]);
  }
  function tareasUnidad(id,papelera){
    return agruparJuegos(S.tareas.filter(t=>(t.clase_id||null)===id && (papelera||!t.eliminada_en))).sort(C.ordenTareasUnidad);
  }
  function navegacionClases() {
    var sec = el('section', { clase: 'bloque clases-navegacion' }, [el('h2', { texto: '📚 Clases del trimestre' }), el('p', { clase: 'bloque-ayuda', texto: 'Seleccione una clase para agregar su PDF, imágenes, enlaces y tareas.' })]);
    var opciones=S.plan.slice();if(S.tareas.concat(S.materiales).some(x=>!x.clase_id))opciones.push({id:null,numero:null,tema:'Sin clase asignada'});
    sec.appendChild(el('div', { clase: 'unidades27' }, opciones.map(function(c) {
      var nm = S.materiales.filter(function(m) { return (m.clase_id || null) === c.id && !m.eliminado_en; }).length;
      var nt=tareasUnidad(c.id).length;
      var esSin = c.numero === null;
      var selector = el('button', { type: 'button', clase: 'unidad27' + (S.claseId === c.id ? ' activa' : ''), 'aria-pressed': S.claseId === c.id ? 'true' : 'false', onclick: function() { S.claseId = c.id; S.vistaClase = true; S.ventana = null; S.tipoMaterial = null; S.editando = null; S.nuevaTarea = false; S.abierta = null; S.revisando = null; dibujar(); window.scrollTo(0, 0); } }, [
      el('strong',{texto:C.nombreUnidad(c.numero)}),esSin?null:el('b',{texto:c.tema}),esSin?null:el('small',{texto:C.periodo(c)}),
        el('span', { clase: 'clase-conteo' }, [chip('📎 ' + nm, nm ? 'azul' : ''), chip('✏️ ' + nt, nt ? 'ambar' : '')])
      ]);
      if (esSin) return selector;
      return el('div', { clase: 'clase-control-visibilidad' }, [selector, conmutadorVisibilidad(c)]);
    })));
    if (!S.plan.length) sec.appendChild(el('p', { clase: 'mensaje info', texto: 'Agregue las clases en Planificación para organizar sus recursos.' }));
    sec.appendChild(el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-planificacion.html?asignacion=' + encodeURIComponent(S.asig.id), texto: 'Ir a Planificación' }));
    return sec;
  }

  // Cabecera de la clase abierta: volver, anterior y siguiente.
  function cabeceraClase() {
    const c=S.plan.find(u=>u.id===S.claseId);
    return el('section',{clase:'unidad27'},[
      boton('← Todas las clases',()=>{S.vistaClase=false;dibujar();},'portal-regresar'),
      el('strong',{texto:C.nombreUnidad(c?.numero)}),c?el('b',{texto:c.tema}):null,
      c?el('small',{texto:C.periodo(c)}):null,
      c&&c.objetivo?el('p',{clase:'clase-objetivo',texto:'🎯 '+c.objetivo}):null,
      c?conmutadorVisibilidad(c):null,
      c?editorUnidad(c):null,c?fechasEscritosClase(c):null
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
    if (S.tipoMaterial === 'pdf' || S.tipoMaterial === 'archivo') { return formArchivosMultiples(); }
    var titulo = el('input', { type: 'text', maxlength: '120', required: true });
    var desc = el('textarea', { rows: '2', maxlength: '2000' });
    var archivo = el('input', { type: 'file', accept: S.tipoMaterial === 'html' ? '.html' : S.tipoMaterial === 'pdf' ? '.pdf' : S.tipoMaterial === 'imagen' ? '.jpg,.jpeg,.png,.webp' : C.ACEPTAR, required: S.tipoMaterial === 'pdf' || S.tipoMaterial === 'imagen' || S.tipoMaterial === 'html' });
    var enlace = el('input', { type: 'url', placeholder: 'https://…', required: S.tipoMaterial === 'enlace' });
    var pub = el('input', { type: 'checkbox', checked: true });
    var enviar = el('button', { clase: 'boton boton-principal-chico', type: 'submit', texto: 'Agregar material' });
    var f = el('form', { clase: 'formulario-clases' }, [
      campo('Título', titulo), campo('Descripción (opcional)', desc), S.tipoMaterial === 'enlace' ? campo('Enlace de tarea o recurso', enlace) : campo('Archivo (hasta ' + F.maxMB('materiales') + ' MB)', archivo),
      S.tipoMaterial === 'enlace' ? null : F.vincularPeso(archivo, 'materiales'),
      S.tipoMaterial==='enlace'?enviar:el('p',{texto:'El archivo se publica al seleccionarlo.'})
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
      if (arch && S.tipoMaterial === 'html' && !/\.html$/i.test(arch.name) || arch && S.tipoMaterial === 'pdf' && !/\.pdf$/i.test(arch.name) || arch && S.tipoMaterial === 'imagen' && !/\.(png|jpe?g|webp)$/i.test(arch.name)) { aviso('El archivo no corresponde al tipo elegido.', 'error'); return; }
      if (arch && /\.webp$/i.test(arch.name)) {
        try { arch = await C.reducirImagen(arch); } catch (e) { console.error('Convertir WEBP', e); aviso('No se pudo preparar la imagen WEBP. Elija otra foto.', 'error'); return; }
      }
      if (arch) {
        var v = S.tipoMaterial === 'html' ? { tipo: 'text/plain', error: F.errorTamano(arch, 'materiales') } : C.validar(arch);
        if (v.error) { aviso(v.error, 'error'); return; }
        ruta = S.asig.id + '/' + Date.now() + '-' + C.nombreSeguro(arch.name);
        nombre = arch.name;
      }
      guardando = true; archivo.disabled = true;
      var subido = false;
      await accion('Guardando material…', 'Material guardado.', async function () {
        if (arch) {
          var s = await db.storage.from(C.BUCKET_MATERIALES).upload(ruta, arch, { contentType: S.tipoMaterial === 'html' ? 'text/plain' : C.validar(arch).tipo, cacheControl: '0', upsert: false });
          if (s.error) { throw s.error; }
          subido = true;
        }
        var g = await db.rpc('portal2027_crear_material_clase', {
          p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_titulo: titulo.value, p_descripcion: desc.value,
          p_ruta: ruta, p_nombre: nombre, p_publicado: true, p_clase: S.claseId, p_enlace: enlace.value || null
        });
        if(!g.error) S.tipoMaterial=null;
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

  function formArchivosMultiples() {
    var tipo = S.tipoMaterial, items = [], ocupado = false;
    var titulo = el('input', { type:'text', maxlength:'120', placeholder:'Opcional: nombre común para numerar los archivos' });
    var desc = el('textarea', { rows:'2', maxlength:'2000' });
    var archivo = el('input', { type:'file', multiple:true, accept:tipo==='pdf'?'.pdf':C.ACEPTAR });
    var lista = el('ul', { clase:'fotos-previas' });
    var progreso = el('progress', { max:'1', value:'0', hidden:true, 'aria-label':'Archivos procesados' });
    var estadoLote = el('p', { role:'status', 'aria-live':'polite' });
    var enviar = el('button', { type:'submit', clase:'boton boton-principal-chico', texto:'Subir archivos seleccionados' });
    var reintentar = boton('Reintentar los fallidos', function(){subir();});
    reintentar.hidden = true;
    var nuevaTanda=boton('Elegir otra tanda',function(){items=[];progreso.hidden=true;estadoLote.textContent='Seleccione los siguientes archivos.';mostrar();});
    nuevaTanda.hidden=true;
    var f = el('form', { clase:'formulario-clases' }, [
      campo('Título común (opcional)',titulo), campo('Descripción (opcional)',desc),
      campo(tipo==='pdf'?'Seleccione varios PDF':'Seleccione varios archivos de audio, video o documentos',archivo),
      F.vincularPeso(archivo,'materiales'),lista,enviar,progreso,estadoLote,reintentar,nuevaTanda
    ]);
    function mostrar() {
      lista.replaceChildren(...items.map(function(it){
        var quitar=boton('Quitar',function(){items=items.filter(x=>x!==it);mostrar();});
        quitar.disabled=ocupado||it.ok;
        return el('li',null,[el('span',{texto:it.file.name+' · '+(it.ok?'Subido':it.error||'Listo para subir')}),quitar]);
      }));
      enviar.disabled=ocupado||!items.some(x=>!x.ok);
      reintentar.hidden=!items.some(x=>x.error&&!x.ok);
      nuevaTanda.hidden=ocupado||!items.length||items.some(x=>!x.ok);
    }
    function agregar(files) {
      if(ocupado)return;
      var nuevos=Array.from(files||[]);
      if(items.length+nuevos.length>40){estadoLote.textContent='Máximo 40 archivos por tanda.';return;}
      nuevos.forEach(function(file){
        var error=tipo==='pdf'&&!/\.pdf$/i.test(file.name)?'Seleccione solo PDF.':
          !C.ACEPTAR.split(',').some(ext=>file.name.toLowerCase().endsWith(ext))?'Tipo de archivo no admitido.':
          C.validar(file).error||'';
        items.push({file:file,error:error,ok:false});
      });
      estadoLote.textContent=items.length+' archivo(s) seleccionados.';
      mostrar();
    }
    archivo.addEventListener('change',function(){agregar(archivo.files);archivo.value='';});
    habilitarArrastre(f,archivo,agregar);
    async function subir(){
      if(ocupado)return;
      var pendientes=items.filter(x=>!x.ok);
      if(!pendientes.length){estadoLote.textContent='Seleccione archivos para subir.';return;}
      ocupado=true;archivo.disabled=true;titulo.disabled=true;desc.disabled=true;mostrar();
      progreso.hidden=false;progreso.max=pendientes.length;progreso.value=0;
      var contexto={asignacion:S.asig.id,trimestre:S.trimestreId,clase:S.claseId,descripcion:desc.value,base:titulo.value.trim()};
      for(var i=0;i<pendientes.length;i++){
        var it=pendientes[i],ruta=null;
        it.error='';
        estadoLote.textContent='Subiendo '+(i+1)+' de '+pendientes.length+': '+it.file.name;
        try{
          if(tipo==='pdf'&&!/\.pdf$/i.test(it.file.name)){it.error='Seleccione solo PDF.';throw new Error(it.error);}
          if(!C.ACEPTAR.split(',').some(ext=>it.file.name.toLowerCase().endsWith(ext))){it.error='Tipo de archivo no admitido.';throw new Error(it.error);}
          var validacion=C.validar(it.file);
          if(validacion.error){it.error=validacion.error;throw new Error(it.error);}
          ruta=contexto.asignacion+'/'+Date.now()+'-'+(window.crypto&&window.crypto.randomUUID?window.crypto.randomUUID():Math.random().toString(36).slice(2))+'-'+C.nombreSeguro(it.file.name);
          var subida=await db.storage.from(C.BUCKET_MATERIALES).upload(ruta,it.file,{contentType:validacion.tipo,cacheControl:'0',upsert:false});
          if(subida.error)throw subida.error;
          var nombre=contexto.base?(pendientes.length>1?contexto.base+' '+(items.indexOf(it)+1):contexto.base):it.file.name.replace(/\.[^.]+$/,'');
          var registro=await db.rpc('portal2027_crear_material_clase',{
            p_asignacion:contexto.asignacion,p_trimestre:contexto.trimestre,p_clase:contexto.clase,
            p_titulo:nombre.slice(0,120),p_descripcion:contexto.descripcion,p_ruta:ruta,
            p_nombre:it.file.name,p_publicado:true,p_enlace:null
          });
          if(registro.error)throw registro.error;
          ruta=null;it.ok=true;it.error='';
        }catch(e){
          console.error('Subida de material',it.file.name,e);
          it.error=it.error||C.textoError(e);
          if(ruta){try{await db.storage.from(C.BUCKET_MATERIALES).remove([ruta]);}catch(limpieza){console.error('Limpiar archivo sin registro',limpieza);}}
        }
        progreso.value=i+1;mostrar();
      }
      ocupado=false;archivo.disabled=false;titulo.disabled=false;desc.disabled=false;mostrar();
      var correctos=items.filter(x=>x.ok).length, fallidos=items.length-correctos;
      estadoLote.textContent='Subidos: '+correctos+' · No subidos: '+fallidos+(fallidos?'. Revise la lista y reintente.':'');
      try{
        await cargar();
        var seccion=f.parentNode, anterior=seccion&&seccion.querySelector('.materiales-lista');
        if(anterior)anterior.remove();
        var vacio=seccion&&seccion.querySelector('.vacio-texto');
        if(vacio)vacio.remove();
        if(seccion)seccion.appendChild(listaMateriales(S.materiales.filter(function(m){
          return (m.clase_id||null)===contexto.clase&&!m.eliminado_en&&!/\.html$/i.test(m.archivo_nombre||'');
        })));
        aviso('Subidos: '+correctos+' · No subidos: '+fallidos,fallidos?'info':'ok');
      }
      catch(e){aviso('Se guardaron los archivos, pero no se pudo actualizar la lista. Pulse «Recargar».','info');}
    }
    f.addEventListener('submit',function(ev){ev.preventDefault();subir();});
    return f;
  }

  function filaMaterial(m,tipo,nombre,papelera){
      const vista=esFoto(m)?C.miniatura(m):el('span',{clase:'rm-tipo t-'+tipo.toLowerCase().replace(/[^a-z0-9]/g,''),texto:tipo});
      if(esFoto(m))vista.onerror=()=>vista.replaceWith(el('span',{clase:'rm-tipo t-imagen',texto:'Imagen'}));
      const abrir=ev=>{if(esFoto(m))C.visorImagenes(fotosDeLaClase(m),m);
        else if(m.archivo_ruta)abrirMaterial(m);
        else if(C.urlSegura(m.enlace))window.open(C.urlSegura(m.enlace),'_blank','noopener,noreferrer');
        else ev.currentTarget.closest('li').querySelector('.rm-editar')?.click();};
      return el('button',{type:'button',clase:'rm-portada',disabled:papelera,onclick:abrir,'aria-label':/\.pdf$/i.test(m.archivo_nombre||'')?'Descargar '+nombre:'Abrir '+nombre},[
        vista,el('span',{clase:'rm-texto'},[el('strong',{texto:nombre}),el('small',{texto:tipo+(m.archivo_nombre&&m.archivo_nombre!==nombre?' · '+m.archivo_nombre:'')})])]);
  }
  /* ---------- ayudas de materiales (fila y foto) ---------- */
  function esFoto(m) { return !!m.archivo_ruta && /\.(jpe?g|png)$/i.test(m.archivo_nombre || ''); }
  function fotosDeLaClase(m){return S.materiales.filter(x=>esFoto(x)&&x.clase_id===m.clase_id&&!x.eliminado_en).sort(C.ordenUnidad);}
  async function abrirMaterial(m) {
    try { if (/\.pdf$/i.test(m.archivo_nombre||'')) await C.descargar(C.BUCKET_MATERIALES,m.archivo_ruta,m.archivo_nombre); else await C.abrir(C.BUCKET_MATERIALES, m.archivo_ruta); } catch (e) { aviso('No se pudo descargar o abrir el archivo. ' + C.textoError(e), 'error'); }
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

  function arrastreMaterial(fila,asa,i,mover){
    const portada=fila.querySelector('.rm-portada');
    portada.draggable=false;
    portada.querySelectorAll('img').forEach(img=>img.draggable=false);
    for(const control of [asa,portada]){
      control.addEventListener('pointerdown',e=>{
        const caja=fila.closest('.rm27');
        if(!caja.classList.contains('ordenando')||!e.isPrimary||e.button!==0||S.guardandoOrden)return;
        e.preventDefault();
        const id=e.pointerId;
        control.setPointerCapture(id);
        const pista=el('div',{clase:'rm-flotante',role:'status'});
        document.body.append(pista);
        fila.classList.add('rm-origen');
        let y=e.clientY,x=e.clientX,destino=null,frame,ultimo=performance.now();
        const filas=Array.from(fila.parentNode.querySelectorAll('li[data-pos]')).filter(f=>!f.hidden);
        const barra=caja.closest('.ventana-clase')?.querySelector('.ventana-clase-barra');
        function actualizar(){
          const arriba=Math.max(0,Math.min(120,barra?.getBoundingClientRect().bottom||0));
          const punto=Math.min(innerHeight-8,Math.max(arriba+8,y));
          const siguiente=filas.find(f=>f.getBoundingClientRect().bottom>=punto)||filas.at(-1);
          if(destino!==siguiente){
            destino?.classList.remove('destino27');
            destino=siguiente;
            destino.classList.add('destino27');
            pista.textContent='Mover '+(i+1)+' → '+(Number(destino.dataset.pos)+1);
          }
          pista.style.top=Math.max(8,Math.min(innerHeight-55,y-62))+'px';
          pista.style.left=Math.max(8,Math.min(innerWidth-pista.offsetWidth-8,x+14))+'px';
          return Math.max(-1,Math.min(1,Math.max(0,y-innerHeight+95)/95-Math.max(0,arriba+95-y)/95));
        }
        function ciclo(t){
          if(!fila.isConnected){fin();return;}
          const velocidad=actualizar();
          if(velocidad)window.scrollBy({top:velocidad*Math.min(40,t-ultimo)*0.85,behavior:'instant'});
          ultimo=t;
          frame=requestAnimationFrame(ciclo);
        }
        function cancelar(ev){if(ev.key==='Escape')fin();}
        function fin(ev){
          if(ev&&ev.pointerId!==id)return;
          cancelAnimationFrame(frame);
          document.removeEventListener('keydown',cancelar);
          control.onpointermove=control.onpointerup=control.onpointercancel=control.onlostpointercapture=null;
          if(control.hasPointerCapture(id))control.releasePointerCapture(id);
          if(ev?.type==='pointerup'){x=ev.clientX;y=ev.clientY;actualizar();}
          fila.classList.remove('rm-origen');
          destino?.classList.remove('destino27');
          pista.remove();
          if(ev?.type==='pointerup'&&destino&&x>=0&&x<=innerWidth)mover(Number(destino.dataset.pos));
        }
        control.onpointermove=ev=>{if(ev.pointerId===id){x=ev.clientX;y=ev.clientY;}};
        control.onpointerup=control.onlostpointercapture=control.onpointercancel=fin;
        document.addEventListener('keydown',cancelar);
        actualizar();frame=requestAnimationFrame(ciclo);
      });
    }
    portada.addEventListener('click',ev=>{
      if(fila.closest('.ordenando')){ev.preventDefault();ev.stopImmediatePropagation();}
    },true);
  }

  function ordenarFila(fila,x,lista,tipo){
    const i=lista.indexOf(x);
    if(i<0||lista.length<2||!S.claseId)return fila;
    fila.dataset.pos=i;
    async function mover(j){
      if(j===i||j<0||j>=lista.length)return;
      const copia=lista.slice();copia.splice(i,1);copia.splice(j,0,x);
      // El servidor espera todos los registros activos de la clase, incluidos
      // los laboratorios que se muestran en otra sección.
      const completos=tipo==='tarea'?tareasUnidad(S.claseId).filter(t=>!t.eliminada_en):
        S.materiales.filter(t=>t.clase_id===S.claseId&&!t.eliminado_en).sort(C.ordenUnidad);
      const visibles=new Set(lista.map(t=>t.id));
      let siguiente=0;
      const orden=completos.map(t=>visibles.has(t.id)?copia[siguiente++]:t);
      const ids=orden.flatMap(t=>(t.etapas||[t]).map(y=>y.id));
      const clase=S.claseId;
      const guardar=()=>consultar(db.rpc('portal2027_orden_unidad',{p_clase:clase,p_tipo:tipo,p_ids:ids}));
      if(tipo!=='material'){
        if(S.guardandoOrden)return;
        S.guardandoOrden=true;
        const selector=fila.querySelector('.rm-puesto');
        try{
          const ok=await accion(null,null,guardar);
          if(ok&&S.claseId===clase){
            const nueva=document.querySelector('.bloque-tareas .tareas-cuadricula>li[data-pos="'+j+'"]');
            if(nueva){nueva.classList.add('tarea-movida');nueva.scrollIntoView({block:'center',behavior:'smooth'});}
          }
        }finally{
          S.guardandoOrden=false;
          if(selector?.isConnected)selector.value=String(i+1);
        }
        return;
      }
      if(S.guardandoOrden)return;
      S.guardandoOrden=true;
      const caja=fila.closest('.rm27');
      caja.inert=true;
      const selector=fila.querySelector('.rm-puesto');
      selector.value=String(i+1);
      try{
        const ok=await accion(null,null,guardar);
        if(ok&&S.claseId===clase&&['material','juegos','retos','laminas','laboratorios','diagnostico'].includes(S.ventana)){
          const nueva=zona.querySelector('.rm-fila[data-pos="'+j+'"]');
          if(nueva){
            nueva.scrollIntoView({block:'center',behavior:'instant'});
            nueva.classList.add('rm-movido');
            nueva.querySelector('.rm-puesto')?.focus({preventScroll:true});
          }
        }
      }finally{S.guardandoOrden=false;caja.inert=false;}
    }
    let puestoTarea=null;
    const asa=boton(tipo==='material'?'⠿':'⠿ Arrastrar',()=>{},'asa27');
    asa.setAttribute('aria-label','Arrastrar '+x.titulo);
    if(tipo==='material'||tipo==='tarea'){
      const puesto=el('select',{clase:'rm-puesto',title:'Mover directamente a otra posición','aria-label':'Mover '+x.titulo+' al puesto'},
        lista.map((_,n)=>el('option',{value:String(n+1),texto:String(n+1).padStart(2,'0'),selected:n===i})));
      puesto.onchange=()=>mover(Number(puesto.value)-1);
      if(fila.querySelector('.rm-num'))fila.querySelector('.rm-num').replaceWith(puesto);
      else puestoTarea=puesto;
      fila.classList.add('rm-movible');
      if(tipo==='material')arrastreMaterial(fila,asa,i,mover);
      else asa.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        e.preventDefault();asa.setPointerCapture(e.pointerId);
        let destino=fila;
        asa.onpointermove=ev=>{
          if(ev.pointerId!==e.pointerId)return;
          if(ev.clientY<48||ev.clientY>innerHeight-48)window.scrollBy(0,ev.clientY<48?-22:22);
          const otra=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('li[data-pos]');
          if(otra&&otra.parentNode===fila.parentNode){destino.classList.remove('destino27');destino=otra;destino.classList.add('destino27');}
        };
        const limpiar=()=>{destino.classList.remove('destino27');asa.onpointermove=asa.onpointerup=asa.onpointercancel=asa.onlostpointercapture=null;};
        asa.onpointercancel=asa.onlostpointercapture=limpiar;
        asa.onpointerup=ev=>{if(ev.pointerId!==e.pointerId)return;const posicion=Number(destino.dataset.pos);limpiar();mover(posicion);};
      };
    }
    const txtSubir=tipo==='tarea'?'↑ Subir':'↑', txtBajar=tipo==='tarea'?'↓ Bajar':'↓';
    fila.prepend(el('div',{clase:'orden27'},[asa,
      puestoTarea&&!(tipo==='tarea'&&i>=12)?el('label',{clase:'puesto27'},[el('span',{texto:tipo==='tarea'?'Tarea':'Puesto'}),puestoTarea]):null,
      i?boton(txtSubir,()=>mover(i-1),'ord-subir'):null,
      i<lista.length-1?boton(txtBajar,()=>mover(i+1),'ord-bajar'):null]));
    return fila;
  }
  function listaMateriales(lista){
    lista.sort(C.ordenUnidad);
    const activos=lista.filter(m=>!m.eliminado_en);
    const visibles=activos.filter(m=>m.publicado).length;
    const caja=el('div',{clase:'materiales-lista rm27'});
    const buscar=el('input',{type:'search',placeholder:'Buscar por título o archivo','aria-label':'Buscar materiales'});
    const filtro=el('select',{'aria-label':'Filtrar por visibilidad'},['Todos','Visibles','Ocultos'].map((texto,i)=>el('option',{value:String(i),texto})));
    const listaUI=el('ol',{clase:'rm-filas'});
    // Un botón por tipo (Imágenes, PDF, Enlaces, Otros) que abre o cierra su grupo.
    const GRUPOS=[['imagen','🖼️','Imágenes'],['pdf','📕','PDF'],['enlace','🔗','Enlaces'],['otros','🎧','Audio, video y documentos']];
    const grupoDe=m=>esFoto(m)?'imagen':/\.pdf$/i.test(m.archivo_nombre||'')?'pdf':(!m.archivo_ruta&&m.enlace)?'enlace':'otros';
    // Funciona como pestañas: al tocar un botón se ve solo ese tipo; al tocarlo otra vez se cierra.
    const abierto=g=>S.grupoActivo===S.claseId+':'+g;
    const repintar=[];
    const botonesGrupo=GRUPOS.map(([g,icono,nombreG])=>{
      const cantidad=lista.filter(m=>!m.eliminado_en&&grupoDe(m)===g).length;
      const bt=el('button',{type:'button',clase:'rm-grupo rm-grupo-'+g});
      const pintar=()=>{bt.textContent=icono+' '+nombreG+' ('+cantidad+')  '+(abierto(g)?'▲ Cerrar':'▼ Abrir');bt.setAttribute('aria-expanded',String(abierto(g)));};
      repintar.push(pintar);
      bt.onclick=()=>{const k=S.claseId+':'+g;S.grupoActivo=S.grupoActivo===k?null:k;repintar.forEach(f=>f());filtrar();};
      bt.hidden=!cantidad;
      pintar();
      return bt;
    });
    const barraGrupos=el('div',{clase:'rm-grupos'},botonesGrupo);
    // Vista en cuadritos (por defecto) o en lista; se recuerda en este navegador.
    let vista='cuadros';
    try{vista=localStorage.getItem('portal2027_vista_materiales')==='lista'?'lista':'cuadros';}catch(e){/* almacenamiento opcional */}
    const bCuadros=boton('▦ Cuadritos',()=>ponerVista('cuadros'),'rm-vista');
    const bLista=boton('☰ Lista',()=>ponerVista('lista'),'rm-vista');
    const grupoVista=el('div',{clase:'rm-vistas',role:'group','aria-label':'Forma de ver los materiales'},[bCuadros,bLista]);
    function ponerVista(v){
      vista=v;
      try{localStorage.setItem('portal2027_vista_materiales',v);}catch(e){/* almacenamiento opcional */}
      caja.classList.toggle('vista-cuadros',v==='cuadros');
      bCuadros.setAttribute('aria-pressed',String(v==='cuadros'));
      bLista.setAttribute('aria-pressed',String(v==='lista'));
    }
    const avisoLista=el('p',{role:'status',clase:'rm-ayuda'});
    const ordenar=boton('↕ Ordenar arrastrando',()=>{
      const modo=caja.classList.toggle('ordenando');
      S.ordenandoMateriales=modo?S.claseId:null;
      ordenar.textContent=modo?'✓ Terminar':'↕ Ordenar arrastrando';
      ordenar.setAttribute('aria-pressed',String(modo));
      buscar.disabled=filtro.disabled=modo;barraGrupos.querySelectorAll('button').forEach(x=>x.disabled=modo);
      listaUI.querySelectorAll('.rm-editar[aria-expanded=true]').forEach(b=>b.click());
      listaUI.querySelectorAll('details').forEach(d=>d.open=false);
      filtrar();
    },'rm-orden');
    const opciones=[];
    let seleccionando=false;
    const iniciar=boton('Seleccionar',()=>{
      seleccionando=!seleccionando;
      iniciar.textContent=seleccionando?'Cancelar':'Seleccionar';
      ordenar.disabled=seleccionando;
      caja.classList.toggle('seleccion-material',seleccionando);
      for(const {check,fila} of opciones){
        check.checked=false;
        if(seleccionando)fila.querySelector('.rm-editar[aria-expanded="true"]')?.click();
      }
      filtrar();
    });
    iniciar.hidden=!activos.length;
    const todos=boton('Seleccionar todos',()=>{
      const marcar=opciones.some(o=>!o.fila.hidden&&!o.check.checked);
      for(const o of opciones)o.check.checked=marcar&&!o.fila.hidden;
      actualizarSeleccion();
    });
    const quitar=boton('Eliminar (0)',async()=>{
      const lote=opciones.filter(o=>o.check.checked&&!o.fila.hidden);
      if(!lote.length||caja.inert)return;
      const nombres=lote.slice(0,6).map(o=>'• '+o.nombre).join('\n');
      if(!window.confirm('¿Enviar a la papelera los materiales seleccionados ('+lote.length+')?\n\n'+nombres+
        (lote.length>6?'\n… y '+(lote.length-6)+' más':'')+
        '\n\nTambién se quitarán las copias sincronizadas en los salones vinculados.'))return;
      caja.inert=true;
      const fallos=[];
      try{
        const ok=await accion('Enviando a la papelera…','Materiales enviados a la papelera: '+lote.length,async()=>{
          for(const o of lote){
            try{
              const r=await db.rpc('portal2027_actualizar_material',{p_id:o.m.id,p_publicado:null,p_a_papelera:true});
              if(r.error||r.data===false)throw r.error||new Error('Sin cambios');
              o.check.checked=false;
            }catch(e){console.error(e);fallos.push(o.nombre);}
          }
        });
        if(ok&&fallos.length)window.alert('Enviados a la papelera: '+(lote.length-fallos.length)+' de '+lote.length+'. No se pudo confirmar el envío de:\n'+fallos.join('\n'));
      }finally{caja.inert=false;actualizarSeleccion();}
    },'boton-peligro');
    const barra=el('div',{clase:'rm-seleccion'},[iniciar,todos,quitar]);
    function actualizarSeleccion(){
      iniciar.disabled=caja.classList.contains('ordenando');
      todos.hidden=quitar.hidden=!seleccionando;
      let n=0,disponibles=0;
      for(const {fila,check} of opciones){
        if(fila.hidden)check.checked=false;
        else disponibles++;
        fila.classList.toggle('marcado',check.checked);
        if(check.checked)n++;
      }
      todos.disabled=!disponibles;
      todos.textContent=n&&n===disponibles?'Desmarcar todos':'Seleccionar todos ('+disponibles+')';
      quitar.disabled=!n;
      quitar.textContent='Eliminar ('+n+')';
      if(seleccionando)avisoLista.textContent=disponibles?'Solo se seleccionan los resultados actuales. Al filtrar se desmarcan los que dejan de aparecer.':'Sin materiales para seleccionar.';
    }
    ordenar.hidden=activos.length<2||!S.claseId;
    const limpiar=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    function filtrar(){
      const modo=caja.classList.contains('ordenando');
      let n=0,agrupadas=0;
      lista.forEach((m,i)=>{
        const mostrar=modo?!m.eliminado_en:
          limpiar([m.titulo,m.archivo_nombre,m.descripcion].join(' ')).includes(limpiar(buscar.value.trim())) &&
          (filtro.value==='0'||(!m.eliminado_en&&m.publicado===(filtro.value==='1')));
        const enGrupo=mostrar&&!modo&&!seleccionando&&!m.eliminado_en&&!abierto(grupoDe(m))&&!buscar.value.trim()&&filtro.value==='0';
        listaUI.children[i].hidden=!mostrar||enGrupo;
        if(enGrupo)agrupadas++;
        else if(mostrar)n++;
      });
      avisoLista.textContent=modo?'Arrastra la foto o el título. Acércate al borde para desplazarte. También puedes elegir el puesto en el número.':!(n+agrupadas)?'Sin coincidencias. Cambia la búsqueda o el filtro.':n+agrupadas!==lista.length?(n+agrupadas)+' de '+lista.length+' recursos':activos.length>1&&S.claseId?'Toca el número para cambiar de puesto o pulsa Ordenar para arrastrar.':'';
      actualizarSeleccion();
      avisoLista.hidden=!avisoLista.textContent;
    }
    buscar.oninput=filtro.onchange=filtrar;
    const total=el('strong',{texto:activos.length+(activos.length===1?' material':' materiales')});
    caja.append(el('div',{clase:'rm-total'},[total,el('span',{texto:visibles+' visibles · '+(activos.length-visibles)+' ocultos'}),grupoVista,ordenar]),barraGrupos,
      el('div',{clase:'rm-filtro'},[buscar,filtro]),barra,avisoLista,listaUI);
    lista.forEach(m=>{
      const i=activos.indexOf(m), papelera=i<0;
      const tipo=esFoto(m)?'Imagen':m.archivo_nombre?.split('.').pop().toUpperCase()||(m.enlace?'Enlace':'Texto');
      const nombre=m.titulo||m.archivo_nombre||tipo;
      const portada=filaMaterial(m,tipo,nombre,papelera);
      const fila=el('li',{clase:'rm-fila'},[el('span',{clase:'rm-num',texto:papelera?'–':String(i+1).padStart(2,'0')}),portada]);
      listaUI.append(fila);
      if(papelera){fila.append(botonQuitar(m,true));return;}
      const visible=el('button',{type:'button',clase:'rm-estado',role:'switch','aria-checked':String(m.publicado),
        'aria-label':'Visible para estudiantes · '+nombre,title:m.publicado?'Ocultar a los estudiantes':'Mostrar a los estudiantes',
        texto:m.publicado?'● Visible':'○ Oculto',onclick:()=>alternarVisible(m)});
      const secExtra=seccionDeMaterial(m),descLimpia=limpiarDescripcionExtra(m.descripcion||'');
      const titulo=el('input',{value:nombre,maxlength:120}),desc=el('textarea',{texto:descLimpia,rows:2,maxlength:1900}),url=el('input',{type:'url',value:m.enlace||''});
      const editar=el('button',{type:'button',clase:'rm-editar',texto:'Editar','aria-label':'Editar '+nombre,'aria-expanded':'false','aria-controls':'editar-'+m.id});
      function mostrar(abierto){
        panel.hidden=!abierto;
        editar.textContent=abierto?'Cerrar':'Editar';
        editar.setAttribute('aria-label',editar.textContent+' '+nombre);
        editar.setAttribute('aria-expanded',String(abierto));
        if(abierto){
          titulo.focus({preventScroll:true});
          panel.scrollIntoView({block:'nearest'});
        }else{
          panel.querySelector('details').open=false;
          editar.focus({preventScroll:true});
        }
      }
      editar.onclick=()=>mostrar(panel.hidden);
      let ubicacion=null;
      if(secExtra==='laminas'||secExtra==='retos'){
        const opciones=P.puestos.lista.filter(x=>x.seccion===secExtra);
        ubicacion=el('select',null,[secExtra==='laminas'?el('option',{value:'',texto:'Sin número'}):null,...opciones.map(x=>el('option',{value:x.clave,texto:x.nombre}))]);
        ubicacion.value=P.puestos.de(m)||(secExtra==='retos'?'reto':'');
      }
      let numeroSel=null;
      if(secExtra==='laboratorios'||secExtra==='retos'){
        numeroSel=el('select',null,[1,2,3].map(n=>el('option',{value:String(n),texto:'Número '+n})));
        numeroSel.value=String(P.puestos.numero(m));
      }
      const guardar=boton('Guardar cambios',async()=>{
        if(!titulo.value.trim()||(m.enlace&&!C.urlSegura(url.value)))return aviso('Revise el título y el enlace.','error');
        guardar.disabled=true;
        const descFinal=secExtra?SECCIONES_EXTRA[secExtra].etiqueta+P.puestos.marca(ubicacion?ubicacion.value:'')+P.puestos.marcaNumero(numeroSel?numeroSel.value:1)+P.puestos.marcaParte(P.puestos.parte(m))+(desc.value.trim()?' '+desc.value.trim():''):desc.value;
        await accion('Guardando…','Material actualizado.',()=>consultar(db.rpc('portal2027_editar_recurso',{p_id:m.id,p_titulo:titulo.value,p_descripcion:descFinal,p_enlace:url.value||null})));
        guardar.disabled=false;
      },'rm-guardar');
      const acciones=el('div',{clase:'rm-acciones'},[guardar,boton('Cancelar',()=>{titulo.value=nombre;desc.value=descLimpia;url.value=m.enlace||'';mostrar(false);})]);
      const panel=el('div',{clase:'rm-panel editor27',id:'editar-'+m.id,hidden:true},[campo('Título',titulo),campo('Descripción',desc),ubicacion?campo('Ubicación en la clase',ubicacion):null,numeroSel?campo('Número',numeroSel):null,m.enlace?campo('Enlace',url):null,acciones,
        el('details',{clase:'rm-mas'},[el('summary',{texto:'Mover o quitar'}),campo('Mover a clase',selectorMover(m,'material')),botonQuitar(m,false)])]);
      const quitarRapido=el('button',{type:'button',clase:'rm-quitar-rapido',texto:'🗑 Quitar',title:'Enviar a la papelera','aria-label':'Quitar '+nombre,
        onclick:()=>{if(window.confirm('¿Quitar este material? Podrá recuperarlo desde la papelera.'))cambiarPapelera(m,true);}});
      fila.append(visible,editar,quitarRapido,panel);
      const player=C.reproductorMaterial(m);
      if(player){player.className='rm-player';fila.append(player);}
      ordenarFila(fila,m,activos,'material');
      const check=el('input',{type:'checkbox','aria-label':'Seleccionar '+nombre});
      check.onchange=actualizarSeleccion;
      fila.prepend(el('label',{clase:'rm-check'},[check]));
      opciones.push({fila,check,m,nombre});
    });
    ponerVista(vista);
    if(S.ordenandoMateriales===S.claseId && S.claseId&&!ordenar.hidden)ordenar.click();
    filtrar();
    return caja;
  }
  var SECCIONES_EXTRA = {
    retos: { etiqueta: '[RETOS]', titulo: '🎯 Retos', singular: 'reto' },
    laminas: { etiqueta: '[LAMINAS]', titulo: '🖼️ Láminas', singular: 'lámina' },
    laboratorios: { etiqueta: '[LABORATORIOS]', titulo: '🔬 Laboratorios', singular: 'laboratorio' },
    diagnostico: { etiqueta: '[DIAGNOSTICO]', titulo: '🧪 Prueba de diagnóstico', singular: 'prueba de diagnóstico' },
    grupoguia: { etiqueta: '[GRUPO]', titulo: '📄 Cómo se trabaja y qué se evalúa en grupo', singular: 'guía de grupo' }
  };
  function seccionDeMaterial(m) {
    var d = String((m && m.descripcion) || '');
    if (d.indexOf('[RETOS]') === 0) return 'retos';
    if (d.indexOf('[LAMINAS]') === 0) return 'laminas';
    if (d.indexOf('[LABORATORIOS]') === 0) return 'laboratorios';
    if (d.indexOf('[DIAGNOSTICO]') === 0) return 'diagnostico';
    if (d.indexOf('[GRUPO]') === 0) return 'grupoguia';
    if (d.indexOf('[INICIO]') === 0) return 'inicio';
    return null;
  }
  function limpiarDescripcionExtra(texto) {
    return P.puestos.limpiar(String(texto || '').replace(/^\[(RETOS|LAMINAS|LABORATORIOS|DIAGNOSTICO|GRUPO)\]\s*/, ''));
  }
  function seccionRecursoExtra(clave) {
    var cfg = SECCIONES_EXTRA[clave];
    var disponibles = S.materiales.filter(function (m) {
      return (m.clase_id || null) === S.claseId && (S.verPapelera || !m.eliminado_en) && seccionDeMaterial(m) === clave && (!S.puesto || P.puestos.tiene(m, S.puesto)) && (!S.numero || !NOMBRE_CASILLA[S.puesto] || P.puestos.numero(m) === S.numero);
    });
    var esLamina = clave === 'laminas' && /^L[1-5]$/.test(S.puesto || '');
    var parte = esLamina ? (S.parte || 'lamina') : '';
    var partesBotones = null;
    if (esLamina) {
      partesBotones = el('div', { clase: 'rm-subir', role: 'group', 'aria-label': 'Partes de la lámina' }, P.puestos.partes.map(function (x) {
        var n = disponibles.filter(function (d) { return P.puestos.parte(d) === x[0]; }).length;
        var b = boton(x[1] + ' (' + n + ')', function () { S.parte = x[0]; dibujar(); }, parte === x[0] ? 'rm-elegido' : '');
        b.setAttribute('aria-pressed', String(parte === x[0]));
        return b;
      }));
      disponibles = disponibles.filter(function (d) { return P.puestos.parte(d) === parte; });
    }
    var puesto = S.puesto && P.puestos.una(S.puesto);
    var numeroCasilla = NOMBRE_CASILLA[S.puesto] ? S.numero || 1 : 1;
    if (puesto) cfg = Object.assign({}, cfg, { titulo: puesto.nombre + (NOMBRE_CASILLA[S.puesto] && S.numero ? ' ' + S.numero : '') });
    var titulo = el('input', { type: 'text', maxlength: '120', placeholder: 'Título (opcional si subes archivos)' });
    var desc = el('textarea', { rows: '2', maxlength: '1900', placeholder: 'Indicaciones (opcional)' });
    var enlace = el('input', { type: 'url', placeholder: 'https://… (opcional)' });
    var entrada = el('input', { type: 'file', multiple: true, accept: parte === 'lamina' ? '.jpg,.jpeg,.pdf' : C.ACEPTAR + ',.html', 'aria-label': 'Seleccionar archivos para ' + cfg.titulo });
    var progreso = el('p', { role: 'status', texto: parte === 'lamina' ? 'Suba la lámina en JPG o PDF.' : parte === 'virtual' ? 'Suba el ejercicio en archivo HTML.' : 'Puedes subir archivos (imágenes, PDF, documentos, audio, video o HTML) o publicar un enlace.' });
    var subir = boton('Publicar en ' + cfg.titulo, async function () {
      var archivos = Array.from(entrada.files || []);
      var url = enlace.value.trim();
      if (!archivos.length && !url) { progreso.textContent = 'Seleccione al menos un archivo o escriba un enlace.'; return; }
      if (parte === 'lamina' && archivos.some(function (f) { return !/\.(jpe?g|pdf)$/i.test(f.name); })) { progreso.textContent = 'La lámina debe ser un archivo JPG o PDF.'; return; }
      if (url && !C.urlSegura(url)) { progreso.textContent = 'El enlace debe empezar con https:// o http://.'; return; }
      subir.disabled = true; entrada.disabled = true;
      var prefijo = cfg.etiqueta + P.puestos.marca(S.puesto) + P.puestos.marcaNumero(numeroCasilla) + P.puestos.marcaParte(parte) + (desc.value.trim() ? ' ' + desc.value.trim() : '');
      var correctos = 0, errores = [];
      try {
        if (!archivos.length && url) {
          var tEnlace = titulo.value.trim() || cfg.titulo;
          var rE = await db.rpc('portal2027_crear_material_clase', {
            p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_titulo: tEnlace.slice(0, 120),
            p_descripcion: prefijo, p_ruta: null, p_nombre: null, p_publicado: true, p_clase: S.claseId, p_enlace: url
          });
          if (rE.error) throw rE.error;
          correctos++;
        } else {
          for (var i = 0; i < archivos.length; i++) {
            var arch = archivos[i], subido = false;
            progreso.textContent = 'Publicando ' + (i + 1) + ' de ' + archivos.length + ': ' + arch.name;
            try {
              if (/\.webp$/i.test(arch.name)) { arch = await C.reducirImagen(arch); }
              var esHtml = /\.html$/i.test(arch.name);
              var v = esHtml ? { tipo: 'text/plain', error: F.errorTamano(arch, 'materiales') } : C.validar(arch);
              if (v.error) throw new Error(v.error);
              var ruta = S.asig.id + '/' + Date.now() + '-' + i + '-' + C.nombreSeguro(arch.name);
              var payload = esHtml ? new Blob([arch], { type: 'text/plain' }) : arch;
              var u = await db.storage.from(C.BUCKET_MATERIALES).upload(ruta, payload, { contentType: v.tipo, cacheControl: '0', upsert: false });
              if (u.error) throw u.error;
              subido = true;
              var tArch = (archivos.length === 1 && titulo.value.trim()) ? titulo.value.trim() : arch.name.replace(/\.[^.]+$/, '');
              var g = await db.rpc('portal2027_crear_material_clase', {
                p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_titulo: tArch.slice(0, 120),
                p_descripcion: prefijo, p_ruta: ruta, p_nombre: arch.name, p_publicado: true, p_clase: S.claseId, p_enlace: url || null
              });
              if (g.error) throw g.error;
              correctos++;
            } catch (e) {
              if (subido) await db.storage.from(C.BUCKET_MATERIALES).remove([ruta]).catch(function () {});
              errores.push(arch.name + ': ' + C.textoError(e));
            }
          }
        }
      } catch (e) {
        errores.push(C.textoError(e));
      }
      entrada.disabled = false; subir.disabled = false;
      try { await cargar(); } catch (e) { errores.push('No se pudo actualizar la lista: ' + C.textoError(e)); }
      dibujar();
      aviso(correctos + ' elemento(s) publicado(s).' + (errores.length ? ' Fallaron: ' + errores.join(' | ') : ''), errores.length ? 'error' : 'info');
    }, 'boton-principal-chico');
    var esDiag = clave === 'diagnostico';
    // La guía de grupo, el laboratorio y el reto solo piden el archivo: sin título, descripción, enlace ni botón.
    var soloArchivo = clave === 'grupoguia' || clave === 'laboratorios' || clave === 'retos';
    if (soloArchivo) progreso.textContent = 'Puedes subir imágenes, PDF, documentos, audio, video o HTML.';
    else if (clave === 'laminas' && !esLamina) progreso.textContent = 'Suelte aquí el archivo de la lámina o haga clic para elegirlo.';
    // En lámina, guía de grupo y laboratorio basta con soltar (o elegir) el archivo: se publica solo.
    var zonaSoltar = null;
    if (clave === 'laminas' || soloArchivo) {
      zonaSoltar = el('label', { clase: 'zona-soltar' }, [el('strong', { texto: '⬆ Suelte aquí el archivo' }), el('span', { texto: 'o haga clic para elegirlo. Se publica automáticamente.' }), entrada]);
      entrada.onchange = function () { if (entrada.files.length) subir.click(); };
      var marcar = function (e, activa) { e.preventDefault(); zonaSoltar.classList.toggle('activa', activa); };
      zonaSoltar.ondragenter = zonaSoltar.ondragover = function (e) { marcar(e, true); };
      zonaSoltar.ondragleave = function (e) { if (!zonaSoltar.contains(e.relatedTarget)) marcar(e, false); };
      zonaSoltar.ondrop = function (e) {
        marcar(e, false);
        if (subir.disabled || !e.dataTransfer.files.length) return;
        entrada.files = e.dataTransfer.files;
        subir.click();
      };
    }
    return el('section', { clase: 'bloque bloque-materiales rm-clase' }, [
      el('h2', { texto: cfg.titulo }),
      el('p', { texto: esDiag ? 'Sube aquí el archivo de la prueba de diagnóstico y/o pega el enlace donde el estudiante la realizará. Los estudiantes verán ambos en su portal.' : 'Publica aquí los recursos de ' + cfg.titulo + ' para esta clase. Los estudiantes los verán en su portal dentro de la misma sección.' }),
      partesBotones,
      el('div', { clase: 'formulario-clases' }, [
        soloArchivo || clave === 'laminas' ? null : campo('Título', titulo),
        clave === 'laminas' || soloArchivo ? null : campo('Descripción (opcional)', desc),
        soloArchivo || clave === 'laminas' ? null : campo(esDiag ? 'Enlace donde el estudiante hará la prueba (opcional)' : 'Enlace (opcional)', enlace),
        zonaSoltar || campo(esDiag ? 'Archivo de la prueba de diagnóstico (hasta ' + F.maxMB('materiales') + ' MB)' : 'Archivos (hasta ' + F.maxMB('materiales') + ' MB)', entrada),
        F.vincularPeso(entrada, 'materiales'),
        soloArchivo ? null : subir,
        progreso
      ]),
      el('h3', { texto: 'Publicados (' + disponibles.length + ')' }),
      disponibles.length ? listaMateriales(disponibles) : el('p', { texto: 'Aún no hay elementos publicados en ' + cfg.titulo + '.' })
    ]);
  }
  function seccionJuegosHTML() {
    var disponibles=S.materiales.filter(function(m){return (m.clase_id||null)===S.claseId && !seccionDeMaterial(m) && /\.html$/i.test(m.archivo_nombre||'') && !m.eliminado_en;});
    var entrada=el('input',{type:'file',accept:'.html',multiple:true,'aria-label':'Seleccionar juegos HTML'});
    var progreso=el('p',{role:'status',texto:'Seleccione todos los juegos HTML que desea publicar en esta clase.'});
    var subir=boton('Subir todos los juegos HTML',async function(){
      var archivos=Array.from(entrada.files||[]);
      if(!archivos.length){progreso.textContent='Seleccione al menos un archivo HTML.';return;}
      if(archivos.some(function(f){return !/\.html$/i.test(f.name)||F.errorTamano(f,'materiales');})){
        progreso.textContent='Solo se permiten archivos .html dentro del límite de tamaño de materiales.';return;
      }
      subir.disabled=true;entrada.disabled=true;
      var correctos=0,errores=[];
      for(var i=0;i<archivos.length;i++){
        var arch=archivos[i],ruta=S.asig.id+'/'+Date.now()+'-'+i+'-'+C.nombreSeguro(arch.name),subido=false;
        progreso.textContent='Publicando juego '+(i+1)+' de '+archivos.length+': '+arch.name;
        try{
          var archivoSeguro=new Blob([arch],{type:'text/plain'});
          var u=await db.storage.from(C.BUCKET_MATERIALES).upload(ruta,archivoSeguro,{contentType:'text/plain',cacheControl:'0',upsert:false});
          if(u.error)throw u.error;
          subido=true;
          var g=await db.rpc('portal2027_crear_material_clase',{
            p_asignacion:S.asig.id,p_trimestre:S.trimestreId,p_titulo:arch.name.replace(/\.html$/i,'').slice(0,120),
            p_descripcion:'',p_ruta:ruta,p_nombre:arch.name,p_publicado:true,p_clase:S.claseId,p_enlace:null
          });
          if(g.error)throw g.error;
          correctos++;
        }catch(e){
          if(subido)await db.storage.from(C.BUCKET_MATERIALES).remove([ruta]).catch(function(){});
          errores.push(arch.name+': '+C.textoError(e));
        }
      }
      entrada.disabled=false;subir.disabled=false;
      try{await cargar();}catch(e){errores.push('No se pudo actualizar la lista: '+C.textoError(e));}
      dibujar();
      aviso(correctos+' juego(s) publicado(s).'+(errores.length?' Fallaron: '+errores.join(' | '):''),errores.length?'error':'info');
    },'boton-principal-chico');
    return el('section',{clase:'bloque bloque-materiales rm-clase'},[
      el('h2',{texto:'🎮 Juegos HTML'}),
      el('p',{texto:'Seleccione varios archivos .html para subirlos de una sola vez. Para cambiar el nombre visible, pulse Editar; para mover juegos, pulse Ordenar arrastrando y arrastre su tarjeta.'}),
      entrada,subir,progreso,
      el('h3',{texto:'Juegos publicados ('+disponibles.length+')'}),
      disponibles.length?listaMateriales(disponibles):el('p',{texto:'Aún no hay juegos HTML publicados.'})
    ]);
  }

  function seccionMateriales() {
    const c=S.plan.find(x=>x.id===S.claseId);
    const lista=S.materiales.filter(m=>(m.clase_id||null)===S.claseId&&(S.verPapelera||!m.eliminado_en)&&!seccionDeMaterial(m)&&(/\.html$/i.test(m.archivo_nombre||'') === (S.tipoMaterial==='html')));
    const tipos=[['imagen','Imágenes'],['pdf','PDF'],['archivo','Audio, video o documento'],['html','Juegos HTML'],['enlace','Enlace']];
    const sec=el('section',{clase:'bloque bloque-materiales rm-clase'},[
      el('small',{texto:c?C.nombreUnidad(c.numero)+' · '+C.periodo(c):'Sin clase asignada'}),
      el('h2',{texto:c?.tema||'Materiales'}),
      el('div',{clase:'rm-subir'},tipos.map(([tipo,nombre])=>boton('＋ '+nombre,()=>{
        S.tipoMaterial=tipo;S.ordenandoMateriales=null;dibujar();
      },S.tipoMaterial===tipo?'rm-elegido':''))),
      S.tipoMaterial?boton('Cerrar formulario',()=>{S.tipoMaterial=null;dibujar();}):null,
      S.tipoMaterial?formMaterial():null,
      lista.length?listaMateriales(lista):el('p',{clase:'vacio-texto',texto:S.tipoMaterial==='html'?'No hay juegos HTML en esta clase. Seleccione un archivo para publicarlo.':'Elige un formato arriba para agregar el primer material.'})
    ]);
    return sec;
  }
  /* ---------- tareas ---------- */
  var MAX_ADJUNTOS = 50;
  var ETIQUETA_TIPO = { pdf: 'PDF', imagen: 'Imagen', enlace: 'Enlace' };

  function adjuntosDeTarea(tareaId) {
    return S.adjuntos.filter(function (a) { return a.tarea_id === tareaId; });
  }

  async function imprimirTareasClase(tareas, numeros) {
    var ventana = window.open('', '_blank');
    if (!ventana) { aviso('Permita las ventanas emergentes para preparar el PDF.', 'error'); return; }
    ventana.document.title = 'Tareas de la clase';
    ventana.document.body.textContent = 'Preparando tareas e imágenes…';
    try {
      var doc = ventana.document;
      var hoja = doc.createElement('link'); hoja.rel = 'stylesheet';
      hoja.href = new URL('assets/css/portal2027-tareas-imprimir.css?v=20261236', new URL(P.raiz || '../', location.href)).href;
      var hojaLista = new Promise(function(resolve, reject) { hoja.onload = resolve; hoja.onerror = function() { reject(new Error('No se cargó el diseño de impresión.')); }; });
      doc.head.appendChild(hoja);
      doc.body.replaceChildren();
      var unidad = S.plan.find(function(c) { return c.id === S.claseId; });
      var titulo = doc.createElement('h1'); titulo.textContent = (unidad ? unidad.tema : 'Clase') + ' · Todas las tareas'; doc.body.appendChild(titulo);
      var subtitulo = doc.createElement('p'); subtitulo.textContent = 'Tareas obligatorias y tareas de bono · ' + tareas.length + ' tareas'; doc.body.appendChild(subtitulo);
      for (var t of tareas) {
        var bloque = doc.createElement('article'); if (C.esBono(t)) bloque.classList.add('bono'); doc.body.appendChild(bloque);
        var etiqueta = doc.createElement('span'); etiqueta.className = 'etiqueta-tarea'; etiqueta.textContent = C.esBono(t) ? '★ Actividad de bono · opcional' : 'Actividad obligatoria'; bloque.appendChild(etiqueta);
        var encabezado = doc.createElement('h2'); encabezado.textContent = 'Tarea ' + (numeros[t.id] || '') + ' · ' + t.titulo; bloque.appendChild(encabezado);
        var contenido = C.separarPromptGuia(t.instrucciones || '').instrucciones.replace(/^(LECTURA|PRACTICA):\d+\n/, '').replace(/^LAB2027:[^\n]*\n?/,'').replace(/^LABDATA2027:[^\n]*\n?/,'').replace(/\[BONO2027\]/g, '').trim();
        var esLaboratorio = /^LAB2027:/.test(t.instrucciones || '');
        if (esLaboratorio) {
          var datosLaboratorio = {};
          try { datosLaboratorio = JSON.parse(((t.instrucciones || '').match(/^LABDATA2027: (.+)$/m) || [])[1] || '{}'); } catch (e) { datosLaboratorio = {}; }
          contenido = 'Laboratorio virtual' + (datosLaboratorio.materiales ? '\n\nMateriales: ' + datosLaboratorio.materiales : '');
          (Array.isArray(datosLaboratorio.videos) ? datosLaboratorio.videos : []).forEach(function(video, i) {
            contenido += '\n\nVideo ' + (i + 1) + ': ' + (video.titulo || 'Actividad') + '\n' + (video.url || '') + '\n' + (video.indicaciones || '');
          });
        }
        (contenido || 'Esta tarea todavía no tiene instrucciones.').split(/\n\s*\n/).forEach(function(texto) { var parrafo = doc.createElement('p'); parrafo.textContent = texto; bloque.appendChild(parrafo); });
        for (var adjunto of adjuntosDeTarea(t.id)) {
          var nombre = doc.createElement('strong'); nombre.textContent = adjunto.titulo || adjunto.archivo_nombre || 'Adjunto'; bloque.appendChild(nombre);
          if (adjunto.tipo === 'enlace' && adjunto.enlace) {
            var enlace = doc.createElement('p'); var a = doc.createElement('a'); a.href = adjunto.enlace; a.textContent = adjunto.enlace; enlace.appendChild(a); bloque.appendChild(enlace);
          } else if (adjunto.archivo_ruta) {
            try {
              var firmado = await db.storage.from(C.BUCKET_MATERIALES).createSignedUrl(adjunto.archivo_ruta, 600);
              if (firmado.error) throw firmado.error;
              if (adjunto.tipo === 'imagen') {
                var foto = doc.createElement('img'); foto.alt = adjunto.titulo || 'Imagen adjunta'; foto.src = firmado.data.signedUrl; bloque.appendChild(foto);
              } else {
                var nota = doc.createElement('p'); nota.textContent = 'Archivo adjunto: ' + (adjunto.archivo_nombre || 'PDF o documento'); bloque.appendChild(nota);
                var enlaceArchivo = doc.createElement('a'); enlaceArchivo.href = firmado.data.signedUrl; enlaceArchivo.textContent = 'Abrir archivo adjunto'; bloque.appendChild(enlaceArchivo);
              }
            } catch (e) { var error = doc.createElement('small'); error.textContent = 'No se pudo cargar este adjunto.'; bloque.appendChild(error); }
          }
        }
      }
      await hojaLista;
      await Promise.all(Array.from(doc.images).map(function(img) { return img.decode().catch(function() { img.alt = 'Imagen no disponible'; }); }));
      ventana.focus(); ventana.print();
    } catch (e) { ventana.document.body.textContent = 'No se pudo preparar el documento: ' + C.textoError(e); }
  }

  // Exporta una imagen vertical por tarea; no depende de servicios externos.
  async function descargarTareasJpg(tareas, numeros) {
    if (!tareas.length) { aviso('No hay tareas para descargar.', 'error'); return; }
    var archivos = [], encoder = new TextEncoder();
    function crc32(bytes) {
      var c = -1;
      for (var b of bytes) { c ^= b; for (var j = 0; j < 8; j++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); }
      return (c ^ -1) >>> 0;
    }
    function zipSinCompresion(entradas) {
      var piezas = [], central = [], offset = 0, directorio = 0;
      function cabecera(largo) { return new DataView(new ArrayBuffer(largo)); }
      entradas.forEach(function(f) {
        var n = encoder.encode(f.nombre), b = f.bytes, crc = crc32(b), h = cabecera(30);
        h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(8,0,true);
        h.setUint32(14,crc,true); h.setUint32(18,b.length,true); h.setUint32(22,b.length,true); h.setUint16(26,n.length,true);
        piezas.push(h.buffer,n,b);
        var d = cabecera(46); d.setUint32(0,0x02014b50,true); d.setUint16(4,20,true); d.setUint16(6,20,true);
        d.setUint32(16,crc,true); d.setUint32(20,b.length,true); d.setUint32(24,b.length,true);
        d.setUint16(28,n.length,true); d.setUint32(42,offset,true);
        central.push(d.buffer,n); directorio += 46+n.length; offset += 30+n.length+b.length;
      });
      var fin = cabecera(22); fin.setUint32(0,0x06054b50,true); fin.setUint16(8,entradas.length,true);
      fin.setUint16(10,entradas.length,true); fin.setUint32(12,directorio,true); fin.setUint32(16,offset,true);
      return new Blob(piezas.concat(central,[fin.buffer]),{type:'application/zip'});
    }
    function cargarImagen(url) {
      return new Promise(function(resolve) {
        var img = new Image(); img.crossOrigin = 'anonymous';
        img.onload = function(){resolve(img);}; img.onerror = function(){resolve(null);}; img.src = url;
      });
    }
    try {
      for (var t of tareas) {
        var prefijo = 'Tarea_' + (numeros[t.id] || '00');
        var contenido = C.separarPromptGuia(t.instrucciones || '').instrucciones
          .replace(/^(LECTURA|PRACTICA):\d+\n/,'').replace(/^LAB2027:[^\n]*\n?/,'')
          .replace(/^LABDATA2027:[^\n]*\n?/,'').replace(/\[BONO2027\]/g,'').trim();
        var esLectura = /^LECTURA:\d+/i.test(t.instrucciones || '');
        if (esLectura) contenido = 'Lee el texto completo en el portal. Practica antes: tienes una sola oportunidad evaluada.\nLa calificación se registra automáticamente al terminar. Sigue las indicaciones de entrega en la Tarea 01.';
        var datos = {};
        if (/^LAB2027:/.test(t.instrucciones || '')) {
          try { datos = JSON.parse(((t.instrucciones || '').match(/^LABDATA2027: (.+)$/m) || [])[1] || '{}'); } catch(e) {}
          contenido = 'Laboratorio virtual\nMateriales: '+(datos.materiales || 'Según indicaciones');
          (Array.isArray(datos.videos) ? datos.videos : []).forEach(function(v,i) {
            contenido += '\n\nVideo '+(i+1)+': '+(v.titulo || 'Actividad')+'\n'+(v.url || '')+'\n'+(v.indicaciones || '');
          });
        }
        var lineas = [], ancho = 1410, lienzo = document.createElement('canvas');
        lienzo.width=1600; lienzo.height=900; var ctx=lienzo.getContext('2d');
        ctx.font='30px Arial';
        function agregarTexto(s) {
          String(s || '').split('\n').forEach(function(parrafo) {
            if (!parrafo.trim()) { lineas.push(''); return; }
            var linea='';
            parrafo.split(/\s+/).forEach(function(palabra) {
              var propuesta=linea?linea+' '+palabra:palabra;
              if (ctx.measureText(propuesta).width > ancho && linea) { lineas.push(linea); linea=palabra; }
              else linea=propuesta;
            });
            if(linea)lineas.push(linea);
          });
        }
        agregarTexto(contenido || 'Esta tarea todavía no tiene instrucciones.');
        var adjuntos=adjuntosDeTarea(t.id), imagenes=[];
        for (var a of adjuntos) {
          if (a.tipo === 'enlace' && a.enlace) agregarTexto('\nEnlace: '+a.enlace);
          else if (a.tipo === 'imagen' && a.archivo_ruta) {
            try {
              var firmado=await db.storage.from(C.BUCKET_MATERIALES).createSignedUrl(a.archivo_ruta,600);
              if (firmado.error) throw firmado.error;
              var imagen=await cargarImagen(firmado.data.signedUrl);
              if(imagen)imagenes.push({imagen:imagen,nombre:a.titulo || a.archivo_nombre || 'Imagen'});
              else agregarTexto('\nImagen no disponible: '+(a.titulo || a.archivo_nombre || 'Adjunto'));
            } catch(e) { agregarTexto('\nImagen no disponible: '+(a.titulo || 'Adjunto')); }
          } else agregarTexto('\nArchivo adjunto: '+(a.archivo_nombre || a.titulo || 'Documento'));
        }
        // Formato horizontal Full HD: exactamente una imagen por tarea.
        lienzo.width=1920; lienzo.height=1080;ctx=lienzo.getContext('2d');
        ctx.fillStyle='#f5f8fb';ctx.fillRect(0,0,1920,1080);
        ctx.fillStyle='#123b4c';ctx.fillRect(0,0,1920,172);
        ctx.fillStyle='#fff';ctx.font='bold 52px Arial';
        var titulo='Tarea '+(numeros[t.id] || '')+' · '+t.titulo;
        if(ctx.measureText(titulo).width>1740)ctx.font='bold 38px Arial';
        ctx.fillText(titulo,82,94,1755);
        ctx.font='27px Arial';ctx.fillText(C.esBono(t)?'Actividad de bono · opcional':'Actividad obligatoria',82,142);
        var margen=80, inicio=235, altoDisponible=760;
        var textoOriginal=lineas.join('\n');
        var conImagenes=imagenes.length>0 && !esLectura;
        var anchoTexto=conImagenes?1010:1750;
        function repartirTexto(tamano) {
          ctx.font=tamano+'px Arial'; var resultado=[];
          textoOriginal.split('\n').forEach(function(parrafo) {
            if(!parrafo.trim()){resultado.push('');return;}
            var actual='';
            parrafo.split(/\s+/).forEach(function(palabra){
              var prueba=actual?actual+' '+palabra:palabra;
              if(actual && ctx.measureText(prueba).width>anchoTexto){resultado.push(actual);actual=palabra;}
              else actual=prueba;
            });
            if(actual)resultado.push(actual);
          });
          return resultado;
        }
        var tamano=35, ajustadas=repartirTexto(tamano);
        while(tamano>16 && ajustadas.length*(tamano*1.34)>altoDisponible){tamano-=1;ajustadas=repartirTexto(tamano);}
        ctx.fillStyle='#193747';ctx.font=tamano+'px Arial';
        var paso=tamano*1.34;
        ajustadas.forEach(function(l,i){if(l)ctx.fillText(l,margen,inicio+i*paso,anchoTexto);});
        if(imagenes.length){
          var x=esLectura?80:1160, anchoPanel=esLectura?1760:680, separacion=22;
          var altoCelda=esLectura?Math.min(610/imagenes.length-separacion,610):Math.min(760/imagenes.length-separacion,760);
          imagenes.forEach(function(im,i){
            var y=(esLectura?385:inicio-27)+i*(altoCelda+separacion);
            ctx.fillStyle='#fff';ctx.fillRect(x-12,y,anchoPanel+24,altoCelda);
            ctx.fillStyle='#276c84';ctx.font='bold 22px Arial';
            ctx.fillText(im.nombre,x+12,y+30,anchoPanel-24);
            var foto=im.imagen, escala=Math.min((anchoPanel-30)/foto.width,(altoCelda-60)/foto.height);
            ctx.drawImage(foto,x+(anchoPanel-foto.width*escala)/2,y+45,foto.width*escala,foto.height*escala);
          });
        }
        ctx.fillStyle='#506777';ctx.font='22px Arial';
        ctx.fillText('C.E.B.G. El Jiral · Ciencias Naturales',80,1030);
        var blob=await new Promise(function(resolve){lienzo.toBlob(resolve,'image/jpeg',0.94);});
        if(!blob)throw new Error('No se pudo generar la imagen.');
        archivos.push({nombre:prefijo+'.jpg',bytes:new Uint8Array(await blob.arrayBuffer())});
      }
      var zip=zipSinCompresion(archivos), url=URL.createObjectURL(zip), enlace=document.createElement('a');
      enlace.href=url; enlace.download='Tareas_clase_JPG.zip'; document.body.appendChild(enlace); enlace.click(); enlace.remove();
      setTimeout(function(){URL.revokeObjectURL(url);},60000);
      aviso(archivos.length+' imágenes JPG preparadas en un ZIP.','ok');
    } catch(e) { aviso('No se pudieron preparar las imágenes: '+C.textoError(e),'error'); }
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
    if (a.tipo === 'imagen' && a.archivo_ruta && /\.(jpe?g|png|webp|gif)$/i.test(a.archivo_nombre || '') && C.visorImagenes) {
      var fotos = adjuntosDeTarea(a.tarea_id).filter(function (f) { return f.tipo === 'imagen' && f.archivo_ruta; });
      if (fotos.some(function (f) { return f.id === a.id; })) { C.visorImagenes(fotos, a, C.BUCKET_MATERIALES); return; }
    }
    try { if (/\.pdf$/i.test(a.archivo_nombre||'')) await C.descargar(C.BUCKET_MATERIALES,a.archivo_ruta,a.archivo_nombre); else await C.abrir(C.BUCKET_MATERIALES, a.archivo_ruta); }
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
  function bloqueAdjuntos(t, pendientes, soloImagenes, textos) {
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
    if (soloImagenes) { botones.pdf.hidden = botones.enlace.hidden = botones.audio.hidden = true; archivo.accept = '.jpg,.jpeg,.png,.webp'; }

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
      var patron = soloImagenes || tipo === 'imagen' ? /\.(jpe?g|png|webp)$/i : tipo === 'pdf' ? /\.pdf$/i : /\.(pdf|jpe?g|png|webp)$/i;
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

    var moviendo = false, origen = null;
    async function moverAdjunto(desde, hasta) {
      if (moviendo || procesando || desde === hasta) return;
      var filas = t ? adjuntosDeTarea(t.id) : pendientes;
      if (desde < 0 || hasta < 0 || desde >= filas.length || hasta >= filas.length) return;
      filas.splice(hasta, 0, filas.splice(desde, 1)[0]);
      if (!t) { dibujarLista(); return; }
      moviendo = true;
      resumen.textContent = 'Guardando orden…';
      try {
        var r = await db.rpc('portal2027_ordenar_adjuntos_tarea', {p_tarea:t.id, p_ids:filas.map(function(a){return a.id;})});
        if (r.error) throw r.error;
        filas.forEach(function(a,i){a.orden=i+1;});
        S.adjuntos.sort(function(a,b){return a.orden-b.orden;});
        resumen.textContent = 'Orden guardado.';
      } catch(e) { resumen.textContent = 'No se pudo guardar el orden: ' + C.textoError(e); }
      finally { moviendo=false; dibujarLista(); }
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
          if (a.tipo === 'imagen') {
            var vista = el('img', { clase: 'adjunto-vista-grande', alt: a.titulo || 'Imagen de la tarea', loading: 'lazy' });
            vista.addEventListener('click', function () { if (t) abrirAdjunto(a); });
            if (a.archivo && !t) {
              var temporal = URL.createObjectURL(a.archivo);
              vista.src = temporal;
              vista.addEventListener('load', function () { URL.revokeObjectURL(temporal); }, { once: true });
            } else if (a.archivo_ruta) {
              db.storage.from(C.BUCKET_MATERIALES).createSignedUrl(a.archivo_ruta, 600).then(function(r) {
                if (r.error) throw r.error;
                vista.src = r.data.signedUrl;
              }).catch(function() { vista.alt = 'No se pudo mostrar la imagen; pulse Abrir.'; });
            }
            contenido.push(vista);
          }
        }
        var arriba = boton('↑', function(){moverAdjunto(i,i-1);});
        var abajo = boton('↓', function(){moverAdjunto(i,i+1);});
        arriba.disabled = i === 0; abajo.disabled = i === filas.length-1;
        arriba.setAttribute('aria-label','Subir '+a.titulo); abajo.setAttribute('aria-label','Bajar '+a.titulo);
        var asa = el('span',{clase:'adjunto-asa',texto:'☰',title:'Arrastre para mover'});
        var fila = el('li', {clase:'adjunto-ordenable'}, [el('div', { clase: 'lista-adjuntos-fila' }, [asa,el('strong',{texto:String(i+1)+'.'})].concat(contenido,[arriba,abajo,quitar]))]);
        asa.addEventListener('pointerdown',function(e){
          if(e.button!==0 || moviendo || procesando)return;
          e.preventDefault(); asa.setPointerCapture(e.pointerId); origen=i; fila.classList.add('adjunto-moviendo');
        });
        asa.addEventListener('pointerup',function(e){
          if(origen===null)return;
          var destino=document.elementFromPoint(e.clientX,e.clientY);
          var li=destino && destino.closest('.adjunto-ordenable');
          var j=Array.from(lista.children).indexOf(li), inicio=origen;
          origen=null; fila.classList.remove('adjunto-moviendo');
          if(j>=0)moverAdjunto(inicio,j);
        });
        asa.addEventListener('pointercancel',function(){origen=null;fila.classList.remove('adjunto-moviendo');});
        lista.appendChild(fila);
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
          : (guardados === 1 ? 'Imagen o archivo guardado en la tarea. Puede cerrar la edición; no necesita pulsar «Guardar cambios».' : guardados + ' imágenes o archivos guardados en la tarea. Puede cerrar la edición; no necesita pulsar «Guardar cambios».');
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
      if (procesando || moviendo) { return; }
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
    zonaSoltar.addEventListener('click', function () { if (S.adjuntosDisponibles) { abrirPanel(soloImagenes ? 'imagen' : 'pdf'); archivo.accept = soloImagenes ? '.jpg,.jpeg,.png,.webp' : '.pdf,.jpg,.jpeg,.png,.webp'; tipo = soloImagenes ? 'imagen' : 'mixto'; archivo.click(); } });
    zonaSoltar.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zonaSoltar.click(); } });
    dibujarLista();
    var bloque = el('fieldset', { clase: 'adjuntos-tarea' }, [
      el('legend', { texto: textos && textos.leyenda ? textos.leyenda : soloImagenes ? 'Imágenes de la lectura' : 'Archivos y enlaces de la tarea' }),
      el('p', { clase: 'bloque-ayuda', texto: textos && textos.ayuda ? textos.ayuda : soloImagenes ? 'Agregue fotos o imágenes que aparecerán también en el PDF de todas las tareas.' : 'Agregue PDF, imágenes o enlaces. Puede elegir varias imágenes a la vez. Arrastre ☰ o use ↑ ↓ para cambiar el orden.' }),
      el('div', { clase: 'cabecera-acciones' }, soloImagenes ? [botones.imagen] : [botones.pdf, botones.imagen, botones.enlace, botones.audio]),
      zonaSoltar, panel, lista, contador, resumen
    ]);
    zonaSoltar.textContent=soloImagenes ? '🖼️ Suelte aquí imágenes o toque para elegirlas' : '📂 Suelte aquí imágenes o PDF, o toque para elegir archivos';
    function resaltar(activo){ zonaSoltar.classList.toggle("arrastrando",activo); }
    bloque.addEventListener('dragover',function(e){e.preventDefault();resaltar(true);});
    bloque.addEventListener('dragleave',function(e){if(!bloque.contains(e.relatedTarget))resaltar(false);});
    bloque.addEventListener('drop',function(e){
      e.preventDefault();e.stopPropagation();resaltar(false);
      if(!S.adjuntosDisponibles || !e.dataTransfer || !e.dataTransfer.files.length)return;
      if(procesando){resumen.textContent='Espere a que termine la carga y vuelva a soltar estos archivos.';return;}
      if(panel.hidden || tipo==='audio' || tipo==='enlace') abrirPanel('imagen');
      tipo=soloImagenes ? 'imagen' : 'mixto';
      archivo.accept=soloImagenes ? '.jpg,.jpeg,.png,.webp' : '.pdf,.jpg,.jpeg,.png,.webp';
      etiqueta.textContent=soloImagenes ? 'Elija imágenes JPG, PNG o WEBP.' : 'Elija imágenes o PDF.';
      agregarSeleccion(Array.from(e.dataTransfer.files));
    });
    return bloque;
  }

  function formTarea(t) {
    var pendientes = [];
    var b = (!t && S.borrador && (S.nuevaTarea === 'salon' || S.nuevaTarea === 'casa')) ? S.borrador : null;   // plantilla de tarea (etapa 4)
    var titulo = el('input', { type: 'text', maxlength: '120', required: true, value: t ? t.titulo : (b ? b.titulo : S.nuevaTarea === 'laboratorio' ? 'Laboratorio '+String((S.plan.find(c=>c.id===S.claseId)||{}).numero||1).padStart(2,'0')+' · Clase '+String((S.plan.find(c=>c.id===S.claseId)||{}).numero||1) : '') });
    var partesGuia = C.separarPromptGuia(t ? t.instrucciones : (b ? b.instrucciones : ''));
    var instr = el('textarea', { rows: '3', maxlength: '4000', value: partesGuia.instrucciones });
    var promptGuia = el('textarea', { rows: '7', maxlength: '3900', placeholder: 'Escribe aquí el texto exacto que el estudiante copiará para usar en la IA.', value: partesGuia.prompt });
    var laboratorio = t ? /^LAB2027:\s*\S+/.test(t.instrucciones || '') : S.nuevaTarea === 'laboratorio';
    var datosLab={materiales:'',videos:[]};
    if(laboratorio&&t){try{datosLab=JSON.parse((t.instrucciones.match(/^LABDATA2027: (.+)$/m)||[])[1]||'{}');}catch(e){datosLab={};}}
    if(!Array.isArray(datosLab.videos))datosLab.videos=[];
    var materialesLab=el('textarea',{rows:'3',maxlength:'900',placeholder:'Ej.: cuaderno, lápiz, borrador, colores y regla',value:datosLab.materiales||''});
    var filasVideos=el('div',{clase:'laboratorio-videos'}),controlesVideos=[];
    function mover(lista,item,paso){var i=lista.indexOf(item),j=i+paso;if(j<0||j>=lista.length)return;lista.splice(i,1);lista.splice(j,0,item);lista.forEach(x=>x.fila.parentNode.append(x.fila));}
    function agregarVideo(datos){
      var enlace=el('input',{type:'url',placeholder:'https://.../video',value:datos?.url||''});
      var nombre=el('input',{type:'text',maxlength:'120',placeholder:'Ej.: Observación de células',value:datos?.titulo||''});
      var indicaciones=el('textarea',{rows:'5',maxlength:'1200',placeholder:'Indica qué debe observar y hacer después del video',value:datos?.indicaciones||datos?.actividad||''});
      var anteriores=(datos?.actividades||[]).map(a=>[a.consigna,...(a.opciones||[])].filter(Boolean).join('\n')).join('\n\n');
      if(anteriores) indicaciones.value=[indicaciones.value,anteriores].filter(Boolean).join('\n\n');
      var fila=el('div',{clase:'tarjeta-clase laboratorio-video'},[campo('Título del video',nombre),campo('Enlace del video',enlace),campo('¿Qué debes hacer después de ver este video?',indicaciones)]);
      var item={fila,nombre,enlace,indicaciones};
      fila.append(el('div',{clase:'cabecera-acciones'},[boton('↑ Subir video',()=>mover(controlesVideos,item,-1)),boton('↓ Bajar video',()=>mover(controlesVideos,item,1)),boton('Eliminar video',()=>{fila.remove();controlesVideos.splice(controlesVideos.indexOf(item),1);},'boton-peligro')]));
      controlesVideos.push(item);filasVideos.append(fila);
    }
    datosLab.videos.forEach(agregarVideo);
    var lectura = t ? /^LECTURA:\d+\n/.test(t.instrucciones || '') : S.nuevaTarea === 'lectura';
    // Práctica con chatbot: tarea en casa evaluada sola (PRACTICA:<meta>\n<indicaciones>), con el PDF de la clase.
    var practica = t ? /^PRACTICA:\d+\n/.test(t.instrucciones || '') : S.nuevaTarea === 'practica';
    var auto = lectura || practica;
    var TEXTO_PRACTICA = 'Practica con el chatbot usando el PDF de la clase.';
    var meta = el('input', {type:'number',min: practica ? '10' : '30',max: practica ? '100' : '300',required:auto,value: auto && t ? t.instrucciones.split('\n')[0].split(':')[1] : (practica ? '30' : '120')});
    if (auto && t) instr.value = t.instrucciones.split('\n').slice(1).join('\n');
    if (practica && instr.value.trim() === TEXTO_PRACTICA) { instr.value = ''; }
    const contadorLectura=lectura?el('small',{role:'status',id:'cuenta-lectura-'+(t?t.id:'nueva')}):null;
    if(lectura){
      instr.removeAttribute('maxlength');
      instr.rows=12;
      instr.style.minHeight='15rem';
      instr.style.lineHeight='1.6';
      instr.style.fontSize='16px';
      instr.setAttribute('aria-describedby',contadorLectura.id);
      function contarLectura(){
        const texto=instr.value.trim(),n=Array.from(texto).length;
        const palabras=texto?texto.split(/\s+/).length:0;
        const error=n>20000?'Reduce la lectura en '+(n-20000)+' caracteres para guardar.':'';
        instr.setCustomValidity(error);
        contadorLectura.textContent=palabras+' palabras · '+n+' / 20 000 caracteres'+(error?' · '+error:'');
        contadorLectura.style.color=error?'#ac2424':'#195776';
      }
      instr.addEventListener('input',contarLectura);
      contarLectura();
    }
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
        el('option', { value: '__crear_apreciacion__', texto: 'Apreciación — entra al promedio de la clase', selected: true }),
        el('option', { value: '__crear_escrito__', texto: 'Ejercicio escrito — nota propia de esta tarea' }),
        el('option', { value: '', texto: 'Sin nota' })
      ];
    } else {
      opciones.push(el('option', { value: '__crear_apreciacion__', texto: 'Apreciación — crear nota propia' }));
      opciones.push(el('option', { value: '__crear_escrito__', texto: 'Ejercicio escrito — crear nota propia' }));
    }
    var vinculo = el('select', null, opciones);
    if(laboratorio && !t) vinculo.value='__crear_apreciacion__';
    if (b) { vinculo.value = b.tipo_nota === 'ejercicio_escrito' ? '__crear_escrito__' : (b.tipo_nota === 'sin_nota' ? '' : '__crear_apreciacion__'); }
    var ambito = t ? (t.ambito === 'casa' ? 'casa' : 'salon') : (S.nuevaTarea === 'casa' ? 'casa' : 'salon');
    var ambitoOriginal = ambito;
    if (auto) { ambito = 'casa'; if (!t) vinculo.value = '__crear_apreciacion__'; }

    var bloqueaVinculo = t && (auto || !!t.tarea_compartida || S.entregas.some(function (e) { return e.tarea_id === t.id && e.estado === 'revisada'; }));
    if (bloqueaVinculo) { vinculo.disabled = true; }
    var enviar = el('button', { clase: 'boton boton-principal-chico', type: 'submit', texto: t ? 'Guardar cambios' : (laboratorio ? 'Guardar laboratorio' : practica ? 'Guardar práctica' : lectura ? 'Guardar lectura' : 'Guardar tarea') });
    var controlNota = vinculo;
    if (!t && !auto && !laboratorio) {
      // Mantener el select como fuente del valor que usa el guardado, pero mostrar botones de un clic.
      vinculo.style.display = 'none';
      var botonesNota = [
        ['__crear_apreciacion__', '⭐ Apreciación (promedio de la clase)', '#15803d;background:#dcfce7;color:#166534'],
        ['__crear_escrito__', '✏️ Ejercicio escrito', '#1d4ed8;background:#dbeafe;color:#1e3a8a'],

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
    const periodo=S.plan.find(c=>c.id===S.claseId)?.numero;
    if(laboratorio && !t)controlNota=el('strong',{texto:'Apreciación de la semana · nota de 1 a 5'});
    if(!t && [12,13].includes(periodo))controlNota=el('strong',{texto:C.nombreUnidad(periodo)});
    if(t&&!t.evaluacion_id&&t.clase_id)vinculo.value='__crear_apreciacion__';
    if(laboratorio&&t)instr.value=instr.value.replace(/^LAB2027:[^\n]*\n?/,'').replace(/^LABDATA2027:[^\n]*\n?/,'');
    var hijos = [auto ? el('p', {texto: 'Clase: ' + ((S.plan.find(function(c){return c.id === (t ? t.clase_id : S.claseId);}) || {}).tema || 'Sin clase asignada — seleccione una clase arriba')}) : null, campo('Título', titulo), null, laboratorio ? el('p',{clase:'bloque-ayuda',texto:'La nota de 1 a 5 se incluirá en la apreciación de esta semana.'}) : null, laboratorio ? null : campo(practica ? 'Enfoque para el chatbot (opcional): temas o tipo de preguntas' : lectura ? 'Texto para leer en voz alta' : 'Instrucciones', instr), !auto && !laboratorio ? campo('Prompts guía para la IA (opcional)', promptGuia) : null, contadorLectura, practica ? campo('Preguntas bien contestadas necesarias (mínimo 10, recomendado 30)',meta) : lectura ? campo('Meta de palabras por minuto',meta) : null, practica ? el('p', {clase:'bloque-ayuda', texto:'El chatbot usa el PDF que subió en «Material de la clase». Al llegar a la meta, el estudiante recibe una nota de 1 a 5 según su precisión y entra a la apreciación de la clase.'}) : null, campo('Plazo (opcional)', plazo),
      auto || t ? null : campo('¿Qué tipo de nota es? (apreciación o ejercicio escrito)', controlNota)];
    if(laboratorio)hijos.splice(4,0,el('div',{clase:'bloque-ayuda'},[campo('Materiales que debe llevar el estudiante',materialesLab),el('h4',{texto:'Videos y actividades'}),filasVideos,boton('＋ Agregar video',()=>agregarVideo({}),'boton-relleno')]));
    var bono=el('input',{type:'checkbox'});
    bono.checked=!!(t&&C.esBono(t));
    if(!auto && !laboratorio)hijos.push(el('label',{clase:'etiqueta-check'},[bono,'⭐ Tarea de bono (opcional): no cuenta como pendiente obligatorio.']));
    if (bloqueaVinculo) { hijos.push(el('p', { clase: 'bloque-ayuda', texto: 'Se conserva el vínculo con la libreta de esta tarea automática, compartida o revisada.' })); }
    var oculta=el('input',{type:'checkbox'});
    oculta.checked=t ? !t.publicada : false;
    hijos.push(el('label',{clase:'etiqueta-check'},[oculta,'Ocultar tarea a los estudiantes (solo docente). Podrá publicarla después.']));
    var rub = null;
    // La rúbrica ahora se configura una vez por clase, fuera de cada tarea.
    if (!auto || lectura) { hijos.push(bloqueAdjuntos(t, pendientes, lectura)); }
    var acciones = [enviar];
    if (t) { acciones.push(boton('Cancelar', function () { S.editando = null; dibujar(); })); }
    hijos.push(el('div', { clase: 'cabecera-acciones' }, acciones));
    var f = el('form', { clase: 'formulario-clases' + (laboratorio ? ' formulario-laboratorio' : '') + (t ? ' formulario-edicion' : ' formulario-nueva') }, hijos);
    if (t) {
      // Conservar los controles originales y sus eventos; agruparlos solo en la vista de edición.
      var campos = Array.from(f.children);
      var tituloCampo = campos.find(function(n) { return n.contains(titulo); });
      var instruccionesCampo = campos.find(function(n) { return n.contains(instr); });
      var promptCampo = campos.find(function(n) { return n.contains(promptGuia); });
      var fechaCampo = campos.find(function(n) { return n.contains(plazo); });
      var rubricaCampo = rub && rub.nodo;
      var adjuntosCampo = campos.find(function(n) { return n.classList && n.classList.contains('adjuntos-tarea'); });
      function seccionEditor(nombre, nodos) {
        var disponibles = nodos.filter(Boolean);
        if (!disponibles.length) return;
        var panel = el('details', { clase: 'editor-tarea-panel' }, [el('summary', { texto: nombre })]);
        disponibles.forEach(function(n) { panel.appendChild(n); });
        f.insertBefore(panel, acciones[0].parentNode);
      }
      if (tituloCampo) f.prepend(tituloCampo);
      // Mostrar el campo editable en el único panel de instrucciones de la tarjeta.
      if (instruccionesCampo) instruccionesCampo.classList.add('instrucciones-editor-unicas');
      seccionEditor('🤖 Prompts guía para la IA', [promptCampo]);
      seccionEditor('📅 Fecha y calificación', [fechaCampo, campos.find(function(n) { return n.contains(vinculo); }), ...campos.filter(function(n) { return n.classList && n.classList.contains('etiqueta-check'); })]);
      seccionEditor(lectura ? '🖼️ Imágenes de la lectura' : '📎 Archivos y enlaces de la tarea', [adjuntosCampo]);
      f.addEventListener('invalid', function(ev) { var panel = ev.target.closest('.editor-tarea-panel'); if (panel) panel.open = true; }, true);
    } else {
      var camposNuevos = Array.from(f.children);
      var seccionesNuevas = [
        ['✏️ Título', [titulo]],
        [lectura ? '📖 Texto de la lectura' : '📋 Instrucciones', [instr, contadorLectura]],
        ['🤖 Prompts guía para la IA', [promptGuia]],
        ['📅 Fecha y calificación', [plazo, vinculo]],
        [lectura ? '🖼️ Imágenes de la lectura' : '📎 Archivos y enlaces', ['adjuntos-tarea']]
      ];
      var guardarFila = enviar.parentNode;
      seccionesNuevas.forEach(function(def) {
        var nodos = camposNuevos.filter(function(n) { return def[1].some(function(control) { return typeof control === 'string' ? n.classList.contains(control) : control && (n === control || n.contains(control)); }); });
        if (!nodos.length) return;
        var panel = el('details', { clase: 'editor-tarea-panel' }, [el('summary', { texto: def[0] })]);
        nodos.forEach(function(n) { panel.appendChild(n); });
        f.insertBefore(panel, guardarFila);
      });
      f.addEventListener('invalid', function(ev) { var panel = ev.target.closest('.editor-tarea-panel'); if (panel) panel.open = true; }, true);
    }
    var mensajeLocal=el('p',{clase:'mensaje error',role:'alert'});
    mensajeLocal.hidden=true;
    enviar.parentNode.insertBefore(mensajeLocal,enviar);
    function errorFormulario(texto){mensajeLocal.textContent=texto;mensajeLocal.hidden=false;aviso(texto,'error');}
    f.addEventListener('invalid',function(ev){errorFormulario(ev.target.validationMessage || 'Revise los campos del formulario.');},true);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      mensajeLocal.hidden=true;
      try {
      if (!titulo.value.trim()) { errorFormulario('Escriba el título de la tarea.'); return; }
      if(laboratorio && !(t ? t.clase_id : S.claseId)) { errorFormulario('Seleccione la clase y semana del laboratorio para agregar su nota a la apreciación.'); return; }
      var videosLab=controlesVideos.map(x=>({titulo:x.nombre.value.trim(),url:x.enlace.value.trim(),indicaciones:x.indicaciones.value.trim()}));
      if(laboratorio && (!videosLab.length || videosLab.some(x=>!/^https?:\/\/[^\s]+$/i.test(x.url)||!x.indicaciones))){errorFormulario('Revise que cada video tenga un enlace válido y sus indicaciones.');return;}
      if(laboratorio && !t) vinculo.value='__crear_apreciacion__';
      if (lectura && !instr.value.trim()) { errorFormulario('Escriba el texto de lectura.'); return; }
      if (lectura && Array.from(instr.value.trim()).length > 20000) { errorFormulario('La lectura supera 20 000 caracteres.'); return; }
      if (practica && !(t ? t.clase_id : S.claseId)) { errorFormulario('Seleccione una clase arriba. El chatbot usa el PDF de esa clase.'); return; }
      if (practica && (Number(meta.value) < 10 || Number(meta.value) > 100)) { errorFormulario('La meta debe estar entre 10 y 100 preguntas.'); return; }
      if (practica && instr.value.length > 900) { errorFormulario('El enfoque no puede superar 900 caracteres.'); return; }
      if (lectura && !(t ? t.clase_id : S.claseId)) { errorFormulario('Seleccione una clase arriba. Si no existe, créela en Planificación.'); return; }
      if (!t && auto && !vinculo.value) { errorFormulario('Seleccione Con nota.'); return; }
      var rubricaLeida = rub ? rub.leer() : null;
      if (rubricaLeida && rubricaLeida.error) { errorFormulario(rubricaLeida.error); return; }
      var rubricaFinal = rubricaLeida ? rubricaLeida.niveles : [];
      var rubricaCambio = !!rub && rub.cambio(rubricaFinal);
      var falloRubrica = null;
      var contenido = practica ? 'PRACTICA:' + Math.round(Number(meta.value)) + '\n' + (instr.value.trim() || TEXTO_PRACTICA) : lectura ? 'LECTURA:' + String(Number(meta.value)) + '\n' + instr.value.trim() : (laboratorio?'LAB2027: interno'+'\nLABDATA2027: '+JSON.stringify({materiales:materialesLab.value.trim(),videos:videosLab})+'\n':'')+C.unirPromptGuia((laboratorio?'':instr.value.trim())+(bono.checked?'\n\n[BONO2027]':''),laboratorio?'':promptGuia.value);
      if (!lectura && contenido.length > 4000) { errorFormulario((t ? 'Las imágenes adjuntas ya se guardaron. ' : '') + 'El texto de esta tarea supera el límite de 4000 caracteres. Reduzca el texto o las actividades antes de guardar otros cambios.'); return; }
      var iso = C.deInputFecha(plazo.value);
      // Una tarea de una clase (semana) con nota de apreciación NO crea columna propia: su nota entra al
      // desglose de esa semana y la libreta muestra una sola nota semanal (el promedio de sus actividades).
      var tieneClase = !!(t ? t.clase_id : S.claseId);
      var notaSemanal = vinculo.value === '__crear_apreciacion__' && tieneClase;
      var categoriaNueva = (vinculo.value === '__crear_apreciacion__' && !notaSemanal) ? 'apreciacion' : (vinculo.value === '__crear_escrito__' ? 'ejercicio_escrito' : null);
      var adjuntosNuevos = practica ? [] : pendientes.slice();
      function evalElegida() { return (!vinculo.value || vinculo.value.indexOf('__') === 0) ? null : vinculo.value; }
      var nuevaId = null;
      enviar.disabled = true;
      var ambitoElegido = auto ? 'casa' : ambito;
      var borradorUsado = S.borrador;
      if (!t) { S.nuevaTarea = false; S.borrador = null; }
      var guardada = await accion('Guardando tarea…', t ? 'Tarea actualizada.' : 'Tarea creada.', async function () {
        var g;
        if (categoriaNueva && (t || !S.claseId)) {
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
            p_publicada: !oculta.checked, p_a_papelera: null
          });
        } else {
          g = S.claseId ? await db.rpc('portal2027_nueva_actividad_visible',{p_publicada:!oculta.checked,
            p_clase:S.claseId,p_titulo:titulo.value,p_instrucciones:contenido,p_fecha_limite:iso,p_escrito:categoriaNueva==='ejercicio_escrito'
          }) : await db.rpc('portal2027_crear_tarea_clase', {
            p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_titulo: titulo.value, p_instrucciones: contenido,
            p_fecha_limite: iso, p_evaluacion: evalElegida(), p_publicada: !oculta.checked, p_clase: S.claseId
          });
          if (!g.error) { nuevaId = g.data; }
        }
        if (g.error) { throw g.error; }
        var idTarea = t ? t.id : nuevaId;
        if (idTarea && (t ? ambitoElegido !== ambitoOriginal : !S.claseId && ambitoElegido !== 'salon')) {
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
      if (guardada === false) { if(!t){ S.nuevaTarea = laboratorio ? 'laboratorio' : practica ? 'practica' : lectura ? 'lectura' : ambitoElegido; S.borrador = borradorUsado; } errorFormulario(estado.textContent || 'No se pudo guardar.'); }   // si falló, el formulario sigue abierto con lo escrito
      // Tarea nueva: los adjuntos se suben después de crearla y se informa el resultado real.
      if (!t && nuevaId && adjuntosNuevos.length) {
        var fallidos = [];
        aviso('Subiendo ' + adjuntosNuevos.length + ' adjunto(s)…', 'info');
        for (var i = 0; i < adjuntosNuevos.length; i++) {
          try { await registrarAdjunto(nuevaId, adjuntosNuevos[i]); }
          catch (e) { console.error('Adjunto de tarea nueva', e); fallidos.push(adjuntosNuevos[i].titulo + ' (' + C.textoError(e) + ')'); }
        }
        try { await cargar(); dibujar(); }
        catch (e) { console.error('Actualizar tareas', e); errorFormulario('La tarea se creó, pero no se pudo actualizar la pantalla. Pulse «Recargar».'); return; }
        if (fallidos.length) { aviso('La tarea se creó, pero no se guardaron: ' + fallidos.join('; ') + '. Agréguelos desde Editar.', 'error'); }
        else { aviso('Tarea creada con ' + adjuntosNuevos.length + ' adjunto(s).', 'ok'); }
      }
      } catch(e) { console.error("Guardar formulario",e); errorFormulario(C.textoError(e)); } finally { enviar.disabled = false; }
    });
    return f;
  }

  function cambiarTarea(t, cambios, ok) {
    return accion('Guardando…', ok, async function () {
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
    var sepExp = C.separarExplicacion(t.instrucciones);
    var texto = el('textarea',{rows:'4',maxlength:String(3000-prefijo.length-1),value:sepExp.base.slice(prefijo.length).trim()});
    var guardar = el('button',{type:'submit',clase:'boton boton-principal-chico',texto:'Guardar cambios'});
    var f = el('form',{clase:'formulario-clases formulario-edicion'},[
      el('h3',{texto:ficha ? 'Editar ficha automática' : 'Editar actividad: '+t.titulo}),
      campo('Título'+(partes ? ' de la etapa' : ''),titulo),campo('Instrucciones',texto),
      el('p',{clase:'bloque-ayuda',texto:ficha ? 'El título fijo identifica la ficha y conserva su nota automática.' : 'Se conserva el nombre del circuito, el número de etapa, el modo de juego y sus notas.'}),
      el('div',{clase:'cabecera-acciones'},[guardar,boton('Cancelar',function(){S.editando=null;dibujar();})])]);
    f.addEventListener('submit',async function(e){e.preventDefault(); if(!titulo.value.trim())return; guardar.disabled=true;
      await accion('Guardando cambios…','Actividad actualizada.',async function(){
        await consultar(db.rpc('portal2027_actualizar_tarea',{p_id:t.id,p_version:t.version,p_titulo:ficha ? null : (partes ? partes[1] : '')+titulo.value.trim(),p_instrucciones:prefijo+' '+texto.value.trim()+(sepExp.explicacion?C.MARCA_EXPLICACION+sepExp.explicacion:''),p_fecha_limite:null,p_limpiar_plazo:false,p_evaluacion:null,p_limpiar_evaluacion:false,p_publicada:null,p_a_papelera:null})); S.editando=null;
      }); guardar.disabled=false;
    }); return f;
  }
  // Explicación para los estudiantes: instrucciones + imagen. Se guarda en la primera etapa,
  // que es la que muestra la tarjeta del circuito.
  function editorExplicacionJuego(t) {
    var sep = C.separarExplicacion(t.instrucciones);
    var texto = el('textarea',{rows:'7',maxlength:'900',value:sep.explicacion,
      placeholder:'Ej.: En este ejercicio vas a practicar... Lee cada pregunta, elige la respuesta y avanza por las etapas. Puedes repetirlo las veces que quieras.'});
    var guardar = el('button',{type:'submit',clase:'boton boton-principal-chico',texto:'💾 Guardar instrucciones'});
    var f = el('form',{clase:'formulario-clases formulario-edicion explicacion-juego27'},[
      el('h3',{texto:'📝 Explicación de la tarea para los estudiantes'}),
      el('p',{clase:'bloque-ayuda',texto:'La imagen y las instrucciones aparecerán dentro de esta tarea, antes de los botones del ejercicio.'}),
      bloqueAdjuntos(t,null,true,{leyenda:'🖼️ Imagen explicativa de la tarea',ayuda:'Suba una imagen (JPG, PNG o WEBP) que muestre de qué trata el ejercicio. Se guarda en cuanto la elige; no hay que pulsar nada más.'}),
      campo('Instrucciones explicativas del ejercicio',texto),
      el('div',{clase:'cabecera-acciones'},[guardar])
    ]);
    f.addEventListener('submit',async function(e){
      e.preventDefault();
      var nuevo = texto.value.trim();
      var instr = sep.base + (nuevo ? C.MARCA_EXPLICACION + nuevo : '');
      if (instr.length > 4000) { aviso('El texto es demasiado largo. Acórtelo un poco.','error'); return; }
      guardar.disabled = true;
      await accion('Guardando…','Instrucciones guardadas. Ya las ven los estudiantes.',async function(){
        var vigente=S.tareas.find(function(x){return x.id===t.id;})||t;
        await consultar(db.rpc('portal2027_actualizar_tarea',{p_id:t.id,p_version:vigente.version,p_titulo:null,p_instrucciones:instr,p_fecha_limite:null,p_limpiar_plazo:false,p_evaluacion:null,p_limpiar_evaluacion:false,p_publicada:null,p_a_papelera:null}));
      });
      guardar.disabled = false;
    });
    return f;
  }
  function editorNombreCircuito(t) {
    const etapas=t.etapas;
    const sufijos=etapas.map(x=>x.titulo.slice(t.titulo.length));
    const limite=120-Math.max(...sufijos.map(x=>x.length));
    const nombre=el('input',{type:'text',required:true,maxlength:String(limite),value:t.titulo,'aria-label':'Nombre del circuito'});
    const guardar=el('button',{type:'submit',clase:'boton boton-principal-chico',texto:'Guardar nombre del circuito'});
    const f=el('form',{clase:'formulario-clases formulario-edicion'},[
      el('h3',{texto:'Cambiar nombre del circuito'}),campo('Nombre que verán los estudiantes',nombre),guardar
    ]);
    f.addEventListener('submit',async e=>{
      e.preventDefault();
      const nuevo=nombre.value.trim();
      if(!nuevo||nuevo.length>limite)return;
      if(nuevo===t.titulo)return aviso('El nombre ya es el mismo.','info');
      guardar.disabled=true;
      try{
        await accion('Guardando nombre…','Nombre actualizado en todas las etapas y salones vinculados.',async()=>{
          for(let i=0;i<etapas.length;i++){
            const x=etapas[i];
            await consultar(db.rpc('portal2027_actualizar_tarea',{p_id:x.id,p_version:x.version,
              p_titulo:nuevo+sufijos[i],p_instrucciones:null,p_fecha_limite:null,p_limpiar_plazo:false,
              p_evaluacion:null,p_limpiar_evaluacion:false,p_publicada:null,p_a_papelera:null}));
          }
          S.editando=null;
        });
      }finally{guardar.disabled=false;}
    });
    return f;
  }
  function tarjetaTarea(t, numero, selectorJuego) {
    if (/^DUELO2027:/.test(t.instrucciones || '')) {
      var eliminado = !!t.eliminada_en;
      var etapas = t.etapas || [t];
      function cambiarGrupo(cambios, mensaje){ accion('Guardando…',mensaje,async()=>{for(const x of etapas){await consultar(db.rpc('portal2027_actualizar_tarea',Object.assign({p_id:x.id,p_version:x.version,p_titulo:null,p_instrucciones:null,p_fecha_limite:null,p_limpiar_plazo:false,p_evaluacion:null,p_limpiar_evaluacion:false,p_publicada:null,p_a_papelera:null},cambios)));}}); }
      var opcionesJuego = [];
      if (!eliminado) {
        if (t.etapas) opcionesJuego.push(boton(S.editando === t.id ? 'Cerrar edición' : '✏️ Cambiar nombre del circuito', function(){S.editando=S.editando===t.id?null:t.id;dibujar();enfocarEdicion();},'boton-relleno editar-tarea-visible'));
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
        !eliminado ? editorExplicacionJuego(t) : null,
        !eliminado && t.etapas && S.editando === t.id ? editorNombreCircuito(t) : null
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

      enPapelera ? chip('En papelera', 'rojo') : el('button', {
        type: 'button', clase: 'chip tarea-visibilidad-directa ' + (t.publicada ? 'chip-verde' : 'chip-gris'),
        role: 'switch', 'aria-checked': String(!!t.publicada), 'aria-label': 'Visible para estudiantes',
        title: t.publicada ? 'Ocultar tarea' : 'Publicar tarea',
        texto: t.publicada ? '👁️ Visible · Ocultar' : '🔒 Oculta · Publicar',
        onclick: async function (e) {
          var control = e.currentTarget; control.disabled = true;
          try { await cambiarTarea(t, { p_publicada: !t.publicada }, t.publicada ? 'Tarea oculta.' : 'Tarea publicada.'); }
          finally { control.disabled = false; }
        }
      }),
      t.fecha_limite ? chip('📅 Plazo: ' + C.fechaHora(t.fecha_limite), 'azul') : null,
      t.tarea_compartida ? chip('Compartida con otros salones','verde') : null,
      C.esBono(t) ? chip('⭐ Bono · opcional','ambar') : null,
      t.evaluacion_id ? chip('⭐ ' + (ev ? etiquetaEval(ev) : 'columna en papelera'), 'ambar') : null,
      null
    ];
    var chipVisibilidad = !enPapelera ? chips[0] : null;
    var chipCompartida = !enPapelera && t.tarea_compartida ? chips[2] : null;
    if (!enPapelera) { chips[0] = null; chips[2] = null; }
    var acciones = t.tarea_compartida?[]:[selectorMover(t,'tarea')];
    if (!enPapelera) acciones.unshift(chipVisibilidad, chipCompartida || el('span', { clase: 'tarea-accion-espacio', 'aria-hidden': 'true' }));
    var detallesInstrucciones = null;
    if (!enPapelera) {
      acciones.splice(2, 0, boton(S.abierta === t.id ? '✖ Cerrar entregas' : '📥 Ver entregas', function () {
        S.abierta = S.abierta === t.id ? null : t.id; S.revisando = null; dibujar();
      }, 'boton-relleno'));
      var textoInstrucciones = C.separarPromptGuia(t.instrucciones || '').instrucciones.replace(/^(LECTURA|PRACTICA):\d+\n/, '').replace(/^LAB2027:[^\n]*\n?/,'').replace(/^LABDATA2027:[^\n]*\n?/,'').trim();
      detallesInstrucciones = el('details', { clase: 'tarea-instrucciones tarea-instrucciones-compactas' }, [
        el('summary', { texto: '📋 Instrucciones' }),
        el('p', { clase: 'tarea-texto', texto: textoInstrucciones || 'Esta tarea todavía no tiene instrucciones.' })
      ]);
      acciones.splice(3, 0, detallesInstrucciones);
      var botonEdicion=boton(S.editando === t.id ? '✖ Cerrar edición' : '✏️ Editar tarea', function () { S.editando = S.editando === t.id ? null : t.id; dibujar(); enfocarEdicion(); }, 'boton-relleno editar-tarea-visible');
      if(S.editando !== t.id)acciones.unshift(botonEdicion);
      acciones.push(boton(t.publicada ? 'Ocultar' : 'Publicar', function () {
        cambiarTarea(t, { p_publicada: !t.publicada }, t.publicada ? 'Tarea oculta.' : 'Tarea publicada.');
      }));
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
      C.separarPromptGuia(t.instrucciones).prompt ? el('details', { clase: 'tarea-instrucciones' }, [el('summary', { texto: 'Prompts guía para la IA' }), el('p', { clase: 'tarea-texto', texto: C.separarPromptGuia(t.instrucciones).prompt })]) : null,
      S.editando === t.id || (/^(LECTURA|PRACTICA):\d+\n/.test(t.instrucciones || '') && !nAdj) ? null : resumenAdjuntosProfesor(t),
      progresoEntregas(t),
      el('div', { clase: 'cabecera-acciones tarea-acciones' }, acciones)
    ];
    if (S.editando === t.id) {
      var formularioEdicion = formTarea(t);
      hijos.push(formularioEdicion);
      var campoInstrucciones = formularioEdicion.querySelector('.instrucciones-editor-unicas');
      if (campoInstrucciones && detallesInstrucciones) {
        formularioEdicion.id = 'formulario-tarea-' + t.id;
        campoInstrucciones.querySelectorAll('input,textarea,select').forEach(function(control) { control.setAttribute('form', formularioEdicion.id); });
        detallesInstrucciones.querySelector('.tarea-texto').remove();
        detallesInstrucciones.appendChild(campoInstrucciones);
      }
    }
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
        return el('option', { value: c.id, texto: C.nombreUnidad(c.numero) + ' · ' + c.tema, selected: t.clase_id === c.id });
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
      (S.plantillasTarea || []).forEach(function (p) { sel.appendChild(el('option', { value: p.id, texto: '⭐ ' + p.nombre })); });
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
    var ev=datos && datos.modo==='desglose' && clase?evalPorId(clase.evaluacion_id):null;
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
      var r = P.notas.leer(txt);
      return r.ok ? r.valor : NaN;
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
        x.prom.textContent = v === undefined ? '—' : v.toFixed(1);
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
      el('p', { clase: 'bloque-ayuda', texto: 'Escriba la nota o pulse un número. Enter pasa al siguiente estudiante. ' + (datos.modo === 'desglose' ? 'Cada nota entra al promedio de la clase en la libreta: la libreta calcula la nota semanal con las notas de las tareas y aquí se muestra en «Promedio de la semana» al guardar.' : 'Cada nota queda en su columna de la libreta.') + ' Una casilla vacía no borra una nota ya puesta.' }),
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


  // Vista semanal conjunta: usa las mismas RPC y permisos de la calificación existente.
  function seccionTareas(soloLaboratorios){
    function ordenConLaboratorio(tareas) { return tareas; } // el orden lo define tareasUnidad (posiciones guardadas)
    const listaCompleta=ordenConLaboratorio(tareasUnidad(S.claseId,S.verPapelera));
    const esDeProyecto=t=>[P.proyectoFinal.PREFIJO,P.proyectoFinal.PREFIJO_ANTERIOR,'Proyecto final · '].some(p=>String(t.titulo||'').startsWith(p));
    const lista=listaCompleta.filter(t=>soloLaboratorios?/^LAB2027:/.test(t.instrucciones||''):esDeProyecto(t));
    const activas=lista.filter(t=>!t.eliminada_en);
    const numeros=Object.fromEntries(ordenConLaboratorio(tareasUnidad(S.claseId,false).filter(t=>!t.eliminada_en)).map((t,i)=>[t.id,String(i+1).padStart(2,'0')]));
    function rubricaDeClase(){
      var unidad=S.plan.find(function(c){return c.id===S.claseId;});
      if(!unidad)return null;
      var existente=Array.isArray(unidad.rubrica_clase)?unidad.rubrica_clase:[];
      var editor=bloqueRubrica(null,existente);
      editor.nodo.open=false;
      editor.nodo.querySelector('summary').textContent='📋 Rúbrica de la clase'+(existente.length?' · '+existente.length+' niveles':' · pendiente');
      editor.nodo.querySelector('.bloque-ayuda').textContent='Una rúbrica para toda esta clase. Los estudiantes la verán en la página de la clase.';
      var estadoRubrica=el('span',{role:'status'});
      var guardar=boton('Guardar rúbrica de la clase',async function(){
        var leida=editor.leer();
        if(leida.error){estadoRubrica.textContent=leida.error;editor.nodo.open=true;return;}
        guardar.disabled=true;estadoRubrica.textContent='Guardando…';
        try{await consultar(db.rpc('portal2027_guardar_rubrica_clase',{p_clase:S.claseId,p_rubrica:leida.niveles.length?leida.niveles:null}));
          await cargar();dibujar();aviso('Rúbrica de la clase guardada para los salones correspondientes.','ok');
        }catch(e){estadoRubrica.textContent='No se guardó: '+C.textoError(e);guardar.disabled=false;}
      },'boton-relleno');
      return el('section',{clase:'rubrica-clase-editor'},[
        editor.nodo,el('div',{clase:'cabecera-acciones'},[guardar,estadoRubrica])
      ]);
    }
    var tareaEditada=lista.find(function(t){return t.id===S.editando;});
    if(tareaEditada && !tareaEditada.eliminada_en && !/^(DUELO2027:|FICHA2027:)/.test(tareaEditada.instrucciones||'')){
      return el('section',{clase:'bloque bloque-tareas editor-tarea-exclusivo'},[
        boton('← Regresar',function(){S.editando=null;dibujar();window.scrollTo(0,0);},'portal-regresar'),
        el('h2',{texto:'Tarea '+(numeros[tareaEditada.id]||'—')+' · '+tareaEditada.titulo}),
        el('ul',{clase:'lista-clases tareas-cuadricula'},[tarjetaTarea(tareaEditada,numeros[tareaEditada.id])])
      ]);
    }
    if (S.nuevaTarea) {
      var cambiarTipo = function(tipo) { return function() { if (S.nuevaTarea !== tipo && window.confirm('¿Cambiar el tipo de tarea? Se perderán los datos sin guardar.')) { S.nuevaTarea = tipo; dibujar(); } }; };
      return el('section',{clase:'bloque bloque-tareas editor-tarea-exclusivo nueva-tarea-exclusiva'},[
        boton('← Regresar',function(){S.nuevaTarea=false;S.borrador=null;dibujar();window.scrollTo(0,0);},'portal-regresar'),
        el('h2',{texto:'Nueva tarea'}),
        el('div',{clase:'cabecera-acciones'},[
          boton('📝 Tarea normal',cambiarTipo('casa'),S.nuevaTarea==='casa'?'boton-relleno':''),
          boton('🎤 Lectura evaluada',cambiarTipo('lectura'),S.nuevaTarea==='lectura'?'boton-relleno':''),
          boton('🎮 Crear actividad interactiva',function(){window.open(new URL('duelo-cientifico.html?clase='+encodeURIComponent(S.claseId),new URL(P.raiz||'./',location.href)),'_blank','noopener');})
        ]),
        formTarea(null)
      ]);
    }
    var sec=el('section',{clase:'bloque bloque-tareas'},[
      el('p', { clase: 'bloque-ayuda', texto: 'Las actividades de apreciación semanal se comparten con los salones del mismo grado, materia y profesor. Las notas y entregas son individuales.' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Tienes ' + S.mats.length + (S.mats.length === 1 ? ' estudiante' : ' estudiantes') + ' en este salón.' }),
      soloLaboratorios?boton(S.nuevaTarea?'Cancelar':'＋ Nuevo laboratorio',()=>{S.nuevaTarea=S.nuevaTarea?false:(soloLaboratorios?'laboratorio':'casa');S.borrador=null;dibujar();},'boton-relleno'):null,
      null
    ]);
    if([12,13].includes(S.plan.find(c=>c.id===S.claseId)?.numero)){
      sec.querySelectorAll('.formulario-clases .cabecera-acciones button').forEach(b=>{if(/Lectura evaluada|Práctica con chatbot/.test(b.textContent))b.hidden=true;});
    }
    if(!lista.length)sec.append(el('p',{texto:'Aún no hay tareas.'}));
    else {
      const grupo=lista;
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
          sec.appendChild(el('ul', { clase: 'lista-clases tareas-cuadricula' }, grupo.map(function(t) {
            var selector = null;
            if (juegos.indexOf(t) !== -1) {
              var c = el('input', {type:'checkbox', 'aria-label':'Seleccionar ' + t.titulo});
              casillas.set(t.id,c); c.addEventListener('change', actualizarSeleccion);
              selector = el('label', {style:'display:flex;align-items:center;gap:8px;cursor:pointer;'}, [c, 'Seleccionar juego']);
            }
            const fila=tarjetaTarea(t,numeros[t.id],selector);
          const detalle=el('details',{clase:'editor27'},[el('summary',{texto:(C.esBono(t)?'⭐ BONO · ':'')+(soloLaboratorios?'🔬 ':'Tarea '+(numeros[t.id]||'—')+' · ')+t.titulo+' · '+S.entregas.filter(e=>e.tarea_id===t.id).length+' entregas'})]);
            if(!t.eliminada_en && !/^(DUELO2027:|FICHA2027:)/.test(t.instrucciones||'')){
              var accesoEdicion=detalle.querySelector('summary');
              accesoEdicion.setAttribute('aria-label','Editar tarea '+(numeros[t.id]||'')+' · '+t.titulo);
              accesoEdicion.title='Abrir edición de esta tarea';
              accesoEdicion.addEventListener('click',function(ev){
                ev.preventDefault();
                S.editando=t.id;
                dibujar();
                window.scrollTo(0,0);
                enfocarEdicion();
              });
            }
            detalle.open=[S.editando,S.abierta,S.calificando,S.panelTarea?.id].includes(t.id);
            detalle.append(...Array.from(fila.childNodes));fila.append(detalle);
          if(/^LAB2027:/.test(t.instrucciones||'')){const url=(t.instrucciones||'').match(/^LAB2027:\s*(https?:\/\/\S+)/);if(url)detalle.append(el('a',{texto:'🔬 Abrir laboratorio',href:url[1],target:'_blank',rel:'noopener noreferrer'}));}
            if(C.esBono(t))fila.classList.add('tarea-bono27');
            else if(/^LAB2027:/.test(t.instrucciones||''))fila.classList.add('tarea-lab27');
            return ordenarFila(fila,t,activas,'tarea');
          })));
          actualizarSeleccion();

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
      en.comentario ? el('p', { clase: 'bloque-ayuda', texto: (/^LAB2027:/.test(t.instrucciones||'')?'Respuestas del laboratorio: ':'Comentario del estudiante: ') + en.comentario }) : null,
      /^LAB2027:/.test(t.instrucciones||'') ? el('div',{},Array.from(new Set(archivosEntrega(en).map(a=>(a.nombre.match(/^Video \d+ - /)||['Sin video asignado'])[0]))).map(grupo=>el('section',{clase:'grupo-tareas27'},[el('h4',{texto:grupo.replace(/ - $/,'')}),vistaEntrega(archivosEntrega(en).filter(a=>(a.nombre.match(/^Video \d+ - /)||['Sin video asignado'])[0]===grupo),t,m)]))) : vistaEntrega(archivosEntrega(en), t, m),
      el('div', { clase: 'cabecera-acciones' }, archivosEntrega(en).map(function (a) {
        return boton('Abrir ' + a.nombre, async function () {
          try { if (/^https:\/\//i.test(a.ruta || '')) window.open(a.ruta, '_blank', 'noopener,noreferrer'); else await C.abrir(C.BUCKET_ENTREGAS, a.ruta); }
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
        var leidaNota = P.notas.leer(nota.value);
        if (!leidaNota.ok) { aviso(P.notas.MENSAJE, 'error'); return false; }
        valor = leidaNota.valor;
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
    return en.archivo_nombre === 'Respuesta de laboratorio' || en.archivo_nombre === 'Lectura automática' || en.archivo_nombre === 'Práctica automática' ? [] : Array.isArray(en.archivos) && en.archivos.length ? en.archivos : [{ ruta: en.archivo_ruta, nombre: en.archivo_nombre }];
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
    guardarRuta();
    zona.textContent = '';
    var hallazgos = (S.auditoria && S.auditoria.avisos || []).map(function(x){return [x.estudiante,x.semana ? 'Semana '+x.semana : '',x.tipo,x.detalle].filter(Boolean).join(' · ');})
      .concat((S.revisionPlazos && S.revisionPlazos.avisos || []).map(function(x){return [x.estudiante,x.tarea,x.problema].filter(Boolean).join(' · ');}));
    zona.appendChild(el('details',{class:'auditoria-salon'},[
      el('summary',{texto:'🔎 Control de notas y asistencia · '+(hallazgos.length ? hallazgos.length+' aviso(s)' : 'sin diferencias detectadas')}),
      el('p',{texto:'Reglas: notas diarias 65 %, preguntas y notas agregadas 25 %, comportamiento 5 %, asistencia 5 %. Asistencia: P y AJ = 5; T = 4; A = 1. Solo se promedian días marcados.'}),
      el('p',{texto:'La revisión señala estudiante, semana y dato que no cuadra. Revise los avisos antes de cerrar el trimestre.'}),
      ...hallazgos.map(function(h){return el('p',{texto:h});})
    ]));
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
    zona.appendChild(menuUX('⚙ Ajustes · Trimestre ' + ((S.trimestres.find(function(t) { return t.id === S.trimestreId; }) || {}).numero || '') + (S.verPapelera ? ' · Papelera activa' : ''), [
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


  function esInfoAsig() { return /inform/i.test(String((S.asig && S.asig.materia && S.asig.materia.nombre) || '')); }
  function nombreProyecto() { return esInfoAsig() ? 'Proyecto final' : 'Ciencia en Escena'; }
  var VENTANAS={material:'📁 Materiales',juegos:'🎮 Juegos HTML',retos:'🎯 Retos',laminas:'🖼️ Láminas',laboratorios:'🔬 Laboratorios',diagnostico:'🧪 Prueba de diagnóstico',tareas:'📥 Entregas del proyecto',proyecto:'🎬 Ciencia en Escena',grupos:'👥 Grupos y participación',grupoguia:'📄 Trabajo en grupo'};
  function abrirVentana(clave) {
    if (!Object.prototype.hasOwnProperty.call(VENTANAS, clave)) return;
    S.ventana = clave; S.parte = 'lamina'; S.tipoMaterial = null; S.nuevaTarea = false; S.borrador = null; S.editando = null; S.abierta = null; S.revisando = null;
    S.filtroDe = S.claseId; S.filtroSemana = null;
    try { dibujar(); window.scrollTo(0, 0); var barra = zona.querySelector('.ventana-clase-barra'); if (barra) barra.scrollIntoView({block:'start', behavior:'instant'}); }
    catch(e) { S.ventana = null; dibujar(); aviso('No se pudo abrir la sección. ' + C.textoError(e), 'error'); }
  }
  function cerrarVentana() { S.ordenandoMateriales=null; S.puesto = null; S.ventana = null; S.tipoMaterial = null; S.nuevaTarea = false; S.borrador = null; dibujar(); window.scrollTo(0, 0); }
  function notaAPuntos(nota,maximo) { return Math.round(Number(nota)*Number(maximo)/5*100)/100; }
  function puntosANota(puntos,maximo) { return Math.round(Number(puntos)*500/Number(maximo))/100; }
  function formatoNotaRegistro(n) { var v=Number(n);return v.toFixed(Number.isInteger(v)?1:2).replace(/0$/,'').replace(/\.$/,'.0'); }
  async function abrirRegistroClase() {
    var clase=S.claseId, dialog=el('dialog',{clase:'registro-clase-dialog'});
    var cuerpo=el('div',{clase:'registro-clase-cuerpo'});
    var estadoRegistro=el('p',{role:'status','aria-live':'polite',texto:'Cargando el registro…'});
    dialog.append(el('div',{clase:'registro-clase-barra'},[
      el('h2',{texto:'Registro único · '+((S.plan.find(c=>c.id===clase)||{}).tema||'Clase')}),
      boton('Cerrar',function(){dialog.close();})
    ]),cuerpo,estadoRegistro);
    dialog.addEventListener('close',function(){dialog.remove();});
    document.body.appendChild(dialog);dialog.showModal();
    var columnas=[['laminas','Láminas','45','Grupal'],['reto','Reto','15','Grupal'],
      ['cuaderno','Cuaderno y explicación','20','Individual'],['laboratorio','Laboratorio e informe','20','Grupal']];
    var datos=null,ocupado=false,siguienteNota=null,sincronizado=false;
    var columnaOcultas=new Set(),claveColumnas='portal2027-registro-columnas:'+S.asig.id+':'+clase;
    try{JSON.parse(localStorage.getItem(claveColumnas)||'[]').forEach(x=>columnaOcultas.add(x));}catch(e){/* Preferencia opcional */}
    function enfocarSiguienteNota(){
      if(!siguienteNota)return;
      var siguiente=cuerpo.querySelector('input[data-registro-matricula="'+siguienteNota.m+'"][data-registro-criterio="'+siguienteNota.c+'"]');
      siguienteNota=null;
      if(siguiente){siguiente.focus();siguiente.select();siguiente.scrollIntoView({block:'nearest'});}
    }
    async function cargarRegistro(){
      try{
        if(!sincronizado){await consultar(db.rpc('portal2027_registro_sincronizar_apreciacion',{p_clase:clase}));sincronizado=true;}
        datos=await consultar(db.rpc('portal2027_registro_clase',{p_clase:clase}));renderizar();enfocarSiguienteNota();
        estadoRegistro.textContent='Las notas grupales se aplican a todos los integrantes al guardar. La apreciación semanal es la nota completa del registro.';
      }catch(e){estadoRegistro.textContent='No se pudo cargar o sincronizar el registro. Instale la migración 0173. '+C.textoError(e);}
    }
    function renderizar(){
      if(!datos)return;
      var porId=new Map((datos.filas||[]).map(f=>[f.matricula_id,f]));
      var numeroSemana=(S.plan.find(c=>c.id===clase)||{}).numero;
      var etiquetas=columnas.map(c=>[c[0],c[1]]).concat([['total','Total / 100'],['apreciacion','Apreciación / 5.0']]);
      var opcionesColumnas=el('div',{clase:'registro-opciones-columnas'});
      var controlColumnas=el('details',{clase:'registro-control-columnas'},[
        el('summary',{texto:'Mostrar columnas'}),opcionesColumnas
      ]);
      var tabla;
      function aplicarColumnas(){
        tabla.querySelectorAll('[data-columna-registro]').forEach(function(celda){
          celda.hidden=columnaOcultas.has(celda.getAttribute('data-columna-registro'));
        });
        controlColumnas.querySelector('summary').textContent='⚙ Columnas · '+(etiquetas.length-columnaOcultas.size)+' de '+etiquetas.length+' visibles';
        try{localStorage.setItem(claveColumnas,JSON.stringify(Array.from(columnaOcultas)));}catch(e){/* Preferencia opcional */}
      }
      opcionesColumnas.appendChild(boton('Mostrar todas',function(){columnaOcultas.clear();opcionesColumnas.querySelectorAll('input').forEach(x=>x.checked=true);aplicarColumnas();}));
      etiquetas.forEach(function(par){
        var check=el('input',{type:'checkbox',checked:!columnaOcultas.has(par[0]),'data-control-columna':par[0]});
        check.addEventListener('change',function(){if(check.checked)columnaOcultas.delete(par[0]);else columnaOcultas.add(par[0]);aplicarColumnas();});
        opcionesColumnas.appendChild(el('label',null,[check,par[1]]));
      });
      function cabecera(id,rotulo,detalle){return el('th',{'data-columna-registro':id,scope:'col'},[
        el('span',{clase:'registro-cabecera-titulo',texto:rotulo}),
        el('small',{clase:'registro-cabecera-detalle',texto:detalle})
      ]);}
      var encabezado=el('tr',null,[el('th',{scope:'col',texto:'Estudiante · equipo'})].concat(
        columnas.map(c=>cabecera(c[0],c[1],c[3]+' · '+c[2]+' %')),
        [cabecera('total','Total','/ 100 puntos'),cabecera('apreciacion','Apreciación','/ 5.0')]));
      var filas=S.mats.map(function(m){
        var r=porId.get(m.id)||{},puntos=columnas.map(c=>r[c[0]]),completa=puntos.every(p=>p!==null&&p!==undefined);
        var total=completa?puntos.reduce((a,b)=>a+Number(b),0):null;
        var celdas=columnas.map(function(col){
          var valor=r[col[0]];
          var notaMostrada=valor==null?'':formatoNotaRegistro(puntosANota(valor,col[2]));
          var input=el('input',{type:'text',inputmode:'decimal',maxlength:'4',value:notaMostrada,
            'data-registro-matricula':m.id,'data-registro-criterio':col[0],
            'aria-label':nombreEst(m)+' · '+col[1]+' nota de 1 a 5; pesa '+col[2]+' puntos'});
          if(col[3]==='Grupal'&&(!r.equipo_id||Number(r.equipo_total)<2)){
            input.disabled=true;
            input.title=r.equipo_id?'El grupo necesita al menos dos integrantes':'El estudiante aún no tiene grupo';
          }
          async function guardarCambio(){
            if(ocupado)return;
            var numero=Number(String(input.value).replace(',','.'));
            if(input.value===''||!Number.isFinite(numero)||numero<1||numero>5){
              estadoRegistro.textContent='Ingrese una nota entre 1 y 5.';input.value=notaMostrada;return;
            }
            ocupado=true;input.disabled=true;estadoRegistro.textContent='Guardando '+col[1]+'…';
            try{
              var cuantos=await consultar(db.rpc('portal2027_registro_guardar',{
                p_clase:clase,p_matricula:m.id,p_criterio:col[0],p_puntos:notaAPuntos(numero,col[2])
              }));
              await cargarRegistro();estadoRegistro.textContent=col[1]+' guardado para '+cuantos+(cuantos===1?' estudiante.':' estudiantes.');
            }catch(e){siguienteNota=null;input.disabled=false;input.value=notaMostrada;estadoRegistro.textContent='No se guardó. '+C.textoError(e);}
            finally{ocupado=false;}
          }
          input.addEventListener('change',guardarCambio);
          input.addEventListener('keydown',function(ev){
            if(!['Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(ev.key))return;
            ev.preventDefault();
            siguienteNota=null;
            var fila=S.mats.findIndex(x=>x.id===m.id),indice=columnas.findIndex(x=>x[0]===col[0]);
            var deltaFila=ev.key==='ArrowUp'?-1:ev.key==='ArrowDown'||ev.key==='Enter'?1:0;
            var deltaColumna=ev.key==='ArrowLeft'?-1:ev.key==='ArrowRight'?1:0;
            var destino=null,ii=fila+deltaFila,jj=indice+deltaColumna;
            while(ii>=0&&ii<S.mats.length&&jj>=0&&jj<columnas.length){
              var candidato=cuerpo.querySelector('input[data-registro-matricula="'+S.mats[ii].id+'"][data-registro-criterio="'+columnas[jj][0]+'"]');
              if(candidato&&!candidato.disabled&&!columnaOcultas.has(columnas[jj][0])){destino={m:S.mats[ii].id,c:columnas[jj][0]};break;}
              ii+=deltaFila;jj+=deltaColumna;
            }
            if(destino)siguienteNota=destino;
            if(input.value.trim()===notaMostrada)enfocarSiguienteNota();
            else input.blur();
          });
          return el('td',{'data-columna-registro':col[0],clase:'registro-celda-nota'},[input]);
        });
        return el('tr',null,[el('th',{scope:'row'},[el('strong',{texto:nombreEst(m)}),el('small',{texto:r.equipo||'Sin equipo'})])]
          .concat(celdas,[el('td',{'data-columna-registro':'total',clase:'registro-total',texto:total===null?'—':total.toFixed(2)}),
            el('td',{'data-columna-registro':'apreciacion',clase:'registro-apreciacion',texto:total===null?'Pendiente':Math.max(1,total/20).toFixed(2)})]));
      });
      tabla=el('table',{clase:'registro-tabla'},[el('thead',null,[encabezado]),el('tbody',null,filas)]);
      cuerpo.replaceChildren(...[el('div',{clase:'registro-intro'},[
        el('div',null,[el('span',{clase:'registro-etiqueta',texto:'SEMANA '+numeroSemana}),
          el('h3',{texto:'Apreciación semanal'}),
          el('p',{texto:'Cuatro evidencias forman una sola nota. Califique de 1.0 a 5.0; las notas grupales se aplican a todo el equipo.'})]),
        el('div',{clase:'registro-pesos'},[
          el('span',{texto:'Láminas 45 %'}),el('span',{texto:'Reto 15 %'}),
          el('span',{texto:'Cuaderno 20 %'}),el('span',{texto:'Laboratorio 20 %'})])
      ]),el('p',{clase:'registro-ayuda-teclado',texto:'↕ ↔ Flechas: cambiar de casilla · Enter: siguiente estudiante · Diagnóstico y comprobación final: sin nota'}),
        clase==='a615eb78-d377-4f30-9253-c0cde775e3de'&&
          (datos.filas||[]).some(f=>columnas.some(c=>Number(f[c[0]])>=1&&Number(f[c[0]])<=5))?
          el('div',{clase:'registro-correccion'},[
            el('strong',{texto:'Corregir notas anteriores'}),
            el('p',{texto:'Algunas cifras se ingresaron como notas de 1 a 5 y el sistema las leyó como puntos. Corrija esos registros una sola vez para actualizar los totales y la nota final.'}),
            boton('Convertir las notas anteriores',async function(){
              if(ocupado||!window.confirm('¿Convertir las notas anteriores de esta clase de escala 1–5 a sus puntos correspondientes? La corrección se registrará una sola vez.'))return;
              ocupado=true;estadoRegistro.textContent='Corrigiendo las notas anteriores…';
              try{var total=await consultar(db.rpc('portal2027_registro_convertir_antiguas',{p_clase:clase}));
                await cargarRegistro();estadoRegistro.textContent=total?total+' calificaciones corregidas. Nota final actualizada.':'La corrección ya se había aplicado.';}
              catch(e){estadoRegistro.textContent='No se pudo corregir. Instale la migración 0172. '+C.textoError(e);}
              finally{ocupado=false;}
            })
          ]):null,
        controlColumnas,el('div',{clase:'registro-tabla-scroll'},[tabla])].filter(Boolean));
      aplicarColumnas();
      var participacion=el('details',{clase:'registro-equipos'},[el('summary',{texto:'Valoraciones y comentarios del coordinador · informativos'})]);
      cuerpo.append(participacion);
      participacion.addEventListener('toggle',async function(){
        if(!participacion.open)return;
        participacion.querySelectorAll('ul,p').forEach(function(n){n.remove();});
        try{
          var valoraciones=await consultar(db.rpc('portal2027_clase_participacion_docente',{p_clase:clase}));
          participacion.append(valoraciones.length?el('ul',null,valoraciones.map(function(x){
            return el('li',{texto:'Grupo '+x.grupo+' · '+x.estudiante+' · '+(x.nota==null?'Sin nota':Number(x.nota).toFixed(1)+'/5.0')+(x.comentario?' · '+x.comentario:'')});
          })):el('p',{texto:'El coordinador aún no ha enviado valoraciones.'}));
        }catch(e){participacion.append(el('p',{texto:'No se pudieron cargar las valoraciones. '+C.textoError(e)}));}
      });
    }
    await cargarRegistro();
  }
  function seccionArmarGrupo() {
    var clase=S.claseId, numero=Number((S.plan.find(c=>c.id===clase)||{}).numero);
    var caja=el('section',{clase:'informe-grupos-clase'},[boton('📄 Cómo se trabaja y qué se evalúa en grupo ›',()=>abrirVentana('grupoguia'),'boton-relleno')]);
    if(!(numero>=2&&numero<=11)){caja.append(el('p',{texto:'Esta clase no usa grupos.'}));return caja;}
    var estadoGrupo=el('p',{role:'status','aria-live':'polite',texto:'Cargando grupos…'}),lista=el('div');
    caja.append(lista,estadoGrupo);
    async function cargar(){
      try{
        var datos=await consultar(db.rpc('portal2027_registro_clase',{p_clase:clase}));
        var nombres=await db.rpc('portal2027_clase_nombres',{p_clase:clase});
        var apodo=new Map((nombres.data||[]).map(x=>[x.matricula_id,x.nombre_clase]));
        /* Líder y valoraciones: si el informe falla, se dice «No disponible», no «Pendiente». */
        var informe=await db.rpc('portal2027_informe_grupos_clase',{p_asignacion:S.asig.id,p_trimestre:S.trimestreId});
        var delInforme=((informe.data||[]).find(c=>c.clase_id===clase)||{}).grupos||[];
        var porId=new Map((datos.filas||[]).map(f=>[f.matricula_id,f]));
        var sinGrupo=S.mats.filter(m=>!porId.get(m.id)?.equipo_id);
        lista.replaceChildren(
          ...(datos.equipos||[]).map(function(g){
            var ints=S.mats.filter(m=>porId.get(m.id)?.equipo_id===g.id);
            var info=delInforme.find(x=>x.numero===g.numero);
            var pendiente=function(valor,error){return error?'No disponible':(valor||'Pendiente');};
            var filas=ints.map(function(m){
              var i=((info||{}).integrantes||[]).find(x=>x.estudiante_id===m.estudiante?.id);
              var lider=!!i?.es_coordinador;
              return el('tr',null,[
                el('td',{texto:nombreEst(m)+(lider?' 👑 líder':'')}),
                el('td',{texto:pendiente(apodo.get(m.id),nombres.error)}),
                el('td',{texto:lider?'—':pendiente(i?.nota==null?'':Number(i.nota).toFixed(1)+' / 5.0',!i)}),
                el('td',{texto:lider?'—':pendiente(i?.comentario,!i)})]);
            });
            return el('article',{clase:'informe-grupo-tarjeta'},[
              el('h3',{texto:'Grupo '+g.numero+' · '+(/^\s*(grupo\s*\d*)?\s*$/i.test(g.nombre||'')?'Título pendiente: el líder aún no lo ha puesto':g.nombre)+' · '+ints.length+' integrantes'+(ints.length<4?' (incompleto)':'')}),
              el('div',{clase:'informe-grupos-tabla'},[el('table',null,[
                el('thead',null,[el('tr',null,['Estudiante','Nombre de clase','Participación','Comentario del líder'].map(h=>el('th',{scope:'col',texto:h})))]),
                el('tbody',null,filas)])])]);
          }),
          el('p',{texto:sinGrupo.length?'Sin grupo todavía ('+sinGrupo.length+'): '+sinGrupo.map(nombreEst).join('; '):'Todos los estudiantes ya tienen grupo.'}));
        estadoGrupo.textContent='';
      }catch(e){estadoGrupo.textContent='No se pudieron cargar los grupos. '+C.textoError(e);}
    }
    cargar();return caja;
  }
  function seccionInformeGrupos() {
    var seccion=el('section',{clase:'informe-grupos-clase'},[
      el('h2',{texto:'👥 Grupos de trabajo y participación'}),
      el('p',{texto:'Cada grupo corresponde a una clase de dos semanas. Las valoraciones del coordinador son informativas; la nota oficial se registra por separado.'})]);
    var acciones=el('div',{clase:'informe-grupos-acciones'});
    seccion.append(seccionArmarGrupo(),acciones);
    var informe=[];
    function textoNota(n){return n==null?'Sin valoración':Number(n).toFixed(1)+' / 5.0';}
    function exportarPdf(){
      if(!window.jspdf||!window.jspdf.jsPDF){aviso('No se cargó el generador de PDF. Recargue la página.','error');return;}
      try{
        var pdf=new window.jspdf.jsPDF({unit:'pt',format:'letter'}),ancho=pdf.internal.pageSize.getWidth(),alto=pdf.internal.pageSize.getHeight();
        var margen=42,y=47,pagina=1;
        function nuevaPagina(){pdf.addPage();pagina++;y=47;}
        function renglon(txt,tamano,negrita,sangria){
          pdf.setFont('helvetica',negrita?'bold':'normal');pdf.setFontSize(tamano);
          var partes=pdf.splitTextToSize(String(txt),ancho-2*margen-(sangria||0));
          partes.forEach(function(linea){if(y>alto-55)nuevaPagina();pdf.text(linea,margen+(sangria||0),y);y+=tamano*1.4;});
        }
        renglon('C.E.B.G. El Jiral | Ciencias Naturales | Portal 2027',11,true);
        renglon('Grupos de trabajo y participación - '+S.asig.salon.nombre,16,true);
        renglon('Trimestre '+((S.trimestres.find(function(t){return t.id===S.trimestreId;})||{}).numero||'')+' | Generado: '+new Date().toLocaleDateString('es-PA'),9,false);
        y+=12;
        informe.forEach(function(c){
          if(y>alto-120)nuevaPagina();
          renglon('Clase '+(c.numero/2)+' | Semanas '+c.numero+' y '+(c.numero+1)+' | '+(c.tema||''),12,true);
          renglon('Periodo: '+(c.inicio||'')+' a '+(c.fin||''),9,false);
          if(!(c.grupos||[]).length)renglon('Sin grupos formados.',9,false,12);
          (c.grupos||[]).forEach(function(g){
            if(y>alto-105)nuevaPagina();y+=6;
            renglon('Grupo '+g.numero+' - '+(/^\s*(grupo\s*\d*)?\s*$/i.test(g.nombre||'')?'Título pendiente':g.nombre),11,true,10);
            (g.integrantes||[]).forEach(function(i){
              renglon(i.nombre+(i.es_coordinador?' (coordinador)':'')+' | '+textoNota(i.nota),9,false,18);
              if(i.comentario)renglon('Comentario: '+i.comentario,9,false,28);
            });
          });y+=12;
        });
        for(var n=1;n<=pdf.getNumberOfPages();n++){pdf.setPage(n);pdf.setFontSize(8);pdf.setFont('helvetica','normal');pdf.text('Valoraciones informativas del coordinador | Página '+n+' de '+pdf.getNumberOfPages(),margen,alto-25);}
        pdf.save('grupos-participacion-'+(S.asig.salon.nombre||'salon').replace(/[^a-z0-9]+/gi,'-')+'-trimestre.pdf');
      }catch(e){aviso('No se pudo generar el PDF. '+C.textoError(e),'error');}
    }
    async function cargar(){
      try{
        informe=await consultar(db.rpc('portal2027_informe_grupos_clase',{p_asignacion:S.asig.id,p_trimestre:S.trimestreId}));
        acciones.replaceChildren(boton('⬇ Descargar todos los grupos en PDF',exportarPdf,'boton-relleno'));
      }catch(e){acciones.replaceChildren(el('p',{clase:'mensaje error',texto:'No se pudo preparar el PDF de los grupos. '+C.textoError(e)}));}
    }
    cargar();return seccion;
  }
  /* Se suelta la lámina y se publica sola. La tarea del cuaderno se maneja dentro de la lámina. */
  function archivoArrastrado(e) { return Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes('Files'); }
  /* Si el archivo cae fuera de una casilla, el navegador no debe abrirlo. */
  ['dragover','drop'].forEach(function (tipo) {
    window.addEventListener(tipo, function (e) { if (archivoArrastrado(e) && zona.querySelector('.laminas-grupo:not([hidden])')) e.preventDefault(); });
  });
  async function subirALamina(x, parte, archivos, numero) {
    if (!archivos.length || S.subiendoLamina) return;
    const clase=S.claseId, asig=S.asig.id, trimestre=S.trimestreId;
    const n=numero||1, deLamina=/^L[1-5]$/.test(x.clave), nombre=deLamina?x.nombre.replace('🖼️ ',''):NOMBRE_CASILLA[x.clave]+' '+n;
    const esLamina=parte==='lamina';
    const permitido=!esLamina ? /\.(pdf|docx)$/i : deLamina ? /\.(jpe?g|pdf)$/i : /\.(pdf|jpe?g|png|txt|docx|pptx|xlsx|mp3|mp4|mov|webm|html)$/i;
    if (archivos.some(f=>!permitido.test(f.name))) return aviso(!esLamina?'En el botón PDF solo va un PDF o Word (.docx).':deLamina?'La lámina debe ser un archivo JPG o PDF.':'Ese tipo de archivo no está permitido.','error');
    const revisar=f=>/\.html$/i.test(f.name)?{tipo:'text/plain',error:F.errorTamano(f,'materiales')}:C.validar(f);
    const malo=archivos.map(revisar).find(v=>v.error);
    if (malo) return aviso(malo.error,'error');
    /* Un solo archivo de lámina y uno de tarea: para cambiarlo, primero se quita con ✕. */
    const yaHay=S.materiales.some(m=>!m.eliminado_en&&(m.clase_id||null)===clase&&P.puestos.tiene(m,x.clave)&&P.puestos.parte(m)===parte&&P.puestos.numero(m)===n);
    if (yaHay) return aviso(nombre+' ya tiene archivo. Quítelo con ✕ antes de subir otro.','error');
    if (archivos.length>1) return aviso('Suelte un solo archivo.','error');
    S.subiendoLamina=true;
    let correctos=0;
    const errores=[];
    aviso('Subiendo a '+nombre+'…','info');
    for (let i=0;i<archivos.length;i++) {
      const arch=archivos[i], ruta=asig+'/'+Date.now()+'-'+i+'-'+C.nombreSeguro(arch.name);
      let subido=false;
      try {
        const contenido=/\.html$/i.test(arch.name)?new Blob([arch],{type:'text/plain'}):arch;
        const u=await db.storage.from(C.BUCKET_MATERIALES).upload(ruta,contenido,{contentType:revisar(arch).tipo,cacheControl:'0',upsert:false});
        if (u.error) throw u.error;
        subido=true;
        const g=await db.rpc('portal2027_crear_material_clase',{
          p_asignacion:asig,p_trimestre:trimestre,p_titulo:(esLamina?arch.name.replace(/\.[^.]+$/,''):'PDF de '+nombre).slice(0,120),
          p_descripcion:SECCIONES_EXTRA[x.seccion].etiqueta+P.puestos.marca(x.clave)+P.puestos.marcaNumero(n)+P.puestos.marcaParte(parte),
          p_ruta:ruta,p_nombre:arch.name,p_publicado:true,p_clase:clase,p_enlace:null
        });
        if (g.error) throw g.error;
        correctos++;
      } catch (e) {
        if (subido) await db.storage.from(C.BUCKET_MATERIALES).remove([ruta]).catch(function(){});
        errores.push(arch.name+': '+C.textoError(e));
      }
    }
    try { await cargar(); dibujar(); } catch (e) { errores.push('No se pudo actualizar la lista: '+C.textoError(e)); }
    S.subiendoLamina=false;
    aviso(correctos+' archivo(s) agregado(s) a '+nombre+'.'+(errores.length?' Fallaron: '+errores.join(' | '):''),errores.length?'error':'ok');
  }
  function recibirArchivos(nodo, alSoltar) {
    nodo.ondragenter=nodo.ondragover=function(e){ if(!archivoArrastrado(e))return; e.preventDefault(); nodo.classList.add('activa'); };
    nodo.ondragleave=function(e){ if(!nodo.contains(e.relatedTarget))nodo.classList.remove('activa'); };
    nodo.ondrop=function(e){ if(!archivoArrastrado(e))return; e.preventDefault(); nodo.classList.remove('activa'); alSoltar(Array.from(e.dataTransfer.files)); };
    return nodo;
  }
  var NOMBRE_CASILLA = { fin:'Evaluación final', diag:'Diagnóstico', lab:'Laboratorio', reto:'Reto', charla:'Charla' };
  function abrirArchivoMaterial(m) {
    return (async function(){
      try{if(m.archivo_ruta)await C.descargar(C.BUCKET_MATERIALES,m.archivo_ruta,m.archivo_nombre);else if(C.urlSegura(m.enlace))window.open(m.enlace,'_blank','noopener,noreferrer');}
      catch(e){aviso('No se pudo abrir el archivo. '+C.textoError(e),'error');}
    })();
  }
  /* Casilla vacía: se suelta el archivo o se hace clic para elegirlo. */
  function casillaVacia(rotulo, acepta, alElegir) {
    const entrada=el('input',{type:'file',hidden:true,accept:acepta,'aria-label':'Archivo de '+rotulo});
    entrada.onchange=()=>{const archivos=Array.from(entrada.files||[]);entrada.value='';alElegir(archivos);};
    return [recibirArchivos(boton('⬇ '+rotulo+': suelte aquí',()=>entrada.click(),'lamina-soltar'),alElegir),entrada];
  }
  /* Casilla llena: el botón del archivo y su ✕. */
  function casillaLlena(principal, archivo, quitar, alSoltar) {
    principal.title=archivo;
    return [el('div',{clase:'lamina-pdf'},[
      recibirArchivos(principal,alSoltar),
      el('button',{type:'button',clase:'boton-quitar lamina-quitar',texto:'✕',title:'Quitar '+archivo,'aria-label':'Quitar '+archivo,onclick:quitar})
    ])];
  }
  /* Dos botones por número: el archivo principal (Lámina, Laboratorio, Reto o Charla) y su PDF. */
  function columnaCasillas(x, numero, rotulo, icono, materiales) {
    const casilla=(parte,texto,marca)=>{
      const lista=materiales.filter(m=>P.puestos.tiene(m,x.clave)&&P.puestos.numero(m)===numero&&P.puestos.parte(m)===parte);
      const subir=archivos=>subirALamina(x,parte,archivos,numero);
      if (!lista.length) return casillaVacia(texto, parte==='tarea'?'.pdf,.docx':/^L[1-5]$/.test(x.clave)?'.jpg,.jpeg,.pdf':C.ACEPTAR+',.html', subir);
      const m=lista[0], archivo=m.archivo_nombre||m.titulo;
      return casillaLlena(boton(marca+' '+texto+(lista.length>1?' ('+lista.length+')':''),()=>abrirArchivoMaterial(m)), archivo,
        ()=>{if(window.confirm('¿Quitar «'+archivo+'»? Podrá recuperarlo desde la papelera.'))cambiarPapelera(m,true);}, subir);
    };
    return el('div',{clase:'lamina-col'},[
      ...casilla('lamina',rotulo,icono),
      ...casilla('tarea','PDF '+(/^L[1-5]$/.test(x.clave)?x.clave.slice(1):numero),'📝'),
      ...(/^L[1-5]$/.test(x.clave)?casillaVideo(x,materiales):[])
    ]);
  }
  /* Enlace de YouTube de cada lámina: se guarda como un material sin archivo, marcado [T:video]. */
  async function guardarVideoLamina(x) {
    const clase=S.claseId, asig=S.asig.id, trimestre=S.trimestreId, nombre='Lámina '+x.clave.slice(1);
    const url=(window.prompt('Pegue el enlace de YouTube para '+nombre+':')||'').trim();
    if (!url) return;
    if (!/^https:\/\/((www\.|m\.)?youtube\.com\/(watch\?|shorts\/|live\/|embed\/)|youtu\.be\/)\S+$/i.test(url)) return aviso('Ese no es un enlace de YouTube. Cópielo completo, con https://','error');
    try {
      const g=await db.rpc('portal2027_crear_material_clase',{
        p_asignacion:asig,p_trimestre:trimestre,p_titulo:'Video de '+nombre,
        p_descripcion:SECCIONES_EXTRA[x.seccion].etiqueta+P.puestos.marca(x.clave)+' [T:video]',
        p_ruta:null,p_nombre:null,p_publicado:true,p_clase:clase,p_enlace:url
      });
      if (g.error) throw g.error;
      await cargar(); dibujar(); aviso('Enlace agregado a '+nombre+'.','ok');
    } catch (e) { aviso('No se pudo guardar el enlace. '+C.textoError(e),'error'); }
  }
  function casillaVideo(x, materiales) {
    const rotulo='YouTube '+x.clave.slice(1);
    const m=materiales.find(m=>P.puestos.tiene(m,x.clave)&&P.puestos.parte(m)==='video');
    if (!m) return [boton('🔗 '+rotulo+': pegar enlace',()=>guardarVideoLamina(x),'lamina-soltar')];
    return [el('div',{clase:'lamina-pdf'},[
      boton('▶ '+rotulo,()=>abrirArchivoMaterial(m)),
      el('button',{type:'button',clase:'boton-quitar lamina-quitar',texto:'✕',title:'Quitar el video','aria-label':'Quitar '+rotulo,
        onclick:()=>{if(window.confirm('¿Quitar el enlace de '+rotulo+'?'))cambiarPapelera(m,true);}})
    ])];
  }
  /* Botón que despliega sus casillas sin cambiar de pantalla. */
  function grupoCasillas(id, titulo, total, columnas, extra) {
    S.gruposAbiertos=S.gruposAbiertos||{};
    const panel=el('div',{clase:'laminas-grupo',id:'grupo-'+id},[...columnas,extra||null]);
    panel.hidden=!S.gruposAbiertos[id];
    const b=boton('',()=>{S.gruposAbiertos[id]=!S.gruposAbiertos[id];panel.hidden=!S.gruposAbiertos[id];pintar();},'accion27');
    const pintar=()=>{b.textContent=titulo+' ('+total+') '+(S.gruposAbiertos[id]?'▾':'›');b.setAttribute('aria-expanded',String(!!S.gruposAbiertos[id]));};
    b.setAttribute('aria-controls','grupo-'+id);pintar();
    return [b,panel];
  }
  /* Inicio de clase: un botón que recibe archivos arrastrados o elegidos. */
  async function subirInicio(archivos) {
    if (!archivos.length || S.subiendoInicio) return;
    const clase=S.claseId, asig=S.asig.id, trimestre=S.trimestreId;
    S.subiendoInicio=true;
    let correctos=0;
    const errores=[];
    aviso('Subiendo a Inicio de clase…','info');
    for (let i=0;i<archivos.length;i++) {
      const arch=archivos[i], ruta=asig+'/'+Date.now()+'-'+i+'-'+C.nombreSeguro(arch.name);
      const esHtml=/\.html$/i.test(arch.name);
      const v=esHtml?{tipo:'text/plain',error:F.errorTamano(arch,'materiales')}:C.validar(arch);
      if (v.error) { errores.push(arch.name+': '+v.error); continue; }
      let subido=false;
      try {
        const u=await db.storage.from(C.BUCKET_MATERIALES).upload(ruta,esHtml?new Blob([arch],{type:'text/plain'}):arch,{contentType:v.tipo,cacheControl:'0',upsert:false});
        if (u.error) throw u.error;
        subido=true;
        const g=await db.rpc('portal2027_crear_material_clase',{
          p_asignacion:asig,p_trimestre:trimestre,p_titulo:arch.name.replace(/\.[^.]+$/,'').slice(0,120),
          p_descripcion:'[INICIO]',p_ruta:ruta,p_nombre:arch.name,p_publicado:true,p_clase:clase,p_enlace:null
        });
        if (g.error) throw g.error;
        correctos++;
      } catch (e) {
        if (subido) await db.storage.from(C.BUCKET_MATERIALES).remove([ruta]).catch(function(){});
        errores.push(arch.name+': '+C.textoError(e));
      }
    }
    S.gruposAbiertos=S.gruposAbiertos||{}; S.gruposAbiertos.inicio=true;
    try { await cargar(); dibujar(); } catch (e) { errores.push('No se pudo actualizar la lista: '+C.textoError(e)); }
    S.subiendoInicio=false;
    aviso(correctos+' archivo(s) en Inicio de clase.'+(errores.length?' Fallaron: '+errores.join(' | '):''),errores.length?'error':'ok');
  }
  function botonInicio(materiales) {
    const lista=materiales.filter(m=>seccionDeMaterial(m)==='inicio');
    S.gruposAbiertos=S.gruposAbiertos||{};
    const entrada=el('input',{type:'file',hidden:true,multiple:true,accept:C.ACEPTAR+',.html','aria-label':'Archivos de inicio de clase'});
    entrada.onchange=()=>{const a=Array.from(entrada.files||[]);entrada.value='';subirInicio(a);};
    const filas=lista.map(m=>el('div',{clase:'lamina-col'},casillaLlena(
      boton('📄 '+(m.titulo||m.archivo_nombre),()=>abrirArchivoMaterial(m)), m.archivo_nombre||m.titulo,
      ()=>{if(window.confirm('¿Quitar «'+(m.archivo_nombre||m.titulo)+'»?'))cambiarPapelera(m,true);}, subirInicio)));
    const panel=el('div',{clase:'laminas-grupo',id:'grupo-inicio'},[...filas,
      recibirArchivos(boton('⬇ Agregar otro archivo',()=>entrada.click(),'lamina-soltar'),subirInicio)]);
    panel.hidden=!(lista.length&&S.gruposAbiertos.inicio);
    const b=boton('🚀 Inicio de clase '+(lista.length?'('+lista.length+') '+(panel.hidden?'›':'▾'):'· arrastre aquí'),()=>{
      if(!lista.length)return entrada.click();
      S.gruposAbiertos.inicio=!S.gruposAbiertos.inicio;dibujar();
    },'accion27');
    return [recibirArchivos(b,subirInicio),panel,entrada];
  }
  function tableroClase(){
    const tareas=tareasUnidad(S.claseId), materiales=S.materiales.filter(m=>!m.eliminado_en&&(m.clase_id||null)===S.claseId);
    const juegos=materiales.filter(m=>!seccionDeMaterial(m)&&/\.html$/i.test(m.archivo_nombre||''));
    const archivos=materiales.filter(m=>!seccionDeMaterial(m)&&!/\.html$/i.test(m.archivo_nombre||''));
    const diagnostico=materiales.filter(m=>seccionDeMaterial(m)==='diagnostico');
    const pendientes=S.entregas.filter(e=>e.estado==='entregada'&&tareas.some(t=>t.id===e.tarea_id)).length;
    const semana1=Number((S.plan.find(x=>x.id===S.claseId)||{}).numero)===1;
    const grado=(String(S.asig.salon.nombre).match(/[789]/)||[''])[0];
    const abrir=(ventana,puesto,numero)=>{S.puesto=puesto;S.numero=numero||null;abrirVentana(ventana);};
    const contar=clave=>materiales.filter(m=>P.puestos.tiene(m,clave)&&P.puestos.parte(m)==='lamina').length;
        const cinco=P.puestos.lista.filter(x=>/^L[1-5]$/.test(x.clave));
    const columnasLaminas=cinco.map(x=>columnaCasillas(x,1,'Lámina '+x.clave.slice(1),'🖼️',materiales));
    const numerado=(clave,icono,titulo)=>{
      const x=P.puestos.una(clave);
      const columnas=[1,2,3].map(n=>columnaCasillas(x,n,NOMBRE_CASILLA[clave]+' '+n,icono,materiales));
      return grupoCasillas(clave,icono+' '+titulo,contar(clave),columnas);
    };
    return el('section',{clase:'unidades27 tablero-clase-acciones'},[
      ...grupoCasillas('diag','🧪 Prueba de diagnóstico',contar('diag'),[
        columnaCasillas({clave:'diag',seccion:'diagnostico'},1,'Diagnóstico','🧪',materiales)
      ]),
      ...botonInicio(materiales),
      ...grupoCasillas('laminas','🖼️ Láminas',cinco.reduce((n,x)=>n+contar(x.clave),0),columnasLaminas),
      ...numerado('lab','🔬','Laboratorio'),
      ...numerado('reto','🏆','Retos'),
      ...numerado('charla','🎤','Charlas'),
      ...grupoCasillas('fin','🏅 Evaluación final',contar('fin'),[columnaCasillas(P.puestos.una('fin'),1,'Evaluación final','🏅',materiales)]),
      !semana1&&Number((S.plan.find(x=>x.id===S.claseId)||{}).numero)<=11?boton('📋 Planilla · Nota de apreciación ›',()=>abrirRegistroClase(),'accion27'):null,
      semana1?el('a',{clase:'accion27',href:'introduccion-2027.html'+(esInfoAsig()?'?m=info':''),texto:'📘 Introducción y reglas ›'}):null,
      semana1?el('a',{clase:'accion27',href:'diagnostico-2027.html'+(grado?'?g='+grado:''),texto:'🧪 Ejercicio de diagnóstico ›'}):null,
      el('a',{clase:'accion27',href:P.raiz+'pages/portal2027-asistencia.html?asignacion='+S.asig.id+'&trimestre='+S.trimestreId+'&clase='+S.claseId,texto:'✅ Asistencia y conducta ›'}),
      boton(archivos.length?'📁 Materiales ('+archivos.length+') ›':'📁 Materiales · Agregar el primero ›',()=>abrirVentana('material'),'accion27'),
      boton('🎬 '+nombreProyecto()+' ›',()=>abrirVentana('proyecto'),'accion27'),
      !semana1?boton('👥 Grupo de clase ›',()=>abrirVentana('grupos'),'accion27'):null,
    ]);
  }

  /* ---------- proyecto final científico ---------- */
  function tareaProyecto(etapa) {
    var ant = P.proyectoFinal.PREFIJO_ANTERIOR, num = etapa.titulo.slice(P.proyectoFinal.PREFIJO.length).split('.')[0];
    return S.tareas.filter(function (t) {
      if (t.eliminada_en || (t.clase_id || null) !== S.claseId) { return false; }
      var ti = String(t.titulo || '');
      return ti === etapa.titulo || (ti.indexOf(ant) === 0 && ti.slice(ant.length).split('.')[0] === num);
    })[0] || null;
  }
  function fechaSugeridaProyecto(c, e) {
    if (e && e.hasta) { return e.hasta; }
    if (!c || !c.inicio || !c.fin) { return ''; }
    var a = new Date(c.inicio + 'T12:00:00'), b = new Date(c.fin + 'T12:00:00');
    var dias = Math.max(0, Math.round((b - a) / 86400000));
    var d = new Date(a.getTime() + Math.round(dias * e.frac) * 86400000);
    if (d.getDay() === 6) { d = new Date(d.getTime() - 86400000); }
    if (d.getDay() === 0) { d = new Date(d.getTime() - 2 * 86400000); }
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function fechaProyecto(c, e, t) {
    if (t) { return t.fecha_limite ? C.aInputFecha(t.fecha_limite).slice(0, 10) : ''; }
    S.pfFechas = S.pfFechas || {};
    var k = S.claseId + '|' + e.clave;
    return Object.prototype.hasOwnProperty.call(S.pfFechas, k) ? S.pfFechas[k] : fechaSugeridaProyecto(c, e);
  }
  function isoFinDelDia(valor) { return valor ? C.deInputFecha(valor + 'T23:59') : null; }
  function cronogramaProyecto(c, pares) {
    var cuerpo = pares.map(function (x) {
      var entrada = el('input', { type: 'date', value: fechaProyecto(c, x.e, x.t), 'aria-label': 'Fecha límite: ' + x.e.titulo.replace(P.proyectoFinal.PREFIJO, '') });
      entrada.addEventListener('change', async function () {
        if (!x.t) { S.pfFechas = S.pfFechas || {}; S.pfFechas[S.claseId + '|' + x.e.clave] = entrada.value; return; }
        var iso = isoFinDelDia(entrada.value);
        entrada.disabled = true;
        var ok = await accion('Guardando fecha…', 'Fecha de «' + x.e.titulo.replace(P.proyectoFinal.PREFIJO, '') + '» actualizada. El estudiante la verá.', async function () {
          await consultar(db.rpc('portal2027_actualizar_tarea', { p_id: x.t.id, p_version: x.t.version, p_titulo: null, p_instrucciones: null, p_fecha_limite: iso, p_limpiar_plazo: !iso, p_evaluacion: null, p_limpiar_evaluacion: false, p_publicada: null, p_a_papelera: null }));
        });
        if (!ok) { entrada.value = fechaProyecto(c, x.e, x.t); entrada.disabled = false; }
      });
      return el('tr', null, [
        el('td', { texto: x.e.titulo.replace(P.proyectoFinal.PREFIJO, '') }),
        el('td', { texto: x.e.sube }),
        el('td', null, [entrada]),
        el('td', { texto: x.t ? (x.t.publicada ? 'Disponible' : 'Oculta') : 'Preparando…' })
      ]);
    });
    return el('div', { clase: 'pf-tabla' }, [el('table', null, [
      el('thead', null, [el('tr', null, ['Etapa', 'Qué suben', 'Fecha límite (hasta)', 'Estado'].map(function (h) { return el('th', { texto: h }); }))]),
      el('tbody', null, cuerpo)
    ])]);
  }
  /* ---------- Notas del examen trimestral: Examen escrito (50 %) + Proyecto final (50 %) ----------
     Cada nota vive en su propia columna de la categoría «Examen» de la libreta; el motor de la libreta
     promedia las columnas de la categoría, así que con las dos notas el examen queda 50 % + 50 % y la
     libreta y esta tabla siempre muestran el mismo número. */
  var EX_TEMAS = { escrito: 'Examen escrito', proyecto: 'Proyecto final · Ciencia en Escena' };
  function exTema(tipo) { return tipo === 'proyecto' && esInfoAsig() ? 'Proyecto final' : EX_TEMAS[tipo]; }
  var exCola = Promise.resolve(), exCrear = {};
  function sinTildesEx(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function evExamen(tipo) {
    var re = tipo === 'escrito' ? /escrit/ : /proyecto/;
    return S.evals.filter(function (e) { return e.categoria === 'examen' && re.test(sinTildesEx(e.tema)); })[0] || null;
  }
  function asegurarColumnaExamen(tipo) {
    var ev = evExamen(tipo);
    if (ev) { return Promise.resolve(ev); }
    if (!exCrear[tipo]) {
      exCrear[tipo] = consultar(db.rpc('portal2027_crear_evaluacion', { p_asignacion: S.asig.id, p_trimestre: S.trimestreId, p_categoria: 'examen', p_tema: exTema(tipo), p_tipo: '' }))
        .then(function (id) {
          var nuevo = { id: id, categoria: 'examen', tema: exTema(tipo), bloqueada: false };
          S.evals.push(nuevo); return nuevo;
        }).finally(function () { delete exCrear[tipo]; });
    }
    return exCrear[tipo];
  }
  function valorExamen(ev, m) {
    var n = ev && S.exNotas[ev.id + '|' + m.id];
    return n && n.valor !== null && n.valor !== undefined ? Number(n.valor) : null;
  }
  // Nota del examen = promedio de las columnas de Examen con nota (igual que la libreta).
  function notaExamenDe(m) {
    var vals = S.evals.filter(function (e) { return e.categoria === 'examen'; }).map(function (e) { return valorExamen(e, m); });
    return P.evaluacion.promedio(vals);
  }
  function guardarExamen(tipo, m, inp, refrescarFila) {
    exCola = exCola.then(async function () {
      var r = P.notas.leer(inp.value), ev0 = evExamen(tipo);
      function restaurar() { var v = valorExamen(ev0, m); inp.value = v === null ? '' : P.notas.formato(v); inp.classList.remove('tc-invalido'); }
      if (!r.ok) { aviso(P.notas.MENSAJE, 'error'); restaurar(); return; }
      if (ev0 && valorExamen(ev0, m) === r.valor) { restaurar(); return; }
      if (!ev0 && r.valor === null) { return; }
      try {
        var ev = await asegurarColumnaExamen(tipo);
        if (ev.bloqueada) { throw new Error('La columna «' + ev.tema + '» está bloqueada en la libreta.'); }
        var k = ev.id + '|' + m.id, prev = S.exNotas[k];
        var res = await consultar(db.rpc('portal2027_guardar_nota', { p_evaluacion: ev.id, p_matricula: m.id, p_valor: r.valor, p_version: prev ? prev.version : 0, p_motivo: 'Nota del examen trimestral' }));
        S.exNotas[k] = { evaluacion_id: ev.id, matricula_id: m.id, valor: r.valor, version: res && res.version !== undefined ? res.version : (prev ? prev.version + 1 : 1) };
        inp.value = r.valor === null ? '' : P.notas.formato(r.valor);
        inp.classList.remove('tc-invalido');
        refrescarFila();
      } catch (e) {
        aviso('No se guardó la nota del examen. ' + C.textoError(e), 'error');
        ev0 = evExamen(tipo); restaurar();
      }
    });
    return exCola;
  }
  function notasExamen() {
    var info = esInfoAsig();
    var pesoE = info ? 0 : P.proyectoFinal.PESO_EXAMEN.escrito, pesoP = info ? 100 : P.proyectoFinal.PESO_EXAMEN.proyecto;
    var celdasFinal = {}, filaProm = el('td', { clase: 'pf-ex-final', texto: '—' });
    var otras = S.evals.filter(function (e) { return e.categoria === 'examen' && (info ? e !== evExamen('proyecto') : (e !== evExamen('escrito') && e !== evExamen('proyecto'))); });
    function pintarFinal(m) {
      var celda = celdasFinal[m.id]; if (!celda) { return; }
      var v = notaExamenDe(m), completo = (info || valorExamen(evExamen('escrito'), m) !== null) && valorExamen(evExamen('proyecto'), m) !== null;
      celda.textContent = v === null ? '—' : P.evaluacion.formatear(v);
      celda.className = 'pf-ex-final ' + (v === null ? '' : (P.evaluacion.redondear1(v) < 3 ? 'pf-ex-baja' : 'pf-ex-ok')) + (v !== null && !completo ? ' pf-ex-parcial' : '');
      celda.title = v === null ? 'Sin notas' : (completo ? 'Examen completo' : 'Parcial: falta una de las dos notas');
      var prom = P.evaluacion.promedio(S.mats.map(notaExamenDe));
      filaProm.textContent = prom === null ? '—' : P.evaluacion.formatear(prom);
    }
    function celdaEntrada(tipo, m) {
      var ev = evExamen(tipo), v = valorExamen(ev, m);
      var inp = el('input', { type: 'text', inputmode: 'decimal', maxlength: '4', clase: 'tc-nota-in pf-ex-in', value: v === null ? '' : P.notas.formato(v), disabled: !!(ev && ev.bloqueada),
        'aria-label': (tipo === 'escrito' ? 'Examen escrito' : 'Proyecto final') + ' de ' + nombreEst(m) });
      inp.addEventListener('input', function () { inp.classList.toggle('tc-invalido', !P.notas.leer(inp.value).ok); });
      inp.addEventListener('change', function () { guardarExamen(tipo, m, inp, function () { pintarFinal(m); }); });
      inp.addEventListener('keydown', function (k) {
        if (k.key !== 'Enter') { return; }
        k.preventDefault();
        var td = inp.closest('td'), fila = td.parentNode.parentNode.rows[td.parentNode.sectionRowIndex + 1], sig = fila && fila.cells[td.cellIndex] && fila.cells[td.cellIndex].querySelector('input');
        if (sig) { sig.focus(); sig.select(); } else { inp.blur(); }
      });
      return el('td', { clase: 'pf-ex-celda' }, [inp]);
    }
    var filas = S.mats.map(function (m) {
      var fin = el('td', { clase: 'pf-ex-final', texto: '—' }); celdasFinal[m.id] = fin;
      var tr = el('tr', null, info ? [el('td', { texto: nombreEst(m) }), celdaEntrada('proyecto', m), fin] : [el('td', { texto: nombreEst(m) }), celdaEntrada('proyecto', m), celdaEntrada('escrito', m), fin]);
      return tr;
    });
    var tabla = el('div', { clase: 'pf-tabla' }, [el('table', { clase: 'pf-ex-tabla' }, [
      el('thead', null, [el('tr', null, [el('th', { texto: 'Estudiante' }), el('th', { texto: 'Proyecto final (' + pesoP + ' %)' })].concat(info ? [] : [el('th', { texto: 'Examen escrito (' + pesoE + ' %)' })]).concat([el('th', { texto: 'Nota del examen' })]))]),
      el('tbody', null, filas.concat([el('tr', { clase: 'pf-totales' }, info ? [el('td', { texto: 'Promedio del grupo' }), el('td', { texto: '' }), filaProm] : [el('td', { texto: 'Promedio del grupo' }), el('td', { texto: '' }), el('td', { texto: '' }), filaProm])]))
    ])]);
    S.mats.forEach(pintarFinal);
    return el('div', { clase: 'pf-examen' }, [
      info ? el('p', { clase: 'bloque-ayuda', texto: 'En Informática el examen trimestral es solo el proyecto final (100 %). Escriba la nota de 0.0 a 5.0 con un solo decimal (4.5); vacío no cuenta como cero. Enter baja a la siguiente casilla. Se guarda sola en la libreta, en la columna de Examen.' }) : el('p', { clase: 'bloque-ayuda', texto: 'La nota del examen trimestral junta dos notas de 0.0 a 5.0: el proyecto final (' + pesoP + ' %) y el examen escrito (' + pesoE + ' %). Escriba cada nota con un solo decimal (4.5); vacío no cuenta como cero. Enter baja a la siguiente casilla. Se guardan solas en la libreta, en la columna de Examen.' }),
      otras.length ? el('p', { clase: 'pf-aviso', texto: '⚠ La libreta tiene ' + otras.length + ' columna(s) más de Examen («' + otras.map(function (e) { return e.tema || 'sin título'; }).join('», «') + '»). También cuentan en la nota del examen. Si no las necesita, envíelas a la papelera en la libreta.' }) : null,
      tabla
    ]);
  }
  function controlProyecto(pares) {
    var existentes = pares.filter(function (x) { return x.t; });
    if (!existentes.length) { return el('p', { clase: 'vacio-texto', texto: 'El seguimiento se está preparando. Las entregas aparecerán aquí automáticamente.' }); }
    var filas = S.mats.map(function (m) {
      var hechas = 0;
      var celdas = pares.map(function (x) {
        if (!x.t) { return el('td', { texto: '·' }); }
        var en = entregaDe(x.t.id, m.id);
        if (!en) { return el('td', { clase: 'pf-falta-celda', texto: '—' }); }
        hechas++;
        var n = archivosEntrega(en).filter(function (a) { return a && a.ruta; }).length;
        var celda = el('td', { clase: en.estado === 'revisada' ? 'pf-revisada' : 'pf-entregada', texto: (en.estado === 'revisada' ? '✓' : '📥') + (n ? ' ' + n : '') + (en.tardia ? ' ⏰' : '') });
        if (en.entregada_en) { celda.title = 'Entregado el ' + new Date(en.entregada_en).toLocaleDateString('es-PA', { day: 'numeric', month: 'short', year: 'numeric' }); }
        return celda;
      });
      return el('tr', null, [el('td', { texto: nombreEst(m) })].concat(celdas, [el('td', { texto: hechas + '/' + existentes.length })]));
    });
    var totales = el('tr', { clase: 'pf-totales' }, [el('td', { texto: 'Entregas' })].concat(pares.map(function (x) {
      if (!x.t) { return el('td', { texto: '·' }); }
      return el('td', { texto: S.entregas.filter(function (e) { return e.tarea_id === x.t.id; }).length + '/' + S.mats.length });
    }), [el('td', { texto: '' })]));
    var verEntregas = el('div', { clase: 'pf-acciones' }, existentes.map(function (x) {
      return boton('📥 ' + x.e.corto, function () { abrirVentana('tareas'); S.abierta = x.t.id; S.revisando = null; dibujar(); window.scrollTo(0, 0); });
    }));
    return el('div', null, [
      el('p', { clase: 'bloque-ayuda', texto: '— sin entregar · 📥 entregada (con el número de archivos) · ✓ revisada · ⏰ tardía. Toque un botón de abajo para ver las fotos de esa etapa y revisarlas.' }),
      el('div', { clase: 'pf-tabla' }, [el('table', null, [
        el('thead', null, [el('tr', null, [el('th', { texto: 'Estudiante' })].concat(pares.map(function (x) { return el('th', { texto: x.e.corto }); }), [el('th', { texto: 'Avance' })]))]),
        el('tbody', null, filas.concat([totales]))
      ])]),
      el('p', { clase: 'pf-texto', texto: 'Ver entregas y fotos de:' }),
      verEntregas
    ]);
  }
  // El seguimiento se habilita al abrir la clase, sin pedir al profesor crear tareas.
  // Se reutiliza el sistema de entregas existente para mantener permisos y archivos.
  var cePreparando = {};
  function habilitarSeguimientoAutomatico(clase, pendientes) {
    if (!clase || !pendientes.length || cePreparando[clase.id]) return;
    cePreparando[clase.id] = true;
    (async function () {
      try {
        for (var i = 0; i < pendientes.length; i++) {
          var etapa = pendientes[i].e;
          await consultar(db.rpc('portal2027_nueva_actividad_visible', {
            p_clase: clase.id, p_titulo: etapa.titulo, p_instrucciones: etapa.texto,
            p_fecha_limite: isoFinDelDia(etapa.hasta || fechaSugeridaProyecto(clase, etapa)),
            p_escrito: false, p_publicada: true
          }));
        }
        await cargar();
        dibujar();
      } catch (e) {
        console.error('No se pudo habilitar el seguimiento automático', e);
        aviso('No se pudo habilitar el seguimiento de Ciencia en Escena: ' + C.textoError(e), 'error');
      } finally { delete cePreparando[clase.id]; }
    })();
  }
  /* Informática: el examen trimestral es solo el proyecto final (100 %). No usa las tareas automáticas de Ciencia en Escena:
     el profesor crea aquí las tareas de seguimiento y de entrega; su título empieza con «Proyecto final · » y así el estudiante
     las ve en el apartado «Proyecto final» de la clase. */
  function seccionProyectoInformatica() {
    var c = S.plan.find(function (x) { return x.id === S.claseId; });
    var tareas = tareasUnidad(S.claseId).filter(function (t) { return /^Proyecto final · /.test(String(t.titulo || '')); });
    var titulo = el('input', { type: 'text', maxlength: '80', value: 'Seguimiento', 'aria-label': 'Título de la tarea del proyecto' });
    var instr = el('textarea', { rows: '4', 'aria-label': 'Instrucciones', placeholder: 'Instrucciones para el estudiante (qué debe subir: archivo, fotos, capturas, enlace…).' });
    var plazo = el('input', { type: 'datetime-local', 'aria-label': 'Fecha límite' });
    var publicar = el('input', { type: 'checkbox', checked: true });
    var crear = boton('➕ Crear tarea del proyecto final', async function () {
      var t = String(titulo.value || '').trim();
      if (!t || !S.claseId) { aviso('Escriba el título de la tarea.', 'error'); return; }
      crear.disabled = true;
      await accion('Creando la tarea del proyecto…', 'Tarea «Proyecto final · ' + t + '» creada.', async function () {
        await consultar(db.rpc('portal2027_nueva_actividad_visible', {
          p_clase: S.claseId, p_titulo: 'Proyecto final · ' + t, p_instrucciones: String(instr.value || ''),
          p_fecha_limite: plazo.value ? C.deInputFecha(plazo.value) : null, p_escrito: false, p_publicada: publicar.checked
        }));
      });
      crear.disabled = false;
    }, 'boton-relleno');
    return el('section', { clase: 'bloque proyecto-final' }, [
      el('small', { texto: c ? C.nombreUnidad(c.numero) + ' · ' + C.periodo(c) : 'Sin clase asignada' }),
      el('h2', { texto: '🎬 Proyecto final' }),
      el('p', { texto: 'En Informática el examen trimestral es solo el proyecto final: vale el 100 % de la nota del examen y no hay prueba escrita. Cree aquí las tareas de seguimiento de cada clase y la entrega final (clase del examen trimestral). Los estudiantes las ven en el apartado «Proyecto final» de la clase.' }),
      el('h3', { texto: 'Tareas del proyecto en esta clase (' + tareas.length + ')' }),
      tareas.length ? el('ul', null, tareas.map(function (t) { return el('li', { texto: String(t.titulo) + (t.fecha_limite ? ' · límite: ' + String(t.fecha_limite).slice(0, 10) : '') }); }))
        : el('p', { clase: 'vacio-texto', texto: 'Todavía no hay tareas del proyecto en esta clase.' }),
      el('h3', { texto: 'Nueva tarea del proyecto' }),
      campo('Título (se guarda como «Proyecto final · título»)', titulo),
      campo('Instrucciones', instr),
      campo('Fecha límite (opcional)', plazo),
      el('label', null, [publicar, ' Visible para los estudiantes']),
      el('div', { clase: 'pf-acciones' }, [crear]),
      el('h3', { texto: '🎓 Notas del examen trimestral' }),
      notasExamen()
    ]);
  }
  function seccionProyectoFinal() {
    if (esInfoAsig()) { return seccionProyectoInformatica(); }
    var gradoPF = String((S.asig.salon && S.asig.salon.grado) != null && (S.asig.salon && S.asig.salon.grado) !== '' ? S.asig.salon.grado : ((String(S.asig.salon.nombre).match(/[789]/) || [''])[0]));
    var PF = (P.proyectoFinalDe && P.proyectoFinalDe(gradoPF)) || P.proyectoFinal;
    var N = PF.ETAPAS.filter(function (e) { return e.clase === Number((S.plan.find(function (x) { return x.id === S.claseId; }) || {}).numero); }).length;
    var c = S.plan.find(function (x) { return x.id === S.claseId; });
    var pares = PF.ETAPAS.filter(function (e) { return e.clase === Number(c && c.numero); }).map(function (e) { return { e: e, t: tareaProyecto(e) }; });
    var faltan = pares.filter(function (x) { return !x.t; });
    // La creación técnica ocurre sola: el docente únicamente revisa el avance.
    if (faltan.length) habilitarSeguimientoAutomatico(c, faltan);
    var publicar = el('input', { type: 'checkbox', checked: true });
    var crear = boton(faltan.length ? '➕ Crear ' + (faltan.length === N ? 'las ' + N + ' tareas del proyecto' : faltan.length + ' tarea(s) que faltan') + ' en esta clase' : '✓ Las ' + N + ' tareas ya están creadas', async function () {
      if (!faltan.length || !S.claseId) { return; }
      crear.disabled = true;
      await accion('Creando las tareas del proyecto…', faltan.length + ' tarea(s) del proyecto creada(s) con las fechas del cronograma.', async function () {
        for (var i = 0; i < faltan.length; i++) {
          await consultar(db.rpc('portal2027_nueva_actividad_visible', {
            p_clase: S.claseId, p_titulo: faltan[i].e.titulo, p_instrucciones: faltan[i].e.texto,
            p_fecha_limite: isoFinDelDia(fechaProyecto(c, faltan[i].e, null)), p_escrito: false, p_publicada: publicar.checked
          }));
        }
      });
      crear.disabled = false;
    }, 'boton-relleno');
    if (!faltan.length) { crear.disabled = true; }
    var desactualizadas = pares.filter(function (x) { return x.t && ((x.t.instrucciones || '') !== x.e.texto || x.t.titulo !== x.e.titulo); });
    var actualizar = desactualizadas.length ? boton('🔄 Actualizar a Ciencia en Escena ' + desactualizadas.length + ' tarea(s) ya creada(s)', async function () {
      if (!window.confirm('Se cambiará el título y el texto de ' + desactualizadas.length + ' tarea(s) del proyecto por los de Ciencia en Escena (las entregas y notas se conservan). ¿Continuar?')) { return; }
      actualizar.disabled = true;
      await accion('Actualizando las tareas…', 'Tareas del proyecto actualizadas.', async function () {
        for (var i = 0; i < desactualizadas.length; i++) {
          var x = desactualizadas[i];
          await consultar(db.rpc('portal2027_actualizar_tarea', { p_id: x.t.id, p_version: x.t.version, p_titulo: x.e.titulo, p_instrucciones: x.e.texto, p_fecha_limite: null, p_limpiar_plazo: false, p_evaluacion: null, p_limpiar_evaluacion: false, p_publicada: null, p_a_papelera: null }));
        }
      });
      actualizar.disabled = false;
    }) : null;
    var viejas = S.tareas.filter(function (t) {
      return !t.eliminada_en && (t.clase_id || null) === S.claseId && (String(t.titulo || '').indexOf(PF.PREFIJO) === 0 || String(t.titulo || '').indexOf(PF.PREFIJO_ANTERIOR) === 0) && !PF.ETAPAS.some(function (e) { return e.titulo === t.titulo; });
    });
    var quitarViejas = viejas.length ? boton('🗑 Quitar ' + viejas.length + ' tarea(s) de la versión anterior', async function () {
      if (!window.confirm('Se enviarán a la papelera ' + viejas.length + ' tarea(s) de Ciencia en Escena de la versión anterior. Solo se pueden quitar las que no tienen notas. ¿Continuar?')) { return; }
      quitarViejas.disabled = true;
      await accion('Enviando a la papelera…', 'Tareas anteriores enviadas a la papelera. Ahora puede crear las nuevas.', async function () {
        for (var i = 0; i < viejas.length; i++) {
          if (await consultar(db.rpc('portal2027_tarea_tiene_notas', { p_tarea: viejas[i].id }))) { throw new Error('«' + viejas[i].titulo + '» ya tiene notas y no se puede quitar.'); }
          await consultar(db.rpc('portal2027_actualizar_tarea', { p_id: viejas[i].id, p_version: viejas[i].version, p_titulo: null, p_instrucciones: null, p_fecha_limite: null, p_limpiar_plazo: false, p_evaluacion: null, p_limpiar_evaluacion: false, p_publicada: null, p_a_papelera: true }));
        }
      });
      quitarViejas.disabled = false;
    }, 'boton-peligro') : null;
    var sinFecha = pares.filter(function (x) { return x.t && x.e.hasta && C.aInputFecha(x.t.fecha_limite || '').slice(0, 10) !== x.e.hasta; });
    var ponerFechas = sinFecha.length ? boton('📅 Poner las fechas del cronograma en ' + sinFecha.length + ' tarea(s)', async function () {
      if (!window.confirm('Se pondrá como fecha límite el «hasta» de cada etapa (la última termina el ' + PF.LIMITE + ', 2 semanas antes del fin del trimestre). ¿Continuar?')) { return; }
      ponerFechas.disabled = true;
      await accion('Poniendo fechas…', 'Fechas del cronograma guardadas. El estudiante ya las ve.', async function () {
        for (var i = 0; i < sinFecha.length; i++) {
          var x = sinFecha[i];
          await consultar(db.rpc('portal2027_actualizar_tarea', { p_id: x.t.id, p_version: x.t.version, p_titulo: null, p_instrucciones: null, p_fecha_limite: isoFinDelDia(x.e.hasta), p_limpiar_plazo: false, p_evaluacion: null, p_limpiar_evaluacion: false, p_publicada: null, p_a_papelera: null }));
        }
      });
      ponerFechas.disabled = false;
    }) : null;
    var copiar = boton('📋 Copiar plantilla completa', async function () {
      var ok = await copiarTexto(PF.textoCompleto());
      aviso(ok === false ? 'No se pudo copiar.' : 'Plantilla copiada.', ok === false ? 'error' : 'ok');
    });
    var cajaEquipos = el('details', { clase: 'pf-etapa' }, [el('summary', { texto: '👥 Equipos del salón (cargando…)' })]);
    var seleccionarCoordinador=el('select',{'aria-label':'Coordinador de Ciencias en Escena'},
      [el('option',{value:'',texto:'Seleccione estudiante'})].concat(S.mats.map(function(m){return el('option',{value:(m.estudiante_id||m.estudiante&&m.estudiante.id||''),texto:nombreEst(m)});}))); 
    var designacionEscena=el('div',{clase:'pf-seguimiento'},[
      el('h3',{texto:'Coordinadores de Ciencias en Escena'}),
      el('p',{texto:'Designe al estudiante que podrá crear y organizar su equipo de proyecto.'}),seleccionarCoordinador,
      boton('Designar coordinador',async function(){
        if(!seleccionarCoordinador.value){aviso('Seleccione un estudiante.','error');return;}
        try{await consultar(db.rpc('portal2027_designar_coordinador',{p_clase:S.claseId,p_estudiante:seleccionarCoordinador.value,p_escena:true}));aviso('Coordinador del proyecto designado.','ok');}
        catch(e){aviso('No se pudo designar. '+C.textoError(e),'error');}
      })]);
    var cajaAvances=el('section',{clase:'pf-seguimiento'},[
      el('h3',{texto:'Presentación y adelanto · evaluación de esta clase'}),
      el('p',{texto:'La nota del proyecto se guarda por separado de la apreciación semanal del Registro único.'})]);
    async function mostrarAvances(){
      var grupos=await consultar(db.rpc('portal2027_ce_seguimiento_salon',{p_clase:S.claseId}));
      cajaAvances.querySelectorAll('.pf-avance-equipo').forEach(function(n){n.remove();});
      (grupos||[]).forEach(function(q){
        var fecha=el('input',{type:'date',value:q.fecha||new Date().toISOString().slice(0,10),'aria-label':'Fecha de '+q.nombre});
        var nota=el('input',{type:'number',min:'1',max:'5',step:'0.1',value:q.nota==null?'':Number(q.nota).toFixed(1),'aria-label':'Nota de '+q.nombre});
        var comentario=el('textarea',{maxlength:'1000',placeholder:'Presentación y adelanto del equipo','aria-label':'Comentario de '+q.nombre});comentario.value=q.comentario||'';
        var tarjeta=el('div',{clase:'pf-avance-equipo'},[
          el('h4',{texto:q.nombre}),
          el('div',{clase:'pf-avance-campos'},[el('label',null,['Fecha ',fecha]),el('label',null,['Nota / 5.0 ',nota]),el('label',null,['Comentario ',comentario])]),
          boton('Guardar evaluación',async function(){
            try{await consultar(db.rpc('portal2027_ce_guardar_seguimiento',{p_clase:S.claseId,p_equipo:q.equipo_id,p_fecha:fecha.value,p_nota:nota.value===''?null:Number(nota.value),p_comentario:comentario.value}));aviso('Evaluación del proyecto guardada.','ok');}
            catch(e){aviso('No se pudo guardar. '+C.textoError(e),'error');}
          },'boton-relleno'),
          el('details',null,[el('summary',{texto:'Participación informativa del coordinador'}),
            el('ul',null,(q.integrantes||[]).map(function(i){return el('li',{texto:i.nombre+' · '+(i.participacion==null?'Sin valoración':Number(i.participacion).toFixed(1)+'/5.0')+(i.comentario?' · '+i.comentario:'')});}))])]);
        cajaAvances.append(tarjeta);
      });
      if(!grupos||!grupos.length)cajaAvances.append(el('p',{clase:'pf-avance-equipo',texto:'Todavía no hay equipos de Ciencias en Escena.'}));
    }
    if(c&&[2,4,6,8,10].includes(Number(c.numero)))mostrarAvances().catch(function(e){cajaAvances.append(el('p',{texto:'No se pudieron cargar las evaluaciones. '+C.textoError(e)}));});
    (async function () {
      try {
        var d = await consultar(db.rpc('portal2027_ce_equipos_salon', { p_salon: S.asig.salon.id }));
        var eq = (d && d.equipos) || [], sin = (d && d.sin_equipo) || [];
        cajaEquipos.querySelector('summary').textContent = '👥 Equipos del salón: ' + eq.length + ' equipo(s) · ' + sin.length + ' estudiante(s) sin equipo';
        cajaEquipos.appendChild(el('p', { clase: 'pf-texto', texto: 'Cada equipo tiene de 4 a 6 integrantes. Solo el líder sube los archivos y pone la nota de trabajo (1 a 5) de cada integrante.' }));
        eq.forEach(function (q,indice) {
          cajaEquipos.appendChild(el('p', { clase: 'pf-texto' }, [el('strong', { texto: 'Grupo '+(indice+1)+' · '+q.nombre }), (q.grito ? ' · «' + q.grito + '»' : '') + ' · ' + q.total + ' integrantes' + (q.total < 4 ? ' ⚠ faltan para llegar a 4' : '')]));
          cajaEquipos.appendChild(el('div', { clase: 'pf-tabla' }, [el('table', null, [
            el('thead', null, [el('tr', null, ['Integrante', 'Rol', 'Nota del líder'].map(function (h) { return el('th', { texto: h }); }))]),
            el('tbody', null, (q.integrantes || []).map(function (i) { return el('tr', null, [el('td', { texto: i.nombre + (i.es_lider ? ' 👑' : '') }), el('td', { texto: i.rol }), el('td', { texto: i.es_lider ? '—' : (i.nota == null ? 'Sin nota' : Number(i.nota).toFixed(1)) })]); }))
          ])]));
        });
        if (sin.length) { cajaEquipos.appendChild(el('p', { clase: 'pf-texto', texto: 'Sin equipo (' + sin.length + '): ' + sin.join(' · ') })); }
      } catch (e) {
        cajaEquipos.hidden = true;   /* la actualización 0170 aún no está instalada en Supabase */
      }
    })();
    return el('section', { clase: 'bloque proyecto-final' }, [
      el('small', { texto: c ? C.nombreUnidad(c.numero) + ' · ' + C.periodo(c) : 'Sin clase asignada' }),
      el('h2', { texto: '🎬 Ciencia en Escena' }),
      designacionEscena, cajaAvances,
      el('p', { texto: 'Clase 1: proyecto completo. Clases 2 a 5: fotografías y resumen del avance. Examen trimestral: seis entregas finales independientes (video, canción, chistes, PowerPoint, informe y fotografías). El proyecto representa el 50 % del examen trimestral; el examen escrito, el otro 50 %.' }),
      el('details', { clase: 'pf-etapa' }, [
        el('summary', { texto: '🎪 Festival Ciencia en Escena: ' + PF.FESTIVAL.dias.map(function (d) { return d.dia + ' ' + (d.salon || 'final'); }).join(' · ') }),
        el('p', { clase: 'pf-texto', texto: PF.FESTIVAL.intro }),
        el('ul', null, PF.FESTIVAL.dias.map(function (d) { return el('li', null, [el('strong', { texto: d.dia + ' ' + d.fecha + ': ' }), d.texto]); })),
        el('p', { clase: 'pf-texto', texto: 'Las 4 actividades de cada equipo: ' + PF.FESTIVAL.actividades.map(function (a) { return a[0]; }).join(' · ') + '.' }),
        el('p', { clase: 'pf-texto', texto: '📊 Tabla de evaluación del festival' }),
        el('div', { clase: 'pf-tabla' }, [el('table', null, [
          el('thead', null, [el('tr', null, ['Criterio', 'Qué se evalúa', 'Puntos'].map(function (h) { return el('th', { texto: h }); }))]),
          el('tbody', null, PF.FESTIVAL.jurado.map(function (j) { return el('tr', null, [el('td', { texto: j[0] }), el('td', { texto: j[1] }), el('td', { texto: '1 a 5' })]); }))
        ])]),
        el('p', { clase: 'pf-texto', texto: PF.FESTIVAL.puntaje })
      ]),
      cajaEquipos,
      el('div', { clase: 'pf-pasos' }, PF.PASOS_METODO.map(function (p, i) { return el('span', { clase: 'pf-paso', texto: (i + 1) + '. ' + p }); })),
      el('details', { clase: 'pf-etapa pf-concepto' }, [
        el('summary', { texto: '🔗 Es un proyecto interdisciplinario: el estudiante lo relaciona con 1 o 2 materias más' }),
        el('p', { clase: 'pf-texto', texto: PF.CONCEPTO.replace(/\*\*/g, '').replace(/^Proyecto interdisciplinario\n/, '') }),
        el('ul', null, PF.CARACTERISTICAS.map(function (x) { return el('li', null, [el('strong', { texto: x[0] + '. ' }), x[1]]); })),
        el('p', { clase: 'pf-texto', texto: 'Materias que puede elegir (máximo 2):' }),
        el('ul', null, PF.MATERIAS.map(function (m) { return el('li', null, [el('strong', { texto: m[0] + ': ' }), m[1] + '.']); }))
      ]),
      el('p', { clase: 'pf-aviso', texto: '📷 Seguimiento automático: los estudiantes suben sus fotos, PDF y resumen en Ciencia en Escena. Aquí puede revisar las entregas y comentar sus avances. No necesita crear tareas. El proyecto representa el 50 % del examen trimestral.' }),
      el('div', { clase: 'pf-acciones' }, [
        quitarViejas,
        actualizar,
        ponerFechas
      ]),
      el('h3', { texto: '🗓 Cronograma de trabajo' }),
      el('p', { clase: 'bloque-ayuda', texto: 'El seguimiento se habilita automáticamente cuando el profesor abre esta sección. Las entregas finales aparecen en el examen trimestral. Los avances no generan una nota adicional; la calificación final del proyecto representa el 50 % del examen y se registra más abajo, en «Notas del examen trimestral», junto con la del examen escrito.' }),
      cronogramaProyecto(c, pares),
      el('h3', { texto: '📋 Control del proyecto por estudiante' }),
      controlProyecto(pares),
      el('h3', { texto: '🎓 Notas del examen trimestral' }),
      notasExamen(),
      el('h3', { texto: 'Seguimiento y archivos de Ciencia en Escena' })
    ].concat(pares.map(function (x) {
      return el('details', { clase: 'pf-etapa' }, [
        el('summary', null, [x.e.titulo.replace(PF.PREFIJO, ''), el('span', { clase: 'pf-estado ' + (x.t ? 'pf-lista' : 'pf-falta'), texto: x.t ? (x.t.publicada ? '✓ disponible' : 'oculta') : 'preparando…' })]),
        el('p', { clase: 'pf-texto', texto: x.e.texto.replace(/\*\*/g, '') })
      ]);
    })));
  }
  function ventanaClase() {
    var cuerpo = S.ventana === 'material' ? seccionMateriales() : S.ventana === 'juegos' ? seccionJuegosHTML() : SECCIONES_EXTRA[S.ventana] ? seccionRecursoExtra(S.ventana) : S.ventana === 'proyecto' ? seccionProyectoFinal() : S.ventana === 'grupos' ? seccionInformeGrupos() : seccionTareas(false);
    return el('div', { clase: 'ventana-clase' }, [
      el('div', { clase: 'ventana-clase-barra' }, [
        boton('← Volver a la clase', cerrarVentana, 'portal-regresar'),
        el('strong', { texto: S.ventana === 'proyecto' ? '🎬 ' + nombreProyecto() : S.ventana === 'grupos' ? '👥 Grupos y participación' : (VENTANAS[S.ventana] || '') })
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
          el('a', { clase: 'boton boton-secundario portal-regresar', href: P.rutaPanel(rolPanel), texto: '← Panel' }),
          el('button', { clase: 'boton boton-secundario', type: 'button', texto: 'Cerrar sesión', onclick: P.cerrarSesion })
        ])
      ]));
      contenido.appendChild(estado);
      zona = el('div', { clase: 'secciones' });
      contenido.appendChild(zona);
      await cargar();
      /* Abre la clase de la semana actual (respeta la fecha simulada). */
      const f=P.fechaAcademica(),hoy=[f.getFullYear(),String(f.getMonth()+1).padStart(2,'0'),String(f.getDate()).padStart(2,'0')].join('-');
      const actual=S.plan.filter(c=>c.inicio&&c.inicio<=hoy).pop()||S.plan[0];
      S.claseId = actual ? actual.id : null;
      S.vistaClase = false;
      // Si llega desde el calendario de Planificación, abrir esa clase directamente.
      var clasePedida = params.get('clase');
      const pedida=S.plan.find(c=>c.ids.includes(clasePedida));if(pedida){S.claseId=pedida.id;S.vistaClase=true;}
      var seccionPedida = params.get('seccion');
      if (S.vistaClase && ['material','juegos','retos','laminas','laboratorios','diagnostico','proyecto','grupos'].includes(seccionPedida)) S.ventana = seccionPedida;
      var formatoPedido = params.get('formato');
      if (S.ventana === 'material' && ['imagen','pdf','archivo','enlace'].includes(formatoPedido)) S.tipoMaterial = formatoPedido;
      dibujar();
    } catch (e) {
      errorPantalla('No se pudo abrir la pantalla. ' + C.textoError(e));
    }
  }

  iniciar();
})();
