/* portal2027-estudiante-academico.js — etapa 6: el estudiante ve su asistencia y sus notas (solo lectura).
   Los datos llegan por funciones de la base que solo devuelven lo del propio estudiante; las notas solo
   propias, incluso antes de la publicación definitiva. Los promedios los calcula el motor único (portal2027.evaluacion). */
(function () {
  'use strict';

  var P = window.portal2027;
  var el = P.el;
  var db = P.db;
  var M = P.evaluacion;

  async function consultar(q) { var r = await q; if (r.error) { throw r.error; } return r.data; }
  function fechaTexto(f) { var p = String(f).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function tabla(cab, filas) {
    return el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos' }, [
      el('thead', null, [el('tr', null, cab.map(function (t) { return el('th', { scope: 'col', texto: t }); }))]),
      el('tbody', null, filas)
    ])]);
  }

  // Categorías del mismo motor de notas utilizado por la libreta.
  var VISIBLES = ['apreciacion', 'ejercicio_escrito', 'examen'];
  var NOTA_MINIMA = 3; // por debajo se resalta en rojo suave para que sea fácil de ver

  function celdaNota(valor) {
    if (valor === undefined || valor === null) { return el('span', { clase: 'nota-valor nota-vacia', texto: 'Pendiente' }); }
    return el('span', { clase: 'nota-valor' + (valor < NOTA_MINIMA ? ' nota-baja' : ''), texto: M.formatear(valor) });
  }

  // Un grupo (Apreciación o Ejercicio escrito): tabla «qué es · tema · nota» y su promedio.
  function grupoNotas(titulo, colQue, filas, promedioTexto) {
    var cab = [el('h4', null, [titulo, promedioTexto ? el('span', { clase: 'promedio-grupo', texto: 'Promedio: ' + promedioTexto }) : null])];
    if (filas.length === 0) {
      cab.push(el('p', { clase: 'vacio-texto', texto: 'Todavía no hay notas de ' + titulo.toLowerCase() + ' en esta materia.' }));
      return el('div', { clase: 'grupo-notas' }, cab);
    }
    cab.push(el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-notas' }, [
      el('thead', null, [el('tr', null, [el('th', { scope: 'col', texto: colQue }), el('th', { scope: 'col', texto: 'Tema' }), el('th', { scope: 'col', clase: 'col-nota', texto: 'Nota' })])]),
      el('tbody', null, filas)
    ])]));
    return el('div', { clase: 'grupo-notas' }, cab);
  }

  // Etapa 3: nivel de rúbrica de una tarea (si tiene rúbrica y ya tiene nota). rubricas = lista de portal2027_mis_rubricas.
  function infoNivel(rubricas, evaluacionId, titulo) {
    var C = P.clases;
    var t = (rubricas || []).filter(function (x) {
      return x.evaluacion_id === evaluacionId && x.titulo === titulo && Array.isArray(x.rubrica) && x.rubrica.length && x.nota !== null && x.nota !== undefined;
    })[0];
    if (!t || !C || !C.nivelRubrica) { return null; }
    var i = C.nivelRubrica(t.rubrica, t.nota);
    return i < 0 ? null : { nombre: t.rubrica[i].nombre, descripcion: t.rubrica[i].descripcion, niveles: t.rubrica, indice: i };
  }
  function lineaNivel(info) {
    if (!info) { return null; }
    var d = el('details', { clase: 'nivel-en-notas' }, [el('summary', { texto: 'Nivel de la rúbrica: ' + info.nombre })]);
    d.appendChild(P.clases.tablaRubricaEstudiante(info.niveles, info.indice));
    return d;
  }

  // Índice de tareas con la misma regla y los mismos datos que usa «Clases y tareas».
  function ordenarTareasDeMaterias(unidades) {
    var resultado = {};
    (unidades && unidades.materias || []).forEach(function (materia) {
      var orden = new Map(), tareas = (materia.tareas || []).filter(function (t) { return !t.eliminada_en; });
      tareas.sort(P.clases.ordenUnidad);
      tareas.forEach(function (t) {
        var titulo = String(t.titulo || '').trim();
        var etapa = /^(.*) · \d+\. .+$/.exec(titulo);
        if (etapa && /^DUELO2027:/.test(t.instrucciones || '')) titulo = etapa[1];
        if (!orden.has(titulo)) orden.set(titulo, orden.size);
      });
      resultado[materia.asignacion_id] = orden;
    });
    return resultado;
  }

  function dibujarNotas(cont, datos, rubricas, ordenTareas) {
    cont.textContent = '';
    if (datos.materias.length === 0) { cont.appendChild(el('p', { clase: 'vacio-texto', texto: 'No hay materias asignadas a su grupo en este trimestre.' })); return; }
    datos.materias.forEach(function (m) {
      var bloque = el('div', { clase: 'materia-notas' }, [el('h3', { texto: m.materia })]);
      var ordenMateria = ordenTareas && ordenTareas[m.asignacion_id];
      if (!m.publicada) {
        bloque.appendChild(el('p', { clase: 'vacio-texto', texto: 'Notas provisionales: se actualizan conforme se registran las calificaciones.' }));
      }
      var evals = m.evaluaciones.filter(function (e) { return VISIBLES.indexOf(e.categoria) !== -1; });
      if (evals.length === 0) {
        bloque.appendChild(el('p', { clase: 'vacio-texto', texto: 'Todavía no hay notas de apreciación ni de ejercicio escrito en esta materia.' }));
        cont.appendChild(bloque);
        return;
      }
      var notas = {};
      evals.forEach(function (e) { if (M.esNota(e.valor)) { notas[e.id] = Number(e.valor); } });
      var r = M.calcular(evals, notas);

      // Apreciación: de qué se trata cada nota (ejercicio virtual, laboratorio…) y su tema.
      var filasApre = [];
      evals.filter(function (e) { return e.categoria === 'apreciacion'; }).sort(function(a,b){return (a.semana || 0)-(b.semana || 0);}).forEach(function (e) {
        var detalle = el('details', {clase:'apre-detalle'}, [el('summary', {texto: 'Ver tareas y calificaciones'})]);
        var registros = Array.isArray(e.desglose) ? e.desglose : [];
        // La ficha automática tiene una sola representación en la apreciación 1.
        if (Number(e.semana) === 1) {
          var esFicha = function(x) { return x.descripcion === 'Completar ficha del estudiante' || (x.tipo === 'Formulario' && x.descripcion === 'Actualización de datos personales y del acudiente'); };
          var fichas = registros.filter(esFicha);
          var notasFicha = fichas.filter(function(x){return x.valor != null;});
          // No esconder discrepancias entre dos notas reales.
          if (fichas.length && new Set(notasFicha.map(function(x){return Number(x.valor);})).size <= 1) {
            var ficha = Object.assign({}, notasFicha[0] || fichas[0], {tipo:'Tarea en salón',descripcion:'Completar ficha del estudiante'});
            registros = registros.filter(function(x){return !esFicha(x);}).concat([ficha]);
          }
        }
        // Circuito: las etapas «Título · N. Etapa» se muestran como una sola fila con la nota final (promedio de sus etapas).
        (function(){
          var grupos={}, orden=[], salida=[];
          registros.forEach(function(x){
            var m=/^(.*) · \d+\. .+$/.exec(x.descripcion||'');
            if(!m){salida.push(x);return;}
            var k=(x.tipo||'')+'|'+m[1];
            if(!grupos[k]){grupos[k]={tipo:x.tipo,descripcion:m[1],suma:0,n:0};orden.push(k);salida.push(grupos[k]);}
            if(x.valor!=null){grupos[k].suma+=Number(x.valor);grupos[k].n++;}
          });
          registros=salida.map(function(x){
            if(x.n===undefined)return x;
            return {tipo:x.tipo,descripcion:x.descripcion+' · Nota final del circuito',valor:x.n?Math.round(x.suma/x.n*10)/10:null};
          });
        })();
        // Ocultar únicamente la fila genérica vacía; nunca ocultar una nota registrada.
        registros = registros.filter(function(x){
          return !(String(x.tipo || '').trim().toLowerCase() === 'tarea' && !String(x.descripcion || '').trim() && x.valor == null);
        });
        var gruposVista = [ {titulo:'Asistencia y participación', items:[]}, {titulo:'Tareas', items:[]} ];
        registros.forEach(function(x){
          if(x.valor == null && x.descripcion && registros.some(function(y){return y.valor != null && (y.descripcion===x.descripcion || (y.etapas||[]).some(function(h){return h.titulo===x.descripcion;}));})) return;
          var tipo=String(x.tipo || '').toLowerCase();
          gruposVista[tipo.indexOf('tarea')===0 ? 1 : 0].items.push(x);
        });
        if (ordenMateria) gruposVista[1].items.sort(function(a,b) {
          var nombreA = String(a.descripcion || '').replace(/ · Nota final del circuito$/, '');
          var nombreB = String(b.descripcion || '').replace(/ · Nota final del circuito$/, '');
          var an = ordenMateria.has(nombreA) ? ordenMateria.get(nombreA) : Infinity;
          var bn = ordenMateria.has(nombreB) ? ordenMateria.get(nombreB) : Infinity;
          return an - bn;
        });
        var total=0, revisadas=0;
        gruposVista.forEach(function(g, gi){
          if(!g.items.length) return;
          total+=g.items.length;
          var lista=el('div',{clase:'apre-grupo'},[el('h5',{texto:g.titulo+' · '+g.items.length})]);
          g.items.forEach(function(x,i){
            if(x.valor!=null) revisadas++;
            var nombre=x.descripcion || x.tipo || 'Actividad';
            var contenido=[el('strong',{texto:(gi ? 'Tarea '+String(i+1).padStart(2,'0')+' · ' : '')+nombre})];
            if(gi===0 && x.descripcion && x.tipo) contenido.push(el('small',{texto:x.tipo}));
            if(x.semana!=null) contenido.push(el('small',{texto:'Semana '+x.semana}));
            if(x.fecha) contenido.push(el('small',{texto:'Realizado: '+new Date(x.fecha).toLocaleString('es-PA',{timeZone:'America/Panama',dateStyle:'short',timeStyle:'short'})}));
            var nivelTarea=lineaNivel(infoNivel(rubricas,e.id,x.descripcion));
            if(nivelTarea) contenido.push(nivelTarea);
            if(x.etapas && x.etapas.length){var etapas=el('details',null,[el('summary',{texto:'Ver etapas del circuito'})]);x.etapas.forEach(function(h){etapas.appendChild(el('div',{texto:h.titulo+' · '+(h.nota==null?'Pendiente':Number(h.nota).toFixed(1))}));});contenido.push(etapas);}
            lista.appendChild(el('div',{clase:'apre-actividad'},[el('div',{clase:'apre-actividad-texto'},contenido),celdaNota(x.valor)]));
          });
          detalle.appendChild(lista);
        });
        detalle.firstChild.textContent='Ver tareas y calificaciones · '+revisadas+'/'+total+' calificadas';
        detalle.open = true;
        if(!total) detalle.appendChild(el('p',{clase:'vacio-texto',texto:'No hay registros individuales disponibles.'}));
        detalle.appendChild(el('div',{clase:'apre-total'},[el('strong',{texto:'Nota de apreciación'}),celdaNota(notas[e.id])]));
        detalle.appendChild(el('small',{clase:'apre-ayuda',texto:e.manual?'Nota registrada manualmente por el profesor.':'Las actividades pendientes no cuentan en el promedio.'}));
        var infoBloque = M.bloqueSemana(e.semana);
        var nombreApre = infoBloque && infoBloque.apreciacion && Number(e.semana) === infoBloque.inicio ? 'Apreciación '+infoBloque.apreciacion+' · '+infoBloque.titulo+' · '+infoBloque.periodo : (e.semana != null ? 'Apreciación · Semana '+e.semana : (e.tipo || M.ETIQUETAS.apreciacion));
        var idDetalle = 'apre-'+String(e.id).replace(/[^a-zA-Z0-9_-]/g,'');
        var filaDetalle = el('tr', { clase:'fila-apre-detalle', id:idDetalle, hidden:true }, [el('td',{colspan:3},[detalle])]);
        var abrirApre = el('button', { type:'button', clase:'apre-abrir', 'aria-expanded':'false', 'aria-controls':idDetalle, texto:nombreApre });
        abrirApre.addEventListener('click', function () {
          filaDetalle.hidden = !filaDetalle.hidden;
          abrirApre.setAttribute('aria-expanded', String(!filaDetalle.hidden));
        });
        filasApre.push(el('tr', { clase:'fila-apre-resumen' }, [
          el('td', null, [abrirApre]),
          el('td', { clase: 'nota-tema', texto: e.tema || '—' }),
          el('td', { clase: 'col-nota' }, [celdaNota(notas[e.id])])
        ]));
        filasApre.push(filaDetalle);
      });
      // Ejercicio escrito: «Ejercicio 1», «Ejercicio 2»… en el orden que puso el profesor, con su tema.
      var n = 0;
      var filasEsc = evals.filter(function (e) { return e.categoria === 'ejercicio_escrito'; }).map(function (e) {
        n++;
        var bloqueEj = M.bloqueSemana(e.semana);
        var numEj = bloqueEj && bloqueEj.ejercicio;
        // Si una sola tarea con rúbrica alimenta este ejercicio y su nota es la del ejercicio, se muestra su nivel.
        var deEste = (rubricas || []).filter(function (x) { return x.evaluacion_id === e.id && Array.isArray(x.rubrica) && x.rubrica.length && x.nota !== null && x.nota !== undefined && Number(x.nota) === notas[e.id]; });
        var nivelEsc = deEste.length === 1 ? lineaNivel(infoNivel(rubricas, e.id, deEste[0].titulo)) : null;
        return el('tr', null, [
          el('td', { clase: 'nota-que', texto: 'Ejercicio ' + (numEj || n) + (numEj ? ' · '+(bloqueEj.inicio === 12 ? 'Clase 5 / Semana 12' : bloqueEj.titulo+' · '+bloqueEj.periodo) : '') }),
          el('td', { clase: 'nota-tema' }, [e.tema || '—', nivelEsc]),
          el('td', { clase: 'col-nota' }, [celdaNota(notas[e.id])])
        ]);
      });
      bloque.appendChild(grupoNotas('Apreciación', 'Qué es', filasApre, r.categorias.apreciacion.texto));
      bloque.appendChild(grupoNotas('Ejercicio escrito', 'Ejercicio', filasEsc, r.categorias.ejercicio_escrito.texto));

      var filasExamen = evals.filter(function(e){return e.categoria === 'examen';}).map(function(e){
        return el('tr',null,[el('td',{texto:'Examen trimestral · Semana 13'}),el('td',{texto:e.tema || '—'}),el('td',{clase:'col-nota'},[celdaNota(notas[e.id])])]);
      });
      if (filasExamen.length) bloque.appendChild(grupoNotas('Examen trimestral','Evaluación',filasExamen,r.categorias.examen.texto));

      // Promedio final: solo aparece cuando ya hay al menos una nota.
      var conNota = r.final !== null;
      bloque.appendChild(el('div', { clase: 'promedio-final' + (conNota ? '' : ' sin-nota') }, [
        el('span', { clase: 'pf-texto' }, [(m.publicada ? 'Promedio final de ' : 'Promedio provisional de ') + m.materia,
          el('span', { clase: 'pf-ayuda', texto: conNota ? 'Promedio de las categorías con notas registradas' : 'Todavía no hay notas para calcularlo' })]),
        el('span', { clase: 'pf-numero', texto: conNota ? r.textoFinal : 'Sin promedio' })
      ]));
      cont.appendChild(bloque);
    });
  }

  function dibujarAsistencia(cont, datos, estados) {
    cont.textContent = '';
    var etiquetas = {};
    estados.forEach(function (e) { etiquetas[e.codigo] = e; });
    if (datos.sesiones === 0) { cont.appendChild(el('p', { clase: 'vacio-texto', texto: 'Todavía no hay sesiones registradas en este trimestre.' })); return; }
    var cuenta = {};
    datos.items.forEach(function (i) { cuenta[i.estado] = (cuenta[i.estado] || 0) + 1; });
    var resumen = Object.keys(cuenta).map(function (c) { return (etiquetas[c] ? etiquetas[c].etiqueta : c) + ': ' + cuenta[c]; });
    resumen.push('Sin marcar: ' + Math.max(datos.sesiones - datos.items.length, 0));
    cont.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Sesiones del trimestre: ' + datos.sesiones + '. ' + resumen.join(' · ') + '.' }));
    if (datos.items.length === 0) { return; }
    cont.appendChild(tabla(['Fecha', 'Materia', 'Bloque', 'Asistencia'], datos.items.slice(0, 100).map(function (i) {
      return el('tr', null, [el('td', { texto: fechaTexto(i.fecha) }), el('td', { texto: i.materia }), el('td', { texto: String(i.bloque) }),
        el('td', { texto: etiquetas[i.estado] ? etiquetas[i.estado].etiqueta : i.estado })]);
    })));
    if (datos.items.length > 100) { cont.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Se muestran las 100 sesiones más recientes.' })); }
  }

  P.renderEstudianteAcademico = async function (zona, info) {
    var sec = el('section', { clase: 'bloque reporte-imprimible notas-estudiante-nuevas' }, [el('h2', { texto: 'Mis notas y asistencia' })]);
    var cabImpresion = el('p', { clase: 'solo-impresion' });
    zona.appendChild(sec);
    if(P.renderConsejeriaEstudianteExtra)P.renderConsejeriaEstudianteExtra(zona);

    var mats = await consultar(db.from('portal2027_matriculas').select('anio_id,anio:portal2027_anios(anio)'));
    mats = mats.filter(function (m) { return m.anio; }).sort(function (a, b) { return b.anio.anio - a.anio.anio; });
    if (mats.length === 0) { sec.appendChild(el('p', { clase: 'vacio-texto', texto: 'Todavía no tiene una matrícula registrada.' })); return; }
    var trims = await consultar(db.from('portal2027_trimestres').select('id,numero').eq('anio_id', mats[0].anio_id).order('numero'));
    if (trims.length === 0) { sec.appendChild(el('p', { clase: 'vacio-texto', texto: 'Este año no tiene trimestres.' })); return; }
    var estados = await consultar(db.from('portal2027_estados_asistencia').select('codigo,etiqueta,abreviatura'));

    var sel = el('select', { 'aria-label': 'Trimestre' }, trims.map(function (t) { return el('option', { value: t.id, texto: 'Trimestre ' + t.numero }); }));
    var msg = el('p', { clase: 'mensaje error', role: 'alert', hidden: true });
    var zNotas = el('div'), zAsis = el('div');
    // Etapa 7B: «Ver mis notas» como reporte imprimible (PDF desde el navegador). Es informativo: sin promedio anual ni honor.
    var btnImp = el('button', { clase: 'boton boton-secundario boton-chico no-imprimir', type: 'button', texto: 'Imprimir o guardar mi reporte (PDF)', onclick: function () {
      var nombre = P.nombreCompleto(info && info.perfil) || 'Estudiante';
      var archivo = 'Notas_' + nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') + '_' + sel.options[sel.selectedIndex].text.replace(/\s+/g, '_') + '_' + new Date().toLocaleDateString('en-CA').replace(/\//g, '-');
      document.title = archivo;
      document.body.classList.add('solo-reporte');
      window.print();
    } });
    var tituloOriginal = document.title;
    window.addEventListener('afterprint', function () { document.body.classList.remove('solo-reporte'); document.title = tituloOriginal; });
    sec.appendChild(cabImpresion);
    sec.appendChild(el('div', { clase: 'formulario-fila' }, [el('label', null, ['Trimestre', sel]), btnImp]));
    sec.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Reporte informativo de notas registradas; las no publicadas son provisionales. Vacío no es cero. No incluye promedio anual ni criterios de honor.' }));
    sec.appendChild(msg);
    sec.appendChild(el('h3', { texto: 'Notas' }));
    sec.appendChild(zNotas);
    sec.appendChild(el('h3', { texto: 'Asistencia' }));
    sec.appendChild(zAsis);

    async function cargar() {
      cabImpresion.textContent = 'C.E.B.G. El Jiral · Reporte de notas de ' + P.nombreCompleto(info && info.perfil) + ' · ' + sel.options[sel.selectedIndex].text + ' · ' + new Date().toLocaleDateString('es-PA');
      msg.hidden = true;
      zNotas.textContent = ''; zAsis.textContent = '';
      zNotas.appendChild(el('p', { clase: 'texto-estado', texto: 'Cargando…' }));
      try {
        var r = await Promise.all([db.rpc('portal2027_mis_notas_completas', { p_trimestre: sel.value }), db.rpc('portal2027_mi_asistencia', { p_trimestre: sel.value })]);
        if (r[0].error) { throw r[0].error; }
        if (r[1].error) { throw r[1].error; }
        // Rúbricas por tarea: si falta la migración 0120 las notas se muestran igual, sin nivel.
        var rubricas = [];
        try {
          var rr = await db.rpc('portal2027_mis_rubricas', { p_trimestre: sel.value });
          if (rr.error) { throw rr.error; }
          rubricas = rr.data || [];
        } catch (e2) { console.warn('Rúbricas del estudiante no disponibles', e2); }
        var ordenTareas = {};
        try {
          var ru = await db.rpc('portal2027_mis_unidades', { p_trimestre: sel.value });
          if (!ru.error) ordenTareas = ordenarTareasDeMaterias(ru.data);
        } catch (errorOrden) { console.warn('Orden de tareas no disponible', errorOrden); }
        dibujarNotas(zNotas, r[0].data, rubricas, ordenTareas);
        dibujarAsistencia(zAsis, r[1].data, estados);
      } catch (e) {
        zNotas.textContent = '';
        msg.textContent = 'No se pudo cargar. ' + P.traducirError(e);
        msg.hidden = false;
      }
    }
    sel.addEventListener('change', cargar);
    await cargar();
  };
})();
