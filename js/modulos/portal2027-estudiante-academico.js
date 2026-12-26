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

  function celdaNota(valor, exacta) {
    if (valor === undefined || valor === null) { return el('span', { clase: 'nota-valor nota-vacia', texto: 'Pendiente' }); }
    return el('span', { clase: 'nota-valor' + (valor < NOTA_MINIMA ? ' nota-baja' : ''), texto: exacta ? Number(valor).toFixed(2) : M.formatear(valor) });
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

  function dibujarNotas(cont, datos, rubricas, temasClases) {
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
        var detalle = el('div', {clase:'apre-detalle'}, [
          el('div',{clase:'apre-total'},[
            el('strong',{texto:'Nota del Registro único · Semana '+e.semana}),
            celdaNota(notas[e.id],true)
          ]),
          el('p',{clase:'apre-ayuda',texto: notas[e.id] == null
            ? 'Pendiente: el profesor debe completar las cuatro evidencias del registro.'
            : 'Esta es la apreciación semanal completa, calculada con las cuatro evidencias del registro.'})
        ]);
        var infoBloque = M.bloqueSemana(e.semana);
        var nombreApre = infoBloque && infoBloque.apreciacion && Number(e.semana) === infoBloque.inicio ? 'Apreciación '+infoBloque.apreciacion+' · '+infoBloque.titulo+' · '+infoBloque.periodo : (e.semana != null ? 'Apreciación · Semana '+e.semana : (e.tipo || M.ETIQUETAS.apreciacion));
        var idDetalle = 'apre-'+String(e.id).replace(/[^a-zA-Z0-9_-]/g,'');
        var filaDetalle = el('tr', { clase:'fila-apre-detalle', id:idDetalle, hidden:true }, [el('td',{colspan:3},[detalle])]);
        var abrirApre = el('button', { type:'button', clase:'apre-abrir', 'aria-expanded':'false', 'aria-controls':idDetalle, texto:nombreApre });
        var filaResumen = el('tr', { clase:'fila-apre-resumen' }, [
          el('td', null, [abrirApre]),
          el('td', { clase: 'nota-tema', texto: ((temasClases || {})[m.asignacion_id] || {})[infoBloque ? infoBloque.inicio : Number(e.semana)] || (Number(e.semana) === 1 ? 'Bienvenidos al año escolar 2027' : Number(e.semana) === 2 || Number(e.semana) === 3 ? 'La investigación científica' : e.tema || '—') }),
          el('td', { clase: 'col-nota' }, [celdaNota(notas[e.id],true)])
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
      bloque.appendChild(grupoNotas('Apreciación', 'Apreciaciones', filasApre,
        r.categorias.apreciacion.promedio == null ? 'Pendiente' : Number(r.categorias.apreciacion.promedio).toFixed(2)));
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
        var registro = await db.rpc('portal2027_notas_registro_visible', {p_trimestre:sel.value});
        if (registro.error) throw registro.error;
        var notasRegistro = new Map((registro.data || []).map(function(x){return [x.evaluacion_id, x.nota];}));
        (r.data.materias || []).forEach(function(m){
          (m.evaluaciones || []).forEach(function(e){
            if(e.categoria === 'apreciacion') {
              e.valor = notasRegistro.has(e.id) ? notasRegistro.get(e.id) : null;
              e.manual = false;
              e.desglose = [];
            }
          });
        });
        // Las rúbricas de los ejercicios escritos siguen disponibles.
        var rubricas = [];
        try {
          var rr = await db.rpc('portal2027_mis_rubricas', {p_trimestre:sel.value});
          if (rr.error) throw rr.error;
          rubricas = rr.data || [];
        } catch (e2) { console.warn('Rúbricas del estudiante no disponibles', e2); }
        var temasClases = {};
        // Los temas proceden del plan visible del curso, incluso si las tareas se consultan por separado.
        try {
          var unidadesTemas = await db.rpc('portal2027_mis_unidades', { p_trimestre: sel.value });
          if (unidadesTemas.error) throw unidadesTemas.error;
          temasClases = temasDeClases(unidadesTemas.data);
        } catch (e5) { console.warn('Temas del plan de clases no disponibles', e5); }
        if (mio !== turno) { return; }
        var firma = JSON.stringify([r.data, rubricas, temasClases]);
        if (quieto && firma === ultimaFirma) { return; }
        ultimaFirma = firma;
        msg.hidden = true;
        // Un refresco conserva la apreciación seleccionada, sin abrir las demás.
        var abierta = quieto && zNotas.querySelector('.fila-apre-detalle:not([hidden])');
        var abiertaId = abierta && abierta.id;
        dibujarNotas(zNotas, r.data, rubricas, temasClases);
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
