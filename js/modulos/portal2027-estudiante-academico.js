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

  // Sección que se abre y se cierra con un botón (cerrada al inicio). cuerpo = nodo o función que lo llena la primera vez.
  function desplegable(titulo, etiquetaDer, cuerpo, abierta) {
    var id = 'desp-' + Math.random().toString(36).slice(2, 9);
    var panel = el('div', { id: id, clase: 'grupo-cuerpo', hidden: !abierta });
    var boton = el('button', { type: 'button', clase: 'grupo-toggle', 'aria-expanded': String(!!abierta), 'aria-controls': id }, [
      el('span', { clase: 'grupo-flecha', 'aria-hidden': 'true', texto: '▸' }),
      el('span', { clase: 'grupo-titulo', texto: titulo }),
      etiquetaDer ? el('span', { clase: 'promedio-grupo', texto: etiquetaDer }) : null
    ]);
    var lleno = false;
    function llenar() { if (lleno) { return; } lleno = true; if (typeof cuerpo === 'function') { cuerpo(panel); } else if (cuerpo) { panel.appendChild(cuerpo); } }
    if (abierta) { llenar(); }
    boton.addEventListener('click', function () {
      var abrir = panel.hidden;
      panel.hidden = !abrir;
      boton.setAttribute('aria-expanded', String(abrir));
      if (abrir) { llenar(); }
    });
    return { boton: boton, panel: panel, caja: el('div', { clase: 'grupo-notas grupo-desplegable' }, [boton, panel]) };
  }

  // Un grupo (Apreciación, Ejercicio escrito o Examen final): botón con su promedio; al hacer clic se abre la tabla.
  function grupoNotas(titulo, colQue, filas, promedioTexto, esExamen) {
    var der = (esExamen ? 'Nota: ' : 'Promedio: ') + (promedioTexto || 'Pendiente');
    var cuerpo;
    if (filas.length === 0) {
      cuerpo = el('p', { clase: 'vacio-texto', texto: 'Todavía no hay notas de ' + titulo.toLowerCase() + ' en esta materia.' });
    } else {
      cuerpo = el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-notas' }, [
        el('thead', null, [el('tr', null, [el('th', { scope: 'col', texto: colQue }), el('th', { scope: 'col', texto: 'Tema' }), el('th', { scope: 'col', clase: 'col-nota', texto: 'Nota' })])]),
        el('tbody', null, filas)
      ])]);
    }
    return desplegable(titulo, der, cuerpo, false).caja;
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

  function sinNumero(titulo) { return String(titulo || '').replace(/^tarea\s*\d+\s*[-·:.]\s*/i, ''); }
  function claveTarea(titulo) { return sinNumero(titulo).replace(/\s*·\s*Nota final del circuito$/i, '').trim().toLocaleLowerCase('es'); }

  // Número de cada tarea con la misma regla que «Mis clases» y el panel del profesor:
  // se numeran dentro de su clase (lectura primero, orden arrastrado y creación) y un circuito cuenta como una sola.
  function numerarTareas(unidades) {
    var C = P.clases, mapa = {};
    if (!C || !C.ordenUnidad) { return mapa; }
    ((unidades && unidades.materias) || []).forEach(function (m) {
      var grupos = {};
      (m.tareas || []).forEach(function (t) {
        var semana = Number(t.clase_numero || ((m.plan || []).find(function (c) { return c.id === t.clase_id; }) || {}).numero);
        if (!semana) { return; }
        var inicio = C.inicioUnidad ? C.inicioUnidad(semana) : semana;
        (grupos[inicio] || (grupos[inicio] = [])).push(t);
      });
      mapa[m.asignacion_id] = Object.keys(grupos).map(function (inicio) {
        var circuitos = {}, lista = [];
        grupos[inicio].forEach(function (t) {
          var c = /^DUELO2027:/.test(t.instrucciones || '') && /^(.*) · (\d+)\. .+$/.exec(t.titulo || '');
          if (!c) { lista.push({ titulo: t.titulo, tarea: t }); return; }
          var k = JSON.stringify([t.clase_id, t.ambito || 'salon', c[1]]), n = Number(c[2]);
          if (!circuitos[k]) { circuitos[k] = { titulo: c[1], tarea: t, etapa: n }; lista.push(circuitos[k]); }
          else if (n < circuitos[k].etapa) { circuitos[k].tarea = t; circuitos[k].etapa = n; }
        });
        lista.sort(function (a, b) { return C.ordenUnidad(a.tarea, b.tarea); });
        return { numero: Number(inicio), titulos: lista.map(function (x) { return claveTarea(x.titulo); }), bonos: lista.map(function (x) { return !!(C.esBono && C.esBono(x.tarea)); }) };
      });
    });
    return mapa;
  }
  // El plan de clases lleva el tema real; una apreciación de dos semanas usa la primera clase del bloque.
  function temasDeClases(unidades) {
    var mapa = {}, C = P.clases;
    ((unidades && unidades.materias) || []).forEach(function (m) {
      var temas = {};
      (m.plan || []).forEach(function (clase) {
        var semana = Number(clase.numero);
        var inicio = C && C.inicioUnidad ? C.inicioUnidad(semana) : semana;
        if (semana === inicio && String(clase.tema || '').trim()) temas[inicio] = String(clase.tema).trim();
      });
      mapa[m.asignacion_id] = temas;
    });
    return mapa;
  }
  // Si dos clases tienen una tarea con el mismo título, se prefiere la de la semana de la apreciación.
  function numeroDeTarea(unidades, semana, titulo) {
    var C = P.clases, inicio = C && C.inicioUnidad ? C.inicioUnidad(Number(semana)) : Number(semana);
    var orden = (unidades || []).slice().sort(function (a, b) { return Number(b.numero === inicio) - Number(a.numero === inicio); });
    for (var i = 0; i < orden.length; i++) {
      var n = orden[i].titulos.indexOf(claveTarea(titulo));
      if (n !== -1) { return n + 1; }
    }
    return null;
  }
  function bonoSinNota(unidades, semana, titulo, valor) {
    if (valor !== null && valor !== undefined) { return false; }
    var C = P.clases, inicio = C && C.inicioUnidad ? C.inicioUnidad(Number(semana)) : Number(semana);
    var orden = (unidades || []).slice().sort(function (a, b) { return Number(b.numero === inicio) - Number(a.numero === inicio); });
    for (var i = 0; i < orden.length; i++) {
      var n = orden[i].titulos.indexOf(claveTarea(titulo));
      if (n !== -1) { return !!(orden[i].bonos && orden[i].bonos[n]); }
    }
    return false;
  }

  function idDetalleBase(id, clave) { return 'parte-'+String(id).replace(/[^a-zA-Z0-9_-]/g,'')+'-'+clave; }

  function dibujarNotas(cont, datos, rubricas, numeros, partesOficiales, temasClases) {
    cont.textContent = '';
    if (datos.materias.length === 0) { cont.appendChild(el('p', { clase: 'vacio-texto', texto: 'No hay materias asignadas a su grupo en este trimestre.' })); return; }
    datos.materias.forEach(function (m) {
      var bloque = el('div', { clase: 'materia-notas' }, [el('h3', { texto: m.materia })]);
      var evals = m.evaluaciones.filter(function (e) { return VISIBLES.indexOf(e.categoria) !== -1; });
      var notas = {};
      evals.forEach(function (e) { if (M.esNota(e.valor)) { notas[e.id] = Number(e.valor); } });
      var r = M.calcular(evals, notas);

      // Apreciación: de qué se trata cada nota (ejercicio virtual, laboratorio…) y su tema.
      var filasApre = [];
      evals.filter(function (e) { return e.categoria === 'apreciacion'; }).sort(function(a,b){return (a.semana || 0)-(b.semana || 0);}).forEach(function (e) {
        var detalle = el('div', {clase:'apre-detalle'});
        var resumenOficial = (partesOficiales || {})[e.id] || null;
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
            return {tipo:x.tipo,titulo:x.descripcion,descripcion:x.descripcion+' · Nota final del circuito',valor:x.n?Math.round(x.suma/x.n*10)/10:null};
          });
        })();
        // Ocultar únicamente la fila genérica vacía; nunca ocultar una nota registrada.
        registros = registros.filter(function(x){
          return !(String(x.tipo || '').trim().toLowerCase() === 'tarea' && !String(x.descripcion || '').trim() && x.valor == null);
        });
        var nombresParte = {diarias:'Notas diarias', comportamiento:'Comportamiento', asistencia:'Asistencia', extra:'Preguntas y notas agregadas'};
        var gruposVista = ['diarias','comportamiento','asistencia','extra'].map(function(k){return {clave:k,titulo:nombresParte[k],items:[]};});
        registros.forEach(function(x){
          if(x.valor == null && x.descripcion && registros.some(function(y){return y.valor != null && (y.descripcion===x.descripcion || (y.etapas||[]).some(function(h){return h.titulo===x.descripcion;}));})) return;
          var tipo = String(x.tipo || '');
          var clave = tipo === 'Comportamiento' ? 'comportamiento' : tipo === 'Asistencia' ? 'asistencia' :
            ['Pregunta','Pregunta en salón','Participación en clase','Nota agregada','Donación','Tarea extra'].indexOf(tipo) !== -1 ? 'extra' : tipo === 'Conducta' ? null : 'diarias';
          if(!clave) return;
          var esTarea = tipo.toLowerCase().indexOf('tarea') === 0 && clave === 'diarias';
          if(esTarea && bonoSinNota((numeros || {})[m.asignacion_id], x.semana || e.semana, x.titulo || x.descripcion, x.valor)) return;
          var numero = esTarea ? numeroDeTarea((numeros || {})[m.asignacion_id], x.semana || e.semana, x.titulo || x.descripcion) : null;
          gruposVista.filter(function(g){return g.clave===clave;})[0].items.push({x:x, numero:numero});
        });
        // Mismo orden que ve el profesor: Tarea 01, 02, 03… (las que no tienen número van al final).
        gruposVista[0].items.sort(function(a,b){ return (a.numero || Infinity) - (b.numero || Infinity) || 0; });
        var resumenPartes = el('div',{clase:'apre-resumen-partes'});
        var detallesPartes = el('div',{clase:'apre-detalles-partes'});
        var controlesPartes = [];
        gruposVista.forEach(function(g){
          var valores = g.items.map(function(item){return item.x;}).filter(function(x){return x.valor != null && Number.isFinite(Number(x.valor));});
          var promedio = null;
          if(valores.length){
            if(g.clave === 'diarias' && Number(e.semana) !== 1){
              var tipos = {};
              valores.forEach(function(x){var t = x.tipo === 'Tarea' || x.tipo === 'Tarea en salón' ? 'Tarea en salón' : x.tipo || 'Tarea'; (tipos[t] || (tipos[t]=[])).push(Number(x.valor));});
              var medias = Object.keys(tipos).map(function(t){var v=tipos[t];return Math.max(1,v.reduce(function(a,b){return a+b;},0)/v.length);});
              promedio = medias.reduce(function(a,b){return a+b;},0)/medias.length;
            } else promedio = valores.reduce(function(a,x){return a+Number(x.valor);},0)/valores.length;
            promedio = Math.round(promedio*100)/100;
          }
          if(resumenOficial && resumenOficial.partes){
            promedio = resumenOficial.partes[g.clave] == null ? null : Number(resumenOficial.partes[g.clave]);
          }
          var porcentaje = resumenOficial && resumenOficial.porcentajes && resumenOficial.porcentajes[g.clave];
          var aporte = resumenOficial && resumenOficial.aportes && resumenOficial.aportes[g.clave];
          var id = idDetalleBase(e.id,g.clave);
          var boton = el('button',{type:'button',clase:'apre-parte-boton','aria-expanded':'false','aria-controls':id},[
            el('span',{clase:'apre-parte-titulo'},[el('span',{texto:g.titulo}),
              el('small',{clase:'apre-peso',texto:porcentaje == null ? 'Porcentaje pendiente' : Number(porcentaje)+' %'})]),
            el('strong',{texto:promedio===null?'Pendiente':M.formatear(promedio)})
          ]);
          var panel = el('div',{id:id,clase:'apre-parte-panel',hidden:true});
          panel.hidden = true;
          if(porcentaje != null){
            panel.appendChild(el('p',{clase:'apre-ayuda',texto:promedio === null
              ? 'Sin nota registrada en esta categoría; no cuenta como cero.'
              : 'Nota de la categoría: '+M.formatear(promedio)+' · Peso: '+Number(porcentaje)+' % · Aporte a la nota final: '+(aporte == null ? 'Pendiente' : M.formatear(Number(aporte)))}));
          }
          controlesPartes.push({boton:boton,panel:panel});
          boton.addEventListener('click',function(){
            var abrir = panel.hidden;
            controlesPartes.forEach(function(control){
              control.panel.hidden = true;
              control.boton.setAttribute('aria-expanded','false');
            });
            if(abrir){panel.hidden=false;boton.setAttribute('aria-expanded','true');}
          });
          resumenPartes.appendChild(boton);
          if(!g.items.length){panel.appendChild(el('p',{clase:'vacio-texto',texto:'Todavía no hay notas registradas en esta categoría.'}));}
          g.items.forEach(function(item){
            var x=item.x, nombre=x.descripcion || x.tipo || 'Actividad';
            var contenido=[el('strong',{texto:(item.numero ? 'Tarea '+String(item.numero).padStart(2,'0')+' · '+sinNumero(nombre) : nombre)})];
            if(x.descripcion && x.tipo) contenido.push(el('small',{texto:x.tipo}));
            if(x.semana!=null) contenido.push(el('small',{texto:'Semana '+x.semana}));
            if(x.fecha) contenido.push(el('small',{texto:'Realizado: '+new Date(x.fecha).toLocaleString('es-PA',{timeZone:'America/Panama',dateStyle:'short',timeStyle:'short'})}));
            var nivelTarea=lineaNivel(infoNivel(rubricas,e.id,x.descripcion));
            if(nivelTarea) contenido.push(nivelTarea);
            if(x.etapas && x.etapas.length){var etapas=el('details',null,[el('summary',{texto:'Ver etapas del circuito'})]);x.etapas.forEach(function(h){etapas.appendChild(el('div',{texto:h.titulo+' · '+(h.nota==null?'Pendiente':Number(h.nota).toFixed(1))}));});contenido.push(etapas);}
            panel.appendChild(el('div',{clase:'apre-actividad'},[el('div',{clase:'apre-actividad-texto'},contenido),celdaNota(x.valor)]));
          });
          if(g.clave === 'asistencia' || g.clave === 'comportamiento'){
            var zonaDias = el('div',{clase:'apre-dias'});
            panel.appendChild(zonaDias);
            boton.addEventListener('click',async function(){
              if(panel.hidden || zonaDias.dataset.cargado === 'si' || zonaDias.dataset.cargando === 'si') return;
              zonaDias.dataset.cargando = 'si';
              zonaDias.textContent = 'Cargando detalle por fecha…';
              try {
                var respuesta = await db.rpc('portal2027_mi_detalle_diario',{p_evaluacion:e.id});
                if(respuesta.error) throw respuesta.error;
                var dias = (respuesta.data && respuesta.data[g.clave]) || [];
                zonaDias.textContent = '';
                zonaDias.appendChild(el('h6',{texto:'Detalle por fecha'}));
                if(!dias.length) zonaDias.appendChild(el('p',{clase:'vacio-texto',texto:'Todavía no hay registros diarios para esta apreciación.'}));
                dias.forEach(function(dia){
                  var estado = g.clave === 'comportamiento'
                    ? (dia.estado === 'bien' ? 'Bien' : 'Mal')
                    : ({P:'Presente',presente:'Presente',T:'Tardanza',tardanza:'Tardanza',A:'Ausente',ausente:'Ausente',AJ:'Ausencia justificada',ausente_justificado:'Ausencia justificada'}[dia.estado] || dia.estado);
                  var textos = [el('strong',{texto:fechaTexto(dia.fecha)+' · '+estado})];
                  if(dia.bloque != null) textos.push(el('small',{texto:'Bloque '+dia.bloque}));
                  if(g.clave === 'comportamiento' && dia.comentario) textos.push(el('small',{texto:'Comentario: '+dia.comentario}));
                  zonaDias.appendChild(el('div',{clase:'apre-actividad'},[el('div',{clase:'apre-actividad-texto'},textos),celdaNota(dia.nota)]));
                });
                zonaDias.dataset.cargado = 'si';
              } catch (err) {
                zonaDias.textContent = '';
                zonaDias.appendChild(el('p',{clase:'mensaje error',texto:'No se pudo cargar el detalle diario. Ejecute DETALLE_DIARIO_ESTUDIANTE.sql en Supabase y vuelva a intentar.'}));
              } finally { delete zonaDias.dataset.cargando; }
            });
          }
          detallesPartes.appendChild(panel);
        });
        detalle.appendChild(el('p',{clase:'apre-ayuda',texto:'Selecciona una categoría para ver cada nota registrada.'}));
        detalle.appendChild(resumenPartes);
        detalle.appendChild(detallesPartes);
        detalle.appendChild(el('div',{clase:'apre-total'},[el('strong',{texto:'Nota final individual de la apreciación'}),celdaNota(notas[e.id])]));
        detalle.appendChild(el('small',{clase:'apre-ayuda',texto:e.manual?'Nota registrada manualmente por el profesor.':'Las categorías pendientes no cuentan como cero.'}));
        var infoBloque = M.bloqueSemana(e.semana);
        var nombreApre = infoBloque && infoBloque.apreciacion && Number(e.semana) === infoBloque.inicio ? 'Apreciación '+infoBloque.apreciacion+' · '+infoBloque.titulo+' · '+infoBloque.periodo : (e.semana != null ? 'Apreciación · Semana '+e.semana : (e.tipo || M.ETIQUETAS.apreciacion));
        var idDetalle = 'apre-'+String(e.id).replace(/[^a-zA-Z0-9_-]/g,'');
        var filaDetalle = el('tr', { clase:'fila-apre-detalle', id:idDetalle, hidden:true }, [el('td',{colspan:3},[detalle])]);
        var abrirApre = el('button', { type:'button', clase:'apre-abrir', 'aria-expanded':'false', 'aria-controls':idDetalle, texto:nombreApre });
        var filaResumen = el('tr', { clase:'fila-apre-resumen' }, [
          el('td', null, [abrirApre]),
          el('td', { clase: 'nota-tema', texto: ((temasClases || {})[m.asignacion_id] || {})[infoBloque ? infoBloque.inicio : Number(e.semana)] || (Number(e.semana) === 1 ? 'Bienvenidos al año escolar 2027' : Number(e.semana) === 2 || Number(e.semana) === 3 ? 'La investigación científica' : e.tema || '—') }),
          el('td', { clase: 'col-nota' }, [celdaNota(notas[e.id])])
        ]);
        var volver = el('button', { type:'button', clase:'boton boton-secundario', texto:'← Regresar' });
        detalle.insertBefore(volver, detalle.firstChild);
        function mostrarIndice() {
          filasApre.forEach(function (fila) {
            fila.hidden = fila.classList.contains('fila-apre-detalle');
            var boton = fila.querySelector('.apre-abrir');
            if (boton) boton.setAttribute('aria-expanded', 'false');
          });
          abrirApre.focus();
        }
        abrirApre.addEventListener('click', function () {
          filasApre.forEach(function (fila) { fila.hidden = fila !== filaResumen && fila !== filaDetalle; });
          abrirApre.setAttribute('aria-expanded', 'true');
          volver.focus();
        });
        volver.addEventListener('click', mostrarIndice);
        filasApre.push(filaResumen);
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
          el('td', { clase: 'nota-tema' }, [e.tema || '—', e.fecha_limite ? el('small', { texto: ' · Fecha límite: '+new Date(e.fecha_limite+'T12:00:00').toLocaleDateString('es-PA',{day:'numeric',month:'long',year:'numeric'}) }) : null, nivelEsc]),
          el('td', { clase: 'col-nota' }, [celdaNota(notas[e.id])])
        ]);
      });
      bloque.appendChild(grupoNotas('Apreciación', 'Apreciaciones', filasApre, r.categorias.apreciacion.texto));
      bloque.appendChild(grupoNotas('Ejercicio escrito', 'Ejercicio', filasEsc, r.categorias.ejercicio_escrito.texto));

      var filasExamen = evals.filter(function(e){return e.categoria === 'examen';}).map(function(e){
        return el('tr',null,[el('td',{texto:'Examen trimestral · Semana 13'}),el('td',{texto:e.tema || '—'}),el('td',{clase:'col-nota'},[celdaNota(notas[e.id])])]);
      });
      if (!filasExamen.length) filasExamen.push(el('tr',null,[
        el('td',{texto:'Examen trimestral · Semana 13'}),
        el('td',{texto:'Pendiente de programación'}),
        el('td',{clase:'col-nota'},[celdaNota(null)])
      ]));
      bloque.appendChild(grupoNotas('Examen final','Evaluación',filasExamen,r.categorias.examen.texto,true));

      // Promedio final: solo aparece cuando ya hay al menos una nota.
      var conNota = r.final !== null;
      var tresCategorias = M.CATEGORIAS.every(function(c){return r.categorias[c].promedio !== null;});
      bloque.appendChild(el('div', { clase: 'promedio-final' + (conNota ? '' : ' sin-nota') }, [
        el('span', { clase: 'pf-texto' }, [(tresCategorias ? 'Nota final de ' : 'Promedio provisional de ') + m.materia,
          el('span', { clase: 'pf-ayuda', texto: tresCategorias ? 'Promedio de apreciaciones, ejercicios escritos y examen final' : conNota ? 'Faltan categorías por calificar; se promedian solo las que tienen nota' : 'Todavía no hay notas para calcularlo' })]),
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

  var ETIQ_ASIS = { P: 'Presente', presente: 'Presente', A: 'Ausente', ausente: 'Ausente', T: 'Tardanza', tardanza: 'Tardanza', J: 'Ausencia justificada', AJ: 'Ausencia justificada', ausente_justificado: 'Ausencia justificada' };

  // Asistencia y comportamiento del trimestre: dos botones que se abren con clic (se cargan al abrir).
  function dibujarAsisConducta(cont, trimestreId, materias) {
    var abiertos = {};
    cont.querySelectorAll('.grupo-toggle[aria-expanded="true"]').forEach(function (b) { abiertos[b.dataset.clave] = true; });
    cont.textContent = '';

    var dAsis = desplegable('Asistencia', null, function (panel) {
      panel.appendChild(el('p', { clase: 'texto-estado', texto: 'Cargando…' }));
      consultar(db.rpc('portal2027_mi_asistencia', { p_trimestre: trimestreId })).then(function (datos) {
        var estados = Object.keys(ETIQ_ASIS).map(function (c) { return { codigo: c, etiqueta: ETIQ_ASIS[c] }; });
        dibujarAsistencia(panel, datos, estados);
      }).catch(function (e) {
        panel.textContent = '';
        panel.appendChild(el('p', { clase: 'mensaje error', texto: 'No se pudo cargar la asistencia. ' + P.traducirError(e) }));
      });
    }, !!abiertos.asistencia);
    dAsis.boton.dataset.clave = 'asistencia';

    var dCond = desplegable('Comportamiento', null, function (panel) {
      panel.appendChild(el('p', { clase: 'texto-estado', texto: 'Cargando…' }));
      var pedidos = [];
      (materias || []).forEach(function (m) {
        (m.evaluaciones || []).filter(function (e) { return e.categoria === 'apreciacion'; }).forEach(function (e) {
          pedidos.push(db.rpc('portal2027_mi_detalle_diario', { p_evaluacion: e.id }).then(function (r) {
            if (r.error) { throw r.error; }
            return ((r.data && r.data.comportamiento) || []).map(function (d) { return { materia: m.materia, fecha: d.fecha, bloque: d.bloque, estado: d.estado, comentario: d.comentario }; });
          }));
        });
      });
      Promise.all(pedidos).then(function (listas) {
        var filas = [].concat.apply([], listas).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)) || (b.bloque || 0) - (a.bloque || 0); });
        panel.textContent = '';
        if (!filas.length) { panel.appendChild(el('p', { clase: 'vacio-texto', texto: 'Todavía no hay registros de comportamiento en este trimestre.' })); return; }
        var mal = filas.filter(function (f) { return f.estado === 'mal'; }).length;
        panel.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Registros: ' + filas.length + ' · Bien: ' + (filas.length - mal) + ' · Mal: ' + mal + '.' }));
        panel.appendChild(tabla(['Fecha', 'Materia', 'Bloque', 'Conducta', 'Comentario'], filas.slice(0, 100).map(function (f) {
          return el('tr', null, [el('td', { texto: fechaTexto(f.fecha) }), el('td', { texto: f.materia }), el('td', { texto: f.bloque == null ? '' : String(f.bloque) }),
            el('td', { texto: f.estado === 'bien' ? 'Bien' : 'Mal' }), el('td', { texto: f.comentario || '' })]);
        })));
      }).catch(function (e) {
        panel.textContent = '';
        panel.appendChild(el('p', { clase: 'mensaje error', texto: 'No se pudo cargar el comportamiento. ' + P.traducirError(e) }));
      });
    }, !!abiertos.comportamiento);
    dCond.boton.dataset.clave = 'comportamiento';

    cont.appendChild(dAsis.caja);
    cont.appendChild(dCond.caja);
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

    var sel = el('select', { 'aria-label': 'Trimestre' }, trims.map(function (t) { return el('option', { value: t.id, texto: 'Trimestre ' + t.numero }); }));
    var msg = el('p', { clase: 'mensaje error', role: 'alert', hidden: true });
    var zNotas = el('div');
    var zAsisCond = el('div', { clase: 'asis-conducta-estudiante' });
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
    sec.appendChild(msg);
    sec.appendChild(el('h3', { texto: 'Notas' }));
    sec.appendChild(zNotas);
    sec.appendChild(el('h3', { texto: 'Asistencia y comportamiento' }));
    sec.appendChild(zAsisCond);

    var ultimaFirma = '', turno = 0;
    async function cargar(silencioso) {
      var mio = ++turno, quieto = silencioso === true;
      cabImpresion.textContent = '';
      cabImpresion.appendChild(el('strong', { texto: 'C.E.B.G. El Jiral' }));
      cabImpresion.appendChild(el('span', { texto: 'REPORTE DE CALIFICACIONES' }));
      cabImpresion.appendChild(el('small', { texto: 'Estudiante: ' + (P.nombreCompleto(info && info.perfil) || 'Estudiante') + '  ·  ' + sel.options[sel.selectedIndex].text + '  ·  Emitido: ' + new Date().toLocaleDateString('es-PA') }));
      if (!quieto) {
        ultimaFirma = '';
        msg.hidden = true;
        zNotas.textContent = '';
        zNotas.appendChild(el('p', { clase: 'texto-estado', texto: 'Cargando…' }));
      }
      try {
        var r = await db.rpc('portal2027_mis_notas_completas', { p_trimestre: sel.value });
        if (r.error) { throw r.error; }
        var partesOficiales = {};
        try {
          var partesRespuesta = await db.rpc('portal2027_mis_partes_apreciacion', { p_trimestre: sel.value });
          if (partesRespuesta.error) throw partesRespuesta.error;
          partesOficiales = partesRespuesta.data || {};
        } catch (errorPartes) {
          console.warn('Porcentajes individuales no disponibles; ejecute ACTUALIZAR_APRECIACION_Y_PORCENTAJES_ESTUDIANTE.sql', errorPartes);
        }
        // Rúbricas por tarea: si falta la migración 0120 las notas se muestran igual, sin nivel.
        var rubricas = [];
        try {
          var rr = await db.rpc('portal2027_mis_rubricas', { p_trimestre: sel.value });
          if (rr.error) { throw rr.error; }
          rubricas = rr.data || [];
        } catch (e2) { console.warn('Rúbricas del estudiante no disponibles', e2); }
        // Las tareas publicadas sirven para numerarlas igual que en «Mis clases»; sin ellas las notas se muestran sin número.
        var numeros = {}, temasClases = {};
        try {
          var ru = await db.rpc('portal2027_mi_orden_tareas', { p_trimestre: sel.value });
          if (ru.error) { throw ru.error; }
          numeros = numerarTareas(ru.data);
        } catch (e3) {
          console.warn('Orden directo no disponible; consultando unidades publicadas', e3);
          try {
            var respaldo = await db.rpc('portal2027_mis_unidades', { p_trimestre: sel.value });
            if (respaldo.error) { throw respaldo.error; }
            numeros = numerarTareas(respaldo.data);
          } catch (e4) { console.warn('Numeración de tareas no disponible', e4); }
        }
        // Los temas proceden del plan visible del curso, incluso si las tareas se consultan por separado.
        try {
          var unidadesTemas = await db.rpc('portal2027_mis_unidades', { p_trimestre: sel.value });
          if (unidadesTemas.error) throw unidadesTemas.error;
          temasClases = temasDeClases(unidadesTemas.data);
        } catch (e5) { console.warn('Temas del plan de clases no disponibles', e5); }
        if (mio !== turno) { return; }
        var firma = JSON.stringify([r.data, rubricas, numeros, partesOficiales, temasClases]);
        if (quieto && firma === ultimaFirma) { return; }
        ultimaFirma = firma;
        msg.hidden = true;
        // Un refresco conserva la apreciación seleccionada, sin abrir las demás.
        var abierta = quieto && zNotas.querySelector('.fila-apre-detalle:not([hidden])');
        var abiertaId = abierta && abierta.id;
        dibujarNotas(zNotas, r.data, rubricas, numeros, partesOficiales, temasClases);
        dibujarAsisConducta(zAsisCond, sel.value, r.data.materias);
        if (abiertaId) {
          var botonAbierto = zNotas.querySelector('[aria-controls="' + abiertaId + '"]');
          if (botonAbierto) botonAbierto.click();
        }
      } catch (e) {
        if (quieto || mio !== turno) { return; }
        zNotas.textContent = '';
        msg.textContent = 'No se pudo cargar. ' + P.traducirError(e);
        msg.hidden = false;
      }
    }
    sel.addEventListener('change', function () { cargar(); });
    // Lo que cambie el profesor aparece al volver a esta pestaña, sin recargar la página.
    if (document.addEventListener) { document.addEventListener('visibilitychange', function () { if (!document.hidden) { cargar(true); } }); }
    await cargar();
  };
})();
