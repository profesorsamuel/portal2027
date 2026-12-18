/* portal2027-admin.js — panel de administración: personas y roles, años, materias, grupos y asignaciones. */
(function () {
  'use strict';

  var P = window.portal2027;
  var el = P.el;
  var db = P.db;

  var datos = {};
  var yo = null;
  var zona = null;
  var estado = null;
  var mostrarInactivos = false;
  var busquedaPersonas = '';
  var tipoPersonas = 'personal';
  function esPersonal(p) {
    return p.id === yo.sesion.user.id || ['administrador','profesor','consejero'].some(function (r) { return tieneRol(p.id,r); }) || datos.asignaciones.some(function(a){return a.profesor_id === p.id;}) || datos.consejerias.some(function(a){return a.consejero_id === p.id;});
  }
  function esEstudiante(p) { return tieneRol(p.id,'estudiante') || /@estudiantes\.portal2027\.app$/i.test(p.correo || ''); }


  function aviso(texto, tipo) {
    estado.textContent = texto;
    estado.className = 'mensaje estado-panel ' + (tipo || 'info');
    estado.hidden = !texto;
  }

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
      if (lote.length < 1000) return salida;
      desde += 1000;
    }
  }
  function matriculado2027(p) {
    return datos.matriculados.has(p.id);
  }
  async function cargar() {
    var r = await Promise.all([
      consultar(db.from('portal2027_perfiles').select('id,nombres,apellidos,correo,telefono,activo').order('apellidos').order('correo')),
      consultar(db.from('portal2027_roles_usuario').select('usuario_id,rol')),
      consultar(db.from('portal2027_anios').select('id,anio,activo,trimestres:portal2027_trimestres(numero)').order('anio', { ascending: false })),
      consultar(db.from('portal2027_salones').select('id,nombre,anio_id,anio:portal2027_anios(anio)').order('nombre')),
      consultar(db.from('portal2027_materias').select('id,nombre').order('nombre')),
      consultar(db.from('portal2027_asignaciones').select('id,salon_id,materia_id,profesor_id,salon:portal2027_salones(nombre,anio:portal2027_anios(anio)),materia:portal2027_materias(nombre),profesor:portal2027_perfiles(nombres,apellidos,correo)')),
      consultar(db.from('portal2027_consejeros_salon').select('salon_id,consejero_id')),
      todas(function(){return db.from('portal2027_matriculas').select('anio_id,estado,estudiante:portal2027_estudiantes(usuario_id)').order('id');}),
      // Tolerante: si todavía no se ejecutó el SQL 0167, el panel sigue funcionando.
      Promise.resolve(db.rpc('portal2027_horarios_grupo_listar')).then(function (x) { return x && !x.error ? x.data : null; }, function () { return null; })
    ]);
    datos = { perfiles: r[0], roles: r[1], anios: r[2], salones: r[3], materias: r[4], asignaciones: r[5], consejerias: r[6], matriculados: new Set(r[7].filter(function(m){return r[2].some(function(a){return Number(a.anio) === 2027 && a.id === m.anio_id;}) && m.estudiante && m.estudiante.usuario_id;}).map(function(m){return m.estudiante.usuario_id;})), horariosGrupo: horariosMapa(r[8]) };
  }

  async function ejecutar(accion, textoOk) {
    try {
      await accion();
      await cargar();
      dibujar();
      aviso(textoOk, 'ok');
    } catch (e) {
      aviso(P.traducirError(e), 'error');
    }
  }

  // Mantiene una sola confirmación por botón y espera también el guardado y la recarga.
  var confirmacionesPendientes = new WeakSet();
  async function confirmarCambio(boton, titulo, mensaje, textoBoton, accion, textoOk, revisar) {
    if (boton.disabled || confirmacionesPendientes.has(boton)) { return; }
    confirmacionesPendientes.add(boton);
    try {
      if (revisar) {
        var resultado = await revisar();
        if (resultado === false) { return; }
        if (typeof resultado === 'string') { mensaje = resultado; }
      }
      // Sigue habilitado al cerrar el diálogo para poder recuperar el foco.
      if (!(await P.confirmar(titulo, mensaje, textoBoton))) { return; }
      boton.disabled = true;
      await ejecutar(accion, textoOk);
    } catch (e) {
      aviso(P.traducirError(e), 'error');
    } finally {
      confirmacionesPendientes.delete(boton);
      boton.disabled = false;
    }
  }

  function tabla(cabeceras, filas, vacio) {
    if (filas.length === 0) { return el('p', { clase: 'vacio-texto', texto: vacio }); }
    return el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos' }, [
      el('thead', null, [el('tr', null, cabeceras.map(function (t) { return el('th', { scope: 'col', texto: t }); }))]),
      el('tbody', null, filas)
    ])]);
  }

  function opciones(lista, valor, texto, vacio) {
    return [el('option', { value: '', texto: vacio })].concat(lista.map(function (x) {
      return el('option', { value: valor(x), texto: texto(x) });
    }));
  }

  function campo(etiqueta, control) { return el('label', null, [etiqueta, control]); }

  function tieneRol(id, rol) {
    return datos.roles.some(function (x) { return x.usuario_id === id && x.rol === rol; });
  }

  /* ---------- Personas y roles ---------- */
  function seccionPersonas() {
    var zonaAsignar = el('div', { clase: 'editor-docente', hidden: true });
    
    var grupos = {personal: [], estudiantes: [], antiguas: [], otros: [], inactivos: []};
    datos.perfiles.forEach(function(p){ grupos[p.activo === false ? 'inactivos' : esPersonal(p) ? 'personal' : (esEstudiante(p) || matriculado2027(p)) ? (matriculado2027(p) ? 'estudiantes' : 'antiguas') : 'otros'].push(p); });
    var filtros = el('div',{clase:'personas-filtros'}, Object.keys(grupos).map(function(k){
      var etiquetas = {personal:'Personal docente y administrativo',estudiantes:'Matriculados 2027',antiguas:'Sin matrícula 2027',otros:'Sin clasificar',inactivos:'Archivados'};
      return el('button',{type:'button',clase:'boton '+(tipoPersonas===k?'personas-activo':'boton-secundario'),texto:etiquetas[k]+' · '+grupos[k].length,'aria-pressed':String(tipoPersonas===k),onclick:function(){tipoPersonas=k;busquedaPersonas='';dibujar();}});
    }));
    var filas = grupos[tipoPersonas].map(function (p) {
      var nombreOriginal = ((p.nombres || '') + ' ' + (p.apellidos || '')).trim();
      var nombres = el('input', { type: 'text', value: nombreOriginal, 'aria-label': 'Nombre completo de ' + P.nombreCompleto(p) });
      var guardar = el('button', {
        clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Guardar nombre',
        onclick: function () {
          ejecutar(async function () {
            var completo = nombres.value.trim();
            if (!completo) { throw new Error('Escriba el nombre completo.'); }
            var cambios = completo === nombreOriginal
              ? { nombres: p.nombres || '', apellidos: p.apellidos || '' }
              : { nombres: completo, apellidos: '' };
            var r = await db.from('portal2027_perfiles').update(cambios).eq('id', p.id);
            if (r.error) { throw r.error; }
          }, 'Nombre guardado.');
        }
      });

      var celdasRoles = P.ORDEN.map(function (rol) {
        var cb = el('input', { type: 'checkbox', checked: tieneRol(p.id, rol), 'aria-label': P.ROLES[rol].etiqueta + ' para ' + P.nombreCompleto(p) });
        cb.addEventListener('change', function () {
          var marcado = cb.checked;
          if (p.id === yo.sesion.user.id && rol === 'administrador' && !marcado) {
            cb.checked = true;
            aviso('No puede quitarse su propio rol de administración.', 'error');
            return;
          }
          ejecutar(async function () {
            var r = marcado
              ? await db.from('portal2027_roles_usuario').insert({ usuario_id: p.id, rol: rol })
              : await db.from('portal2027_roles_usuario').delete().eq('usuario_id', p.id).eq('rol', rol);
            if (r.error) { throw r.error; }
          }, 'Rol actualizado.').then(function () { /* el dibujo se rehace en ejecutar */ });
        });
        return el('label', { clase: 'rol-docente' }, [cb, P.ROLES[rol].etiqueta]);
      });

      var activo = el('input', { type: 'checkbox', checked: p.activo, 'aria-label': 'Cuenta activa de ' + P.nombreCompleto(p) });
      activo.addEventListener('change', function () {
        var marcado = activo.checked;
        if (p.id === yo.sesion.user.id && !marcado) {
          activo.checked = true;
          aviso('No puede desactivar su propia cuenta.', 'error');
          return;
        }
        ejecutar(async function () {
          var r = await db.from('portal2027_perfiles').update({ activo: marcado }).eq('id', p.id);
          if (r.error) { throw r.error; }
        }, marcado ? 'Cuenta activada.' : 'Cuenta desactivada.');
      });

      var accionesBaja = [];
      if (tieneRol(p.id, 'profesor') || tieneRol(p.id, 'consejero')) {
        var retirar = el('button', {
          clase: 'boton boton-secundario boton-chico boton-peligro', type: 'button',
          texto: p.activo === false ? 'Profesor dado de baja' : 'Retirar profesor',
          disabled: p.activo === false || p.id === yo.sesion.user.id,
          onclick: async function () {
            if (p.id === yo.sesion.user.id || p.activo === false) { return; }
            await confirmarCambio(retirar, 'Retirar profesor', '¿Dar de baja a ' + P.nombreCompleto(p) + '?\n\nNo podrá acceder al portal ni recibir nuevas asignaciones. Se conservan sus notas, grupos e historial. Puede reactivarlo marcando «Activa» en las cuentas dadas de baja.', 'Retirar profesor', async function () {
              var r = await db.from('portal2027_perfiles').update({ activo: false }).eq('id', p.id);
              if (r.error) { throw r.error; }
            }, 'Profesor dado de baja. Sus notas e historial se conservan.');
          }
        });
        accionesBaja.push(retirar);
      }
      if (!esPersonal(p) && !matriculado2027(p) && p.activo !== false) {
        var archivar = el('button',{type:'button',clase:'boton boton-secundario boton-peligro',texto:'Archivar cuenta',onclick:async function(){
          await confirmarCambio(archivar,'Archivar cuenta','¿Archivar a '+P.nombreCompleto(p)+'? Se desactivará su acceso. Se conservan matrícula, notas e historial.','Archivar',async function(){
            await consultar(db.from('portal2027_perfiles').update({activo:false}).eq('id',p.id));
          },'Cuenta archivada. Puede reactivarla en Archivados.');
        }}); accionesBaja.push(archivar);
      }
      var fila = el('tr', null, [
        el('td', null, [nombres, guardar]),
        el('td', { clase: 'contacto-docente' }, [el('div', { texto: p.correo || 'Sin correo' }), el('small', { texto: p.telefono || 'Sin teléfono' })]),
        el('td', null, esPersonal(p) ? [resumenAsignaciones(p.id), el('button', {
          clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Asignar materias y salones',
          onclick: function () { abrirAsignacionesDocente(zonaAsignar, p); }
        })] : [el('span',{texto:'Sin asignaciones docentes'})]),
        el('td', null, [el('details', { clase: 'roles-docente' }, [
          el('summary', { texto: 'Permisos de la cuenta' })
        ].concat(celdasRoles))]),
        el('td', null, [el('label', { clase: 'rol-docente' }, [activo, ' Activa'])].concat(accionesBaja))
      ]);
      fila.setAttribute('data-busqueda', (nombreOriginal + ' ' + (p.correo || '') + ' ' + (p.telefono || '') + ' ' + resumenAsignaciones(p.id).textContent).toLocaleLowerCase('es'));
      return fila;
    });

    var cab = ['Nombre', 'Contacto', 'Materias y salones', 'Permisos', 'Estado'];
    var buscar = el('input', { type: 'search', value: busquedaPersonas, placeholder: 'Buscar nombre, correo, materia o salón…', 'aria-label': 'Buscar profesor, materia o salón' });
    var contador = el('span', { clase: 'bloque-ayuda', texto: filas.length + ' cuenta(s)' });
    function filtrarPersonas() {
      busquedaPersonas = buscar.value;
      var termino = buscar.value.trim().toLocaleLowerCase('es');
      var total = 0;
      filas.forEach(function (fila) {
        fila.hidden = (fila.getAttribute('data-busqueda') || '').indexOf(termino) === -1;
        if (!fila.hidden) { total++; }
      });
      contador.textContent = total + ' de ' + filas.length + ' cuenta(s)';
    }
    buscar.addEventListener('input', filtrarPersonas);
    filtrarPersonas();
    return el('section', { clase: 'bloque listado-profesores' }, [
      el('h2', { texto: 'Profesores y materias que imparten' }),
      el('div', { clase: 'personas-intro' }, [el('h3', { texto: 'Gestión de personas' }), el('p', { texto: 'Matriculados 2027 coincide con las cuentas vinculadas a las matrículas de ese año. Las cuentas antiguas están separadas; puede archivarlas sin borrar el historial.' })]),
      filtros,
      tipoPersonas === 'antiguas' && grupos.antiguas.length ? el('button', {type:'button', clase:'boton boton-peligro', texto:'Archivar todas las cuentas sin matrícula 2027 ('+grupos.antiguas.length+')', onclick: async function(evento){
        var boton = evento.currentTarget;
        await confirmarCambio(boton, 'Archivar cuentas antiguas', 'Se desactivarán las cuentas estudiantiles sin matrícula 2027. No se borrarán datos ni profesores.', 'Archivar cuentas', async function(){
          await cargar();
          var ids = datos.perfiles.filter(function(p){return p.activo !== false && !esPersonal(p) && esEstudiante(p) && !matriculado2027(p);}).map(function(p){return p.id;});
          if(ids.length) await consultar(db.from('portal2027_perfiles').update({activo:false}).in('id',ids));
        }, 'Cuentas antiguas archivadas.');
      }}) : el('span',{hidden:true}),
      el('div', { clase: 'herramientas-profesores' }, [buscar, contador]),
      tabla(cab, filas, 'No hay cuentas en esta categoría.'),
      zonaAsignar
    ]);
  }

  /* Cada materia conserva sus propios salones. Las asignaciones alimentan los paneles,
     libretas, asistencia, clases y tareas que ya consultan portal2027_asignaciones. */
  var GRUPOS_PREMEDIA = ['7A', '7B', '7C', '8A', '8B', '8C', '9A', '9B', '9C'];

  function resumenAsignaciones(profesorId) {
    var activo = datos.anios.filter(function (a) { return a.activo; })[0];
    var asigs = datos.asignaciones.filter(function (a) {
      return a.profesor_id === profesorId && (!activo || (a.salon && a.salon.anio && a.salon.anio.anio === activo.anio));
    });
    var lista = {};
    asigs.forEach(function (a) {
      var nombre = a.materia ? a.materia.nombre : 'Materia';
      if (!lista[nombre]) { lista[nombre] = []; }
      if (a.salon && lista[nombre].indexOf(a.salon.nombre) === -1) { lista[nombre].push(a.salon.nombre); }
    });
    var caja = el('div', { clase: 'resumen-asignaciones' }, [
      el('small', { texto: activo ? 'Año ' + activo.anio : 'Todos los años' })
    ].concat(Object.keys(lista).sort(function (a, b) { return a.localeCompare(b, 'es'); }).map(function (m) {
      return el('div', { texto: m + ': ' + lista[m].sort().join(', ') });
    })).concat(asigs.length ? [] : [el('div', { texto: 'Sin materias asignadas' })]));
    caja.setAttribute('data-resumen-profesor', profesorId);
    return caja;
  }

  function refrescarResumenAsignaciones(profesorId) {
    document.querySelectorAll('[data-resumen-profesor="' + profesorId + '"]').forEach(function (n) {
      n.replaceWith(resumenAsignaciones(profesorId));
    });
  }

  function abrirAsignacionesDocente(zonaEditor, perfil) {
    zonaEditor.hidden = false;
    zonaEditor.replaceChildren();
    var activo = datos.anios.filter(function (a) { return a.activo; })[0];
    var selAnio = el('select', { 'aria-label': 'Año de las asignaciones' }, opciones(datos.anios, function (a) { return a.id; }, function (a) { return String(a.anio); }, 'Elija el año'));
    selAnio.value = activo ? activo.id : '';
    var cuerpo = el('div');
    var mensaje = el('p', { clase: 'mensaje info', role: 'status', hidden: true });
    var hayCambios = false;
    var filas = [];
    var ocupada = false;
    var agregar = el('button', { clase: 'boton boton-secundario', type: 'button', texto: 'Agregar otra materia' });
    var cerrar = el('button', { clase: 'boton boton-secundario', type: 'button', texto: 'Cerrar' });

    function informar(t, error) {
      mensaje.textContent = t;
      mensaje.className = 'mensaje ' + (error ? 'error' : 'info');
      mensaje.hidden = false;
    }
    function salonesDelAnio() { return datos.salones.filter(function (s) { return s.anio_id === selAnio.value; }); }
    function existentes(materiaId) {
      var ids = salonesDelAnio().map(function (s) { return s.id; });
      return datos.asignaciones.filter(function (a) { return a.profesor_id === perfil.id && a.materia_id === materiaId && ids.indexOf(a.salon_id) !== -1; });
    }
    function agregarFila(materiaId) {
      var selector = el('select', { 'aria-label': 'Materia del docente' }, opciones(datos.materias, function (m) { return m.id; }, function (m) { return m.nombre; }, 'Elija una materia'));
      selector.value = materiaId || '';
      var checks = [];
      var rejilla = el('div', { clase: 'salones-docente' });
      var fila = el('div', { clase: 'fila-asignacion-docente' });
      var detalle = el('p', { clase: 'bloque-ayuda' });
      function dibujarChecks() {
        rejilla.replaceChildren();
        checks = [];
        var salones = salonesDelAnio();
        var nombres = GRUPOS_PREMEDIA.concat(salones.map(function (s) { return s.nombre; }).filter(function (n) { return GRUPOS_PREMEDIA.indexOf(n) === -1; }));
        var asigs = existentes(selector.value);
        nombres.forEach(function (nombre) {
          var salon = salones.filter(function (s) { return s.nombre === nombre; })[0];
          var ya = !!salon && asigs.some(function (a) { return a.salon_id === salon.id; });
          var cb = el('input', { type: 'checkbox', checked: ya, disabled: !selAnio.value || !selector.value, 'aria-label': nombre + ' para ' + (selector.selectedOptions[0] ? selector.selectedOptions[0].textContent : 'materia') });
          var item = { nombre: nombre, control: cb, guardada: ya };
          checks.push(item);
          var nota = el('small', { texto: ya ? 'Guardado' : '' });
          var rotulo = el('label', { clase: 'opcion-salon' + (ya ? ' asignada' : '') }, [cb, nombre, nota]);
          cb.addEventListener('change', function () { cambiarSalon(selector, item, nota, rotulo); });
          rejilla.appendChild(rotulo);
        });
        detalle.textContent = 'Al marcar o desmarcar un salón el cambio se guarda de inmediato.';
      }
      selector.addEventListener('change', dibujarChecks);
      var quitar = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Quitar esta fila', onclick: function () {
        if (ocupada) { return; }
        filas = filas.filter(function (f) { return f.elemento !== fila; });
        fila.remove();
      } });
      fila.appendChild(el('div', { clase: 'cabecera-acciones' }, [campo('Materia', selector), quitar]));
      fila.appendChild(rejilla);
      fila.appendChild(detalle);
      cuerpo.appendChild(fila);
      filas.push({ elemento: fila, selector: selector, checks: function () { return checks; } });
      dibujarChecks();
    }
    function cargarFilas() {
      cuerpo.replaceChildren();
      filas = [];
      mensaje.hidden = true;
      var ids = salonesDelAnio().map(function (s) { return s.id; });
      var materias = [];
      datos.asignaciones.forEach(function (a) {
        if (a.profesor_id === perfil.id && ids.indexOf(a.salon_id) !== -1 && materias.indexOf(a.materia_id) === -1) { materias.push(a.materia_id); }
      });
      materias.forEach(agregarFila);
      if (!materias.length) { agregarFila(); }
      agregar.disabled = !selAnio.value;
      if (!datos.anios.length) { informar('Cree primero el año lectivo en «Años, grupos y materias».', true); }
      else if (perfil.activo === false) { informar('Active la cuenta del docente antes de guardar asignaciones.', true); }
    }
    selAnio.addEventListener('change', cargarFilas);
    agregar.addEventListener('click', function () { if (!ocupada) { agregarFila(); } });
    cerrar.addEventListener('click', function () {
      if (ocupada) { return; }
      zonaEditor.hidden = true;
      if (hayCambios) { dibujar(); }
    });

    function bloquear(si) {
      selAnio.disabled = agregar.disabled = cerrar.disabled = si;
      cuerpo.querySelectorAll('button').forEach(function (b) { b.disabled = si; });
      filas.forEach(function (f) {
        f.selector.disabled = si;
        f.checks().forEach(function (c) { c.control.disabled = si || !selAnio.value || !f.selector.value; });
      });
      if (!si) { agregar.disabled = !selAnio.value; }
    }

    // Cada vez que se marca o desmarca un salón, el cambio se guarda en el acto.
    async function cambiarSalon(selector, item, nota, rotulo) {
      var cb = item.control;
      var marcar = cb.checked;
      if (ocupada) { cb.checked = !marcar; return; }
      if (marcar === item.guardada) { return; }
      if (!selAnio.value || !selector.value) { cb.checked = !marcar; informar('Elija el año y la materia primero.', true); return; }
      if (perfil.activo === false) { cb.checked = !marcar; informar('Active la cuenta del docente antes de guardar asignaciones.', true); return; }
      var materiaId = selector.value;
      var materia = datos.materias.filter(function (m) { return m.id === materiaId; })[0];
      var nombreMateria = materia ? materia.nombre : 'Materia';
      var idsQuitar = [];
      if (!marcar) {
        existentes(materiaId).forEach(function (a) {
          if (a.salon && a.salon.nombre === item.nombre && idsQuitar.indexOf(a.id) === -1) { idsQuitar.push(a.id); }
        });
      }
      ocupada = true;
      bloquear(true);
      informar('Guardando ' + nombreMateria + ' en ' + item.nombre + '…');
      try {
        if (marcar) {
          var actuales = salonesDelAnio();
          if (!actuales.some(function (x) { return x.nombre === item.nombre; })) {
            var partes = /^(\d+)([A-Z]+)$/.exec(item.nombre);
            if (!partes) { throw new Error('Nombre de salón no válido: ' + item.nombre); }
            var rg = await db.from('portal2027_salones').upsert([{ anio_id: selAnio.value, grado: partes[1], seccion: partes[2] }], { onConflict: 'anio_id,grado,seccion', ignoreDuplicates: true });
            if (rg.error) { throw rg.error; }
          }
          var rs = await db.from('portal2027_salones').select('id,nombre').eq('anio_id', selAnio.value).eq('nombre', item.nombre);
          if (rs.error) { throw rs.error; }
          if (!rs.data || !rs.data.length) { throw new Error('No se pudo localizar el salón ' + item.nombre + '.'); }
          var rr = await db.from('portal2027_roles_usuario').upsert({ usuario_id: perfil.id, rol: 'profesor' }, { onConflict: 'usuario_id,rol', ignoreDuplicates: true });
          if (rr.error) { throw rr.error; }
          var ra = await db.from('portal2027_asignaciones').upsert([{ salon_id: rs.data[0].id, materia_id: materiaId, profesor_id: perfil.id }], { onConflict: 'salon_id,materia_id,profesor_id', ignoreDuplicates: true });
          if (ra.error) { throw ra.error; }
        } else {
          for (var qi = 0; qi < idsQuitar.length; qi++) {
            var rq = await db.from('portal2027_asignaciones').delete().eq('id', idsQuitar[qi]);
            if (rq.error) { throw rq.error; }
          }
        }
        item.guardada = marcar;
        nota.textContent = marcar ? 'Guardado' : '';
        rotulo.classList.toggle('asignada', marcar);
        hayCambios = true;
        await cargar();
        refrescarResumenAsignaciones(perfil.id);
        informar(nombreMateria + ' en ' + item.nombre + (marcar ? ': guardado.' : ': quitado.'));
      } catch (e) {
        cb.checked = !marcar;
        if (e && e.code === '23503') {
          informar('No se puede quitar ' + nombreMateria + ' en ' + item.nombre + ': ya tiene libreta, asistencia, clases o tareas. No se borró nada.', true);
        } else {
          informar(P.traducirError(e) + ' Vuelva a marcar el salón para reintentar.', true);
        }
      } finally {
        ocupada = false;
        bloquear(false);
      }
    }
    zonaEditor.appendChild(el('h3', { texto: 'Materias y salones de ' + P.nombreCompleto(perfil) }));
    zonaEditor.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Agregue una fila por materia y marque sus salones. Ejemplo: Ciencias Naturales en 7A y 7B; Cívica en 9A y 9C. Cada salón que marque se guarda de inmediato (los que falten se crean solos). La consejería se asigna por separado en «Profesores por grupo».' }));
    zonaEditor.appendChild(campo('Año lectivo', selAnio));
    zonaEditor.appendChild(cuerpo);
    zonaEditor.appendChild(el('div', { clase: 'cabecera-acciones' }, [agregar, cerrar]));
    zonaEditor.appendChild(mensaje);
    zonaEditor.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Para quitar un salón guardado, simplemente desmárquelo y se quita al instante. También puede usar «Quitar materia» en la tabla de «Profesores por grupo». Si el salón ya tiene notas, asistencia o tareas, el sistema no lo dejará quitar.' }));
    cargarFilas();
    zonaEditor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- Años y trimestres ---------- */
  function seccionAnios() {
    var filas = datos.anios.map(function (a) {
      var accion = a.activo
        ? el('span', { clase: 'etiqueta-activo', texto: 'Año activo' })
        : el('button', {
            clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Hacer activo',
            onclick: function () {
              ejecutar(async function () {
                var r1 = await db.from('portal2027_anios').update({ activo: false }).eq('activo', true);
                if (r1.error) { throw r1.error; }
                var r2 = await db.from('portal2027_anios').update({ activo: true }).eq('id', a.id);
                if (r2.error) { throw r2.error; }
              }, 'Año activo cambiado.');
            }
          });
      var nTrim = (a.trimestres || []).length;
      return el('tr', null, [el('td', { texto: String(a.anio) }), el('td', { texto: nTrim + ' trimestres' }), el('td', null, [accion])]);
    });

    var inAnio = el('input', { type: 'number', min: '2000', max: '2100', required: true, inputmode: 'numeric' });
    var form = el('form', { clase: 'formulario-fila', novalidate: true }, [
      campo('Nuevo año lectivo', inAnio),
      el('button', { clase: 'boton boton-secundario', type: 'submit', texto: 'Crear año' })
    ]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var n = parseInt(inAnio.value, 10);
      if (!n || n < 2000 || n > 2100) { aviso('Escriba un año entre 2000 y 2100.', 'error'); return; }
      ejecutar(async function () {
        var r = await db.from('portal2027_anios').insert({ anio: n, activo: datos.anios.length === 0 });
        if (r.error) { throw r.error; }
      }, 'Año creado con sus tres trimestres.');
    });

    return el('section', { clase: 'bloque' }, [
      el('h2', { texto: 'Años lectivos' }),
      tabla(['Año', 'Trimestres', ''], filas, 'Todavía no hay años.'),
      form
    ]);
  }

  /* ---------- Materias ---------- */
  function seccionMaterias() {
    var filas = datos.materias.map(function (m) {
      var eliminar = el('button', {
        clase: 'boton boton-secundario boton-chico boton-peligro', type: 'button', texto: 'Eliminar',
        onclick: async function () {
          await confirmarCambio(eliminar, 'Eliminar materia', '¿Eliminar la materia «' + m.nombre + '»? Esta acción no se puede deshacer.', 'Eliminar materia', async function () {
            var r = await db.from('portal2027_materias').delete().eq('id', m.id);
            if (r.error) { throw r.error; }
          }, 'Materia eliminada.', async function () {
            // Se conserva la comprobación previa: las materias asignadas no se eliminan.
            var asig = await db.from('portal2027_asignaciones').select('id', { count: 'exact', head: true }).eq('materia_id', m.id);
            if (asig.error) { throw asig.error; }
            if (asig.count > 0) {
              aviso('La materia «' + m.nombre + '» está asignada en ' + asig.count + ' grupo(s) con profesor, por eso no se puede eliminar. '
                + 'Las asignaciones con calificaciones no se pueden eliminar.', 'error');
              return false;
            }
          });
        }
      });
      return el('li', { clase: 'materia-compacta' }, [el('span', { texto: m.nombre }), eliminar]);
    });
    var inNombre = el('input', { type: 'text', required: true, maxlength: '80' });
    var form = el('form', { clase: 'formulario-fila', novalidate: true }, [
      campo('Nueva materia', inNombre),
      el('button', { clase: 'boton boton-secundario', type: 'submit', texto: 'Agregar materia' })
    ]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var nombre = inNombre.value.trim();
      if (!nombre) { aviso('Escriba el nombre de la materia.', 'error'); return; }
      ejecutar(async function () {
        var r = await db.from('portal2027_materias').insert({ nombre: nombre });
        if (r.error) { throw r.error; }
      }, 'Materia agregada.');
    });
    return el('section', { clase: 'bloque bloque-materias' }, [el('h2', { texto: 'Materias' }), filas.length ? el('ul', { clase: 'lista-materias-compacta', 'aria-label': 'Materias registradas' }, filas) : el('p', { clase: 'vacio-texto', texto: 'Todavía no hay materias.' }), form]);
  }

  /* ---------- Horario del grupo en imagen (JPG/PNG/WebP o foto) ---------- */
  var BUCKET_HORARIO_GRUPO = 'portal2027-horarios-grupo';
  var TIPOS_HORARIO_GRUPO = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  var MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  function esExcelHorario(archivo) { return /\.xlsx$/i.test(archivo.name || ''); }
  function horariosMapa(lista) {
    if (!Array.isArray(lista)) { return null; }
    var mapa = {};
    lista.forEach(function (h) { mapa[h.salon_id] = h; });
    return mapa;
  }
  // Reduce fotos grandes del celular (máx. 2200 px, JPEG) para que suban rápido y quepan en el límite de 10 MB.
  async function prepararImagenHorario(archivo) {
    var tipo = archivo.type;
    var bmp;
    try { bmp = await createImageBitmap(archivo); }
    catch (e) { throw new Error('No se pudo leer la imagen. Use una foto o un archivo JPG, PNG o WebP.'); }
    var escala = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
    if (TIPOS_HORARIO_GRUPO[tipo] && escala === 1 && archivo.size <= 1500000) {
      if (bmp.close) { bmp.close(); }
      return { blob: archivo, tipo: tipo };
    }
    var ancho = Math.round(bmp.width * escala), alto = Math.round(bmp.height * escala);
    var lienzo = document.createElement('canvas');
    lienzo.width = ancho; lienzo.height = alto;
    var ctx = lienzo.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(bmp, 0, 0, ancho, alto);
    if (bmp.close) { bmp.close(); }
    var blob = await new Promise(function (ok) { lienzo.toBlob(ok, 'image/jpeg', 0.88); });
    if (!blob) { throw new Error('No se pudo preparar la imagen.'); }
    if (blob.size > 10 * 1024 * 1024) { throw new Error('La imagen supera 10 MB. Tome la foto con menos resolución.'); }
    return { blob: blob, tipo: 'image/jpeg' };
  }
  async function subirHorarioGrupo(salon, archivo) {
    var img;
    if (esExcelHorario(archivo)) {
      if (archivo.size > 2 * 1024 * 1024) { throw new Error('El Excel supera 2 MB.'); }
      var Xl = await P.cargarExcel();
      var libro = Xl.read(await archivo.arrayBuffer(), { type: 'array' });
      if (!libro.SheetNames.length) { throw new Error('El Excel no tiene hojas.'); }
      img = { blob: new Blob([await archivo.arrayBuffer()], { type: MIME_XLSX }), tipo: MIME_XLSX };
    } else {
      img = await prepararImagenHorario(archivo);
    }
    var ext = img.tipo === MIME_XLSX ? 'xlsx' : TIPOS_HORARIO_GRUPO[img.tipo];
    var ruta = salon.id + '/' + crypto.randomUUID() + '.' + ext;
    var sube = await db.storage.from(BUCKET_HORARIO_GRUPO).upload(ruta, img.blob, { contentType: img.tipo, upsert: false });
    if (sube.error) { throw sube.error; }
    var anterior;
    try {
      anterior = await consultar(db.rpc('portal2027_horario_grupo_publicar', { p_salon: salon.id, p_ruta: ruta, p_nombre: 'Horario ' + salon.nombre + '.' + ext }));
    } catch (e) {
      await db.storage.from(BUCKET_HORARIO_GRUPO).remove([ruta]);
      throw e;
    }
    if (anterior) { await db.storage.from(BUCKET_HORARIO_GRUPO).remove([anterior]); }
  }
  async function verHorarioGrupo(salon, registro) {
    var firma = await db.storage.from(BUCKET_HORARIO_GRUPO).createSignedUrl(registro.archivo_ruta, 600);
    if (firma.error) { throw firma.error; }
    var cerrar = el('button', { type: 'button', clase: 'boton boton-secundario boton-chico', texto: 'Cerrar' });
    var imagen;
    if (/\.xlsx$/i.test(registro.archivo_ruta)) {
      imagen = el('div', { clase: 'visor-horario-tabla' }, [el('p', { clase: 'horario-grupo-estado', texto: 'Cargando horario…' })]);
      (async function () {
        try {
          var bajada = await db.storage.from(BUCKET_HORARIO_GRUPO).download(registro.archivo_ruta);
          if (bajada.error) { throw bajada.error; }
          var Xl = await P.cargarExcel();
          var libro = Xl.read(await bajada.data.arrayBuffer(), { type: 'array' });
          var hoja = libro.Sheets['Horario semanal'] || libro.Sheets[libro.SheetNames[0]];
          var filasX = Xl.utils.sheet_to_json(hoja, { header: 1, raw: false, defval: '' });
          var ini = filasX.findIndex(function (f) { return f.some(function (c) { return /^lunes$/i.test(String(c).trim()); }); });
          filasX = filasX.slice(ini < 0 ? 0 : ini).filter(function (f) { return f.some(function (c) { return String(c).trim(); }); });
          var ancho = filasX.reduce(function (m, f) { return Math.max(m, f.length); }, 0);
          var cuerpo = filasX.map(function (f, i) {
            var celdas = [];
            for (var c = 0; c < ancho; c++) { celdas.push(el(i === 0 ? 'th' : 'td', { texto: String(f[c] === undefined ? '' : f[c]) })); }
            return el('tr', null, celdas);
          });
          imagen.replaceChildren(el('div', { clase: 'visor-horario-scroll' }, [el('table', { clase: 'tabla visor-horario-excel' }, [el('tbody', null, cuerpo)])]));
        } catch (e) { imagen.replaceChildren(el('p', { clase: 'mensaje error', texto: P.traducirError(e) })); }
      })();
    } else {
      imagen = el('img', { src: firma.data.signedUrl, alt: 'Horario del grupo ' + salon.nombre, clase: 'visor-horario-img' });
    }
    var capa = el('div', { clase: 'visor-horario-capa', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Horario del grupo ' + salon.nombre }, [
      el('div', { clase: 'visor-horario-caja' }, [
        el('div', { clase: 'cabecera-acciones' }, [el('strong', { texto: 'Horario del grupo ' + salon.nombre }), cerrar]),
        imagen
      ])
    ]);
    function tecla(ev) { if (ev.key === 'Escape') { cerrarVisor(); } }
    function cerrarVisor() { capa.remove(); document.removeEventListener('keydown', tecla); }
    cerrar.addEventListener('click', cerrarVisor);
    capa.addEventListener('click', function (ev) { if (ev.target === capa) { cerrarVisor(); } });
    document.addEventListener('keydown', tecla);
    document.body.appendChild(capa);
    cerrar.focus();
  }
  function celdaHorarioGrupo(s) {
    if (!datos.horariosGrupo) {
      return el('td', null, [el('span', { clase: 'horario-grupo-estado', texto: 'Falta ejecutar el SQL 0167 en Supabase.' })]);
    }
    var registro = datos.horariosGrupo[s.id];
    function entrada(captura) {
      var campoArchivo = el('input', { type: 'file', accept: captura ? 'image/*' : 'image/jpeg,image/png,image/webp', hidden: true, 'aria-label': (captura ? 'Tomar foto del horario de ' : 'Elegir imagen del horario de ') + s.nombre });
      if (captura) { campoArchivo.setAttribute('capture', 'environment'); }
      campoArchivo.addEventListener('change', function () {
        var archivo = campoArchivo.files && campoArchivo.files[0];
        campoArchivo.value = '';
        if (!archivo) { return; }
        aviso('Subiendo el horario de ' + s.nombre + '…', 'info');
        ejecutar(function () { return subirHorarioGrupo(s, archivo); }, 'Horario de ' + s.nombre + ' guardado.');
      });
      return campoArchivo;
    }
    var elegir = entrada(false), foto = entrada(true);
    var botonSubir = el('button', { type: 'button', clase: 'boton boton-secundario boton-chico', texto: registro ? 'Cambiar imagen' : 'Subir imagen' });
    botonSubir.addEventListener('click', function () { elegir.click(); });
    var botonFoto = el('button', { type: 'button', clase: 'boton boton-secundario boton-chico', texto: 'Tomar foto' });
    botonFoto.addEventListener('click', function () { foto.click(); });
    var elegirExcel = el('input', { type: 'file', accept: '.xlsx,' + MIME_XLSX, hidden: true, 'aria-label': 'Elegir Excel del horario de ' + s.nombre });
    elegirExcel.addEventListener('change', function () {
      var archivo = elegirExcel.files && elegirExcel.files[0];
      elegirExcel.value = '';
      if (!archivo) { return; }
      if (!esExcelHorario(archivo)) { aviso('Elija un archivo Excel .xlsx.', 'error'); return; }
      aviso('Subiendo el horario de ' + s.nombre + '…', 'info');
      ejecutar(function () { return subirHorarioGrupo(s, archivo); }, 'Horario de ' + s.nombre + ' guardado.');
    });
    var botonExcel = el('button', { type: 'button', clase: 'boton boton-secundario boton-chico', texto: 'Subir Excel' });
    botonExcel.addEventListener('click', function () { elegirExcel.click(); });
    var botones = [botonSubir, botonFoto, botonExcel, elegir, foto, elegirExcel];
    if (registro) {
      var ver = el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Ver' });
      ver.addEventListener('click', function () { verHorarioGrupo(s, registro).catch(function (e) { aviso(P.traducirError(e), 'error'); }); });
      var quitar = el('button', { type: 'button', clase: 'boton boton-secundario boton-chico boton-peligro', texto: 'Quitar' });
      quitar.addEventListener('click', function () {
        confirmarCambio(quitar, 'Quitar horario', '¿Quitar la imagen del horario del grupo ' + s.nombre + '?', 'Quitar horario', async function () {
          var ruta = await consultar(db.rpc('portal2027_horario_grupo_retirar', { p_salon: s.id }));
          if (ruta) { await db.storage.from(BUCKET_HORARIO_GRUPO).remove([ruta]); }
        }, 'Horario de ' + s.nombre + ' quitado.');
      });
      botones = [ver].concat(botones, [quitar]);
    }
    var fecha = registro && registro.actualizado_en ? new Date(registro.actualizado_en).toLocaleDateString('es-PA') : '';
    return el('td', null, [
      el('span', { clase: 'horario-grupo-estado', texto: registro ? 'Horario cargado · ' + fecha : 'Sin horario' }),
      el('div', { clase: 'cabecera-acciones' }, botones)
    ]);
  }

  /* ---------- Grupos ---------- */
  function seccionSalones() {
    var filas = datos.salones.map(function (s) {
      var eliminar = el('button', {
        clase: 'boton boton-secundario boton-chico boton-peligro', type: 'button', texto: 'Eliminar',
        onclick: async function () {
          var etiqueta = s.nombre + (s.anio ? ' (' + s.anio.anio + ')' : '');
          await confirmarCambio(eliminar, 'Eliminar grupo', '', 'Eliminar grupo', async function () {
            var r = await db.from('portal2027_salones').delete().eq('id', s.id);
            if (r.error) { throw r.error; }
          }, 'Grupo eliminado.', async function () {
            // Se conserva la comprobación previa: un grupo con matrícula no se elimina.
            var m = await db.from('portal2027_matriculas').select('id', { count: 'exact', head: true }).eq('salon_id', s.id);
            if (m.error) { throw m.error; }
            if (m.count > 0) {
              aviso('El grupo ' + etiqueta + ' tiene ' + m.count + ' estudiante(s) matriculado(s), por eso no se puede eliminar. '
                + 'Cambie a esos estudiantes de grupo (reimporte el Excel con el grupo correcto) y vuelva a intentarlo.', 'error');
              return false;
            }
            var asig = await db.from('portal2027_asignaciones').select('id', { count: 'exact', head: true }).eq('salon_id', s.id);
            if (asig.error) { throw asig.error; }
            var aviso2 = asig.count > 0
              ? '\n\nOJO: este grupo tiene ' + asig.count + ' asignación(es) de materia y profesor. También se borrarán, con sus notas, asistencia y tareas.' : '';
            return '¿Eliminar el grupo ' + etiqueta + '? Esta acción no se puede deshacer.' + aviso2;
          });
        }
      });
      return el('tr', null, [
        el('td', { texto: s.nombre }), el('td', { texto: s.anio ? String(s.anio.anio) : '' }),
        celdaHorarioGrupo(s),
        el('td', null, [el('div', { clase: 'cabecera-acciones' }, [eliminar])])
      ]);
    });
    var selAnio = el('select', { required: true }, opciones(datos.anios, function (a) { return a.id; }, function (a) { return String(a.anio); }, 'Elija el año'));
    var anioActivo = datos.anios.filter(function (a) { return a.activo; })[0];
    if (anioActivo) { selAnio.value = anioActivo.id; }
    var selGrupo = el('select', { required: true, 'aria-label': 'Grupo de premedia' }, GRUPOS_PREMEDIA.map(function (g) {
      return el('option', { value: g, texto: g });
    }));
    var crear = el('button', { clase: 'boton boton-secundario', type: 'submit', texto: 'Crear grupo' });
    var completar = el('button', { clase: 'boton', type: 'button', texto: 'Crear los 9 grupos de premedia' });
    async function guardarGrupos(nombres, boton) {
      if (!selAnio.value) { aviso('Elija el año de los grupos.', 'error'); return; }
      var anioId = selAnio.value;
      boton.disabled = true;
      await ejecutar(async function () {
        var faltantes = nombres.filter(function (g) {
          return !datos.salones.some(function (s) { return s.anio_id === anioId && s.nombre === g; });
        });
        if (!faltantes.length) { return; }
        var r = await db.from('portal2027_salones').upsert(faltantes.map(function (g) {
          return { anio_id: anioId, grado: g.charAt(0), seccion: g.charAt(1) };
        }), { onConflict: 'anio_id,grado,seccion', ignoreDuplicates: true });
        if (r.error) { throw r.error; }
      }, nombres.length === 9 ? 'Los nueve grupos de premedia están disponibles para el año seleccionado.' : 'Grupo disponible para el año seleccionado.');
      boton.disabled = false;
    }
    completar.addEventListener('click', function () { return guardarGrupos(GRUPOS_PREMEDIA, completar); });
    var form = el('form', { clase: 'formulario-fila', novalidate: true }, [
      campo('Año', selAnio), campo('Grupo', selGrupo), crear, completar
    ]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      return guardarGrupos([selGrupo.value], crear);
    });
    return el('section', { clase: 'bloque' }, [
      el('h2', { texto: 'Grupos' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Premedia: 7A, 7B, 7C, 8A, 8B, 8C, 9A, 9B y 9C. Seleccione el año y cree todos de una vez; los grupos existentes se conservan sin duplicarlos.' }),
      el('p', { clase: 'bloque-ayuda' }, [
        'Horario de cada grupo: imagen, foto o Excel. ',
        el('a', { clase: 'boton boton-secundario boton-chico', href: '../data/horarios/Horario_grupo_plantilla_2027.xlsx', download: 'Horario_grupo_plantilla_2027.xlsx', texto: 'Descargar plantilla Excel del grupo' }),
        ' ',
        el('a', { clase: 'boton boton-secundario boton-chico', href: '../data/horarios/Horario_grupo_demo_7A_2027.xlsx', download: 'Horario_grupo_demo_7A_2027.xlsx', texto: 'Descargar demo (7A)' })
      ]),
      form, tabla(['Grupo', 'Año', 'Horario del grupo (imagen, foto o Excel)', ''], filas, 'Todavía no hay grupos. Use «Crear los 9 grupos de premedia».')
    ]);
  }

  /* ---------- Profesores por grupo: materias y consejería en un solo lugar ---------- */
  function etiquetaSalon(s) { return s ? s.nombre + (s.anio ? ' (' + s.anio.anio + ')' : '') : ''; }

  /* Directorio de docentes (js/datos/portal2027-docentes-2026.js): sirve para sugerir materia y grupo al elegir al profesor. */
  var ROMANOS = { I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6', VII: '7', VIII: '8', IX: '9' };
  function sinTildes(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function palabras(t) {
    return sinTildes(t).replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter(function (w) { return w && ['de', 'del', 'la', 'las', 'los'].indexOf(w) === -1; });
  }
  // Busca al docente en el directorio: todas las palabras de su nombre deben estar en el nombre de la cuenta.
  function docenteDe(perfil) {
    var lista = P.docentes2026 || [];
    var mias = palabras(P.nombreCompleto(perfil));
    for (var i = 0; i < lista.length; i++) {
      var w = palabras(lista[i].nombre);
      if (w.length >= 2 && w.every(function (x) { return mias.indexOf(x) !== -1; })) { return lista[i]; }
    }
    return null;
  }
  function materiasDe(d) {
    return d && d.asignatura ? d.asignatura.split(/[\/\u2013;,]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
  }
  // «VII-C» -> «7C». Si no tiene esa forma (primaria), devuelve ''.
  function grupoLocal(g) {
    var m = /^([IVX]+)-([A-Z])$/.exec(String(g || '').trim().toUpperCase());
    return m && ROMANOS[m[1]] ? ROMANOS[m[1]] + m[2] : '';
  }

  function seccionAsignaciones() {
    // Se ofrecen todas las cuentas activas que no sean solo de estudiante; al asignar se les da el rol Profesor si no lo tienen.
    var profesores = datos.perfiles.filter(function (p) {
      return p.activo !== false && esPersonal(p);
    });
    // La misma persona no debe aparecer dos veces (p. ej. «samuel ortega» y «Samuel Ortega»).
    // Se compara el nombre sin tildes, sin mayúsculas y con espacios simples. De cada grupo se
    // conserva la cuenta con rol de profesor/administrador y, si hay empate, la que tiene más asignaciones.
    var puntaje = function (p) {
      var pts = datos.asignaciones.filter(function (a) { return a.profesor_id === p.id; }).length;
      if (tieneRol(p.id, 'profesor') || tieneRol(p.id, 'administrador')) { pts += 1000; }
      return pts;
    };
    var mejorPorNombre = {};
    profesores.forEach(function (p) {
      var k = sinTildes(P.nombreCompleto(p)).replace(/\s+/g, ' ');
      if (!k) { k = p.id; }
      if (!mejorPorNombre[k] || puntaje(p) > puntaje(mejorPorNombre[k])) { mejorPorNombre[k] = p; }
    });
    profesores = profesores.filter(function (p) {
      var k = sinTildes(P.nombreCompleto(p)).replace(/\s+/g, ' ') || p.id;
      return mejorPorNombre[k] === p;
    }).sort(function (a, b) { return P.nombreCompleto(a).localeCompare(P.nombreCompleto(b), 'es'); });
    var perfilDe = {};
    datos.perfiles.forEach(function (p) { perfilDe[p.id] = p; });
    var salonDe = {};
    datos.salones.forEach(function (s) { salonDe[s.id] = s; });

    // Una fila por grupo y profesor, con sus materias y si es consejero de ese grupo.
    var filasMapa = {};
    function fila(salonId, profId) {
      var k = salonId + '|' + profId;
      if (!filasMapa[k]) { filasMapa[k] = { salonId: salonId, profId: profId, asigs: [], consejero: false }; }
      return filasMapa[k];
    }
    datos.asignaciones.forEach(function (a) { fila(a.salon_id, a.profesor_id).asigs.push(a); });
    datos.consejerias.forEach(function (c) { fila(c.salon_id, c.consejero_id).consejero = true; });
    var lista = Object.keys(filasMapa).map(function (k) { return filasMapa[k]; });
    lista.sort(function (x, y) {
      var gx = etiquetaSalon(salonDe[x.salonId]), gy = etiquetaSalon(salonDe[y.salonId]);
      return gx.localeCompare(gy, 'es') || P.nombreCompleto(perfilDe[x.profId]).localeCompare(P.nombreCompleto(perfilDe[y.profId]), 'es');
    });

    var filas = lista.map(function (f) {
      var materias = f.asigs.map(function (a) {
        var quitar = el('button', {
          clase: 'boton boton-secundario boton-chico boton-peligro', type: 'button', texto: 'Quitar',
          onclick: async function () {
            await confirmarCambio(quitar, 'Quitar materia del profesor', '¿Quitar la materia «' + (a.materia ? a.materia.nombre : '') + '» de este profesor en este grupo?', 'Quitar materia', async function () {
              var r = await db.from('portal2027_asignaciones').delete().eq('id', a.id);
              if (r.error) { throw r.error; }
            }, 'Materia quitada.');
          }
        });
        var enlace = function (pagina, texto) {
          return el('a', { clase: 'boton boton-secundario boton-chico', href: P.raiz + 'pages/' + pagina + '?asignacion=' + encodeURIComponent(a.id), texto: texto });
        };
        return el('div', { clase: 'cabecera-acciones admin-asig-materia' }, [
          el('strong', { texto: a.materia ? a.materia.nombre : '' }),
          enlace('portal2027-libreta.html', 'Libreta'), enlace('portal2027-planificacion.html', 'Planificación'), enlace('portal2027-asistencia.html', 'Asistencia'),
          enlace('portal2027-clases.html', 'Clases y tareas'), enlace('portal2027-ejercicios.html', 'Ejercicios virtuales'), quitar
        ]);
      });
      if (materias.length === 0) { materias = [el('span', { clase: 'bloque-ayuda', texto: 'Sin materia (solo consejería)' })]; }

      var celdaCons = f.consejero
        ? el('div', { clase: 'cabecera-acciones admin-cons-si' }, [el('strong', { texto: 'Sí' }), el('button', {
            clase: 'boton boton-secundario boton-chico boton-peligro', type: 'button', texto: 'Quitar consejería',
            onclick: async function (ev) {
              await confirmarCambio(ev.currentTarget, 'Quitar consejería', '¿Quitar a este profesor como consejero de este grupo?', 'Quitar consejería', async function () {
                var r = await db.from('portal2027_consejeros_salon').delete().eq('salon_id', f.salonId).eq('consejero_id', f.profId);
                if (r.error) { throw r.error; }
              }, 'Consejería quitada.');
            }
          })])
        : el('div', { clase: 'cabecera-acciones admin-cons-no' }, [el('span', { texto: 'No' }), el('button', {
            clase: 'boton boton-secundario boton-chico', type: 'button', texto: datos.consejerias.some(function (c) { return c.salon_id === f.salonId && c.consejero_id !== f.profId; }) ? 'Cambiar consejero' : 'Hacer consejero',
            onclick: async function (ev) {
              var actual = datos.consejerias.filter(function (c) { return c.salon_id === f.salonId && c.consejero_id !== f.profId; });
              if (actual.length) {
                await confirmarCambio(ev.currentTarget, 'Cambiar consejero', 'Este grupo ya tiene consejero. ¿Reemplazar la asignación anterior por este profesor? No se eliminará ninguna cuenta.', 'Cambiar consejero', function () { return hacerConsejero(f.salonId, f.profId); }, 'Consejero actualizado.');
              } else {
                await ejecutar(function () { return hacerConsejero(f.salonId, f.profId); }, 'Consejería asignada.');
              }
            }
          })]);

      return el('tr', { clase: 'admin-asig-fila' + (f.consejero ? ' admin-asig-es-consejero' : '') }, [
        el('td', { texto: etiquetaSalon(salonDe[f.salonId]) }),
        el('td', { texto: P.nombreCompleto(perfilDe[f.profId]) }),
        el('td', { texto: (perfilDe[f.profId] && perfilDe[f.profId].telefono) || '—' }),
        el('td', null, materias),
        el('td', null, [celdaCons])
      ]);
    });

    var selProfesor = el('select', { required: true, 'aria-label': 'Profesor para asignar materias y salones' }, opciones(profesores, function (p) { return p.id; }, function (p) {
      return P.nombreCompleto(p);
    }, 'Elija el profesor'));
    var editor = el('div', { clase: 'editor-docente', hidden: true });
    selProfesor.addEventListener('change', function () {
      var perfil = perfilDe[selProfesor.value];
      if (perfil) { abrirAsignacionesDocente(editor, perfil); }
      else { editor.hidden = true; editor.replaceChildren(); }
    });

    var hijos = [
      el('h2', { texto: 'Profesores por grupo' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Elija al profesor, agregue sus materias y marque los salones de cada una. Puede atender varios grupos y dar materias diferentes en cada grupo.' }),
      el('div', { clase: 'admin-asig-tabla' }, [tabla(['Grupo', 'Profesor', 'Teléfono', 'Materias', 'Consejero'], filas, 'Todavía no hay profesores asignados a grupos.')])
    ];
    if (profesores.length === 0) {
      hijos.push(el('p', { clase: 'bloque-ayuda', texto: 'No hay cuentas para asignar. Cree las cuentas de los profesores en «Profesores y materias que imparten» o importe la lista de profesores desde Excel.' }));
    }
    hijos.push(el('div', { clase: 'formulario-fila' }, [campo('Profesor', selProfesor)]));
    hijos.push(editor);
    return el('section', { clase: 'bloque' }, hijos);
  }

  // Cambio atómico en Supabase: una sola consejería por salón.
  async function hacerConsejero(salonId, profId) {
    var r = await db.rpc('portal2027_asignar_consejero_unico', { p_salon: salonId, p_consejero: profId });
    if (r.error) { throw r.error; }
  }

  function dibujar() {
    var previo = zona.querySelector('.secciones-admin');
    if (previo) { previo.remove(); }
    var cont = el('div', { clase: 'secciones secciones-admin' }, [
      seccionPersonas(), seccionAnios(), seccionSalones(), seccionMaterias(), seccionAsignaciones()
    ]);
    zona.appendChild(cont);
  }

  P.renderAdmin = async function (contenedor, info) {
    zona = contenedor;
    yo = info;
    estado = el('p', { clase: 'mensaje estado-panel', role: 'status', hidden: true });
    zona.appendChild(estado);
    try { await P.cargarExcel(); }
    catch (e) { console.error('Excel no disponible en administración', e); aviso('No se pudo cargar Excel. Recargue antes de importar o descargar plantillas.', 'error'); }
    await cargar();
    dibujar();
  };
})();
