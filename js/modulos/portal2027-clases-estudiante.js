/* portal2027-clases-estudiante.js — «Mis clases y tareas» (guía, etapa 5, parte B): panel del estudiante.
   Los datos llegan de portal2027_mis_clases (solo lo publicado para su grupo y su propia entrega).
   La entrega sube el archivo a su carpeta privada y luego registra la tanda con portal2027_entregar_tarea_archivos. */
(function () {
  'use strict';

  var P = window.portal2027;
  var el = P.el;
  var db = P.db;
  var C = P.clases;
  var F = P.archivos;

  async function consultar(q) { var r = await q; if (r.error) { throw r.error; } return r.data; }

  var ES_FOTO = /\.(jpe?g|png)$/i;
  var ICONO_ARCHIVO = { pdf: '📕', doc: '📝', docx: '📝', ppt: '📊', pptx: '📊', xls: '📗', xlsx: '📗', txt: '📄', mp4: '🎬', mov: '🎬', webm: '🎬' };

  function icono(nombre) { var m = /\.([A-Za-z0-9]+)$/.exec(nombre || ''); return (m && ICONO_ARCHIVO[m[1].toLowerCase()]) || '📎'; }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  function boton(texto, fn, extra) {
    return el('button', { clase: 'boton boton-secundario boton-chico' + (extra ? ' ' + extra : ''), type: 'button', texto: texto, onclick: fn });
  }

  // Los textos extensos se consultan bajo demanda, sin interpretar HTML de la base.
  function textoDesplegable(titulo, texto, clase, siempre) {
    var valor = String(texto || '');
    if (!valor.trim()) return null;
    var cuerpo = el('div', {clase: 'lectura-desplegable-texto ' + (clase || '')});
    valor.split(/(\*\*[^*\n]+\*\*)/g).forEach(function (parte) {
      if (!parte) return;
      cuerpo.appendChild(/^\*\*[^*\n]+\*\*$/.test(parte) ? el('strong', {texto: parte.slice(2,-2)}) : document.createTextNode(parte));
    });
    if (!siempre && valor.length <= 160 && valor.split('\n').length <= 3) return cuerpo;
    return el('details', {clase:'lectura-desplegable'}, [el('summary', {texto:titulo}), cuerpo]);
  }

  // ---- Fechas: «vence mañana» se entiende mejor que una fecha suelta ----
  function diasHasta(iso) {
    var d = new Date(iso); if (isNaN(d.getTime())) { return null; }
    var hoy = P.fechaAcademica(); hoy.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0);
    return Math.round((d.getTime() - hoy.getTime()) / 86400000);
  }
  function cuandoVence(iso) {
    var dias = diasHasta(iso);
    if (dias === null) { return ''; }
    if (dias === 0) { return 'hoy'; }
    if (dias === 1) { return 'mañana'; }
    if (dias > 1 && dias <= 6) { return 'en ' + dias + ' días'; }
    return 'el ' + new Date(iso).toLocaleDateString('es-PA', { day: 'numeric', month: 'short' });
  }
  function plazoInfo(t, entregada) {
    if (!t.fecha_limite) { return { texto: 'Sin fecha límite', clase: 'plazo' }; }
    var cuando = C.fechaHora(t.fecha_limite);
    if (entregada) { return { texto: '📅 Fecha límite: ' + cuando, clase: 'plazo' }; }
    if (new Date(t.fecha_limite).getTime() < P.instanteAcademico()) {
      return { texto: '⏰ Venció el ' + cuando + '. Si entregas ahora, quedará como tardía.', clase: 'plazo vencido' };
    }
    return { texto: '📅 Vence ' + cuandoVence(t.fecha_limite) + ' · ' + cuando, clase: 'plazo' + (diasHasta(t.fecha_limite) <= 1 ? ' urgente' : '') };
  }

  // ---- Fotos en mosaico: la miniatura se pide solo cuando está a la vista ----
  function cargarMiniatura(observado, img, bucket, ruta) {
    var pedida = false;
    img.addEventListener('error', function () { img.hidden = true; });
    function traer() {
      if (pedida) { return; } pedida = true;
      try {
        Promise.resolve(db.storage.from(bucket).createSignedUrl(ruta, 600)).then(function (r) {
          if (r && !r.error && r.data) { img.src = r.data.signedUrl; img.hidden = false; }
        }).catch(function () { /* sin vista previa */ });
      } catch (e) { /* sin vista previa */ }
    }
    if (window.IntersectionObserver) {
      var o = new window.IntersectionObserver(function (es) {
        if (es.some(function (x) { return x.isIntersecting; })) { o.disconnect(); traer(); }
      }, { rootMargin: '300px' });
      o.observe(observado);
    } else { traer(); }
  }

  function esFoto(x) { return !!x.archivo_ruta && ES_FOTO.test(x.archivo_nombre || '') && !x.eliminado_en; }
  // Los títulos que son solo el nombre del archivo (20250108_203825.jpg) no aportan: no se muestran.
  function pieFoto(x) {
    var t = (x.titulo || '').trim();
    if (!t || t === x.archivo_nombre || ES_FOTO.test(t)) { return ''; }
    return t;
  }

  function mosaico(fotos, bucket) {
    return el('ul', { clase: 'mosaico' }, fotos.map(function (x) {
      var img = el('img', { alt: '', hidden: true, decoding: 'async' });
      var foto = el('button', {
        clase: 'mosaico-foto', type: 'button', 'aria-label': 'Ver foto' + (pieFoto(x) ? ': ' + pieFoto(x) : ''),
        onclick: function () { C.visorImagenes(fotos, x, bucket); }
      }, [el('span', { clase: 'mosaico-vacio', 'aria-hidden': 'true', texto: '🖼️' }), img]);
      cargarMiniatura(foto, img, bucket, x.archivo_ruta);
      var pie = pieFoto(x);
      return el('li', null, [foto, pie ? el('span', { clase: 'mosaico-pie', texto: pie }) : null]);
    }));
  }

  // Archivos que no son fotos (PDF, Word, enlaces…): una fila compacta con un solo botón.
  function filaArchivo(x, aviso) {
    var acciones = [];
    var esEnlace = x.tipo === 'enlace' || (!x.archivo_ruta && x.enlace);
    if (x.archivo_ruta) {
      var b = boton('Abrir', async function () {
        try { await C.abrir(C.BUCKET_MATERIALES, x.archivo_ruta); }
        catch (e) { aviso('No se pudo abrir el archivo. ' + C.textoError(e), 'error'); }
      }, 'boton-abrir');
      b.title = x.archivo_nombre || x.titulo || '';
      acciones.push(b);
    }
    var audio = C.esAudioEnlace(x);
    var enlace = C.enlace(audio ? C.audioDescarga(x.enlace) : x.enlace, audio ? '⬇ Descargar audio MP3' : esEnlace && !x.archivo_ruta ? 'Abrir enlace' : 'Enlace');
    if (enlace) { enlace.className += ' boton-abrir'; acciones.push(enlace); }
    var sub = x.descripcion || (x.archivo_nombre && x.archivo_nombre !== x.titulo ? x.archivo_nombre : '');
    return el('li', { clase: 'archivo-fila' }, [
      el('span', { clase: 'archivo-icono', 'aria-hidden': 'true', texto: audio ? '🎵' : esEnlace && !x.archivo_ruta ? '🔗' : icono(x.archivo_nombre) }),
      el('div', { clase: 'archivo-info' }, [el('strong', { texto: x.titulo || x.archivo_nombre || 'Archivo' }), sub ? textoDesplegable('Ver descripción', sub, 'archivo-descripcion', false) : null]),
      el('div', { clase: 'archivo-acciones' }, acciones)
    ]);
  }

  // Fotos arriba (mosaico) y el resto como filas. Devuelve una lista de nodos.
  function recursos(lista, aviso) {
    var fotos = C.ordenarFotos(lista.filter(esFoto));
    var otros = lista.filter(function (x) { return !esFoto(x); });
    fotos.forEach(function (x) { if (x.enlace) { otros.push({ titulo: x.titulo, enlace: x.enlace, tipo: 'enlace' }); } });
    var salida = [];
    if (fotos.length) { salida.push(mosaico(fotos, C.BUCKET_MATERIALES)); }
    if (otros.length) { salida.push(el('ul', { clase: 'archivos-lista' }, otros.map(function (x) { return filaArchivo(x, aviso); }))); }
    return salida;
  }

  P.renderEstudianteClases = async function (zona) {
    var sec = el('section', { clase: 'bloque clases-alumno-ux' }, [el('h2', { texto: 'Mis clases y tareas' })]);
    zona.appendChild(sec);

    var mats = await consultar(db.from('portal2027_matriculas').select('anio_id,anio:portal2027_anios(anio)'));
    mats = mats.filter(function (m) { return m.anio; }).sort(function (a, b) { return b.anio.anio - a.anio.anio; });
    if (mats.length === 0) { sec.appendChild(el('p', { clase: 'vacio-texto', texto: 'Todavía no tienes una matrícula registrada.' })); return; }
    var trims = await consultar(db.from('portal2027_trimestres').select('id,numero').eq('anio_id', mats[0].anio_id).order('numero'));
    if (trims.length === 0) { sec.appendChild(el('p', { clase: 'vacio-texto', texto: 'Este año no tiene trimestres.' })); return; }

    var sel = el('select', { 'aria-label': 'Trimestre' }, trims.map(function (t) { return el('option', { value: t.id, texto: 'Trimestre ' + t.numero }); }));
    var msg = el('p', { clase: 'mensaje aviso-fijo', role: 'status', 'aria-live': 'polite', hidden: true });
    var resumen = el('div', { clase: 'resumen-tareas', hidden: true });
    var cont = el('div', { clase: 'clases-contenido' });
    sec.appendChild(el('div', { clase: 'clases-barra' }, [resumen, el('label', { clase: 'selector-trimestre' }, ['Trimestre', sel])]));
    sec.appendChild(msg);
    sec.appendChild(cont);

    function aviso(texto, tipo) { msg.textContent = texto; msg.className = 'mensaje aviso-fijo ' + (tipo || 'info'); msg.hidden = !texto; }

    var entregaOcupada = false;
    function formEntrega(t, matriculaId) {
      var en = t.entrega, items = [], preparando = false, bloqueada = false, comentarioEnviado = null;
      var archivo = el('input', { type: 'file', accept: C.ACEPTAR, multiple: true, clase: 'archivo-oculto' });
      var coment = el('input', { type: 'text', maxlength: '1000', placeholder: 'Ej.: me costó el ejercicio 3' });
      var enviar = el('button', { clase: 'boton-entregar', type: 'submit', texto: 'Reintentar entrega', hidden: true });
      var lista = el('ul', { clase: 'fotos-previas', hidden: true });
      var progreso = el('progress', { max: '1', value: '0', hidden: true, 'aria-label': 'Archivos preparados para entregar' });
      var estadoEntrega = el('p', { role: 'status', 'aria-live': 'polite' });
      var selector = el('label', { clase: 'selector-archivos' }, [
        el('span', { clase: 'selector-icono', 'aria-hidden': 'true', texto: '📷' }),
        el('span', { clase: 'selector-texto' }, [
          el('strong', { texto: en ? 'Elegir otras fotos o un video' : 'Elegir fotos, un video o un documento' }),
          el('small', { texto: 'Hasta 15 fotos JPG/PNG, o 1 video MP4/MOV/WEBM (máx. ' + (F.VIDEO.maxBytes / 1048576) + ' MB), o un documento (máx. ' + F.maxMB('entregas') + ' MB)' })
        ]),
        archivo
      ]);
      var f = el('form', { clase: 'formulario-clases formulario-entrega' }, [
        el('h5', { clase: 'entrega-titulo-form', texto: en ? 'Cambiar mi entrega' : 'Entrega tu tarea' }),
        selector,
        en ? el('p', { clase: 'bloque-ayuda', texto: 'Si entregas de nuevo, estos archivos reemplazan todo lo de tu entrega actual.' }) : null,
        el('p', { clase: 'bloque-ayuda ayuda-video', texto: '🎬 Video: grábalo horizontal, de 1 a 3 minutos y en calidad 720p para que pese poco. Si tu teléfono lo guarda más grande de ' + (F.VIDEO.maxBytes / 1048576) + ' MB, recórtalo antes de subirlo.' }),
        lista, el('label', { clase: 'campo-comentario' }, ['Comentario (opcional)', coment]), enviar, progreso, estadoEntrega
      ]);
      function dibujarFotos() {
        lista.textContent = ''; lista.hidden = items.length === 0;
        items.forEach(function (it) {
          var miniatura;
          if (ES_FOTO.test(it.original.name)) {
            miniatura = el('img', { clase: 'prev-img', alt: 'Vista previa de ' + it.original.name });
            var url = URL.createObjectURL(it.final || it.original);
            miniatura.onload = miniatura.onerror = function () { URL.revokeObjectURL(url); };
            miniatura.src = url;
          } else {
            miniatura = el('span', { clase: 'prev-icono', 'aria-hidden': 'true', texto: icono(it.original.name) });
          }
          var quitar = boton('Quitar', function () { items = items.filter(function (x) { return x !== it; }); dibujarFotos(); }, 'prev-quitar');
          quitar.disabled = preparando || entregaOcupada || bloqueada;
          lista.appendChild(el('li', { clase: it.error ? 'prev-item con-error' : 'prev-item' }, [miniatura, el('div', { clase: 'prev-info' }, [
            el('strong', { texto: it.original.name }),
            el('small', { texto: it.error || (it.subida ? 'Subido; pendiente de confirmar la entrega' : 'Listo para enviar ✓') }),
            !it.error && it.final ? el('small', { texto: 'Pesa ' + F.peso(it.final.size) }) : null
          ]), F.esPDF(it.original) ? F.detalleArchivo(it.original, 'entregas') : null, quitar]));
        });
      }
      archivo.addEventListener('change', async function () {
        if (entregaOcupada || preparando || bloqueada) { return; }
        var elegidas = Array.prototype.slice.call(archivo.files || []); archivo.value = '';
        if (!elegidas.length) { return; }
        var todas = items.map(function (it) { return it.original; }).concat(elegidas);
        if (todas.length > 15) { aviso('Puedes adjuntar hasta 15 fotos.', 'error'); return; }
        if (todas.length > 1 && todas.some(function (a) { return !/\.(jpe?g|png)$/i.test(a.name); })) {
          aviso('Para enviar varios archivos, elige solo fotos JPG o PNG. Los videos y documentos se entregan de uno en uno.', 'error'); return;
        }
        preparando = true; entregaOcupada = true; archivo.disabled = true; sel.disabled = true; enviar.disabled = true;
        estadoEntrega.textContent = 'Preparando los archivos…';
        try {
          for (var i = 0; i < elegidas.length; i++) {
            var it = { original: elegidas[i], final: null, ruta: null, subida: false, error: '' };
            items.push(it);
            try {
              it.final = await C.reducirImagen(it.original);
              var v = C.validar(it.final, 'entregas'); if (v.error) { throw new Error(v.error); }
            } catch (e) {
              console.error('Preparar adjunto', it.original.name, e);
              it.error = F.errorTamano(it.final || it.original, 'entregas') || 'No se pudo preparar. Quite este archivo y elija otro de los formatos permitidos.';
            }
            dibujarFotos();
          }
          estadoEntrega.textContent = items.some(function (it) { return it.error; }) ? 'Quita los archivos con errores para continuar.' : 'Archivos preparados. Guardando la entrega automáticamente…';
        } finally {
          preparando = false; entregaOcupada = false; archivo.disabled = false; sel.disabled = false; enviar.disabled = false; dibujarFotos();
          if (items.length && items.every(function (it) { return !!it.final && !it.error; })) { f.requestSubmit(); }
        }
      });
      f.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        if (bloqueada === 'conflicto') { return; }
        if (preparando || entregaOcupada) { aviso('Espere a que termine la preparación o subida actual.', 'info'); return; }
        if (!items.length) { aviso('Elige al menos una foto o un documento.', 'error'); return; }
        if (items.some(function (it) { return !it.final || (!it.ruta && it.error); })) { aviso('Quita los archivos que no se pudieron preparar antes de entregar.', 'error'); return; }
        entregaOcupada = true; bloqueada = true;
        if (comentarioEnviado === null) { comentarioEnviado = coment.value; }
        var controles = Array.prototype.slice.call(sec.querySelectorAll('button,input,select,textarea'));
        var previos = controles.map(function (c) { var d = c.disabled; c.disabled = true; return d; });
        progreso.hidden = false; progreso.max = items.length; progreso.value = 0;
        var recibida = false;
        try {
          for (var i = 0; i < items.length; i++) {
            var it = items[i];
            estadoEntrega.textContent = (i + 1) + ' de ' + items.length + ': ' + it.original.name + (F.esVideo(it.final) ? ' · Subiendo el video, puede tardar unos minutos. No cierres esta página.' : '');
            if (!it.subida) {
              try {
                if (!it.ruta) {
                  it.ruta = t.id + '/' + matriculaId + '/' + Date.now() + '-' +
                    (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : Math.random().toString(36).slice(2)) + '-' + C.nombreSeguro(it.final.name);
                }
                var v = C.validar(it.final, 'entregas'); if (v.error) { throw new Error(v.error); }
                var s = await db.storage.from(C.BUCKET_ENTREGAS).upload(it.ruta, it.final, { contentType: v.tipo, cacheControl: '0', upsert: false });
                if (s.error) {
                  // Si se perdió la respuesta de una subida confirmada, reutiliza la misma ruta.
                  var existe = await db.storage.from(C.BUCKET_ENTREGAS).createSignedUrl(it.ruta, 60);
                  if (existe.error || !existe.data) { throw s.error; }
                }
                it.subida = true; it.error = '';
              } catch (e) { console.error('Subir adjunto', it.original.name, e); it.error = 'No se pudo subir. Inténtalo de nuevo cuando tengas conexión.'; }
            }
            progreso.value = i + 1; dibujarFotos();
          }
          if (items.some(function (it) { return !it.subida; })) {
            estadoEntrega.textContent = 'Tu entrega todavía no se registró. Vuelve a intentarlo: se conservan los archivos ya subidos.';
            enviar.textContent = 'Reintentar entrega'; enviar.hidden = false; return;
          }
          estadoEntrega.textContent = 'Confirmando la entrega…';
          var g = await db.rpc('portal2027_entregar_tarea_archivos', {
            p_tarea: t.id, p_archivos: items.map(function (it) { return { ruta: it.ruta, nombre: it.final.name.slice(0, 200) }; }),
            p_comentario: comentarioEnviado, p_version: en ? en.version : null
          });
          if (g.error) { throw g.error; }
          recibida = true;
          estadoEntrega.textContent = 'Entrega recibida.';
          var actualizada = await cargar();
          if (!actualizada) { aviso('Tu entrega se guardó, pero la pantalla no se actualizó. Recarga la página para verla.', 'info'); return; }
          aviso(g.data && g.data.tardia ? 'Entrega recibida. Quedó marcada como tardía.' : 'Entrega recibida.', 'ok');
        } catch (e) {
          console.error('Confirmar entrega', e);
          if (recibida) { aviso('Tu entrega se guardó, pero la pantalla no se actualizó. Recarga la página para verla.', 'info'); }
          else if (/CONFLICTO|ya fue revisada/i.test((e && e.message) || '')) {
            estadoEntrega.textContent = 'Tu entrega cambió o el profesor ya la revisó. Recarga para ver su estado antes de volver a enviarla.';
            enviar.textContent = 'Recargar entrega'; enviar.hidden = false;
            enviar.onclick = function () { if (!entregaOcupada) { cargar(); } };
            // El próximo clic recarga; no vuelve a registrar una versión anterior.
            f.onsubmit = function (evento) { evento.preventDefault(); };
            bloqueada = 'conflicto';
          } else {
            estadoEntrega.textContent = 'No se pudo confirmar tu entrega. Inténtalo otra vez: no hace falta subir los archivos de nuevo.';
            enviar.textContent = 'Reintentar entrega'; enviar.hidden = false;
          }
        } finally {
          entregaOcupada = false;
          controles.forEach(function (c, i) { c.disabled = previos[i]; });
          archivo.disabled = recibida; coment.disabled = recibida; enviar.disabled = recibida;
          if (bloqueada === 'conflicto') { enviar.type = 'button'; }
          dibujarFotos();
        }
      });
      return f;
    }

    // «Tu entrega»: fotos en miniatura y un botón por archivo.
    function vistaEntrega(en) {
      var adjuntos = Array.isArray(en.archivos) && en.archivos.length ? en.archivos : [{ ruta: en.archivo_ruta, nombre: en.archivo_nombre }];
      var fotos = adjuntos.filter(function (a) { return ES_FOTO.test(a.nombre || ''); }).map(function (a) {
        return { id: a.ruta, titulo: a.nombre, archivo_ruta: a.ruta, archivo_nombre: a.nombre };
      });
      function abrirArchivo(a) {
        var foto = fotos.filter(function (x) { return x.archivo_ruta === a.ruta; })[0];
        if (foto && C.visorImagenes) { C.visorImagenes(fotos, foto, C.BUCKET_ENTREGAS); return; }
        return C.abrir(C.BUCKET_ENTREGAS, a.ruta).catch(function (e) {
          console.error('Abrir adjunto', e); aviso('No se pudo abrir el archivo. Inténtalo de nuevo.', 'error');
        });
      }
      var lista = el('ul', { clase: 'mosaico mosaico-entrega' }, adjuntos.map(function (a) {
        var miniatura = null;
        if (ES_FOTO.test(a.nombre || '')) {
          var img = el('img', { alt: '', hidden: true, decoding: 'async' });
          miniatura = el('div', { clase: 'mosaico-foto mosaico-quieta', 'aria-hidden': 'true', onclick: function () { abrirArchivo(a); } }, [el('span', { clase: 'mosaico-vacio', texto: '🖼️' }), img]);
          cargarMiniatura(miniatura, img, C.BUCKET_ENTREGAS, a.ruta);
        } else {
          miniatura = el('div', { clase: 'mosaico-foto mosaico-quieta', 'aria-hidden': 'true' }, [el('span', { clase: 'mosaico-vacio', texto: icono(a.nombre) })]);
        }
        return el('li', null, [miniatura, boton('Abrir ' + a.nombre, function () { return abrirArchivo(a); }, 'mosaico-boton')]);
      }));
      var videos = adjuntos.filter(function (a) { return C.esVideo(a.nombre); }).map(function (a) {
        return el('div', { clase: 'entrega-video-bloque' }, [el('p', { clase: 'bloque-ayuda', texto: '🎬 ' + a.nombre }), C.reproductor(C.BUCKET_ENTREGAS, a.ruta, a.nombre)]);
      });
      return el('div', { clase: 'entrega-hecha' }, [
        el('p', { clase: 'entrega-titulo', texto: 'Tu entrega · ' + plural(adjuntos.length, 'archivo', 'archivos') + (en.entregada_en ? ' · ' + C.fechaHora(en.entregada_en) : '') }),
        lista,
        videos.length ? el('div', { clase: 'entrega-videos' }, videos) : null,
        en.comentario ? textoDesplegable('Ver mi comentario', 'Tu comentario: ' + en.comentario, 'bloque-ayuda', false) : null,
        en.comentario_profesor ? textoDesplegable('💬 Ver comentario del profesor', 'Comentario del profesor: ' + en.comentario_profesor, 'nota-profe', false) : null
      ]);
    }

    function estadoTarea(en) {
      if (!en) { return { texto: 'Por entregar', clase: 'estado-pendiente' }; }
      if (en.estado === 'revisada') { return { texto: 'Revisada ✓', clase: 'estado-revisada' }; }
      return en.tardia ? { texto: 'Entregada (tardía)', clase: 'estado-tardia' } : { texto: 'Entregada ✓', clase: 'estado-entregada' };
    }

    function lecturaEvaluada(t) {
      var box = el('div', {clase:'bloque'}), texto = t.instrucciones.split('\n').slice(1).join('\n'), palabras = texto.trim().split(/\s+/), spans = [], rec, inicio, resultado, activo = false;
      var estado = el('p',{role:'status',texto:'Permite el micrófono. La voz puede procesarse por el proveedor del navegador; la nota es estimada.'});
      var cuerpo = el('p',{style:'font-size:1.25rem;line-height:2'});
      palabras.forEach(function(w){var sp=el('span',{texto:w+' '}); spans.push(sp); cuerpo.appendChild(sp);});
      var normal = function(w){return w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');};
      var guardar = el('button',{type:'button',clase:'boton',texto:'Reintentar guardar',hidden:true});
      async function enviar(){guardar.disabled=true; try {var r=await db.rpc('portal2027_guardar_lectura',resultado); if(r.error)throw r.error; estado.textContent=r.data.detalle+' · Guardada en la libreta'; guardar.hidden=true; iniciar.disabled=true; abrir.disabled=true; cerrar.onclick=function(){dialogo.close();cargar();};}catch(e){estado.textContent='No se guardó: '+(e.message||e);guardar.hidden=false;}finally{guardar.disabled=false;}}
      guardar.onclick=enviar;
      var dialogo=el('dialog',{clase:'lectura-pantalla'});
      var abrir=el('button',{type:'button',clase:'boton boton-principal',texto:'🎤 Comenzar lectura'});
      var cerrar=el('button',{type:'button',clase:'boton',texto:'Volver a tareas'});
      var iniciar=el('button',{type:'button',clase:'boton boton-principal',texto:'🎤 Comenzar lectura'});
      var detener=el('button',{type:'button',clase:'boton',texto:'Finalizar lectura',disabled:true});
      var leidas=0, correctas=0;
      function finalizar(){if(!activo)return; activo=false; detener.disabled=true; try{rec.stop();}catch(e){} if(!inicio||!correctas){estado.textContent='No se reconoció lectura. Intenta nuevamente.';iniciar.disabled=false;return;} resultado={p_tarea:t.id,p_seg:Math.max(2,(Date.now()-inicio)/1000),p_leidas:leidas,p_correctas:correctas};estado.textContent='Guardando nota…';enviar();}
      detener.onclick=finalizar;
      iniciar.onclick=function(){var SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR||!window.isSecureContext){estado.textContent='Abre el portal HTTPS en Chrome o Safari compatible.';return;} rec=new SR();rec.lang='es-PA';rec.continuous=true;rec.interimResults=true;inicio=0;leidas=0;correctas=0;activo=true;iniciar.disabled=true;detener.disabled=false;spans.forEach(function(s){s.style.background='';});
      rec.onresult=function(e){if(!activo)return;var voz=[];for(var i=0;i<e.results.length;i++)voz=voz.concat(e.results[i][0].transcript.trim().split(/\s+/));if(!inicio&&voz.length)inicio=Date.now();var p=0,c=0, marcas=[];voz.forEach(function(w){w=normal(w);if(!w||p>=palabras.length)return;for(var k=0;k<4&&p+k<palabras.length;k++){if(w===normal(palabras[p+k])){for(var j=0;j<k;j++)marcas[p+j]='red';p+=k;marcas[p++]='green';c++;return;}}});leidas=p;correctas=c;spans.forEach(function(s,i){s.style.background=marcas[i]==='green'?'#bbf7d0':marcas[i]==='red'?'#fecaca':'';});estado.textContent=p+' de '+palabras.length+' palabras reconocidas';if(p===palabras.length)finalizar();};
      rec.onerror=function(e){if(!activo)return;activo=false;iniciar.disabled=false;detener.disabled=true;estado.textContent='Micrófono: '+e.error+'. Intenta nuevamente.';};rec.onend=function(){if(activo){activo=false;iniciar.disabled=false;detener.disabled=true;estado.textContent='El reconocimiento se interrumpió. Intenta nuevamente.';}};try{rec.start();}catch(e){activo=false;iniciar.disabled=false;detener.disabled=true;estado.textContent=e.message;}};
      cerrar.onclick=function(){if(activo){activo=false;try{rec.abort();}catch(e){} iniciar.disabled=false;detener.disabled=true;}dialogo.close();};
      dialogo.addEventListener('cancel',function(e){e.preventDefault();cerrar.click();});
      abrir.onclick=function(){dialogo.showModal();iniciar.click();};
      dialogo.append(el('header',{clase:'lectura-barra'},[cerrar,el('strong',{texto:t.titulo})]),cuerpo,el('footer',{clase:'lectura-controles'},[iniciar,detener,estado,guardar]));
      box.append(abrir,dialogo);return box;
    }
    // Etapa 3: «¿Qué se evaluará?» (rúbrica) y, ya calificada, la nota y el nivel donde quedó.
    function bloqueEvaluacion(t) {
      var ev = t.evaluacion;
      if (!ev) { return null; }
      var niveles = Array.isArray(ev.rubrica) ? ev.rubrica : [];
      var nota = (ev.nota === null || ev.nota === undefined || isNaN(Number(ev.nota))) ? null : Number(ev.nota);
      var idx = niveles.length && nota !== null ? C.nivelRubrica(niveles, nota) : -1;
      var partes = [];
      if (nota !== null) {
        partes.push(el('p', { clase: 'mi-nota-tarea' }, [
          '⭐ Tu nota: ', el('strong', { texto: nota.toFixed(1) + ' / 5' }),
          idx >= 0 ? ' · Nivel: ' : null, idx >= 0 ? el('strong', { texto: niveles[idx].nombre }) : null
        ]));
        if (idx >= 0 && niveles[idx].descripcion) { partes.push(textoDesplegable('Ver descripción de tu nivel', niveles[idx].descripcion, 'mi-nivel-detalle', false)); }
      } else if (t.vale_nota) {
        partes.push(el('p', { clase: 'mi-nota-tarea mi-nota-pendiente', texto: 'Tu nota: todavía sin calificar' }));
      }
      if (niveles.length) {
        // Cerrada inicialmente; el estudiante decide cuándo consultarla.
        var detalles = el('details', { clase: 'que-se-evaluara' }, [
          el('summary', { texto: '📋 Ver rúbrica: qué se evaluará' }),
          C.tablaRubricaEstudiante(niveles, idx)
        ]);
        partes.push(detalles);
      }
      return partes.length ? el('div', { clase: 'evaluacion-tarea' }, partes) : null;
    }

    function contenidoTarea(t, matriculaId) {
      if (/^FICHA2027:/.test(t.instrucciones || '')) {
        var b=el('button',{type:'button',clase:'boton',texto:'Completar mi información'});
        b.addEventListener('click',function(){window.location.hash='apartado-0';window.dispatchEvent(new Event('popstate'));});
        return el('li',{clase:'tarea-tarjeta'},[el('h3',{texto:'Tarea '+t._n+' · '+t.titulo}),el('p',{texto:'Apreciación 1 · '+(t.notaFicha==null?'Pendiente':Number(t.notaFicha).toFixed(1)+' / 5')}),textoDesplegable('📝 Ver instrucciones', t.instrucciones.replace(/^FICHA2027: /,''), 'tarea-instrucciones', true),b]);
      }
      var en = t.entrega, est = estadoTarea(en), plazo = plazoInfo(t, !!en);
      if (/^PRACTICA:\d+\n/.test(t.instrucciones || '')) {
        return el('li',{clase:'tarea-tarjeta'},[el('h3',{texto:'🤖 Tarea '+t._n+' · '+t.titulo}),
          textoDesplegable('📝 Ver instrucciones', 'Conversa con el tutor, aclara dudas y practica usando el PDF de la clase. Debes contestar bien al menos '+t.instrucciones.split('\n')[0].split(':')[1]+' preguntas; tu nota de 1 a 5 entra a la apreciación de la semana.', 'tarea-instrucciones', true),
          en ? el('p',{texto:en.comentario || 'Práctica completada'}) : P.practicaChat(t, cargar)]);
      }
      if (/^LECTURA:\d+\n/.test(t.instrucciones || '')) return el('li',{clase:'tarea-tarjeta'},[el('h3',{texto:'🎤 Tarea '+t._n+' · '+t.titulo}), en ? el('p',{texto:en.comentario || 'Lectura entregada'}) : lecturaEvaluada(t)]);
      var hijos = [
        t._n ? el('span', { clase: 'tarea-numero', texto: 'Tarea ' + t._n }) : null,
        el('div', { clase: 'tarea-cabecera' }, [el('strong', { clase: 'tarea-titulo', texto: t.titulo }), el('span', { clase: 'estado ' + est.clase, texto: est.texto })]),
        el('p', { clase: 'tarea-meta' }, [el('span', { clase: plazo.clase, texto: plazo.texto }), t.vale_nota ? el('span', { clase: 'vale-nota', texto: '⭐ Cuenta para la nota' }) : null, el('span', { clase: 'plazo', texto: t.ambito === 'casa' ? '🏠 En casa' : '🏫 En el salón' })]),
        textoDesplegable('📝 Ver instrucciones', t.instrucciones, 'tarea-instrucciones', true),
        bloqueEvaluacion(t)
      ];
      var anexos = Array.isArray(t.adjuntos) ? t.adjuntos : [];
      if (anexos.length) {
        hijos.push(el('div', { clase: 'adjuntos-tarea' }, [el('h4', { texto: '📎 Material de la tarea' })].concat(recursos(anexos, aviso))));
      }
      if (en) { hijos.push(vistaEntrega(en)); }
      if (!en || en.estado === 'entregada') { hijos.push(formEntrega(t, matriculaId)); }
      return el('li', { clase: 'tarea-tarjeta ' + est.clase }, hijos);
    }

    // Una práctica libre no equivale a una evaluación registrada.
    function notaDuelo(t) {
      var n = t.evaluacion && t.evaluacion.nota;
      return n != null && n !== '' && Number.isFinite(Number(n)) && Number(n) >= 0 && Number(n) <= 5 ? Number(n) : null;
    }
    function dueloEvaluado(t) {
      return /^DUELO2027:/.test(t.instrucciones || '') && !/^DUELO2027:\s*PRACTICA/i.test(t.instrucciones || '');
    }
    function marcarDueloRevisado(t, notas) {
      if (!dueloEvaluado(t) || !notas.length || notas.some(function(n){return n === null;})) return t;
      return Object.assign({}, t, {notaCircuito: Math.round(notas.reduce(function(a,b){return a+b;},0)/notas.length*10)/10, entrega:Object.assign({},t.entrega,{estado:'revisada'})});
    }

    // Las etapas de un circuito comparten el prefijo que usa el creador de juegos.
    function agruparCircuitos(tareas) {
      var grupos = new Map(), salida = [];
      tareas.forEach(function(t) {
        var m = /^DUELO2027:/.test(t.instrucciones || '') && /^(.*) · (\d+)\. (.+)$/.exec(t.titulo || '');
        if (!m) { salida.push(t); return; }
        var clave = JSON.stringify([t.clase_id, t.ambito || 'salon', m[1]]);
        if (!grupos.has(clave)) { var g = { etapas: [], titulo: m[1] }; grupos.set(clave,g); salida.push(g); }
        grupos.get(clave).etapas.push({ tarea:t, numero:Number(m[2]) });
      });
      return salida.map(function(g) {
        if (!g.etapas) return marcarDueloRevisado(g,[notaDuelo(g)]);
        g.etapas.sort(function(a,b){return a.numero-b.numero;});
        var etapas=g.etapas.map(function(x){return x.tarea;});
        return marcarDueloRevisado(Object.assign({}, etapas[0], {titulo:g.titulo, circuitoIds:etapas.map(function(t){return t.id;}), circuitoEtapas:new Set(g.etapas.map(function(x){return x.numero;})).size, entrega:etapas.every(function(t){return !!t.entrega;})?etapas[0].entrega:null}), etapas.map(notaDuelo));
      });
    }

    function tarjetaTarea(t, matriculaId) {
      var estado=estadoTarea(t.entrega);
      if (/^FICHA2027:/.test(t.instrucciones || '') && t.notaFicha != null) estado={texto:'Calificada · '+Number(t.notaFicha).toFixed(1)+' / 5',clase:'estado-revisada'};
      if (/^DUELO2027:/.test(t.instrucciones || '')) {
        var soloPractica = !dueloEvaluado(t), revisada = t.entrega && t.entrega.estado === 'revisada';
        var titulo = 'Tarea '+String(t._n || 1).padStart(2,'0')+' · '+t.titulo;
        var practica = el('a',{clase:'boton '+(soloPractica ? 'boton-principal' : 'boton-secundario boton-practica-opcional'),texto:'Practicar sin calificación',href:'../duelo-cientifico.html?tarea='+encodeURIComponent(t.id)+'&practica=1',target:'_blank',rel:'noopener'});
        return el('li',{clase:'tarea-fila tarea-compacta '+estado.clase,'data-tarea':t.id},[
          el('details',{clase:'tarea-tarjeta duelo-tarjeta'+(revisada?' duelo-revisada':'')},[
            el('summary',{clase:'tarea-cabecera'},[el('strong',{clase:'tarea-titulo',texto:(revisada?'✓ ':'')+titulo}),el('span',{clase:'estado '+estado.clase,texto:revisada?'Revisada ✓':soloPractica?'Práctica':t.entrega?estado.texto:'Por realizar'})]),
            revisada ? el('p',{clase:'duelo-nota',texto:'Ejercicio completado'+(t.notaCircuito!=null?' · Nota: '+t.notaCircuito.toFixed(1)+' / 5.0':'')}) : el('p',{texto:t.circuitoIds ? t.circuitoEtapas+' etapas de aprendizaje' : 'Ejercicio interactivo'}),
            el('div',{clase:'duelo-accion'},[practica,el('small',{texto:'Intentos ilimitados · No requiere código'})]),
            soloPractica || revisada ? null : el('div',{clase:'duelo-accion'},[el('a',{clase:'boton boton-principal',texto:'Realizar ejercicio evaluado',href:'../duelo-cientifico.html?tarea='+encodeURIComponent(t.id)+(t.circuitoIds?'&etapas='+encodeURIComponent(t.circuitoIds.join(',')):''),target:'_blank',rel:'noopener'}),el('small',{texto:'Requiere código del docente'})])
          ])
        ]);
      }
      var contenido=contenidoTarea(t,matriculaId);
      var detalle=el('details',{clase:'tarea-desplegable tarea-compacta-detalle'},[
        el('summary',null,[el('strong',{texto:'Tarea '+String(t._n || 1).padStart(2,'0')+' · '+t.titulo}),el('span',{clase:'estado '+estado.clase,texto:estado.texto})])
      ]);
      var cuerpo=el('ul',{clase:'tarea-contenido'},[contenido]);
      detalle.appendChild(cuerpo);
      return el('li',{clase:'tarea-fila tarea-compacta '+estado.clase,'data-tarea':t.id},[detalle]);
    }

    function contarTareas(tareas) {
      var obligatorias = tareas.filter(function(t) { return !/^DUELO2027:\s*PRACTICA/i.test(t.instrucciones || ''); });
      var hechas = obligatorias.filter(function(t) { return !!t.entrega; }).length;
      return { pendientes: obligatorias.length - hechas, hechas: hechas, total: obligatorias.length };
    }
    function indicadores(c) {
      return [el('span', {clase:'pill pill-pendiente', texto:c.pendientes+' pendientes'}),
        el('span', {clase:'pill pill-ok', texto:c.hechas+' realizadas'})];
    }
    function resumirPendientes(datos) {
      var todas = datos.materias.reduce(function(a,m){return a.concat(m.tareas);}, []);
      var c = contarTareas(todas);
      var porcentaje = c.total ? Math.round(c.hechas/c.total*100) : 0;
      resumen.hidden = false;
      resumen.className = 'resumen-tareas resumen-progreso';
      resumen.textContent = '';
      resumen.appendChild(el('div',{clase:'progreso-cifras'},[
        el('span',{clase:'progreso-pendiente'},[el('strong',{texto:String(c.pendientes)}),' Pendientes']),
        el('span',{clase:'progreso-hecho'},[el('strong',{texto:String(c.hechas)}),' Realizadas']),
        el('span',{clase:'progreso-total'},[el('strong',{texto:String(c.total)}),' Total'])
      ]));
      resumen.appendChild(el('progress',{max:100,value:porcentaje,'aria-label':'Progreso de tareas'}));
      resumen.appendChild(el('small',{texto:c.total ? porcentaje+'% completado' : 'Sin tareas obligatorias publicadas'}));
      var pend = todas.filter(function(t){return !t.entrega && !/^DUELO2027:\s*PRACTICA/i.test(t.instrucciones || '');});
      var vencidas = pend.filter(function(t){return t.fecha_limite && new Date(t.fecha_limite).getTime() < P.instanteAcademico();}).length;
      var proximas = pend.filter(function(t){return t.fecha_limite && new Date(t.fecha_limite).getTime() >= P.instanteAcademico();}).sort(function(a,b){return new Date(a.fecha_limite)-new Date(b.fecha_limite);});
      if(vencidas || proximas.length) resumen.appendChild(el('small',{clase:'progreso-plazo',texto:(vencidas ? vencidas+' vencidas' : '')+(vencidas && proximas.length ? ' · ' : '')+(proximas.length ? 'Próxima vence '+cuandoVence(proximas[0].fecha_limite) : '')}));
    }

    var pestanasElegidas = new Map();
    var pantallaActual = 'inicio', pantallas = new Map();
    // Las pantallas son hermanas, no cajas dentro de cajas. Se conservan los nodos
    // originales (formularios, archivos, eventos y funciones de calificación).
    function navegarPantallas() {
      if (typeof cont.querySelectorAll !== 'function' || typeof cont.matches !== 'function') return;
      var materias = Array.from(cont.children), anterior = pantallaActual;
      pantallas = new Map();
      function crear(id, padre, titulo, detalle) {
        var vista = el('section', {clase:'p27-pantalla', hidden:true, 'aria-label':titulo});
        if (padre !== null) {
          vista.appendChild(el('header',{clase:'p27-pantalla-barra'},[
            el('button',{type:'button',clase:'p27-regresar',texto:'← Regresar',onclick:function(){mostrarPantalla(padre,true);}}),
            el('div',null,[el('small',{texto:detalle || 'Mis clases y tareas'}),el('h3',{texto:titulo,tabindex:'-1'})])
          ]));
        }
        var cuerpo = el('div',{clase:'p27-pantalla-cuerpo'});
        vista.appendChild(cuerpo); cont.appendChild(vista);
        pantallas.set(id,{vista:vista,cuerpo:cuerpo,padre:padre});
        return cuerpo;
      }
      function enlace(destino,id,titulo,sub,nodos) {
        var b=el('button',{type:'button',clase:'p27-opcion',onclick:function(){mostrarPantalla(id,true);}},[
          el('span',{clase:'p27-opcion-texto'},nodos || [el('strong',{texto:titulo}),sub ? el('small',{texto:sub}):null]),
          el('span',{'aria-hidden':'true',clase:'p27-flecha',texto:'›'})
        ]); destino.appendChild(b); return b;
      }
      function hijos(n){return Array.from(n.children);}
      function resumenDe(d){return d.firstElementChild;}
      function seccionTarea(n, destino, id, contexto, titulo) {
        var cuerpo=crear(id,contexto.id,titulo,contexto.titulo);
        var boton=el('div'); enlace(boton,id,titulo,null);
        n.parentNode.insertBefore(boton,n); cuerpo.appendChild(n);
        if(n.tagName==='DETAILS') {
          var cab=n.firstElementChild; if(cab && cab.tagName==='SUMMARY') cab.remove();
          hijos(n).forEach(function(x){cuerpo.appendChild(x);}); n.remove();
        }
      }
      function tarea(fila,destino,id,padre,semana) {
        var d=fila.firstElementChild; if(!d || d.tagName!=='DETAILS') {destino.appendChild(fila);return;}
        var cab=resumenDe(d), fuerte=cab.querySelector('strong'), titulo=fuerte?fuerte.textContent:cab.textContent;
        var cuerpo=crear(id,padre,titulo,semana);
        enlace(destino,id,titulo,null,hijos(cab));
        var contexto={id:id,titulo:titulo};
        if(d.classList.contains('duelo-tarjeta')) {
          hijos(d).filter(function(x){return x!==cab;}).forEach(function(x){cuerpo.appendChild(x);}); return;
        }
        var lista=d.querySelector('.tarea-contenido'), tarjeta=lista && lista.firstElementChild;
        if(!tarjeta) return;
        var opciones=el('div',{clase:'p27-tarea-opciones'});
        cuerpo.appendChild(opciones);
        hijos(tarjeta).forEach(function(n){
          if(n.matches('.tarea-numero,.tarea-cabecera')) return;
          opciones.appendChild(n);
          if(n.matches('.lectura-desplegable')) seccionTarea(n,opciones,id+'/instrucciones',contexto,n.firstElementChild.textContent);
          else if(n.matches('.adjuntos-tarea')) seccionTarea(n,opciones,id+'/adjuntos',contexto,'Material de la tarea');
          else if(n.matches('.formulario-entrega')) seccionTarea(n,opciones,id+'/entregar',contexto,'Entregar mi tarea');
          else if(n.matches('.entrega-hecha')) seccionTarea(n,opciones,id+'/entrega',contexto,'Ver mi entrega');
          else if(n.matches('.evaluacion-tarea')) {
            var rub=n.querySelector('.que-se-evaluara');
            if(rub) seccionTarea(rub,n,id+'/rubrica',contexto,'Rúbrica de evaluación');
            var nivel=n.querySelector('.lectura-desplegable');
            if(nivel) seccionTarea(nivel,n,id+'/nivel',contexto,'Descripción de tu nivel');
          }
        });
      }
      function listaTareas(panel,cuerpo,id,semana) {
        hijos(panel).forEach(function(n){
          if(n.matches('.lista-tareas')) hijos(n).forEach(function(f,i){tarea(f,cuerpo,id+'/t/'+(f.dataset.tarea || i),id,semana);});
          else if(n.matches('details.tarea-desplegable')) {
            var rid=id+'/revisadas', rc=crear(rid,id,'Tareas revisadas',semana);
            enlace(cuerpo,rid,n.firstElementChild.textContent,null);
            var interior=n.querySelector('.tarea-contenido'); if(interior) listaTareas(interior,rc,rid,semana);
          } else cuerpo.appendChild(n);
        });
      }
      function semana(d,destino,id,materia,padre) {
        var cab=resumenDe(d), titulo=cab.querySelector('.clase-titulo').textContent.trim();
        var cuerpo=crear(id,padre,titulo,materia);
        enlace(destino,id,titulo,null,hijos(cab));
        var pest=d.querySelector('.tareas-pestanas-semanales'), paneles=d.querySelector('.tareas-paneles-semanales');
        if(!pest || !paneles) {hijos(d).filter(function(x){return x!==cab;}).forEach(function(x){cuerpo.appendChild(x);});return;}
        hijos(pest).forEach(function(b,i){
          var panel=paneles.children[i], nombre=b.querySelector('.tareas-pestana-titulo').textContent;
          var tipo=panel.classList.contains('tareas-panel-materiales')?'materiales':panel.classList.contains('tareas-panel-casa')?'casa':'salon';
          var sid=id+'/'+tipo, sc=crear(sid,id,nombre,titulo);
          enlace(cuerpo,sid,nombre,b.querySelector('.tareas-pestana-contador').textContent);
          if(tipo==='materiales') hijos(panel).forEach(function(x){sc.appendChild(x);});
          else listaTareas(panel,sc,sid,titulo);
        });
      }
      var inicio=crear('inicio',null,'Mis clases y tareas');
      materias.forEach(function(m,mi){
        if(!m.matches('.materia-tarjeta')) {inicio.appendChild(m);return;}
        var cab=m.querySelector('.materia-cabecera'), nombre=cab.querySelector('h3').textContent;
        var grupo=el('section',{clase:'p27-materia'},[cab]); inicio.appendChild(grupo);
        hijos(m).forEach(function(d,di){
          if(!d.matches('.clase-detalle')) return;
          if(d.matches('.clase-bloque')) {
            var encabezado=d.firstElementChild, titulo=encabezado.querySelector('strong').textContent;
            var cid='m'+mi+'/c'+di, cuerpoClase=crear(cid,'inicio',titulo,nombre);
            enlace(grupo,cid,titulo,null,hijos(encabezado)).classList.add('p27-opcion-clase');
            hijos(d).filter(function(x){return x.matches('.clase-detalle');}).forEach(function(w,wi){semana(w,cuerpoClase,cid+'/s'+(w.dataset.semana || wi),titulo,cid);});
          } else semana(d,grupo,'m'+mi+'/s'+(d.dataset.semana || di),nombre,'inicio');
        }); m.remove();
      });
      while(!pantallas.has(anterior) && anterior.indexOf('/')>=0) anterior=anterior.slice(0,anterior.lastIndexOf('/'));
      mostrarPantalla(pantallas.has(anterior)?anterior:'inicio',false);
    }
    function mostrarPantalla(id, desplazar) {
      if(!pantallas.has(id)) return;
      pantallaActual=id;
      pantallas.forEach(function(p,k){p.vista.hidden=k!==id;});
      sec.classList.toggle('p27-navegando',id!=='inicio');
      if(desplazar) {
        var vista=pantallas.get(id).vista, h=vista.querySelector('h3');
        if(h) h.focus({preventScroll:true});
        vista.scrollIntoView({block:'start'});
      }
    }
    function tituloConTemas(info, ids, grupos) {
      var lineas = [el('strong', { texto: info.titulo })];
      ids.forEach(function (id) {
        var semana = grupos[id], n = Number(semana.numero);
        if (!(n >= info.inicio && n <= info.fin)) return;
        var tema = String(semana.tema || '').trim();
        lineas.push(el('span', { clase: 'clase-tema' }, [
          el('b', { texto: 'Semana ' + n }),
          el('span', { texto: tema ? ' · ' + tema : '' })
        ]));
      });
      return el('span', { clase: 'clase-titulo' }, lineas);
    }

    function dibujar(datos) {
      cont.textContent = '';
      datos = Object.assign({}, datos, {materias:datos.materias.map(function(m){return Object.assign({},m,{tareas:agruparCircuitos(m.tareas)});})});
      resumirPendientes(datos);
      if (datos.materias.length === 0) {
        cont.appendChild(el('div', { clase: 'vacio-lindo' }, [el('span', { 'aria-hidden': 'true', texto: '🎒' }), el('p', { texto: 'Aún no hay materias asignadas a tu grupo en este trimestre.' })]));
        return;
      }
      datos.materias.forEach(function (m, idx) {
        var cabeza = [el('h3', { texto: m.materia }), el('span',{clase:'clase-pills'},indicadores(contarTareas(m.tareas)))];
        var materia = el('section', { clase: 'materia-tarjeta color-' + (idx % 6) }, [el('div', { clase: 'materia-cabecera' }, cabeza)]);
        cont.appendChild(materia);
        var grupos = {};
        m.materiales.concat(m.tareas).forEach(function (x) { var id = x.clase_id || 'sin'; if (!grupos[id]) { grupos[id] = { id: id, numero: x.clase_numero, tema: x.clase_tema }; } });
        if (!Object.keys(grupos).length) { grupos.sin = { id: 'sin' }; }
        // Orden cronológico por semana; las semanas de un bloque comparten cabecera.
        var bloques = {};
        var ids = Object.keys(grupos).sort(function (a, b) { return (grupos[a].numero || -1) - (grupos[b].numero || -1); });
        ids.forEach(function (id, pos) {
          var g = grupos[id];
          var materiales = m.materiales.filter(function (x) { return (x.clase_id || 'sin') === id; });
          var tareas = m.tareas.filter(function (x) { return (x.clase_id || 'sin') === id; });
          // Numeración y orden fijos: Tarea 1, Tarea 2… según el orden en que el profesor las creó.
          // La numeración se conserva aunque se agrupen visualmente por estado.
          tareas = tareas.slice().sort(function (x, y) {
            var a = x.creado_en || '', b = y.creado_en || '';
            return a < b ? -1 : (a > b ? 1 : 0);
          });
          tareas.sort(function(x,y){return Number(/^LECTURA:\d+\n/.test(y.instrucciones || ''))-Number(/^LECTURA:\d+\n/.test(x.instrucciones || ''));});
          var cont = {casa:0,salon:0}; tareas.forEach(function(x){x._n=++cont[x.ambito === 'casa' ? 'casa' : 'salon'];});
          var pills = indicadores(contarTareas(tareas));
          if (materiales.length) { pills.push(el('span', { clase: 'pill', texto: '📎 ' + materiales.length })); }
          var bloque = el('details', { clase: 'clase-detalle', 'data-semana': id }, [
            el('summary', null, [
              el('span', { clase: 'clase-titulo' }, g.numero
                ? [el('strong', { texto: 'Semana ' + g.numero }), g.tema ? el('span', { clase: 'clase-tema', texto: g.tema }) : null]
                : [el('strong', { texto: 'Sin clase asignada' })]),
              el('span', { clase: 'clase-pills' }, pills)
            ])
          ]);
          if (materiales.length === 0 && tareas.length === 0) {
            bloque.appendChild(el('p', { clase: 'vacio-texto', texto: 'Todavía no hay materiales ni tareas.' }));
          }
          if (materiales.length || tareas.length) {
            var clavePestana = JSON.stringify([sel.value, idx, id]);
            var gruposTareas = ['salon', 'casa'].map(function (ambito) {
              var lista = tareas.filter(function (t) { return (t.ambito === 'casa' ? 'casa' : 'salon') === ambito; });
              return { ambito: ambito, lista: lista, pendientes: contarTareas(lista).pendientes, hechas: contarTareas(lista).hechas };
            });
            var opciones = [];
            {
              opciones.push({
                ambito: 'materiales',
                nombre: 'Materiales',
                resumen: materiales.length + ' material' + (materiales.length === 1 ? '' : 'es')
              });
            }
            gruposTareas.forEach(function (grupo) {
              opciones.push({
                ambito: grupo.ambito,
                nombre: grupo.ambito === 'casa' ? 'Tareas en casa' : 'Tareas en clase',
                resumen: grupo.pendientes + ' pendientes · ' + grupo.hechas + ' hechas',
                lista: grupo.lista,
                pendientes: grupo.pendientes,
                hechas: grupo.hechas
              });
            });
            // Ninguna sección se abre automáticamente: el estudiante decide qué ver.
            var guardada = pestanasElegidas.get(clavePestana);
            var elegida = opciones.some(function (op) { return op.ambito === guardada; }) ? guardada : null;
            var pestanas = el('div', { clase: 'tareas-pestanas tareas-pestanas-semanales', role: 'group', 'aria-label': 'Contenido de la semana' });
            var paneles = el('div', { clase: 'tareas-paneles tareas-paneles-semanales' });
            function seleccionar(ambito) {
              // Un segundo toque cierra la sección activa.
              elegida = elegida === ambito ? null : ambito;
              pestanasElegidas.set(clavePestana, elegida);
              opciones.forEach(function (opcion) {
                var activa = opcion.ambito === elegida;
                if (opcion.boton) {
                  opcion.boton.setAttribute('aria-pressed', String(activa));
                }
                if (opcion.panel) { opcion.panel.hidden = !activa; }
              });
            }
            opciones.forEach(function (opcion) {
              var activa = opcion.ambito === elegida;
              opcion.boton = el('button', {
                clase: 'tareas-pestana tareas-pestana-' + opcion.ambito,
                type: 'button',
                'aria-pressed': String(activa),
                onclick: function () { seleccionar(opcion.ambito); }
              }, [
                el('span', { clase: 'tareas-pestana-titulo', texto: opcion.nombre }),
                el('span', { clase: 'tareas-pestana-contador', texto: opcion.resumen })
              ]);
              opcion.panel = el('div', { clase: 'tareas-panel tareas-panel-' + opcion.ambito, hidden: !activa });
              pestanas.appendChild(opcion.boton);
              paneles.appendChild(opcion.panel);
            });
            var panelMateriales = opciones.find(function (op) { return op.ambito === 'materiales'; });
            if (panelMateriales) {
              panelMateriales.panel.appendChild(el('h4', { clase: 'seccion-titulo', texto: '📎 Material de la semana' }));
              if (materiales.length) { recursos(materiales, aviso).forEach(function (n) { panelMateriales.panel.appendChild(n); }); } else { panelMateriales.panel.appendChild(el('p', { clase: 'vacio-texto', texto: 'No hay materiales en esta semana.' })); }
            }
            gruposTareas.forEach(function (grupo) {
              var opcion = opciones.find(function (op) { return op.ambito === grupo.ambito; });
              if (!opcion) { return; }
              function mostrarLista(destino, lista) {
                if (lista.length) destino.appendChild(el('ul', { clase: 'lista-tareas' }, lista.map(function (t) { return tarjetaTarea(t, datos.matricula_id); })));
              }
              var porHacer = grupo.lista.filter(function (t) { return !t.entrega; });
              var entregadas = grupo.lista.filter(function (t) { return t.entrega && t.entrega.estado !== 'revisada'; });
              var revisadas = grupo.lista.filter(function (t) { return t.entrega && t.entrega.estado === 'revisada'; });
              if (!grupo.lista.length) opcion.panel.appendChild(el('p', { clase: 'vacio-texto', texto: 'No hay tareas en esta pestaña.' }));
              if (porHacer.length) {
                opcion.panel.appendChild(el('h4', { clase: 'seccion-titulo titulo-tareas', texto: 'Por realizar · ' + porHacer.length }));
                mostrarLista(opcion.panel, porHacer);
              }
              if (entregadas.length) {
                opcion.panel.appendChild(el('h4', { clase: 'seccion-titulo', texto: 'Entregadas · ' + entregadas.length }));
                mostrarLista(opcion.panel, entregadas);
              }
              if (revisadas.length) {
                var archivo = el('details', { clase: 'tarea-desplegable' }, [
                  el('summary', null, [el('strong', { texto: '✓ Tareas revisadas (' + revisadas.length + ')' })])
                ]);
                var interior = el('div', { clase: 'tarea-contenido' });
                mostrarLista(interior, revisadas);
                archivo.appendChild(interior);
                opcion.panel.appendChild(archivo);
              }
            });
            bloque.appendChild(pestanas);
            bloque.appendChild(paneles);
          }
          var info = P.evaluacion && P.evaluacion.bloqueSemana ? P.evaluacion.bloqueSemana(g.numero) : null;
          if (!info) { materia.appendChild(bloque); return; }
          if (!bloques[info.inicio]) {
            var etiqueta = info.apreciacion ? 'Apreciación '+info.apreciacion : '';
            if (info.ejercicio) etiqueta += (etiqueta ? ' · ' : '') + (info.inicio === 12 ? 'Aplicación del ejercicio ' : 'Ejercicio ') + info.ejercicio;
            var tareasBloque = m.tareas.filter(function(t){var i=P.evaluacion.bloqueSemana(t.clase_numero);return i && i.inicio===info.inicio;});
            var conjunto = el('details', { clase:'clase-detalle clase-bloque' }, [
              el('summary', null, [tituloConTemas(info, ids, grupos), el('span',{clase:'clase-resumen-derecha'},[el('small',{texto:etiqueta}),el('span',{clase:'clase-pills'},indicadores(contarTareas(tareasBloque)))])])
            ]);
            bloques[info.inicio] = conjunto;
            materia.appendChild(conjunto);
          }
          bloques[info.inicio].appendChild(bloque);
        });
      });
      navegarPantallas();
    }

    var ultimaFirma = '';
    async function cargar(silencioso) {
      // No destruir una entrega en preparación por un refresco automático.
      if (silencioso === true && (entregaOcupada || pantallaActual.indexOf('/t/') !== -1)) return true;
      try {
        var r = await db.rpc('portal2027_mis_clases', { p_trimestre: sel.value });
        if (r.error) { throw r.error; }
        for (var materia of (r.data.materias || [])) for (var tarea of materia.tareas) if (/^FICHA2027:/.test(tarea.instrucciones || '')) {
          var nf=await db.rpc('portal2027_mi_nota_ficha',{p_tarea:tarea.id});
          if(nf.error) throw nf.error;
          tarea.notaFicha=nf.data;
          if(nf.data != null) tarea.entrega={estado:'revisada'};
        }
        // Rúbrica y nota propia de cada tarea. Si falta la migración 0120 la página sigue funcionando sin ellas.
        try {
          var rb = await db.rpc('portal2027_mis_rubricas', { p_trimestre: sel.value });
          if (rb.error) { throw rb.error; }
          var porTarea = {};
          (rb.data || []).forEach(function (x) { porTarea[x.tarea_id] = x; });
          r.data.materias.forEach(function (m) { m.tareas.forEach(function (t) { if (porTarea[t.id]) { t.evaluacion = porTarea[t.id]; } }); });
        } catch (e) { console.warn('Rúbricas del estudiante no disponibles', e); }
        var firma = JSON.stringify(r.data);
        if (firma === ultimaFirma && cont.children.length && silencioso === true) return true;
        ultimaFirma = firma;
        dibujar(r.data);
        return true;
      } catch (e) {
        if (silencioso === true) return false;
        cont.textContent = '';
        console.error('Cargar clases del estudiante', e);
        aviso('No se pudieron cargar tus clases. Revisa tu conexión y recarga la página.', 'error');
        return false;
      }
    }
    sel.addEventListener('change', function () { pantallaActual='inicio'; aviso('', 'info'); cargar(); });
    if (typeof window.addEventListener === 'function') window.addEventListener('portal2027-ficha-actualizada', function(){ cargar(); });
    cont.appendChild(el('p', { clase: 'texto-estado', texto: 'Cargando…' }));
    await cargar();
    if (typeof window.setInterval === "function" && typeof window.clearInterval === "function") {
    var refrescoDuelo = window.setInterval(function(){
      if (!sec.isConnected) { window.clearInterval(refrescoDuelo); return; }
      if (document.visibilityState !== "hidden" && !sec.querySelector("dialog[open]")) cargar(true);
    }, 12000);
    }
    if (typeof window.addEventListener === 'function') window.addEventListener('focus', function(){ if(sec.isConnected) cargar(true); });
  };
})();
