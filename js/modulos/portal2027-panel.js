/* portal2027-panel.js — estructura común de los paneles por rol y vista de profesor (la ficha del estudiante está en portal2027-estudiantes.js). */
(function () {
  'use strict';

  var P = window.portal2027;
  var el = P.el;
  var rol = document.body.getAttribute('data-rol');
  var contenido = document.getElementById('contenido');

  function limpiar() { contenido.textContent = ''; }

  function errorPantalla(texto) {
    limpiar();
    contenido.appendChild(el('p', { clase: 'mensaje error', role: 'alert', texto: texto }));
    contenido.appendChild(el('a', { clase: 'boton boton-secundario', href: P.rutaInicio(), texto: 'Volver al inicio' }));
  }

  function cabecera(info, nombreEstudiante) {
    var otros = info.roles.filter(function (r) { return r !== rol; }).map(function (r) {
      return el('a', { clase: 'boton boton-secundario boton-chico', href: P.rutaPanel(r), texto: 'Panel de ' + P.ROLES[r].etiqueta.toLowerCase() });
    });
    var salir = el('button', { clase: 'boton boton-secundario', type: 'button', texto: 'Cerrar sesión', onclick: P.cerrarSesion });
    if (rol === 'administrador' || rol === 'profesor') {
      otros.push(el('a', { clase: 'boton boton-secundario boton-chico', href: P.raiz + 'pages/portal2027-reportes-integrales.html', texto: 'Reportes de notas' }));
    }
    return el('header', { clase: 'panel-cabecera' }, [
      el('div', null, [
        el('p', { clase: 'panel-centro', texto: 'C.E.B.G. El Jiral' }),
        el('h1', { texto: rol === 'estudiante' ? (nombreEstudiante ? 'Hola, ' + nombreEstudiante : 'Bienvenido al portal') : 'Hola, ' + P.nombreCompleto(info.perfil) }),
        el('p', { clase: 'panel-datos', texto: 'Panel de ' + P.ROLES[rol].etiqueta.toLowerCase() })
      ]),
      el('div', { clase: 'cabecera-acciones' }, otros.concat([salir]))
    ]);
  }

  function bloqueTexto(titulo, parrafos) {
    return el('section', { clase: 'bloque' },
      [el('h2', { texto: titulo })].concat(parrafos.map(function (t) { return el('p', { clase: 'bloque-ayuda', texto: t }); })));
  }

  async function vistaProfesor(info) {
    var base = 'id, salon:portal2027_salones(nombre, anio:portal2027_anios(anio)), materia:portal2027_materias(nombre)';
    var r = await P.db.from('portal2027_asignaciones').select(base).eq('profesor_id', info.sesion.user.id);
    if (r.error) { throw r.error; }

    // Administración sin grupos propios: ve todos los grupos del colegio para trabajarlos como profesor
    // (la base ya le permite editar cualquier libreta, asistencia, clase y ejercicio).
    var comoAdmin = false;
    if (r.data.length === 0 && info.roles.indexOf('administrador') !== -1) {
      var t = await P.db.from('portal2027_asignaciones').select(base + ', profesor:portal2027_perfiles(*)');
      if (!t.error && t.data.length > 0) { r = t; comoAdmin = true; }
    }

    var filas = r.data.map(function (a) {
      return {
        id: a.id,
        anio: a.salon && a.salon.anio ? a.salon.anio.anio : 0,
        grupo: a.salon ? a.salon.nombre : '',
        materia: a.materia ? a.materia.nombre : '',
        profesor: comoAdmin && a.profesor ? P.nombreCompleto(a.profesor) : ''
      };
    }).sort(function (a, b) { return b.anio - a.anio || a.grupo.localeCompare(b.grupo) || a.materia.localeCompare(b.materia); });

    var sec = el('section', { clase: 'bloque' }, [el('h2', { texto: 'Mis grupos y materias' })]);
    if (comoAdmin) {
      sec.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Usted es administración y no tiene grupos propios: aquí aparecen todos los grupos del colegio. Puede abrir la libreta, la asistencia, las clases y los ejercicios de cualquiera.' }));
    }
    if (filas.length === 0) {
      sec.appendChild(el('p', { clase: 'vacio-texto', texto: 'Aún no tiene grupos asignados. Pida a la administración que se los asigne.' }));
      return sec;
    }
    sec.appendChild(el('details', { clase: 'guia-profesor' }, [
      el('summary', { texto: '¿Dónde hago cada cosa? (guía rápida)' }),
      el('ul', null, [
        el('li', { texto: 'Notas: todas se ven, se escriben y se corrigen en la «Libreta» de cada grupo. Es el lugar principal.' }),
        el('li', { texto: 'Asistencia y conducta: se marcan día a día en «Asistencia y conducta»; ahí también están la apreciación y las preguntas.' }),
        el('li', { texto: 'Tareas de los estudiantes: se califican en «Clases y tareas». La nota llega sola a la Libreta.' }),
        el('li', { texto: 'Formato de nota: siempre de 0.0 a 5.0 con un solo decimal (ejemplo 4.5). Vacío no es cero.' }),
        el('li', { texto: 'Cuidado al borrar: el portal siempre pide escribir ELIMINAR, guarda un respaldo y lo puede recuperar desde Libreta > Papelera. Si solo se equivocó, escriba el valor correcto.' })
      ])
    ]));
    sec.appendChild(el('div', { clase: 'grupo-docente-acciones' }, [
      el('a', { clase: 'boton boton-principal', href: P.raiz + 'pages/portal2027-horario.html', texto: '📅 Editar mi horario semanal' }),
      el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-reportes-integrales.html', texto: '📄 Reportes generales y boletines' }),
      el('a', { clase: 'boton boton-secundario', href: P.raiz + 'pages/portal2027-horarios-publicar.html', texto: 'Archivo de horario (opcional)' })
    ]));
    function enlace(pagina, texto, f, principal) {
      return el('a', { clase: 'boton ' + (principal ? 'boton-principal' : 'boton-secundario') + ' boton-chico', href: P.raiz + 'pages/' + pagina + '?asignacion=' + encodeURIComponent(f.id), texto: texto });
    }
    function bloqueAcciones(titulo, botones) {
      return el('div', { clase: 'grupo-docente-bloque' }, [el('p', { clase: 'grupo-docente-rotulo', texto: titulo }), el('div', { clase: 'grupo-docente-acciones' }, botones)]);
    }
    sec.appendChild(el('div', { clase: 'grupos-docente' }, filas.map(function (f) {
      return el('article', { clase: 'grupo-docente' }, [
        el('header', { clase: 'grupo-docente-cabecera' }, [el('h3', { texto: f.grupo }), el('p', { texto: f.materia + ' · ' + f.anio + (f.profesor ? ' · ' + f.profesor : '') })]),
        bloqueAcciones('Notas', [enlace('portal2027-libreta.html', '📒 Libreta de notas', f, true), enlace('portal2027-seguimiento.html', '📈 Seguimiento', f)]),
        bloqueAcciones('Cada día', [enlace('portal2027-asistencia.html', '✅ Asistencia y conducta', f), enlace('portal2027-clases.html', '📚 Clases y tareas', f)]),
        bloqueAcciones('Preparación', [enlace('portal2027-planificacion.html', '🗓 Planificación', f), enlace('portal2027-horario.html', '🕒 Horario', f)])
      ]);
    })));
    return sec;
  }

  // Administración en pestañas: una barra fija arriba y, debajo, solo las secciones de la pestaña elegida.
  var PESTANAS = [
    { id: 'personas', texto: 'Personas', titulos: ['Profesores y materias que imparten', 'Importar profesores desde Excel', 'Directorio de docentes'] },
    { id: 'estructura', texto: 'Años, grupos y materias', titulos: ['Años lectivos', 'Grupos', 'Materias', 'Profesores por grupo', 'Consejeros por grupo'] },
    { id: 'estudiantes', texto: 'Estudiantes', titulos: ['Estudiantes'] },
    { id: 'documentos', texto: 'Documentos', titulos: ['Documentos de estudiantes'] },
    { id: 'config', texto: 'Configuración', titulos: ['Configuración académica'] },
    { id: 'respaldos', texto: 'Respaldos', titulos: ['Respaldos'] },
    { id: 'actividad', texto: 'Actividad', titulos: ['Actividad y estadísticas'] }
  ];

  function menuSecciones(zona) {
    var activa = PESTANAS[0].id;
    try { var g = window.sessionStorage.getItem('portal2027-pestana-admin'); if (g) { activa = g; } } catch (e) { /* sin almacenamiento */ }
    if (!PESTANAS.some(function (t) { return t.id === activa; })) { activa = PESTANAS[0].id; }

    // Cada «unidad» es una sección (o el bloque de configuración); se reconoce por su primer título.
    function unidades() {
      var salida = [];
      Array.prototype.forEach.call(zona.children, function (c) {
        if (c.classList.contains('secciones-admin')) { Array.prototype.forEach.call(c.children, function (x) { salida.push(x); }); }
        else if (c.tagName === 'SECTION' || c.classList.contains('secciones')) { salida.push(c); }
      });
      return salida;
    }
    function ubicar(u) {
      var h = u.querySelector('h2');
      var t = h ? h.textContent.trim() : '';
      for (var i = 0; i < PESTANAS.length; i++) {
        var pos = PESTANAS[i].titulos.indexOf(t);
        if (pos !== -1) { return { pestana: PESTANAS[i].id, orden: pos }; }
      }
      return { pestana: 'otros', orden: 99 };
    }

    var elegidas = {};
    try { elegidas = JSON.parse(window.sessionStorage.getItem('portal2027-subpestanas-admin') || '{}') || {}; } catch (e) { /* sin almacenamiento */ }
    if (typeof elegidas !== 'object' || Array.isArray(elegidas)) { elegidas = {}; }
    var barra = el('div', { clase: 'navegacion-admin' });
    var nav = el('nav', { clase: 'menu-secciones', 'aria-label': 'Secciones de administración' });
    var subnav = el('nav', { clase: 'menu-subsecciones', role: 'tablist', 'aria-label': 'Apartados de administración' });
    var botones = {};
    function guardar() {
      try {
        window.sessionStorage.setItem('portal2027-pestana-admin', activa);
        window.sessionStorage.setItem('portal2027-subpestanas-admin', JSON.stringify(elegidas));
      } catch (e) { /* sin almacenamiento */ }
    }
    function aplicar() {
      var hay = {};
      var lista = unidades().map(function (u, i) {
        var d = ubicar(u);
        var h = u.querySelector('h2');
        d.titulo = h ? h.textContent.trim() : 'Apartado ' + (i + 1);
        d.unidad = u;
        d.id = 'admin-apartado-' + i;
        hay[d.pestana] = true;
        return d;
      });
      var disponibles = lista.filter(function (d) { return d.pestana === activa; }).sort(function (a, b) { return a.orden - b.orden; });
      if (!disponibles.some(function (d) { return d.titulo === elegidas[activa]; }) && disponibles.length) {
        elegidas[activa] = disponibles[0].titulo;
      }
      subnav.replaceChildren();
      subnav.hidden = disponibles.length < 2;
      disponibles.forEach(function (d) {
        var on = d.titulo === elegidas[activa];
        var b = el('button', { clase: 'pestana' + (on ? ' activa' : ''), type: 'button', role: 'tab',
          id: d.id + '-tab', texto: d.titulo === 'Importar profesores desde Excel' ? 'Importar profesores' : d.titulo,
          'aria-controls': d.id, 'aria-selected': on ? 'true' : 'false', tabindex: on ? '0' : '-1' });
        b.addEventListener('click', function () {
          elegidas[activa] = d.titulo;
          guardar();
          aplicar();
          var nuevo = document.getElementById(d.id + '-tab');
          if (nuevo) { nuevo.focus(); }
        });
        b.addEventListener('keydown', function (e) {
          var i = disponibles.indexOf(d), siguiente;
          if (e.key === 'ArrowRight') { siguiente = (i + 1) % disponibles.length; }
          else if (e.key === 'ArrowLeft') { siguiente = (i + disponibles.length - 1) % disponibles.length; }
          else if (e.key === 'Home') { siguiente = 0; }
          else if (e.key === 'End') { siguiente = disponibles.length - 1; }
          else { return; }
          e.preventDefault();
          elegidas[activa] = disponibles[siguiente].titulo;
          guardar();
          aplicar();
          var nuevo = document.getElementById(disponibles[siguiente].id + '-tab');
          if (nuevo) { nuevo.focus(); }
        });
        subnav.appendChild(b);
      });
      lista.forEach(function (d) {
        var on = d.pestana === activa && d.titulo === elegidas[activa];
        d.unidad.id = d.id;
        d.unidad.style.order = String(d.orden);
        d.unidad.classList.toggle('oculta', !on);
        d.unidad.setAttribute('role', 'tabpanel');
        d.unidad.setAttribute('aria-labelledby', d.id + '-tab');
      });
      Object.keys(botones).forEach(function (id) {
        var on = id === activa;
        botones[id].setAttribute('aria-pressed', on ? 'true' : 'false');
        botones[id].classList.toggle('activa', on);
        botones[id].hidden = id === 'otros' && !hay.otros;
      });
    }
    PESTANAS.concat([{ id: 'otros', texto: 'Otros' }]).forEach(function (t) {
      var b = el('button', { clase: 'pestana', type: 'button', texto: t.texto });
      b.addEventListener('click', function () {
        activa = t.id;
        aplicar();
        guardar();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      botones[t.id] = b;
      nav.appendChild(b);
    });
    barra.appendChild(nav);
    barra.appendChild(subnav);
    zona.parentNode.insertBefore(barra, zona);
    aplicar();
    // Mantiene el apartado seleccionado después de guardar o redibujar las secciones.
    new MutationObserver(aplicar).observe(zona, { childList: true });
  }

  // Panel del estudiante: menú de botones grandes; solo se ve la sección que se toca.
  var MENU_ESTUDIANTE = [
    { titulo: 'Mi información', icono: '👤', texto: 'Mis datos de contacto y mi foto' },
    { titulo: 'Mis notas y asistencia', icono: '📊', texto: 'Consulta tus calificaciones y asistencia' },
    { titulo: 'Mi horario y actividades', icono: '📅', texto: 'Tu agenda y avisos escolares' },
    { titulo: 'Mis clases y tareas', icono: '📚', texto: 'Tareas y materiales de mis clases' }
  ];

  function menuEstudiante(zona) {
    var secciones = Array.prototype.filter.call(zona.children, function (c) { return c.tagName === 'SECTION'; });
    if (secciones.length === 0) { return; }
    var items = secciones.map(function (sec, i) {
      var h = sec.querySelector('h2');
      var titulo = h ? h.textContent.trim() : 'Apartado ' + (i + 1);
      var def = MENU_ESTUDIANTE.filter(function (m) { return m.titulo === titulo; })[0] || { icono: '📄', texto: '' };
      sec.id = 'est-apartado-' + i;
      return { sec: sec, titulo: titulo, icono: def.icono, texto: def.texto, id: i };
    });

    var rejilla = el('nav', { clase: 'menu-estudiante no-imprimir', 'aria-label': 'Menú del estudiante' });
    var barra = el('div', { clase: 'volver-menu no-imprimir', hidden: true });
    var tituloActual = el('span', { clase: 'volver-titulo' });
    var volver = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: '← Regresar' });
    barra.appendChild(volver);
    barra.appendChild(tituloActual);

    var insignias = {};
    var indicadores = {};
    var fotoMenu = null;
    items.forEach(function (it) {
      var ins = el('span', { clase: 'tarjeta-insignia', hidden: true, texto: 'Pendiente' });
      insignias[it.id] = ins;
      var b = el('button', { clase: 'tarjeta-menu', type: 'button' }, [
        it.titulo === 'Mi información' ? (fotoMenu = el('span', { clase: 'tarjeta-foto-carnet', 'aria-label': 'Foto del estudiante' }, [
          el('span', { clase: 'tarjeta-foto-vacia', 'aria-hidden': 'true', texto: '👤' }),
          el('img', { alt: '', hidden: true, decoding: 'async' })
        ])) : el('span', { clase: 'tarjeta-icono', 'aria-hidden': 'true', texto: it.icono }),
        el('span', { clase: 'tarjeta-titulo', texto: it.titulo }),
        it.texto ? el('span', { clase: 'tarjeta-texto', texto: it.texto }) : null,
        (it.titulo === 'Mis notas y asistencia' || it.titulo === 'Mis clases y tareas') ?
          (indicadores[it.titulo] = el('span', { clase: 'tarjeta-indicador', 'aria-live': 'polite' })) : null,
        ins
      ]);
      b.addEventListener('click', function () { abrir(it.id, true); });
      rejilla.appendChild(b);
    });

    function pendientes() {
      items.forEach(function (it) {
        insignias[it.id].hidden = it.titulo !== 'Mi información' || it.sec.textContent.indexOf('Falta completar') === -1;
      });
    }
    function actualizarIndicadores() {
      if (fotoMenu) {
        var ficha = items.find(function (it) { return it.titulo === 'Mi información'; });
        var fotoFicha = ficha && ficha.sec.querySelector('.foto-marco img.foto-img');
        var foto = fotoMenu.querySelector('img');
        var ruta = fotoFicha && fotoFicha.src;
        if (ruta && foto.src !== ruta) { foto.onload = function () { foto.hidden = false; }; foto.onerror = function () { foto.hidden = true; }; foto.src = ruta; if (foto.complete && foto.naturalWidth) foto.hidden = false; }
        else if (!ruta && !foto.hidden) { foto.removeAttribute('src'); foto.hidden = true; }
      }
      var notas = items.find(function (it) { return it.titulo === 'Mis notas y asistencia'; });
      var tareas = items.find(function (it) { return it.titulo === 'Mis clases y tareas'; });
      if (notas) {
        var valores = Array.prototype.map.call(notas.sec.querySelectorAll('.materia-notas .promedio-final:not(.sin-nota) .pf-numero'), function (n) {
          return Number(String(n.textContent).trim().replace(',', '.'));
        }).filter(Number.isFinite);
        var resumenNotas = indicadores[notas.titulo];
        var promedio = valores.length && P.evaluacion ? P.evaluacion.formatear(P.evaluacion.promedio(valores)) : null;
        resumenNotas.replaceChildren(el('small', { texto: 'Promedio que llevas' }), el('strong', { texto: promedio || 'Sin notas' }), el('small', { texto: valores.length > 1 ? 'En '+valores.length+' materias · provisional' : 'Nota provisional' }));
      }
      if (tareas) {
        var resumenTareas = tareas.sec.querySelector('.resumen-progreso');
        var pendientes = resumenTareas && resumenTareas.querySelector('.progreso-pendiente strong');
        var entregadas = resumenTareas && resumenTareas.querySelector('.progreso-hecho strong');
        var indicador = indicadores[tareas.titulo];
        indicador.replaceChildren(
          el('span', { clase: 'indicador-tarea pendiente', texto: (pendientes ? pendientes.textContent : '0')+' pendientes' }),
          el('span', { clase: 'indicador-tarea entregada', texto: (entregadas ? entregadas.textContent : '0')+' entregadas' })
        );
      }
    }
    function mostrarMenu() {
      items.forEach(function (it) { it.sec.classList.add('oculta'); });
      pendientes();
      rejilla.hidden = false;
      barra.hidden = true;
    }
    function abrir(id, empujar) {
      var it = items[id];
      if (!it) { mostrarMenu(); return; }
      items.forEach(function (x) { x.sec.classList.toggle('oculta', x !== it); });
      rejilla.hidden = true;
      barra.hidden = false;
      tituloActual.textContent = it.titulo;
      if (empujar && P.actividad) { if(it.titulo === 'Mis notas y asistencia') P.actividad.registrar('notas'); if(it.titulo === 'Mis clases y tareas') P.actividad.registrar('tareas'); }
      if (empujar) { try { window.history.pushState({ est: id }, '', '#apartado-' + id); } catch (e) { /* sin historial */ } }
      window.scrollTo({ top: 0 });
    }
    function desdeHash() {
      var m = /^#apartado-(\d+)$/.exec(window.location.hash || '');
      if (m) { abrir(Number(m[1]), false); } else { mostrarMenu(); }
    }
    volver.addEventListener('click', function () {
      if (tituloActual.textContent === 'Mis clases y tareas' && !items.find(function(it){return it.titulo==='Mis clases y tareas'}).sec.dispatchEvent(new CustomEvent('portal2027-regresar-clase', { cancelable:true }))) return;
      try { window.history.pushState({}, '', window.location.pathname + window.location.search); } catch (e) { /* sin historial */ }
      mostrarMenu();
      window.scrollTo({ top: 0 });
      var primero = rejilla.querySelector('button');
      if (primero) primero.focus({ preventScroll: true });
    });
    window.addEventListener('popstate', desdeHash);

    zona.parentNode.insertBefore(rejilla, zona);
    zona.parentNode.insertBefore(barra, zona);
    actualizarIndicadores();
    new MutationObserver(actualizarIndicadores).observe(zona, { childList: true, subtree: true, characterData: true });
    desdeHash();
  }

  async function iniciar() {
    var info = await P.requerirRol(rol);
    if (info === null) { return; }
    if (info.error) { errorPantalla(info.error); return; }

    var nombreEstudiante = '';
    if (rol === 'estudiante') {
      try {
        var ficha = await P.db.from('portal2027_estudiantes').select('nombres,apellidos').eq('usuario_id', info.sesion.user.id).maybeSingle();
        if (!ficha.error && ficha.data) nombreEstudiante = [ficha.data.nombres, ficha.data.apellidos].filter(Boolean).join(' ').trim();
      } catch (e) { /* Nunca mostrar el nombre del perfil de autenticación como sustituto. */ }
    }
    limpiar();
    contenido.appendChild(cabecera(info, nombreEstudiante));
    var zona = el('div', { clase: 'secciones' });
    // Las secciones se cargan por separado: no mostrar la primera antes de crear el menú.
    if (rol === 'estudiante') zona.hidden = true;
    contenido.appendChild(zona);

    try {
      if (rol === 'administrador') {
        await P.renderAdmin(zona, info);
        await P.renderProfesoresAdmin(zona, info);
        await P.renderDocentesAdmin(zona, info);
        await P.renderEstudiantesAdmin(zona, info);
        await P.renderDocumentosAdmin(zona, info);
        await P.renderConfigAdmin(zona, info);
        await P.renderRespaldosAdmin(zona, info);
        if(P.renderActividad) await P.renderActividad(zona);
        menuSecciones(zona);
      } else if (rol === 'profesor') {
        zona.appendChild(await vistaProfesor(info));
        await P.renderEstudiantesProfesor(zona, info);
        if(P.renderActividad) await P.renderActividad(zona);
      } else if (rol === 'consejero') {
        await P.renderConsejeria(zona, info);
        await P.renderDocumentosConsejeria(zona, info);
        if(P.renderActividad) await P.renderActividad(zona);
      }
      else {
        if(P.actividad) P.actividad.registrar('ingreso');
        await P.renderEstudianteFicha(zona, info, function (nombre) {
          var saludo = contenido.querySelector('.panel-cabecera h1');
          if (saludo && nombre) saludo.textContent = 'Hola, ' + nombre;
        });
        await P.renderEstudianteAcademico(zona, info);
        await P.renderEstudianteClases(zona, info);
        menuEstudiante(zona);
        zona.hidden = false;
      }
    } catch (e) {
      zona.appendChild(el('p', { clase: 'mensaje error', role: 'alert', texto: P.traducirError(e) }));
      zona.hidden = false;
    }
  }

  iniciar();
})();
