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

  // Compresión local de entregas. Nunca se sube el original si supera el límite.
  const LIMITE_VIDEO = 25000000, SEGUNDOS_VIDEO = 180;
  const ayudaVideo = 'Exporta el video en MP4 a 480p, con sonido y hasta 25 MB. Luego vuelve a elegirlo.';
  function esperarVideo(v, evento, iniciar, ms) {
    return new Promise((resolve,reject)=>{
      const fin = (error)=>{
        clearTimeout(timer);
        v.removeEventListener(evento, listo);
        v.removeEventListener('error', fallo);
        if(error) reject(error); else resolve();
      };
      const listo=()=>fin(), fallo=()=>fin(new Error('No se pudo leer este video. '+ayudaVideo));
      const timer=setTimeout(fallo,ms);
      v.addEventListener(evento,listo);
      v.addEventListener('error',fallo);
      try { iniciar(); } catch(e) { fallo(); }
    });
  }
  async function duracionVideo(v,url){
    await esperarVideo(v,'loadedmetadata',()=>{v.src=url;},20000);
    if(!Number.isFinite(v.duration)){
      await esperarVideo(v,'seeked',()=>{v.currentTime=1e7;},20000);
      await esperarVideo(v,'seeked',()=>{v.currentTime=0;},10000);
    }
    if(!Number.isFinite(v.duration)||v.duration<=0||!v.videoWidth||!v.videoHeight)
      throw new Error('No se pudo comprobar la duración. '+ayudaVideo);
    return v.duration;
  }
  async function prepararVideo(original, informar) {
    const grande=original.size>LIMITE_VIDEO;
    const v=document.createElement('video');
    v.playsInline=true; v.preload='metadata';
    const url=URL.createObjectURL(original);
    let audio,despertador;
    try {
      informar('Comprobando la duración del video…',0);
      const AC=window.AudioContext||window.webkitAudioContext;
      if(grande && AC && window.MediaRecorder) {
        try { audio=new AC(); audio.resume().catch(()=>{}); } catch(e) {}
      }
      const dur=await duracionVideo(v,url);
      if(dur>SEGUNDOS_VIDEO)throw new Error('El video supera los 3 minutos. Recórtalo y vuelve a seleccionarlo.');
      if(!grande)return original;
      if(!audio || !window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream)
        throw new Error(ayudaVideo);
      const tipo=['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm']
        .find(x=>MediaRecorder.isTypeSupported(x));
      if(!tipo)throw new Error(ayudaVideo);
      if(navigator.wakeLock)try{despertador=await navigator.wakeLock.request('screen');}catch(e){}
      const salida=audio.createMediaStreamDestination();
      const fuente=audio.createMediaElementSource(v);
      fuente.connect(salida);
      for(const alto of [720,480]){
        if(alto===480) await esperarVideo(v,'seeked',()=>{v.currentTime=0;},10000);
        const lienzo=document.createElement('canvas');
        const escala=Math.min(1,alto/Math.min(v.videoWidth,v.videoHeight),(alto===720?1280:854)/Math.max(v.videoWidth,v.videoHeight));
        lienzo.width=2*Math.max(1,Math.round(v.videoWidth*escala/2));
        lienzo.height=2*Math.max(1,Math.round(v.videoHeight*escala/2));
        const ctx=lienzo.getContext('2d',{alpha:false});
        const flujo=lienzo.captureStream(24);
        const pista=salida.stream.getAudioTracks()[0].clone();
        flujo.addTrack(pista);
        let grabador,temporizador,dibujo,exceso=false;
        const trozos=[];
        let total=0;
        try{
          const tasa=Math.floor(Math.min(2400000, LIMITE_VIDEO*8/dur*0.84-96000)*(alto===720?1:0.65));
          grabador=new MediaRecorder(flujo,{mimeType:tipo,videoBitsPerSecond:tasa,audioBitsPerSecond:96000});
          const mensaje=alto===720?'Comprimiendo':'Segundo intento a menor resolución';
          informar(mensaje+'… Mantén esta pantalla abierta.',0);
          await new Promise((resolve,reject)=>{
            let terminado=false,ultimo=-1;
            const error=()=>reject(new Error('Se interrumpió la conversión. '+ayudaVideo));
            const pintar=()=>{
              if(v.readyState>=2)ctx.drawImage(v,0,0,lienzo.width,lienzo.height);
              const porcentaje=Math.min(99,Math.floor(100*v.currentTime/dur));
              if(porcentaje!==ultimo){
                informar(mensaje+' '+porcentaje+' %. Mantén la pantalla abierta.',porcentaje);
                ultimo=porcentaje;
              }
              if(!terminado)dibujo=requestAnimationFrame(pintar);
            };
            grabador.ondataavailable=e=>{
              total+=e.data.size;
              if(total>LIMITE_VIDEO) {
                exceso=true;
                if(grabador.state==='recording'){v.pause();grabador.stop();}
              }else if(e.data.size)trozos.push(e.data);
            };
            grabador.onerror=error;
            grabador.onstop=()=>terminado||exceso?resolve():error();
            v.onerror=error;
            v.onended=()=>{
              terminado=true;
              if(grabador.state==='recording')grabador.stop();
            };
            temporizador=setTimeout(error,dur*1600+20000);
            v.onplaying=()=>{
              if(grabador.state!=='inactive')return;
              try{
                if(audio.state!=='running')return error();
                pintar();grabador.start(1000);
              }catch(e){error();}
            };
            v.play().catch(error);
          });
          if(exceso)continue;
          if(!total)throw new Error(ayudaVideo);
          const ext=tipo.startsWith('video/mp4')?'mp4':'webm';
          const final=new File(trozos,original.name.replace(/\.[^.]+$/,'').slice(0,175)+'-comprimido.'+ext,{type:'video/'+ext});
          const prueba=document.createElement('video'),enlace=URL.createObjectURL(final);
          prueba.preload='metadata';
          try{
            const largo=await duracionVideo(prueba,enlace);
            if(largo>SEGUNDOS_VIDEO || Math.abs(largo-dur)>Math.min(1,dur*0.1))
              throw new Error('No se pudo conservar la duración completa. '+ayudaVideo);
          }finally{prueba.removeAttribute('src');prueba.load();URL.revokeObjectURL(enlace);}
          informar('Video preparado. '+(final.size/1e6).toFixed(1)+' MB.',100);
          return final;
        }finally{
          v.onplaying=v.onerror=v.onended=null;v.pause();
          clearTimeout(temporizador);cancelAnimationFrame(dibujo);
          if(grabador && grabador.state==='recording')grabador.stop();
          flujo.getTracks().forEach(t=>t.stop());
        }
      }
      throw new Error('El video sigue pesando más de 25 MB. '+ayudaVideo);
    }finally{
      v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(url);
      if(audio)audio.close().catch(()=>{});
      if(despertador)despertador.release().catch(()=>{});
    }
  }

  async function consultar(q) { var r = await q; if (r.error) { throw r.error; } return r.data; }

  var ES_FOTO = /\.(jpe?g|png|webp|gif)$/i;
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

  function galeriaMateriales(archivos, c, aviso) {
    const fotos = archivos.filter(esFoto);
    const base = x => pieFoto(x).replace(/\s+\d+$/, '').trim().toLowerCase();
    const frecuencias = new Map();
    for (const x of fotos) frecuencias.set(base(x), (frecuencias.get(base(x)) || 0) + 1);
    const clase = C.nombreUnidad(c.numero).toLowerCase();
    const tema = (c.tema || '').trim().toLowerCase();
    let indice = 0;
    return el('ul', {clase:'galeria-materiales'}, archivos.map(x => {
      if (!esFoto(x)) return el('li', {clase:'material-documento'}, [
        el('ul',{clase:'archivos-lista'},[filaArchivo(x,aviso)])
      ]);
      const titulo = base(x);
      const unico = titulo && frecuencias.get(titulo) === 1 && titulo !== tema &&
        titulo !== clase && !titulo.startsWith(clase + ' ');
      const etiqueta = 'Imagen ' + (++indice) + (unico ? ' · ' + pieFoto(x) : '');
      const img = el('img', {alt:'',hidden:true,decoding:'async'});
      const foto = el('button', {clase:'mosaico-foto',type:'button',
        'aria-label':'Ampliar ' + etiqueta + ' de ' + fotos.length,
        onclick:()=>C.visorImagenes(fotos,x,C.BUCKET_MATERIALES)
      }, [el('span',{clase:'mosaico-vacio','aria-hidden':'true',texto:'▧'}),img]);
      cargarMiniatura(foto,img,C.BUCKET_MATERIALES,x.archivo_ruta);
      return el('li',null,[foto,el('span',{clase:'pie-material',texto:etiqueta})]);
    }));
  }

  function videoDeEnlace(x) {
    var segura=C.urlSegura(x.enlace);
    if(!segura)return null;
    var url;
    try {url=new URL(segura);} catch(e){return null;}
    var host=url.hostname.toLowerCase(), ruta=url.pathname, video=null;
    if(host==='youtu.be')video=url.pathname.split('/')[1];
    else if(/^(www\.|m\.)?youtube\.com$/.test(host))video=url.searchParams.get('v') || (ruta.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)||[])[1];
    if(video && /^[\w-]{11}$/.test(video))return el('iframe',{src:'https://www.youtube-nocookie.com/embed/'+video,title:x.titulo||'Video de la clase',loading:'lazy',allow:'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture',allowfullscreen:''});
    if(/^(www\.|player\.)?vimeo\.com$/.test(host)) {
      var id=(ruta.match(/\/(?:video\/)?(\d+)/)||[])[1];
      if(id)return el('iframe',{src:'https://player.vimeo.com/video/'+id,title:x.titulo||'Video de la clase',loading:'lazy',allow:'autoplay; fullscreen; picture-in-picture',allowfullscreen:''});
    }
    if(/\.(mp4|webm|ogg)$/i.test(ruta))return el('video',{src:segura,controls:'',preload:'metadata'});
    return null;
  }

  function mosaico(fotos, bucket, galeria) {
    return el('ul', { clase: 'mosaico' }, fotos.map(function (x) {
      var img = el('img', { alt: '', hidden: true, decoding: 'async' });
      var foto = el('button', {
        clase: 'mosaico-foto', type: 'button', 'aria-label': 'Ver foto' + (pieFoto(x) ? ': ' + pieFoto(x) : ''),
        onclick: function () { C.visorImagenes(galeria||fotos, x, bucket); }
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
      var pdf = /\.pdf$/i.test(x.archivo_nombre || '');
      var htmlArch = /\.html$/i.test(x.archivo_nombre || '');
      var b = boton(pdf ? '⬇ Descargar PDF' : htmlArch ? '⬇ Descargar HTML' : 'Abrir', async function () {
        try { if (pdf || htmlArch) await C.descargar(C.BUCKET_MATERIALES,x.archivo_ruta,x.archivo_nombre); else await C.abrir(C.BUCKET_MATERIALES, x.archivo_ruta); }
        catch (e) { aviso('No se pudo descargar o abrir el archivo. ' + C.textoError(e), 'error'); }
      }, 'boton-abrir');
      b.title = x.archivo_nombre || x.titulo || '';
      acciones.push(b); if(C.reproductorMaterial && /\.(mp3|mp4|webm|mov)$/i.test(x.archivo_nombre||""))acciones.push(C.reproductorMaterial(x));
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
  function recursos(lista, aviso, ordenAdjuntos) {
    var fotos = ordenAdjuntos ? lista.filter(esFoto).sort(function(a,b){ return Number(a.orden || 0)-Number(b.orden || 0); }) : C.ordenarFotos(lista.filter(esFoto));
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
    /* Grado del salón (para mostrar la versión de Ciencia en Escena que le corresponde). Si falla, no se bloquea nada. */
    try { var msal = await db.from('portal2027_matriculas').select('salon:portal2027_salones(grado)').eq('anio_id', mats[0].anio_id).limit(1); P.gradoAlumnoPF = String((((msal.data || [])[0] || {}).salon || {}).grado || ''); } catch (eg) { P.gradoAlumnoPF = ''; }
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
    function formEntrega(t, matriculaId, videos, paneles) {
      var esLab=/^LAB2027:/.test(t.instrucciones||'');
      var esProyecto=!!parteProyecto(t);
      var en = t.entrega, items = [], preparando = false, bloqueada = false, comentarioEnviado = null;
      var archivo = el('input', { type: 'file', accept: esLab ? 'image/jpeg,image/png' : C.ACEPTAR, multiple: true, clase: 'archivo-oculto' });
      var documentoProyecto = el('input', { type: 'file', accept: '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document', clase: 'archivo-oculto' });
      var imagenesProyecto = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, clase: 'archivo-oculto' });
      var camara = el('input', { type: 'file', accept: 'image/jpeg,image/png', capture: 'environment', clase: 'archivo-oculto', 'aria-label': 'Tomar foto con la cámara' });
      var tomarFoto = el('button', { type: 'button', clase: 'boton boton-secundario boton-camara-tarea', texto: '📷 Tomar foto' });
      var coment = esLab ? el('textarea',{rows:'8',maxlength:'1000',placeholder:'Identifica cada video y escribe tus respuestas (máximo 1000 caracteres).',value:en?.comentario||''}) : el('input', { type: 'text', maxlength: '1000', placeholder: 'Ej.: me costó el ejercicio 3' });
      var enlace = el('input', { type: 'url', inputmode: 'url', maxlength: '2048', placeholder: 'https://…', 'aria-label': 'Enlace de mi tarea' });
      var enviarEnlace = el('button', { type: 'button', clase: 'boton boton-principal', texto: 'Entregar enlace' });
      var enviar = el('button', { clase: 'boton-entregar', type: 'submit', texto: esLab ? 'Entregar laboratorio' : 'Reintentar entrega', hidden: !esLab });
      var lista = el('ul', { clase: 'fotos-previas', hidden: true });
      var progreso = el('progress', { max: '1', value: '0', hidden: true, 'aria-label': 'Archivos preparados para entregar' });
      var estadoEntrega = el('p', { role: 'status', 'aria-live': 'polite' });
      var selector = el('label', { clase: 'selector-archivos' }, [
        el('span', { clase: 'selector-icono', 'aria-hidden': 'true', texto: '📷' }),
        el('span', { clase: 'selector-texto' }, [
          el('strong', { texto: esLab ? 'Agregar fotografías' : en ? 'Elegir otras fotos o un video' : 'Elegir fotos, un video o un documento' }),
          el('small', { texto: esLab ? 'Hasta 20 fotos JPG/PNG por laboratorio' : 'Hasta 20 fotos JPG/PNG, o 1 video MP4/MOV/WEBM (hasta 3 minutos, máximo final de 25 MB), o un documento (máx. ' + F.maxMB('entregas') + ' MB)' })
        ]),
        archivo
      ]);
      var grupoActivo = 0, entradasLab = [];
      var f = el('form', { clase: 'formulario-clases formulario-entrega' }, [
        el('h5', { clase: 'entrega-titulo-form', texto: en ? 'Cambiar mi entrega' : /^LAB2027:/.test(t.instrucciones||'') ? 'Entregar laboratorio' : 'Entrega tu tarea' }),
        esLab ? null : el('div', { clase: 'opciones-foto-tarea' }, [selector, tomarFoto, camara]),
        esLab ? null : el('label', { clase: 'campo-comentario' }, ['O pega el enlace de tu trabajo (sin subir archivos)', enlace]), esLab ? null : enviarEnlace,
        en ? el('p', { clase: 'bloque-ayuda', texto: 'Si entregas de nuevo, estos archivos reemplazan todo lo de tu entrega actual.' }) : null,
        esLab ? null : el('p', { clase: 'bloque-ayuda ayuda-video', texto: '🎬 Graba en horizontal. Si el video supera 25 MB, intentaremos reducirlo en tu dispositivo antes de enviarlo. Puede tardar tanto como el video. Mantén la página abierta.' }),
        esLab ? null : lista, esLab ? null : el('label', { clase: 'campo-comentario' }, [esLab?'Respuestas por video (opcional si adjuntas fotos)':'Comentario (opcional)', coment]), enviar, progreso, estadoEntrega
      ]);
      if(esProyecto){
        archivo.accept='.pdf,.doc,.docx,.mp3,.mp4,.mov,.webm,.jpg,.jpeg,.png,.webp';
        var opciones=f.querySelector('.opciones-foto-tarea');
        if(opciones){
          opciones.replaceChildren(
            el('div',{clase:'grupo-tareas27'},[
              el('h5',{texto:'📄 PDF o Word'}),
              el('button',{type:'button',clase:'boton boton-secundario',texto:'⬆ Subir documento',onclick:function(){documentoProyecto.click();}}),documentoProyecto
            ]),
            el('div',{clase:'grupo-tareas27'},[
              el('h5',{texto:'🎵 MP3 y 🎬 videos'}),
              el('button',{type:'button',clase:'boton boton-secundario',texto:'⬆ Subir MP3 o video',onclick:function(){archivo.click();}}),archivo
            ]),
            el('div',{clase:'grupo-tareas27'},[
              el('h5',{texto:'🖼 Fotografías'}),
              el('button',{type:'button',clase:'boton boton-secundario',texto:'⬆ Subir imágenes',onclick:function(){imagenesProyecto.click();}}),imagenesProyecto
            ])
          );
        }
        var labelEnlace=enlace.closest('label');
        if(labelEnlace)labelEnlace.firstChild.textContent='🔗 Enlace de YouTube (opcional)';
        enlace.placeholder='https://www.youtube.com/watch?v=...';
        var ayudaVideo=f.querySelector('.ayuda-video');if(ayudaVideo)ayudaVideo.remove();
        enviarEnlace.textContent='Guardar enlace de YouTube';
        documentoProyecto.addEventListener('change',function(){prepararArchivos(documentoProyecto);});
        imagenesProyecto.addEventListener('change',function(){prepararArchivos(imagenesProyecto);});
      }
      if (esLab) {
        videos.forEach(function(v,i){
          var inp=el('input',{type:'file',accept:'image/jpeg,image/png',multiple:true,clase:'archivo-oculto'});
          var prev=el('ul',{clase:'fotos-previas'});
          var cam=el('input',{type:'file',accept:'image/jpeg,image/png',capture:'environment',clase:'archivo-oculto'});
          var contador=el('p',{clase:'lab-foto-contador',texto:'0 de 20 fotografías',role:'status'});
          var zona=el('div',{clase:'lab-foto-zona'},[
            el('strong',{texto:'Fotografías del video '+(i+1)}),
            el('p',{texto:'Arrastra y suelta tus fotos aquí o usa los botones.'}),
            el('div',{clase:'lab-foto-botones'},[
              el('button',{type:'button',clase:'lab-foto-boton',texto:'📷 Tomar foto'}),
              el('button',{type:'button',clase:'lab-foto-boton',texto:'⬆ Subir fotos'})]),contador,inp,cam,prev]);
          entradasLab.push({input:inp,prev:prev,contador:contador});
          paneles[i].appendChild(zona);
          var botones=zona.querySelectorAll('button');
          botones[0].addEventListener('click',function(){if(!preparando&&!entregaOcupada&&!bloqueada)cam.click();});
          botones[1].addEventListener('click',function(){if(!preparando&&!entregaOcupada&&!bloqueada)inp.click();});
          [inp,cam].forEach(function(c){c.addEventListener('change',function(){if(preparando||entregaOcupada||bloqueada)return;grupoActivo=i;prepararArchivos(c);});});
          zona.addEventListener('dragover',function(e){e.preventDefault();zona.classList.add('lab-foto-arrastre');});
          zona.addEventListener('dragleave',function(){zona.classList.remove('lab-foto-arrastre');});
          zona.addEventListener('drop',function(e){e.preventDefault();zona.classList.remove('lab-foto-arrastre');if(preparando||entregaOcupada||bloqueada)return;grupoActivo=i;prepararArchivos({files:e.dataTransfer.files,value:''});});
        });
      }
      enviarEnlace.addEventListener('click', async function () {
        var url = enlace.value.trim();
        if (esProyecto && !/^https:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)[^\s]+$/i.test(url)) { estadoEntrega.textContent='Solo se admiten enlaces de YouTube.'; return; }
        if (!/^https:\/\/[^\s]+$/i.test(url)) { estadoEntrega.textContent = 'Pega un enlace válido que comience con https://'; return; }
        if (entregaOcupada || preparando || items.length) { estadoEntrega.textContent = 'Para entregar solo un enlace, quita primero los archivos seleccionados.'; return; }
        entregaOcupada = true; enviarEnlace.disabled = true; enlace.disabled = true;
        estadoEntrega.textContent = 'Guardando el enlace…';
        try {
          var respuesta = await db.rpc('portal2027_entregar_tarea_enlace', { p_tarea: t.id, p_url: url, p_comentario: coment.value, p_version: en ? en.version : null });
          if (respuesta.error) throw respuesta.error;
          estadoEntrega.textContent = 'Enlace entregado.';
          if (!await cargar()) aviso('Enlace guardado. Recarga la página para verlo.', 'info');
          else aviso('Enlace entregado correctamente.', 'ok');
        } catch (e) {
          estadoEntrega.textContent = e.code === 'PGRST202' ? 'Falta instalar la actualización de enlaces en Supabase.' : 'No se pudo entregar el enlace: ' + C.textoError(e);
        } finally { entregaOcupada = false; enviarEnlace.disabled = false; enlace.disabled = false; }
      });
      function dibujarFotos() {
        lista.textContent = ''; lista.hidden = items.length === 0; entradasLab.forEach((x,i)=>{x.prev.textContent='';x.contador.textContent=items.filter(it=>it.grupo===i).length+' de 20 fotografías';});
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
          (esLab ? entradasLab[it.grupo].prev : lista).appendChild(el('li', { clase: it.error ? 'prev-item con-error' : 'prev-item' }, [miniatura, el('div', { clase: 'prev-info' }, [
            el('strong', { texto: it.original.name }),
            el('small', { texto: it.error || (it.subida ? 'Subido; pendiente de confirmar la entrega' : 'Listo para enviar ✓') }),
            !it.error && it.final ? el('small', { texto: 'Pesa ' + F.peso(it.final.size) }) : null
          ]), F.esPDF(it.original) ? F.detalleArchivo(it.original, 'entregas') : null, quitar]));
        });
      }
      archivo.addEventListener('change', function(){prepararArchivos(archivo);});
      tomarFoto.addEventListener('click', function () {
        if (!preparando && !entregaOcupada && !bloqueada) camara.click();
      });
      camara.addEventListener('change', function () { prepararArchivos(camara); });
      async function prepararArchivos(origen) {
        if (entregaOcupada || preparando || bloqueada) { return; }
        var elegidas = Array.prototype.slice.call(origen.files || []); origen.value = '';
        if (!elegidas.length) { return; }
        var todas = items.filter(it=>!esLab||it.grupo===grupoActivo).map(function (it) { return it.original; }).concat(elegidas);
        if(esLab && todas.some(a=>!/\.(jpe?g|png)$/i.test(a.name))){aviso('Selecciona fotos JPG o PNG.','error');return;}
        if (todas.length > 20) { aviso('Puedes adjuntar hasta 20 fotos.', 'error'); return; }
        if (todas.length > 1 && todas.some(function (a) { return !/\.(jpe?g|png)$/i.test(a.name); })) {
          aviso('Para enviar varios archivos, elige solo fotos JPG o PNG. Los videos y documentos se entregan de uno en uno.', 'error'); return;
        }
        preparando = true; entregaOcupada = true; archivo.disabled = true; camara.disabled = true; tomarFoto.disabled = true; sel.disabled = true; enviar.disabled = true;
        estadoEntrega.textContent = 'Preparando los archivos…';
        try {
          for (var i = 0; i < elegidas.length; i++) {
            var it = { grupo: grupoActivo, original: elegidas[i], final: null, ruta: null, subida: false, error: '' };
            items.push(it);
            try {
              if (F.esVideo(it.original)) {
                progreso.max=100; progreso.hidden=false;
                try{
                  it.final=await prepararVideo(it.original,function(msg,n){
                    estadoEntrega.textContent=msg; progreso.value=n;
                  });
                }finally{progreso.hidden=true;}
              } else {it.final = await C.reducirImagen(it.original);}
              var v = C.validar(it.final, 'entregas'); if (v.error) { throw new Error(v.error); }
            } catch (e) {
              console.error('Preparar adjunto', it.original.name, e);
              it.error = F.esVideo(it.original) ? (e instanceof Error && !(e instanceof DOMException) ? e.message : ayudaVideo) : F.errorTamano(it.final || it.original, 'entregas') || 'No se pudo preparar. Quite este archivo y elija otro de los formatos permitidos.';
            }
            dibujarFotos();
          }
          estadoEntrega.textContent = items.some(function (it) { return it.error; }) ? (items.find(x=>x.error).error+' Quita el archivo para elegir otro.') : (esLab?'Fotografías listas.':'Archivos preparados. Guardando la entrega automáticamente…');
        } finally {
          preparando = false; entregaOcupada = false; archivo.disabled = false; camara.disabled = false; tomarFoto.disabled = false; sel.disabled = false; enviar.disabled = false; dibujarFotos();
          if (!esLab && items.length && items.every(function (it) { return !!it.final && !it.error; })) { f.requestSubmit(); }
        }
      }
      f.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        if (bloqueada === 'conflicto') { return; }
        if (preparando || entregaOcupada) { aviso('Espere a que termine la preparación o subida actual.', 'info'); return; }
        if(esLab && (!videos.length || videos.some((v,i)=>!items.some(it=>it.grupo===i)))) { estadoEntrega.textContent='Adjunta al menos una fotografía de cada video.'; return; }
        if (!items.length && !(esLab && coment.value.trim())) { aviso('Elige al menos una foto o un documento.', 'error'); return; }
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
            if (F.esVideo(it.final) && it.final.size > LIMITE_VIDEO) throw new Error(ayudaVideo);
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
            p_tarea: t.id, p_archivos: items.map(function (it) { return { ruta: it.ruta, nombre: ((esLab?'Video '+(it.grupo+1)+' - ':'')+it.final.name).slice(0,200) }; }),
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
          archivo.disabled = recibida; camara.disabled = recibida; tomarFoto.disabled = recibida; coment.disabled = recibida; enviar.disabled = recibida;
          if (bloqueada === 'conflicto') { enviar.type = 'button'; }
          dibujarFotos();
        }
      });
      if (!esLab && typeof enlace.closest === 'function' && typeof f.insertBefore === 'function') {
        var labelEnl = enlace.closest('label');
        if (labelEnl && labelEnl.parentNode === f) {
          var masOpciones = el('details', { clase: 'entrega-enlace-plegable' },
            [el('summary', { texto: esProyecto ? '🔗 Entregar con enlace de YouTube' : '🔗 Entregar con un enlace' })]);
          f.insertBefore(masOpciones, labelEnl);
          masOpciones.append(labelEnl, enviarEnlace);
        }
        var ayudaV = f.querySelector('.ayuda-video');
        if (ayudaV) {
          var consejos = el('details', { clase: 'entrega-consejos-video' }, [el('summary', { texto: '🎬 Consejos si vas a subir un video' })]);
          f.insertBefore(consejos, ayudaV);
          consejos.appendChild(ayudaV);
        }
      }
      return f;
    }

    // «Tu entrega»: fotos en miniatura y un botón por archivo.
    function vistaEntrega(en, t) {
      function botonEliminar(a) {
        if (!a.ruta || /^https:\/\//i.test(a.ruta) || !en.id || en.nota_profesor != null ||
            (t.evaluacion && t.evaluacion.nota != null) || !Number.isInteger(en.version)) return null;
        const quitar = el('button', {
          type: 'button', clase: 'boton boton-secundario boton-chico mosaico-boton',
          texto: '🗑 Eliminar', 'aria-label': 'Eliminar de mi entrega: ' + a.nombre,
          onclick: async function () {
          if (entregaOcupada || quitar.disabled) return;
          const ultimo = adjuntos.length === 1;
          const detalle = ultimo ? 'La tarea volverá a «Por entregar». Sube el archivo correcto. Se aplicará el plazo de la tarea.' :
            'Los demás archivos de tu entrega se conservarán.';
          if (!window.confirm('¿Eliminar «' + a.nombre + '» de tu entrega?\n\n' + detalle + '\n\nNo podrás deshacerlo.')) return;
          entregaOcupada = true;
          const controles = Array.from(sec.querySelectorAll('button,input,select,textarea'));
          const previos = controles.map(c => c.disabled);
          controles.forEach(c => { c.disabled = true; });
          quitar.textContent = 'Eliminando…';
          let retirado = false;
          try {
            const resp = await db.rpc('portal2027_retirar_mi_archivo', {
              p_tarea:t.id, p_entrega:en.id, p_version:en.version, p_ruta:a.ruta
            });
            if (resp.error) throw resp.error;
            retirado = true;
            let pendiente = false;
            if (resp.data.en_storage) {
              try {
                const borrado = await db.storage.from(C.BUCKET_ENTREGAS).remove([a.ruta]);
                pendiente = !!borrado.error || !borrado.data || !borrado.data.length;
              } catch (e) { pendiente = true; }
            }
            if (!await cargar()) {
              aviso('Se retiró el archivo. Recarga la página para ver tu entrega.', 'info'); return;
            }
            const mensaje = resp.data.restantes === 0 ? 'Tarea por entregar. Sube el archivo correcto.' : 'Se conservaron los demás archivos.';
            aviso((pendiente ? 'Archivo retirado. No se confirmó el borrado en el almacenamiento. ' : 'Archivo eliminado. ') + mensaje, pendiente?'info':'ok');
          } catch(e) {
            const m = String(e && e.message || '');
            if (/PROTEGIDA|CONFLICTO/.test(m)) await cargar();
            aviso(retirado ? 'Archivo retirado. Recarga la página.' :
              /PROTEGIDA/.test(m) ? 'Esta entrega ya fue revisada, tiene nota o el trimestre está cerrado. Consulta al profesor.' :
              /CONFLICTO/.test(m) ? 'Tu entrega cambió. Revísala de nuevo.' :
              e && e.code === 'PGRST202' ? 'Falta activar la eliminación en el portal. Avisa al profesor.' :
              'No se pudo confirmar la eliminación. Recarga la página y revisa tu entrega.', 'error');
          } finally {
            entregaOcupada = false;
            controles.forEach((c,i)=>{c.disabled=previos[i];});
            quitar.textContent='🗑 Eliminar';
          }
          }
        });
        return quitar;
      }

      var adjuntos = en.archivo_nombre==='Respuesta de laboratorio' ? [] : Array.isArray(en.archivos) && en.archivos.length ? en.archivos : [{ ruta: en.archivo_ruta, nombre: en.archivo_nombre }];
      var fotos = adjuntos.filter(function (a) { return ES_FOTO.test(a.nombre || ''); }).map(function (a) {
        return { id: a.ruta, titulo: a.nombre, archivo_ruta: a.ruta, archivo_nombre: a.nombre };
      });
      function abrirArchivo(a) {
        if (/^https:\/\//i.test(a.ruta || '')) { window.open(a.ruta, '_blank', 'noopener,noreferrer'); return; }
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
        var abrir = boton('Abrir ' + a.nombre, function () { return abrirArchivo(a); }, 'mosaico-boton');
        abrir.classList.add(ES_FOTO.test(a.nombre || '') ? 'abrir-foto-corto' : 'abrir-adjunto-corto');
        abrir.title = a.nombre;
        return el('li', null, [miniatura, abrir, botonEliminar(a)].filter(Boolean));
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

    function fotosGuardadasLaboratorio(t) {
      var en=t.entrega;
      if(!en || en.archivo_nombre==='Respuesta de laboratorio') return [];
      var archivos=Array.isArray(en.archivos)&&en.archivos.length ? en.archivos :
        (en.archivo_ruta ? [{ruta:en.archivo_ruta,nombre:en.archivo_nombre||''}] : []);
      return archivos.filter(a=>a&&a.ruta&&ES_FOTO.test(a.nombre||''));
    }

    function laboratorioCompleto(t) {
      if(!t.entrega)return false;
      var fotos=fotosGuardadasLaboratorio(t);
      var datos={};
      try{datos=JSON.parse(((t.instrucciones||'').match(/^LABDATA2027: (.+)$/m)||[])[1]||'{}');}catch(e){datos={};}
      var videos=Array.isArray(datos.videos)?datos.videos.filter(x=>/^https?:\/\/[^\s]+$/i.test(x.url||'')):[];
      return videos.length>0 && videos.every((v,i)=>fotos.some(a=>new RegExp('^Video '+(i+1)+' - ').test(a.nombre||'')));
    }

    function resultadoLectura(detalle,nota){
      const r=/Nota:\s*([\d.,]+)\s*\/\s*5\s*·\s*(\d+) palabras correctas\/min\s*·\s*(\d+) de (\d+) correctas\s*·\s*(\d+) segundos/i.exec(detalle||'');
      if(!r||!Number(r[4]))return el('p',{texto:detalle||'Lectura entregada'});
      const segundos=Number(r[5]), bien=Number(r[3]), total=Number(r[4]);
      const tiempo=Math.floor(segundos/60)+' min '+String(segundos%60).padStart(2,'0')+' s';
      const datos=[
        ['⭐ Calificación',String(nota??r[1])+' / 5'],
        ['🎯 Precisión',(100*bien/total).toFixed(1)+' %'],
        ['🟢 Reconocidas',bien],['🔴 Omitidas o no reconocidas',total-bien],
        ['⏱️ Tiempo',tiempo],['📈 Palabras correctas por minuto',r[2]]
      ];
      const grid=el('div');
      Object.assign(grid.style,{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,155px),1fr))',gap:'10px'});
      datos.forEach(([label,value])=>{
        const n=el('strong',{texto:String(value)});
        Object.assign(n.style,{display:'block',fontSize:'1.3rem',color:'#113e60'});
        const card=el('div',null,[el('span',{texto:label}),n]);
        Object.assign(card.style,{padding:'12px',background:'#eef6fc',borderRadius:'12px',color:'#244962'});
        grid.append(card);
      });
      return el('section',null,[el('h3',{texto:'Mi resultado de lectura'}),grid,el('p',{texto:'Se evaluaron '+total+' palabras hasta la última reconocida. El reconocimiento de voz puede equivocarse.'})]);
    }

    function lecturaEvaluada(t) {
      var box = el('div', {clase:'bloque'}), texto = t.instrucciones.split('\n').slice(1).join('\n'), palabras = texto.trim().split(/\s+/), spans = [], rec, inicio, resultado, activo = false;
      const practica=el('details',{clase:'lectura-practica'},[
        el('summary',{texto:'📖 Ver lectura para practicar'}),
        el('p',{texto:'Lee este texto las veces que necesites. Esta práctica no registra nota ni utiliza el micrófono.'}),
        el('div',{clase:'lectura-practica-texto',texto:texto.trim()})
      ]);
      var estado = el('p',{role:'status',texto:'Permite el micrófono. La voz puede procesarse por el proveedor del navegador; la nota es estimada.'});
      var cuerpo = el('p',{style:'font-size:1.25rem;line-height:2'});
      cuerpo.style.whiteSpace='pre-wrap';
      cuerpo.style.fontSize='1.25rem';
      cuerpo.style.lineHeight='1.85';
      texto.trim().split(/(\s+)/).forEach(function(w){
        if(!w)return;
        if(/^\s+$/.test(w)){cuerpo.appendChild(document.createTextNode(w));return;}
        var sp=el('span',{texto:w}); spans.push(sp); cuerpo.appendChild(sp);
      });
      var normal = function(w){return w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');};
      const dialogo=el('dialog',{clase:'lectura-pantalla'});
      const abrir=el('button',{type:'button',clase:'boton boton-principal',texto:'🎤 Comenzar lectura'});
      const cerrar=el('button',{type:'button',clase:'boton',texto:'Volver a tareas'});
      const iniciar=el('button',{type:'button',clase:'boton boton-principal',texto:'🎤 Comenzar lectura'});
      const detener=el('button',{type:'button',clase:'boton',texto:'Finalizar lectura',disabled:true});
      const guardar=el('button',{type:'button',clase:'boton',texto:'Reintentar guardar',hidden:true});
      const grabar=el('input',{type:'checkbox'});
      const soporte=!!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);
      grabar.disabled=!soporte;grabar.checked=soporte;
      const permiso=el('label',null,[grabar,' Grabar para escucharme al terminar']);
      const privacidad=el('p',{texto:soporte?'Al pulsar Comenzar lectura con la casilla marcada, se grabará automáticamente. El audio es temporal y se elimina al cerrar la lectura. El navegador puede enviar tu voz a su servicio de reconocimiento.':'Este navegador no permite la reproducción temporal. El reconocimiento puede procesar tu voz en línea.'});
      const resumen=el('section',{hidden:true});
      Object.assign(resumen.style,{maxWidth:'850px',margin:'auto',padding:'16px'});
      const cifras=el('div'),audioBox=el('div'),infoAudio=el('p',{role:'status'});
      resumen.append(cifras,infoAudio,audioBox);
      let leidas=0,correctas=0,sesion=0,guardada=false,grabador,flujo,url,player,observador;
      function liberar(){
        flujo?.getTracks().forEach(track=>track.stop());
        flujo=null;
      }
      function borrar(){
        if(grabador){
          grabador.onstop=grabador.ondataavailable=grabador.onerror=null;
          try{if(grabador.state!=='inactive')grabador.stop();}catch(_){}
          grabador=null;
        }
        liberar();
        if(player){player.pause();player.removeAttribute('src');player.load();player=null;}
        if(url)URL.revokeObjectURL(url);
        url=null;audioBox.replaceChildren();infoAudio.textContent='';
      }
      function salir(){
        sesion++;activo=false;pausa=false;pararReloj();observador?.disconnect();
        window.removeEventListener('pagehide',salir);
        try{rec?.abort();}catch(_){}
        borrar();
        if(dialogo.open)dialogo.close();
        if(guardada&&sec.isConnected)cargar();
      }
      async function preparar(turno){
        if(!grabar.checked||!soporte)return;
        try{
          const stream=await navigator.mediaDevices.getUserMedia({audio:true});
          if(turno!==sesion||!dialogo.open){stream.getTracks().forEach(track=>track.stop());return;}
          flujo=stream;
          const g=new MediaRecorder(stream,{audioBitsPerSecond:32000}),partes=[];
          grabador=g;
          g.ondataavailable=e=>{if(turno===sesion&&e.data.size)partes.push(e.data);};
          g.onerror=()=>{if(turno===sesion){liberar();infoAudio.textContent='No se pudo grabar el audio temporal.';}};
          g.onstop=()=>{
            if(turno!==sesion||!dialogo.open)return;
            liberar();
            if(!partes.length){infoAudio.textContent='No se obtuvo audio.';return;}
            const blob=new Blob(partes,{type:g.mimeType||partes[0].type});
            partes.length=0;
            url=URL.createObjectURL(blob);
            player=el('audio',{controls:true,'aria-label':'Reproducir mi lectura'});
            player.style.width='100%';player.src=url;
            player.onerror=()=>{if(turno===sesion)infoAudio.textContent='Este navegador no pudo reproducir el audio.';};
            audioBox.replaceChildren(el('h3',{texto:'🔊 Reproducir mi lectura'}),player,el('small',{texto:'Escúchala antes de volver a tareas. Al salir se elimina el audio.'}));
          };
          // Iniciar al abrirse el reconocimiento para conservar la primera sílaba.
        }catch(_){
          if(turno!==sesion)return;
          borrar();grabar.checked=false;
          infoAudio.textContent='No se pudo grabar. Puedes realizar la lectura sin reproducción.';
        }
      }
      async function enviar(){
        const turno=sesion;
        guardar.disabled=true;cerrar.disabled=true;
        try{
          const r=await db.rpc('portal2027_guardar_lectura',resultado);
          if(turno!==sesion)return;
          if(r.error)throw r.error;
          cifras.replaceChildren(resultadoLectura(r.data.detalle,r.data.nota));
          guardada=true;estado.textContent='Nota guardada en la libreta.';guardar.hidden=true;abrir.disabled=true;
        }catch(e){
          if(turno===sesion){estado.textContent='No se guardó la nota. '+(e.message||e);guardar.hidden=false;}
        }finally{guardar.disabled=false;cerrar.disabled=false;}
      }
      guardar.onclick=enviar;
      const progreso=el('progress',{max:palabras.length,value:0,'aria-label':'Avance de lectura'});
      progreso.style.width='100%';
      const reloj=el('strong',{texto:'00:00'});
      const reintentar=el('button',{type:'button',clase:'boton',texto:'Reintentar micrófono',hidden:true});
      let relojId,acumulado=0,intento=0,pausa=false;
      const tiempo=()=>acumulado+(inicio?Date.now()-inicio:0);
      function pararReloj(){
        clearInterval(relojId);acumulado=tiempo();inicio=0;
      }
      function mostrarInicio(){
        iniciar.hidden=false;iniciar.disabled=false;
        iniciar.textContent=leidas?'🎤 Continuar lectura':'🎤 Reintentar micrófono';
        reintentar.hidden=true;
      }
      function siguiente(){
        return palabras.slice(leidas,leidas+4).join(' ');
      }
      function finalizar(){
        if(!activo&&!pausa)return;
        activo=false;pausa=false;detener.disabled=true;reintentar.hidden=true;
        pararReloj();
        try{rec?.stop();}catch(_){}
        if(!correctas){borrar();estado.textContent='No se reconocieron palabras. No se guardó ninguna nota.';mostrarInicio();return;}
        resultado={p_tarea:t.id,p_seg:Math.max(2,acumulado/1000),p_leidas:leidas,p_correctas:correctas};
        try{if(grabador&&grabador.state!=='inactive')grabador.stop();}catch(_){}
        liberar();
        iniciar.hidden=detener.hidden=progreso.hidden=reloj.hidden=true;resumen.hidden=false;
        estado.textContent='Guardando nota…';dialogo.scrollTop=0;enviar();
      }
      detener.onclick=finalizar;
      function escuchar(){
        const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
        if(!SR||!window.isSecureContext){
          estado.textContent='Este navegador no ofrece reconocimiento de voz. Abre el enlace directamente en Chrome o Safari con HTTPS.';
          iniciar.hidden=true;detener.hidden=true;return;
        }
        const turno=sesion, base=leidas, aciertos=correctas;
        const motor=rec=new SR();
        const vigente=()=>turno===sesion&&motor===rec&&activo;
        const pista=flujo?.getAudioTracks()[0];
        function sinGrabacion(){
          if(!vigente()||!flujo)return;
          activo=false;pararReloj();
          try{motor.abort();}catch(_){}
          borrar();grabar.checked=false;
          infoAudio.textContent='Se desactivó la grabación para recuperar el reconocimiento.';
          escuchar();
        }
        function pausar(mensaje){
          if(!vigente())return;
          activo=false;pausa=leidas>0;pararReloj();
          try{motor.abort();}catch(_){}
          if(!pausa){borrar();grabar.checked=false;}
          else if(grabador?.state==='recording'){try{grabador.pause();}catch(_){}}
          mostrarInicio();detener.disabled=!pausa;
          estado.textContent=mensaje+(pausa?' Continúa desde «'+siguiente()+'».':' No se guardó nota.');
        }
        reintentar.onclick=()=>pausar('Se detuvo el micrófono. Pulsa el botón para volver a activarlo.');
        activo=true;pausa=false;intento++;
        iniciar.hidden=true;reintentar.hidden=true;detener.disabled=true;
        motor.lang=intento===1?'es-PA':'es-ES';
        motor.continuous=true;motor.interimResults=true;motor.maxAlternatives=1;
        let ultimo=Date.now(),iniciado=false;
        function tic(){
          if(!vigente())return;
          const s=Math.floor(tiempo()/1000);
          reloj.textContent=(grabador?.state==='recording'?'🔴 Grabando · ':'')+String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
          const espera=Date.now()-ultimo;
          if(espera>10000&&flujo&&leidas===base){sinGrabacion();return;}
          if(espera>8000){
            reintentar.hidden=false;
            estado.textContent=(iniciado?'No llegan palabras nuevas. ':'El micrófono no responde. ')+
              'Comprueba el permiso del micrófono y la conexión. Lee «'+siguiente()+'».';
          }
          if(espera>30000)pausar('No llegaron palabras durante 30 segundos. Revisa el micrófono y la conexión.');
        }
        clearInterval(relojId);relojId=setInterval(tic,500);
        motor.onstart=()=>{
          if(!vigente())return;
          iniciado=true;detener.disabled=false;
          try{
            if(grabador?.state==='inactive')grabador.start(1000);
            else if(grabador?.state==='paused')grabador.resume();
          }catch(_){sinGrabacion();return;}
          estado.textContent=(infoAudio.textContent?infoAudio.textContent+' ':'')+(grabador?'🔴 Grabando · ':'')+'🎙️ Escuchando. Lee en voz alta «'+siguiente()+'».';
        };
        motor.onspeechstart=()=>{
          if(!vigente())return;
          if(!inicio)inicio=Date.now();

          estado.textContent='🟢 Voz detectada. Sigue leyendo.';
        };
        motor.onresult=e=>{
          if(!vigente())return;
          let voz=[];
          for(let i=0;i<e.results.length;i++){
            const frase=e.results[i][0]?.transcript?.trim();
            if(frase)voz.push(...frase.split(/\s+/));
          }
          if(!voz.length)return;
          if(!inicio)inicio=Date.now();
          ultimo=Date.now();reintentar.hidden=true;
          let p=base,c=aciertos;
          const marcas=[];
          for(const palabra of voz){
            const w=normal(palabra);
            if(!w||p>=palabras.length)continue;
            for(let k=0;k<4&&p+k<palabras.length;k++){
              if(w!==normal(palabras[p+k]))continue;
              for(let j=0;j<k;j++)marcas[p+j]='red';
              p+=k;marcas[p++]='green';c++;break;
            }
          }
          for(let i=base;i<Math.max(leidas,p);i++){
            spans[i].style.background=marcas[i]==='green'?'#bbf7d0':marcas[i]==='red'?'#fecaca':'';
          }
          leidas=p;correctas=c;progreso.value=p;
          estado.textContent=p>base?'🟢 '+c+' correctas · '+p+' de '+palabras.length+' palabras':
            'Oí «'+voz.slice(-4).join(' ')+'». Lee desde «'+siguiente()+'».';
          if(p===palabras.length)finalizar();
        };
        motor.onerror=e=>{
          if(flujo&&['audio-capture','no-speech','aborted'].includes(e.error)){sinGrabacion();return;}
          pausar(({
          'not-allowed':'Activa el permiso de micrófono del sitio y del navegador en el celular.',
          'service-not-allowed':'El servicio de voz está bloqueado. Abre el portal en otro navegador compatible.',
          'audio-capture':'El micrófono está ocupado o no disponible. Cierra otras aplicaciones de audio.',
          'network':'Error de conexión con el servicio de voz. Prueba con otra red.',
          'no-speech':'No se detectó voz. Acerca el teléfono y lee en voz alta.',
          'language-not-supported':'Idioma no disponible. Vuelve a intentar con español alternativo.'
        })[e.error]||'Reconocimiento interrumpido. '+e.error);
        };
        motor.onend=()=>{
          if(flujo&&leidas===base){sinGrabacion();return;}
          pausar('El navegador detuvo el reconocimiento.');
        };
        try{
          // Usar la misma pista para el reconocimiento y la grabación local.
          if(pista)motor.start(pista);
          else motor.start();
        }catch(e){if(flujo)sinGrabacion();else pausar(e.message);}
      }
      function comenzar(){
        iniciar.disabled=true;estado.textContent='Preparando el micrófono…';
        if(pausa){escuchar();return;}
        const turno=++sesion;
        borrar();pararReloj();acumulado=leidas=correctas=progreso.value=0;
        reloj.textContent='00:00';spans.forEach(s=>s.style.background='');
        if(grabar.checked&&soporte&&(window.SpeechRecognition||window.webkitSpeechRecognition)){
          preparar(turno).then(()=>{if(turno===sesion&&dialogo.open)escuchar();});
        }else escuchar();
      }
      iniciar.onclick=comenzar;
      cerrar.onclick=salir;
      dialogo.addEventListener('cancel',e=>{e.preventDefault();if(!cerrar.disabled)salir();});
      abrir.onclick=()=>{
        dialogo.showModal();
        window.addEventListener('pagehide',salir);
        observador=new MutationObserver(()=>{if(!dialogo.isConnected)salir();});
        observador.observe(document.body,{childList:true,subtree:true});
        iniciar.hidden=false;iniciar.disabled=false;detener.hidden=false;detener.disabled=true;intento=0;
        estado.textContent='Cuando estés listo, pulsa «Comenzar lectura» para activar el micrófono y registrar tu lectura.';
      };
      dialogo.append(el('header',{clase:'lectura-barra'},[cerrar,el('strong',{texto:t.titulo})]),resumen,cuerpo,el('footer',{clase:'lectura-controles'},[reloj,iniciar,detener,estado,progreso,reintentar,guardar]));
      box.append(practica,permiso,privacidad,abrir,dialogo);return box;
    }
    // Etapa 3: «¿Qué se evaluará?» (rúbrica) y, ya calificada, la nota y el nivel donde quedó.
    function bloqueEvaluacion(t) {
      var ev = t.evaluacion;
      if (!ev) { return null; }
      var niveles = /^DUELO2027:/.test(t.instrucciones||'') && Array.isArray(ev.rubrica) ? ev.rubrica : [];
      var nota = (ev.nota === null || ev.nota === undefined || isNaN(Number(ev.nota))) ? null : Number(ev.nota);
      var idx = niveles.length && nota !== null ? C.nivelRubrica(niveles, nota) : -1;
      var partes = [];
      if (nota !== null) {
        partes.push(el('p', { clase: 'mi-nota-tarea' }, [
          '⭐ Tu nota: ', el('strong', { texto: nota.toFixed(1) + ' / 5' }),
          idx >= 0 ? ' · Nivel: ' : null, idx >= 0 ? el('strong', { texto: niveles[idx].nombre }) : null
        ]));
        if (ev.calificada_en) partes.push(el('small', { clase: 'fecha-nota-tarea', texto: 'Calificada el ' + C.fechaHora(ev.calificada_en) }));
        if (ev.comentario_nota) partes.push(el('p', { clase: 'comentario-nota-tarea', texto: '💬 ' + ev.comentario_nota }));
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
        return el('li',{clase:'tarea-tarjeta'},[el('h3',{texto:'Tarea '+t._n+' · '+t.titulo.replace(/^tarea\s*\d+\s*[-·:.]\s*/i,'')}),el('p',{texto:'Apreciación 1 · '+(t.notaFicha==null?'Pendiente':Number(t.notaFicha).toFixed(1)+' / 5')}),textoDesplegable('📝 Ver instrucciones', t.instrucciones.replace(/^FICHA2027: /,''), 'tarea-instrucciones', true),b]);
      }
      var en = t.entrega, est = /^LAB2027:/.test(t.instrucciones||'') && !laboratorioCompleto(t) ? estadoTarea(null) : estadoTarea(en), plazo = plazoInfo(t, !!en);
      if (/^PRACTICA:\d+\n/.test(t.instrucciones || '')) {
        return el('li',{clase:'tarea-tarjeta'},[el('h3',{texto:'🤖 Tarea '+t._n+' · '+t.titulo.replace(/^tarea\s*\d+\s*[-·:.]\s*/i,'')}),
          textoDesplegable('📝 Ver instrucciones', 'Conversa con el tutor, aclara dudas y practica usando el PDF de la clase. Debes contestar bien al menos '+t.instrucciones.split('\n')[0].split(':')[1]+' preguntas; tu nota de 1 a 5 entra a la apreciación de la semana.', 'tarea-instrucciones', true),
          en ? el('p',{texto:en.comentario || 'Práctica completada'}) : P.practicaChat(t, cargar)]);
      }
      if (/^LECTURA:\d+\n/.test(t.instrucciones || '')) return el('li',{clase:'tarea-tarjeta'},[el('h3',{texto:'🎤 Tarea '+t._n+' · '+t.titulo.replace(/^tarea\s*\d+\s*[-·:.]\s*/i,'')}), en ? resultadoLectura(en.comentario,t.evaluacion?.nota) : lecturaEvaluada(t)]);
      var datosLab={materiales:'',videos:[]};
      if(/^LAB2027:/.test(t.instrucciones||'')){
        try{datosLab=JSON.parse((t.instrucciones.match(/^LABDATA2027: (.+)$/m)||[])[1]||'{}');}catch(e){datosLab={};}
        if(!Array.isArray(datosLab.videos))datosLab.videos=[];
      }
      var panelesLab=[];
      datosLab.videos=datosLab.videos.filter(x=>/^https?:\/\/[^\s]+$/i.test(x.url||''));
      var hijos = [

        el('p', { clase: 'tarea-meta' }, [el('span', { clase: plazo.clase, texto: plazo.texto }), t.vale_nota ? el('span', { clase: 'vale-nota', texto: '⭐ Cuenta para la nota' }) : null]),
        textoDesplegable('📝 Ver instrucciones', C.separarPromptGuia(t.instrucciones).instrucciones.replace(/^LAB2027:[^\n]*\n?/,'').replace(/^LABDATA2027:[^\n]*\n?/,''), 'tarea-instrucciones', true),
        /^LAB2027:\s*https?:\/\/\S+/i.test(t.instrucciones||'') ? el('a',{clase:'boton boton-principal',texto:'🔬 Abrir laboratorio virtual',href:(t.instrucciones.match(/^LAB2027:\s*(\S+)/)||[])[1],target:'_blank',rel:'noopener noreferrer'}) : null,
        /^LAB2027:/.test(t.instrucciones||'') && datosLab.materiales ? el('section',{clase:'grupo-tareas27 grupo-laboratorios27'},[el('h4',{texto:'Materiales para el laboratorio'}),el('p',{texto:datosLab.materiales})]) : null,
        ...datosLab.videos.filter(x=>/^https?:\/\/[^\s]+$/i.test(x.url||'')).map((x,i)=>{
          var indicaciones=[x.indicaciones||x.actividad||'',...(x.actividades||[]).map(a=>[a.consigna,...(a.opciones||[])].filter(Boolean).join('\n'))].filter(Boolean).join('\n\n');
          var panel=el('section',{clase:'grupo-tareas27 grupo-laboratorios27'},[el('h4',{texto:'Video '+(i+1)+' · '+(x.titulo||'Observa el video')}),el('a',{clase:'boton boton-principal',texto:'▶ Ver video',href:x.url,target:'_blank',rel:'noopener noreferrer'}),el('div',{},indicaciones.split('\n').map(linea=>el('p',{texto:linea})))]);
          var guardadas=fotosGuardadasLaboratorio(t).filter(a=>new RegExp('^Video '+(i+1)+' - ').test(a.nombre||''));
          if(guardadas.length){
            var fotos=el('ul',{clase:'mosaico mosaico-entrega lab-fotos-guardadas'},guardadas.map(a=>{
              var img=el('img',{alt:a.nombre,decoding:'async'});
              var caja=el('button',{type:'button',clase:'mosaico-foto mosaico-quieta lab-foto-abrir','aria-label':'Ver foto: '+a.nombre,onclick:function(){C.abrir(C.BUCKET_ENTREGAS,a.ruta);}},[img]);
              cargarMiniatura(caja,img,C.BUCKET_ENTREGAS,a.ruta);
              var acciones=[];
              if(en && en.id && Number.isInteger(en.version) && a.ruta && !/^https:\/\//i.test(a.ruta) && en.nota_profesor == null && !(t.evaluacion && t.evaluacion.nota != null)) {
                var quitar=boton('🗑 Eliminar foto',async function(){
                  if(entregaOcupada || !window.confirm('¿Eliminar esta fotografía de tu entrega? No podrás deshacerlo.'))return;
                  entregaOcupada=true; quitar.disabled=true; quitar.textContent='Eliminando…';
                  try {
                    var respuesta=await db.rpc('portal2027_retirar_mi_archivo',{p_tarea:t.id,p_entrega:en.id,p_version:en.version,p_ruta:a.ruta});
                    if(respuesta.error)throw respuesta.error;
                    if(respuesta.data.en_storage)await db.storage.from(C.BUCKET_ENTREGAS).remove([a.ruta]);
                    if(!await cargar())aviso('Fotografía eliminada. Recarga la página para ver los cambios.','info');
                    else aviso('Fotografía eliminada.','ok');
                  }catch(e){aviso(e.code==='PGRST202'?'Falta activar la eliminación en Supabase.':'No se pudo eliminar la fotografía. Recarga la página e inténtalo de nuevo.','error');}
                  finally{entregaOcupada=false;quitar.disabled=false;quitar.textContent='🗑 Eliminar foto';}
                },'mosaico-boton');
                acciones.push(quitar);
              }
              return el('li',null,[caja].concat(acciones));
            }));
            panel.append(el('strong',{texto:guardadas.length+' fotografía(s) guardadas del video '+(i+1)}),fotos);
          }
          panelesLab.push(panel); return panel;
        }),
        /^LAB2027:/.test(t.instrucciones||'') ? el('p',{clase:'bloque-ayuda',texto:'Responde en tu cuaderno y adjunta las fotografías debajo de cada video. Pulsa Entregar laboratorio cuando termines.'}) : null,
        bloquePromptGuia(t),
        bloqueEvaluacion(t)
      ];
      var anexos = Array.isArray(t.adjuntos) ? t.adjuntos : [];
      // Material del profesor: siempre a la vista, sin pulsar nada.
      var materialVisible = anexos.length ? el('section', { clase: 'material-visible' },
        [el('h4', { texto: '📎 Material del profesor · ' + plural(anexos.length, 'archivo', 'archivos') }),
          el('div', { clase: 'material-plegado' }, recursos(anexos, aviso, true))]) : null;
      // Orden de la tarjeta: material visible → instrucciones (ocultas) → nota → entrega.
      var accesos = [];
      var instrucciones = hijos.splice(1, 1)[0];
      if (instrucciones) {
        if (instrucciones.tagName && instrucciones.tagName.toLowerCase() === 'details') {
          instrucciones.classList.add('acceso-instrucciones');
          instrucciones.open = false;
          instrucciones.querySelector('summary').textContent = '📝 Ver instrucciones';
          accesos.push(instrucciones);
        } else {
          accesos.push(el('details', { clase: 'acceso-instrucciones' },
            [el('summary', { texto: '📝 Ver instrucciones' }), instrucciones]));
        }
      }
      var evaluacion = hijos.find(function (n) { return n && n.matches && n.matches('.evaluacion-tarea'); });
      if (evaluacion) {
        // La rúbrica general ya no tiene botón propio; la de la tarea queda dentro de «Nota».
        var rubrica = evaluacion.querySelector('details.que-se-evaluara');
        if (rubrica && parteProyecto(t)) rubrica.remove();
        hijos.splice(hijos.indexOf(evaluacion), 1);
        accesos.push(el('details', { clase: 'acceso-nota' },
          [el('summary', { texto: '⭐ Nota' }), evaluacion]));
      }
      var contenidoEntrega = [];
      if (en && !en.soloNota && (!/^LAB2027:/.test(t.instrucciones||'') || fotosGuardadasLaboratorio(t).length)) contenidoEntrega.push(vistaEntrega(en, t));
      if (!en || en.estado === 'entregada') contenidoEntrega.push(bloqueEquipoEntrega(t) || formEntrega(t, matriculaId, datosLab.videos, panelesLab));
      var yaEntregada = !!(en && !en.soloNota);
      if (contenidoEntrega.length) accesos.push(el('details', { clase: 'acceso-entrega' + (yaEntregada ? ' acceso-entrega-hecha' : '') },
        [el('summary', { texto: yaEntregada ? '📷 Mi entrega' : '📤 Entregar tarea' })].concat(contenidoEntrega)));
      var bloques = [];
      if (materialVisible) bloques.push(materialVisible);
      if (accesos.length) bloques.push(el('div', { clase: 'accesos-tarea' }, accesos));
      bloques.push(el('p', { clase: 'tarea-extras' }, [el('a', { href: 'portal2027-calculadora-notas.html?modo=estudiante', target: '_blank', rel: 'noopener', texto: '🧮 Calcula tu nota' })]));
      Array.prototype.splice.apply(hijos, [1, 0].concat(bloques));
      return el('li', { clase: 'tarea-tarjeta ' + est.clase }, hijos);
    }

    function bloquePromptGuia(t) {
      var prompt = C.separarPromptGuia(t.instrucciones).prompt;
      if (!prompt) return null;
      var estado = el('small', { role: 'status', 'aria-live': 'polite' });
      var copiar = el('button', { type: 'button', clase: 'boton boton-principal', texto: '📋 Copiar prompt completo' });
      var texto = el('textarea', { readOnly: true, rows: '9', 'aria-label': 'Prompt para copiar y pegar', value: prompt, style: 'display:block;width:100%;box-sizing:border-box;min-height:180px;margin:12px 0;white-space:pre-wrap;font:inherit' });
      copiar.addEventListener('click', async function () {
        try { await navigator.clipboard.writeText(prompt); estado.textContent = 'Copiado. Pégalo en la IA que vas a usar.'; }
        catch (e) { texto.focus(); texto.select(); estado.textContent = 'Texto seleccionado. Pulsa Ctrl+C o usa Copiar en tu celular.'; }
      });
      return el('details', { clase: 'tarea-instrucciones' }, [el('summary', { texto: '🤖 Prompt guía para trabajar con IA' }),
        el('p', { texto: 'Adjunta el PDF en Gemini; luego copia este texto y pégalo en el chat.' }), copiar, estado, texto]);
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

    // Imagen e instrucciones que el profesor escribió para un ejercicio/circuito.
    function explicacionJuego(t) {
      var texto = C.separarExplicacion(t.instrucciones).explicacion;
      var fotos = (Array.isArray(t.adjuntos) ? t.adjuntos : []).filter(esFoto);
      if (!texto && !fotos.length) return null;
      return el('div', { clase: 'duelo-explicacion' }, [].concat(
        fotos.length ? recursos(fotos, aviso, true) : [],
        texto ? [el('div', { clase: 'duelo-instrucciones' }, [el('strong', { texto: '📝 Instrucciones' })].concat(
          texto.split(/\n\s*\n/).map(function (p) { return el('p', { texto: p }); })))] : []
      ));
    }
    /* ---------- Ciencia en Escena: mi equipo (4 a 6 estudiantes; solo el líder entrega y evalúa) ---------- */
    var equipoEstado = null;   /* null = sin datos (migración 0170 sin instalar): no se bloquea nada */
    var ROLES_EQUIPO = ['Investigador/a', 'Secretario/a', 'Encargado/a de materiales', 'Fotógrafo/a y tecnología', 'Vocero/a', 'Artista (música, baile o drama)'];
    function esParteProyecto(t) { return /^(?:🎬 Ciencia en Escena|Proyecto final) · /.test(String((t && t.titulo) || '')); }
    function bloqueEquipoEntrega(t) {
      var E = equipoEstado;
      if (!E || !esParteProyecto(t) || E.puede_entregar) { return null; }
      var lider = E.tiene_equipo && (E.integrantes || []).filter(function (x) { return x.es_lider; })[0];
      var texto = !E.tiene_equipo ? '👥 Primero arma tu equipo de Ciencias en Escena. Solo el líder sube los archivos del proyecto.'
        : E.es_lider ? '👥 Tu equipo necesita de 4 a 6 integrantes para subir archivos. Ahora tiene ' + E.total + '.'
        : '👥 Solo tu líder' + (lider ? ' (' + lider.nombre + ')' : '') + ' sube los archivos de este proyecto. Tú puedes leer y navegar.';
      return el('p', { clase: 'vacio-texto', texto: texto });
    }
    function seccionEquipo(claseId) {
      var caja = el('section', { clase: 'grupo-tareas27 equipo-ce' });
      var equipoAbierto = true; /* Mantener la elección al actualizar los datos */
      var designadoEscena=false;
      var seguimiento=null;
      function error(e) { aviso('No se pudo guardar: ' + (C.textoError ? C.textoError(e) : (e && e.message) || e), 'error'); }
      async function refrescar() {
        var antes = !!(equipoEstado && equipoEstado.puede_entregar);
        var r = await db.rpc('portal2027_ce_mi_equipo');
        if (r.error) { throw r.error; }
        equipoEstado = r.data;
        var permiso=await db.rpc('portal2027_puedo_crear_grupo',{p_clase:claseId,p_escena:true});
        designadoEscena=permiso.data===true;
        var sr=await db.rpc('portal2027_ce_mi_seguimiento',{p_clase:claseId});
        if(!sr.error)seguimiento=sr.data;
        if (antes !== !!equipoEstado.puede_entregar) { cargar(); return; }   /* rehace las tarjetas de entrega */
        pintar();
      }
      async function hacer(fn, ok) {
        try { await fn(); aviso(ok || '', ok ? 'ok' : 'info'); await refrescar(); } catch (e) { error(e); }
      }
      function nombreCorto(n) { return String(n || '').split(',').reverse().map(function (x) { return x.trim(); }).join(' '); }
      function pintar() {
        var E = equipoEstado;
        caja.textContent = '';
        var seguimiento=null;
        if (!E) { caja.hidden = true; return; }
        caja.hidden = false;
        var detalleEquipo = el('details', { clase: 'equipo-ce-desplegable' });
        detalleEquipo.open = equipoAbierto;
        detalleEquipo.addEventListener('toggle', function () { equipoAbierto = detalleEquipo.open; });
        detalleEquipo.append(el('summary', { texto: '🎬 Equipo de Ciencias en Escena', style: 'font-weight:700;cursor:pointer;padding:8px 0;' }));
        var contenidoEquipo = el('div', { clase: 'equipo-ce-contenido' });
        detalleEquipo.append(contenidoEquipo);
        caja.append(detalleEquipo);
        var avances=el('div',{clase:'seguimiento-escena',texto:'Cargando presentación y adelanto…'});
        caja.append(avances);
        db.rpc('portal2027_ce_mi_seguimiento',{p_clase:claseId}).then(function(r){
          if(r.error)throw r.error;
          seguimiento=r.data||{};
          var lista=seguimiento.avances||[];
          avances.replaceChildren(el('h4',{texto:'Presentación y adelanto del proyecto'}),
            lista.length?el('ul',{clase:'lista-tareas'},lista.map(function(x){return el('li',{texto:'Clase '+(Number(x.semana)/2)+' · '+x.fecha+' · '+(x.nota==null?'Sin nota':Number(x.nota).toFixed(1)+'/5.0')+(x.comentario?' · '+x.comentario:'')});})):el('p',{texto:'Aún no hay evaluaciones del profesor.'}));
        }).catch(function(e){avances.textContent='No se pudo cargar el seguimiento. '+C.textoError(e);});
        if (!E.tiene_equipo) {
          var nombre = el('input', { type: 'text', maxlength: '60', placeholder: 'Nombre del equipo', 'aria-label': 'Nombre del equipo' });
          var grito = el('input', { type: 'text', maxlength: '200', placeholder: 'Grito del equipo (una frase corta)', 'aria-label': 'Grito del equipo' });
          if(!designadoEscena){contenidoEquipo.append(el('p',{texto:'El profesor designará al coordinador que creará este equipo.'}));return;}
          contenidoEquipo.append(
            el('p', { texto: 'Cada equipo tiene de 4 a 6 compañeros de tu salón. Quien arma el equipo es el líder: elige a sus compañeros, reparte los roles, sube los archivos y evalúa el trabajo de cada uno. Los demás integrantes solo pueden leer y navegar.' }),
            el('label', null, ['Nombre del equipo ', nombre]), el('label', null, ['Grito ', grito]),
            boton('👑 Crear mi equipo (seré el líder)', function () {
              hacer(function () { return consultar(db.rpc('portal2027_ce_crear_equipo', { p_nombre: nombre.value, p_grito: grito.value })); }, 'Equipo creado. Ahora elige a tus compañeros.');
            }, 'boton-relleno'));
          return;
        }
        var Q = E.equipo, ints = E.integrantes || [];
        contenidoEquipo.append(el('p', null, [el('strong', { texto: (Q.numero?'Grupo '+Q.numero+' · ':'')+Q.nombre }), Q.grito ? ' · «' + Q.grito + '»' : '', ' · ' + E.total + ' de ' + E.maximo + ' integrantes (mínimo ' + E.minimo + ')']));
        if (!E.es_lider) {
          contenidoEquipo.append(el('p', { texto: 'Estás en modo lectura: tu líder sube los archivos y evalúa. Puedes navegar y leer todo.' }));
          contenidoEquipo.append(el('ul', null, ints.map(function (x) { return el('li', null, [el('strong', { texto: nombreCorto(x.nombre) + ': ' }), x.rol]); })));
          return;
        }
        if (E.total < E.minimo) { contenidoEquipo.append(el('p', { clase: 'vacio-texto', texto: 'Aún no puedes subir archivos: faltan ' + (E.minimo - E.total) + ' integrante(s) para llegar a 4.' })); }
        else { contenidoEquipo.append(el('p', { texto: '✅ Tu equipo ya puede subir archivos. Solo tú, como líder, puedes hacerlo.' })); }
        var filas = ints.map(function (x) {
          if (x.es_lider) { return el('tr', null, [el('td', { 'data-label': 'Integrante', texto: nombreCorto(x.nombre) + ' 👑 (tú)' }), el('td', { 'data-label': 'Rol', texto: 'Líder' }), el('td', { 'data-label': 'Nota', texto: '—' }), el('td')]); }
          var rol = el('select', { 'aria-label': 'Rol de ' + nombreCorto(x.nombre) }, ROLES_EQUIPO.concat(['Integrante']).map(function (r) { return el('option', { value: r, texto: r, selected: r === x.rol }); }));
          rol.addEventListener('change', function () { hacer(function () { return consultar(db.rpc('portal2027_ce_rol', { p_estudiante: x.estudiante_id, p_rol: rol.value })); }, 'Rol guardado.'); });
          var actual=(seguimiento&&seguimiento.participacion||[]).find(function(p){return p.estudiante_id===x.estudiante_id;})||{};
          var opcionesNota = [el('option', { value: '', texto: 'Sin nota', selected: actual.nota == null })];
          for (var v = 1; v <= 5; v += 0.5) { opcionesNota.push(el('option', { value: String(v), texto: v.toFixed(1), selected: actual.nota != null && Number(actual.nota) === v })); }
          var nota = el('select', { 'aria-label': 'Nota de trabajo de ' + nombreCorto(x.nombre) }, opcionesNota);
          var comentario=el('input',{type:'text',maxlength:'500',placeholder:'Comentario de participación',value:actual.comentario||'','aria-label':'Comentario de '+nombreCorto(x.nombre)});
          var guardar=boton('Guardar valoración',function(){hacer(function(){return consultar(db.rpc('portal2027_ce_participacion_guardar',{p_clase:claseId,p_estudiante:x.estudiante_id,p_nota:nota.value===''?null:Number(nota.value),p_comentario:comentario.value}));},'Valoración informativa guardada.');});
          return el('tr', null, [el('td', { 'data-label': 'Integrante', texto: nombreCorto(x.nombre) }), el('td', { 'data-label': 'Rol' }, [rol]), el('td', { 'data-label': 'Participación' }, [nota,comentario,guardar]),
            el('td', null, [boton('Quitar', function () {
              if (!window.confirm('¿Quitar a ' + nombreCorto(x.nombre) + ' del equipo? Volverá a la lista de disponibles.')) { return; }
              hacer(function () { return consultar(db.rpc('portal2027_ce_quitar', { p_estudiante: x.estudiante_id })); }, 'Integrante quitado.');
            }, 'boton-peligro')])]);
        });
        contenidoEquipo.append(
          el('p', null, [el('strong', { texto: '⭐ Participación de cada integrante' }), ' · valoración informativa para el profesor; no cambia la nota oficial.']),
          el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos' }, [
            el('thead', null, [el('tr', null, ['Integrante', 'Rol', 'Participación', ''].map(function (h) { return el('th', { scope: 'col', texto: h }); }))]),
            el('tbody', null, filas)])]));
        var disp = E.disponibles || [];
        contenidoEquipo.append(el('p', null, [el('strong', { texto: 'Compañeros disponibles (' + disp.length + ')' }), E.total >= E.maximo ? ' · el equipo está completo (6)' : ' · elige hasta completar ' + E.maximo]));
        if (!disp.length) { contenidoEquipo.append(el('p', { clase: 'vacio-texto', texto: 'No quedan compañeros sin equipo.' })); }
        else {
          contenidoEquipo.append(el('ul', { clase: 'lista-tareas' }, disp.map(function (x) {
            var agregar = boton('➕ Agregar', function () { hacer(function () { return consultar(db.rpc('portal2027_ce_agregar', { p_estudiante: x.estudiante_id })); }, nombreCorto(x.nombre) + ' se unió al equipo.'); });
            if (E.total >= E.maximo) { agregar.disabled = true; }
            return el('li', null, [nombreCorto(x.nombre) + ' ', agregar]);
          })));
        }
        contenidoEquipo.append(boton('Disolver el equipo', function () {
          if (!window.confirm('¿Disolver el equipo? Todos los integrantes quedarán sin equipo.')) { return; }
          hacer(function () { return consultar(db.rpc('portal2027_ce_disolver')); }, 'Equipo disuelto.');
        }, 'boton-peligro'));
      }
      pintar();
      refrescar().catch(error);
      return caja;
    }
    function seccionGrupoClase(claseId) {
      var caja=el('section',{clase:'grupo-tareas27 equipo-ce grupo-clase-estudiante'});
      async function consultarGrupo(){
        var r=await db.rpc('portal2027_clase_mi_grupo',{p_clase:claseId});
        if(r.error)throw r.error;
        if(r.data.tiene_equipo){
          var n=await db.rpc('portal2027_clase_nombres',{p_clase:claseId});
          var porId=new Map((n.data||[]).map(function(x){return [x.estudiante_id,x.nombre_clase];}));
          (r.data.integrantes||[]).forEach(function(x){x.nombre_clase=porId.get(x.estudiante_id)||'';});
        }
        pintar(r.data);
      }
      async function hacer(nombre,params,mensaje){
        try{
          await consultar(db.rpc(nombre,params));
          aviso(mensaje,'ok');
          await consultarGrupo();
        }catch(e){aviso('No se pudo cambiar el grupo. '+C.textoError(e),'error');}
      }
      function pintar(E){
        caja.replaceChildren(el('h3',{texto:'👥 Mi grupo de esta clase'}));
        if(!E.tiene_equipo){
          var nombre=el('input',{type:'text',maxlength:'60',placeholder:'Ejemplo: Mitocondrias rápidas','aria-label':'Título del grupo'});
          caja.append(el('p',{texto:'Si tú formas el grupo, serás el líder y escogerás de 3 a 5 compañeros (4 a 6 en total). Si otro líder te agrega, aquí verás tu grupo. Con este grupo harás láminas, laboratorios, retos, charlas y tareas grupales de la clase.'}),
            el('label',null,['Título del grupo ',nombre]),
            boton('Formar mi grupo',function(){hacer('portal2027_clase_crear_grupo',{p_clase:claseId,p_nombre:nombre.value.trim()||'Grupo'},'Grupo creado.');},'boton-relleno'));
          return;
        }
        var Q=E.equipo,ints=E.integrantes||[];
        caja.append(el('h4',{texto:'Grupo '+Q.numero+' · '+(/^\s*(grupo\s*\d*)?\s*$/i.test(Q.nombre||'')?'Título pendiente':Q.nombre)}),
          el('p',{texto:E.total+' de 6 integrantes. '+(E.total<4?'Faltan '+(4-E.total)+' para completar el mínimo de 4. ':'Grupo completo. ')+(E.es_lider?'Eres el líder.':'Tu líder organiza este grupo.')}),
          el('ul',{clase:'lista-tareas'},ints.map(function(x){return el('li',{texto:x.nombre+(x.nombre_clase?' · '+x.nombre_clase:'')+(x.es_lider?' 👑 líder':'')});})));
        if(!E.es_lider)return;
        var nombreGrupo=el('input',{type:'text',maxlength:'60',value:/^\s*(grupo\s*\d*)?\s*$/i.test(Q.nombre||'')?'':Q.nombre,placeholder:'Ejemplo: Mitocondrias rápidas'});
        var campos=ints.map(function(x){
          return {id:x.estudiante_id,nombre:x.nombre,entrada:el('input',{type:'text',maxlength:'30',value:x.nombre_clase,placeholder:'Ejemplo: Nucleótido'})};
        });
        caja.append(el('h4',{texto:'Nombres del grupo y de cada integrante'}),
          el('label',null,['Título del grupo (ejemplo: Mitocondrias rápidas) ',nombreGrupo]),
          ...campos.map(function(f){return el('div',{clase:'grupo-valoracion'},[el('label',null,[f.nombre+' ',f.entrada])]);}),
          boton('Guardar nombres',function(){
            var nombres={};campos.forEach(function(f){nombres[f.id]=f.entrada.value;});
            hacer('portal2027_clase_nombres_guardar',{p_clase:claseId,p_grupo:nombreGrupo.value.trim()||'Grupo',p_nombres:nombres},'Nombres guardados.');
          },'boton-relleno'));
        caja.append(el('h4',{texto:'Participación individual · informativa para el profesor'}));
        ints.filter(function(x){return !x.es_lider;}).forEach(function(x){
          var nota=el('select',{'aria-label':'Participación de '+x.nombre},[el('option',{value:'',texto:'Sin valoración'})].concat([1,1.5,2,2.5,3,3.5,4,4.5,5].map(function(n){return el('option',{value:String(n),texto:n.toFixed(1),selected:Number(x.nota)===n});})));
          var comentario=el('input',{type:'text',maxlength:'500',value:x.comentario||'',placeholder:'Comentario sobre '+x.nombre});
          caja.append(el('div',{clase:'grupo-valoracion'},[el('strong',{texto:x.nombre}),nota,comentario,
            boton('Guardar',function(){hacer('portal2027_clase_participacion_guardar',{p_clase:claseId,p_estudiante:x.estudiante_id,p_nota:nota.value?Number(nota.value):null,p_comentario:comentario.value},'Valoración informativa guardada.');})]));
        });
        var disponibles=E.disponibles||[];
        if(disponibles.length && E.total<6){
          caja.append(el('h4',{texto:'Compañeros disponibles'}),el('ul',{clase:'lista-tareas'},disponibles.map(function(x){
            return el('li',null,[x.nombre+' ',boton('Agregar',function(){hacer('portal2027_clase_agregar_grupo',{p_clase:claseId,p_estudiante:x.estudiante_id},'Compañero agregado.');})]);
          })));
        }
        if(E.total>1)caja.append(el('div',{clase:'grupo-clase-quitar'},ints.filter(function(x){return !x.es_lider;}).map(function(x){
          return boton('Quitar a '+x.nombre,function(){
            if(window.confirm('¿Quitar a '+x.nombre+' de este grupo?'))hacer('portal2027_clase_quitar_grupo',{p_clase:claseId,p_estudiante:x.estudiante_id},'Compañero retirado.');
          },'boton-secundario');
        })));
        caja.append(boton('Disolver grupo',function(){
          if(window.confirm('¿Disolver el Grupo '+Q.numero+'?'))hacer('portal2027_clase_disolver_grupo',{p_clase:claseId},'Grupo disuelto.');
        },'boton-peligro'));
      }
      caja.append(el('p',{texto:'Cargando tu grupo…'}));
      consultarGrupo().catch(function(e){caja.replaceChildren(el('p',{clase:'mensaje error',texto:'No se pudo cargar el grupo. '+C.textoError(e)}));});
      return caja;
    }
    function parteProyecto(t) {
      var m = /^(?:🎬 Ciencia en Escena|Proyecto final) · (\d+)\.\s*(.*)$/.exec(String((t && t.titulo) || ''));
      return m ? { n: Number(m[1]), texto: m[2] } : null;
    }
    var WORD_PARTES = { 1: 'Parte1-Anteproyecto', 2: 'Parte2-Observaciones', 3: 'Parte3-Resultados', 4: 'Parte4-Presentacion-e-informe' };
    function enlacesWordProyecto(t) {
      var pp = parteProyecto(t);
      if (!pp || !WORD_PARTES[pp.n]) { return null; }
      var base = '../plantillas/proyecto-final/' + WORD_PARTES[pp.n];
      return el('div', { clase: 'pf-descargas' }, [
        el('p', { texto: '⬇ Descarga el Word de esta parte y complétalo (con el escudo de la escuela y el formato MEDUCA):' }),
        el('a', { clase: 'boton boton-principal', href: base + '-VACIA.docx', download: '', texto: '📄 Plantilla vacía (Word)' }),
        ' ',
        el('a', { clase: 'boton boton-secundario', href: base + '-EJEMPLO.docx', download: '', texto: '📘 Ejemplo resuelto (Word)' })
      ]);
    }
    function tarjetaTarea(t, matriculaId) {
      var estado= /^LAB2027:/.test(t.instrucciones||'') && !laboratorioCompleto(t) ? estadoTarea(null) : estadoTarea(t.entrega);
      var esBono=C.esBono(t);
      if (/^FICHA2027:/.test(t.instrucciones || '') && t.notaFicha != null) estado={texto:'Calificada · '+Number(t.notaFicha).toFixed(1)+' / 5',clase:'estado-revisada'};
      if (/^DUELO2027:/.test(t.instrucciones || '')) {
        var soloPractica = !dueloEvaluado(t), revisada = t.entrega && t.entrega.estado === 'revisada';
        var titulo = 'Tarea '+String(t._n || 1).padStart(2,'0')+' · '+t.titulo.replace(/^tarea\s*\d+\s*[-·:.]\s*/i,'');
        var practica = el('a',{clase:'boton '+(soloPractica ? 'boton-principal' : 'boton-secundario boton-practica-opcional'),texto:'Practicar sin calificación',href:'../duelo-cientifico.html?tarea='+encodeURIComponent(t.id)+'&practica=1',target:'_blank',rel:'noopener'});
        return el('li',{clase:'tarea-fila tarea-compacta '+estado.clase,'data-tarea':t.id},[
          el('details',{clase:'tarea-tarjeta duelo-tarjeta'+(revisada?' duelo-revisada':'')},[
            el('summary',{clase:'tarea-cabecera'},[el('strong',{clase:'tarea-titulo',texto:(revisada?'✓ ':'')+titulo}),el('span',{clase:'estado '+estado.clase,texto:revisada?'Revisada ✓':soloPractica?'Práctica':t.entrega?estado.texto:'Por realizar'})]),
            revisada ? el('p',{clase:'duelo-nota',texto:'Ejercicio completado'+(t.notaCircuito!=null?' · Nota: '+t.notaCircuito.toFixed(1)+' / 5.0':'')}) : el('p',{texto:t.circuitoIds ? t.circuitoEtapas+' etapas de aprendizaje' : 'Ejercicio interactivo'}),
            explicacionJuego(t),
            el('div',{clase:'duelo-accion'},[practica,el('small',{texto:'Intentos ilimitados · No requiere código'})]),
            soloPractica || revisada ? null : el('div',{clase:'duelo-accion'},[el('a',{clase:'boton boton-principal',texto:'Realizar ejercicio evaluado',href:'../duelo-cientifico.html?tarea='+encodeURIComponent(t.id)+(t.circuitoIds?'&etapas='+encodeURIComponent(t.circuitoIds.join(',')):''),target:'_blank',rel:'noopener'}),el('small',{texto:'Requiere código del docente'})])
          ])
        ]);
      }
      var contenido=contenidoTarea(t,matriculaId);
      var detalle=el('details',{clase:'tarea-desplegable tarea-compacta-detalle'},[
        el('summary',null,[el('strong',{texto:parteProyecto(t)?'Parte '+parteProyecto(t).n+' · '+parteProyecto(t).texto:'Tarea '+String(t._n || 1).padStart(2,'0')+' · '+t.titulo.replace(/^tarea\s*\d+\s*[-·:.]\s*/i,'')}),el('span',{clase:'estado '+estado.clase,texto:estado.texto})])
      ]);
      var wordProyecto=enlacesWordProyecto(t);
      if(wordProyecto && /Anteproyecto/i.test(t.titulo||''))detalle.append(wordProyecto);
      if(esBono)detalle.querySelector('summary').prepend(el('span',{clase:'bono-etiqueta27',texto:'⭐ BONO · OPCIONAL'}));
      if(/^LAB2027:/.test(t.instrucciones||''))detalle.querySelector('summary').prepend(el('span',{clase:'bono-etiqueta27',texto:'🔬 LABORATORIO VIRTUAL'}));
      var cuerpo=el('ul',{clase:'tarea-contenido'},[contenido]);
      detalle.appendChild(cuerpo);
      return el('li',{clase:'tarea-fila tarea-compacta '+estado.clase+(esBono?' tarea-bono27':''),'data-tarea':t.id},[detalle]);
    }

    function contarTareas(tareas) {
      var obligatorias = tareas.filter(function(t) { return !C.esBono(t) && !/^DUELO2027:\s*PRACTICA/i.test(t.instrucciones || ''); });
      var hechas = obligatorias.filter(function(t) { return !!t.entrega && (!/^LAB2027:/.test(t.instrucciones||'') || laboratorioCompleto(t)); }).length;
      return { pendientes: obligatorias.length - hechas, hechas: hechas, total: obligatorias.length };
    }
    function indicadores(c) {
      return [el('span', {clase:'pill pill-pendiente', texto:c.pendientes+' pendientes'}),
        el('span', {clase:'pill pill-ok', texto:c.hechas+' realizadas'})];
    }
    function resumirPendientes(datos) {
      // El resumen general no se muestra en «Mis clases y tareas».
      resumen.textContent = '';
      resumen.hidden = true;
    }


    var almacen=typeof sessionStorage==='undefined'?null:sessionStorage;
    var pantallaActual=(almacen&&almacen.getItem('p27-volver'))||'inicio', datosActuales;
    if(almacen)almacen.removeItem('p27-volver');
    function ir(id){
      pantallaActual=id;
      dibujar(datosActuales);
      sec.scrollIntoView({block:'start'});
    }
    sec.addEventListener('portal2027-regresar-clase',function(e){
      if(pantallaActual==='inicio')return;
      e.preventDefault();
      const [id,seccion]=pantallaActual.split('/');
      ir(seccion?id:'inicio');
    });
    function dibujar(datos){
      datosActuales=datos;
      const abiertos=Array.from(cont.querySelectorAll('details')).map((n,i)=>n.open?i:-1).filter(i=>i>=0);
      const posicion=window.scrollY;
      cont.textContent='';
      const materias=datos.materias.map(m=>({...m,tareas:agruparCircuitos(m.tareas)}));
      const unidades=materias.flatMap(m=>C.unidades(m.plan||[]).map(c=>{
        const incluye=x=>c.ids.includes(x.clase_id);
        const ordenadas=m.tareas.filter(incluye).sort(C.ordenTareasUnidad);
        const tareas=ordenadas.filter(t=>!C.esBono(t)&&!/^LAB2027:/.test(t.instrucciones||''))
          .concat(ordenadas.filter(t=>!C.esBono(t)&&/^LAB2027:/.test(t.instrucciones||'')))
          .concat(ordenadas.filter(t=>C.esBono(t)));
        /* Las partes del proyecto final no cuentan en la numeración de las tareas de la clase. */
        tareas.filter(t=>String(t.titulo||'').search(/^(?:🎬 Ciencia en Escena|Proyecto final) · /)!==0).forEach((t,i)=>t._n=i+1);
        const seccionDe=x=>{
          const d=String((x&&x.descripcion)||'');
          if(d.indexOf('[RETOS]')===0)return 'retos';
          if(d.indexOf('[LAMINAS]')===0)return 'laminas';
          if(d.indexOf('[LABORATORIOS]')===0)return 'laboratorios';
          if(d.indexOf('[DIAGNOSTICO]')===0)return 'diagnostico';
          if(d.indexOf('[GRUPO]')===0)return 'grupoguia';
          if(d.indexOf('[INICIO]')===0)return 'inicio';
          return null;
        };
        const activos=(m.materiales||[]).filter(x=>!x.eliminado_en&&x.publicado!==false).filter(incluye);
        return {
          m,c,tareas,
          archivos:activos.filter(x=>!seccionDe(x)&&!/\.html$/i.test(x.archivo_nombre||'')).sort(C.ordenUnidad),
          juegos:activos.filter(x=>!seccionDe(x)&&/\.html$/i.test(x.archivo_nombre||'')).sort(C.ordenUnidad),
          retos:activos.filter(x=>seccionDe(x)==='retos').sort(C.ordenUnidad),
          laminas:activos.filter(x=>seccionDe(x)==='laminas').sort(C.ordenUnidad),
          laboratorios:activos.filter(x=>seccionDe(x)==='laboratorios').sort(C.ordenUnidad),
          inicio:activos.filter(x=>seccionDe(x)==='inicio').sort(C.ordenUnidad),
          diagnostico:activos.filter(x=>seccionDe(x)==='diagnostico').sort(C.ordenUnidad),
          grupoguia:activos.filter(x=>seccionDe(x)==='grupoguia').sort(C.ordenUnidad)
        };
      }));
      const [id,seccion]=pantallaActual.split('/');
      const actual=unidades.find(x=>x.c.id===id);
      if(!actual)pantallaActual='inicio';
      sec.classList.toggle('p27-navegando',!!actual);
      resumirPendientes({materias});
      resumen.hidden=true;
      const panel=el('div',{clase:'unidades27 unidades27-estudiante'});
      cont.append(panel);
      function cabecera(u,detalle){
        const bienvenida=Number(u.c.numero)===1;
        const contadores=el('span',{clase:'clase-pills'},[...indicadores(contarTareas(u.tareas)),el('span',{texto:'📎 '+u.archivos.length+' archivos'})]);
        const contenido=[bienvenida?null:el('strong',{texto:C.nombreUnidad(u.c.numero)}),el('b',{texto:bienvenida?'Bienvenidos al año escolar 2027':u.c.tema}),el('small',{texto:C.periodo(u.c)})];
        return detalle?[contadores,...contenido]:[...contenido,contadores];
      }
      // La fecha académica incluye la simulación usada por el profesor.
      const fechaClase = P.simulacion && P.simulacion.fecha
        ? P.simulacion.fecha
        : new Intl.DateTimeFormat('en-CA',{timeZone:'America/Panama',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      function esClaseActual(u){
        return !!(u.c.inicio && u.c.fin && fechaClase>=u.c.inicio && fechaClase<=u.c.fin);
      }
      if(!actual){
        if(!materias.length)panel.append(el('p',{texto:'Sin asignaturas para este trimestre.'}));
        for(const m of materias){
          panel.append(el('h3',{texto:m.materia}));
          const lista=unidades.filter(u=>u.m===m);
          if(!lista.length)panel.append(el('p',{texto:'Aún no hay clases publicadas.'}));
          for(const u of lista){
            const vigente=esClaseActual(u);
            const tarjeta=el('button',{type:'button',clase:'unidad27'+(vigente?' unidad27-actual':''),onclick:()=>ir(u.c.id)},cabecera(u));
            if(vigente){tarjeta.setAttribute('aria-label','Clase actual: '+C.nombreUnidad(u.c.numero)+'. '+u.c.tema);tarjeta.prepend(el('span',{clase:'unidad27-actual-etiqueta',texto:'Estamos en esta clase'}));}
            panel.append(tarjeta);
          }
        }
        return;
      }
      const {c,tareas,archivos,juegos,retos,laminas,laboratorios,diagnostico,grupoguia,inicio}=actual;
      const esInfo=/inform/i.test(String(actual.m.materia));
      const nombreProyecto=esInfo?'Proyecto final':'Ciencias en Escena';
      const esProyectoFinal=t=>String(t.titulo||'').search(/^(?:🎬 Ciencia en Escena|Proyecto final) · /)===0;
      const proyectoFinal=tareas.filter(esProyectoFinal).sort((x,y)=>String(x.titulo).localeCompare(String(y.titulo),'es',{numeric:true}));
      const tareasNormales=tareas.filter(t=>!esProyectoFinal(t));
      panel.append(el('div',{clase:'unidad27'+(esClaseActual(actual)?' unidad27-actual':'')},esClaseActual(actual)?[el('span',{clase:'unidad27-actual-etiqueta',texto:'Estamos en esta clase'}),...cabecera(actual,true)]:cabecera(actual,true)));
      if(seccion!=='proyecto' && Number(c.numero)>=2 && Number(c.numero)<=10){
        const numero=Math.floor(Number(c.numero)/2);
        const ejercicio=(actual.m.ejerciciosEscritos||[]).find(function(x){return new RegExp('^Ejercicio escrito\\s+'+numero+'\\b','i').test(x.titulo||'');});
        if(ejercicio && ejercicio.fecha_limite){
          const fecha=new Date(ejercicio.fecha_limite+'T12:00:00');
          const etiqueta=Number.isNaN(fecha.getTime())?ejercicio.fecha_limite:fecha.toLocaleDateString('es-PA',{day:'numeric',month:'long',year:'numeric'});
          panel.append(el('section',{clase:'ejercicio-escrito-estudiante'},[
            el('strong',{texto:'✏️ Ejercicio escrito · Clase '+numero}),
            el('span',{texto:'Fecha límite: '+etiqueta+' · '+(ejercicio.valor==null?'Pendiente':'Calificado')})
          ]));
        }
      }
      if(Array.isArray(c.rubrica_clase)&&c.rubrica_clase.length){
        panel.append(el('details',{clase:'rubrica-clase-estudiante'},[
          el('summary',{texto:'📋 Rúbrica de la clase'}),
          C.tablaRubrica ? C.tablaRubrica(c.rubrica_clase) : el('ul',null,c.rubrica_clase.map(function(n){return el('li',{texto:n.nota+' · '+n.nombre+': '+n.descripcion});}))
        ]));
      }
      if(!seccion){
        const semana1=Number(c.numero)===1, materia=String(actual.m.materia);
        const grado=/inform/i.test(materia)?'?g=8':'';
        if(semana1){
          const guardar=()=>{if(typeof sessionStorage!=='undefined')sessionStorage.setItem('p27-volver',c.id);};
          const paso=(n,icono,titulo,texto,nodo)=>el('div',{clase:'paso-s1'},[
            el('span',{clase:'paso-s1-num',texto:String(n)}),
            el('div',{clase:'paso-s1-cuerpo'},[el('strong',{texto:icono+' '+titulo}),el('p',{texto:texto}),nodo])]);
          const enlace=(href,txt)=>el('a',{clase:'paso-s1-boton',href:href,onclick:guardar,texto:txt});
          panel.append(el('section',{clase:'ruta-s1'},[
            (function(){
              const marco=el('iframe',{clase:'bienvenida-s1-marco',src:'introduccion-2027.html?c='+encodeURIComponent(c.id)+'&v=20261233'+(grado?'&g=8&m=info':''),title:'Bienvenidos al año escolar 2027',height:'620',scrolling:'no'});
              const ajustar=()=>{try{const d=marco.contentDocument;if(!d||!d.documentElement)return;marco.style.height=Math.ceil(d.documentElement.scrollHeight)+'px';}catch(e){}};
              marco.addEventListener('load',()=>{
                ajustar();
                try{const d=marco.contentDocument;if(d&&d.body){if(typeof ResizeObserver!=='undefined')new ResizeObserver(ajustar).observe(d.body);d.documentElement.style.overflow='hidden';}}catch(e){}
              });
              return marco;
            })()]));
        }
        /* Equipo de Ciencias en Escena › unificado en el botón principal de proyecto */
        const contar=clave=>[...laminas,...retos,...laboratorios].filter(m=>P.puestos.tiene(m,clave)&&P.puestos.parte(m)==='lamina').length;
        const puesto=(texto,clave)=>boton(texto+' ('+contar(clave)+') ›',()=>ir(id+'/p-'+clave),'accion27');
        const cinco=P.puestos.lista.filter(x=>/^L[1-5]$/.test(x.clave));
        const totalLaminas=cinco.reduce((n,x)=>n+contar(x.clave),0);
        const panelLaminas=el('div',{clase:'laminas-grupo',id:'laminas-grupo'},[
          ...cinco.map(x=>el('div',{clase:'lamina-col'},[
            boton(x.nombre+' ›',()=>ir(id+'/p-'+x.clave),'accion27'),
            ...laminas.filter(m=>m.archivo_ruta&&P.puestos.tiene(m,x.clave)&&P.puestos.parte(m)==='tarea').map(m=>
              boton('📄 Tarea '+x.clave.slice(1),async()=>{
                try{await C.descargar(C.BUCKET_MATERIALES,m.archivo_ruta,m.archivo_nombre);}
                catch(e){aviso('No se pudo abrir el PDF. '+C.textoError(e),'error');}
              },'lamina-pdf-abrir')),
            ...laminas.filter(m=>C.urlSegura(m.enlace)&&P.puestos.tiene(m,x.clave)&&P.puestos.parte(m)==='video').map(m=>
              boton('▶ Video '+x.clave.slice(1),()=>window.open(m.enlace,'_blank','noopener,noreferrer'),'lamina-pdf-abrir'))
          ]))
        ]);
        panelLaminas.hidden=true;
        const botonLaminas=boton('🖼️ Láminas ('+totalLaminas+') ›',()=>{
          panelLaminas.hidden=!panelLaminas.hidden;
          botonLaminas.textContent='🖼️ Láminas ('+totalLaminas+') '+(panelLaminas.hidden?'›':'▾');
          botonLaminas.setAttribute?.('aria-expanded',String(!panelLaminas.hidden));
        },'accion27');
        botonLaminas.setAttribute?.('aria-expanded','false');botonLaminas.setAttribute?.('aria-controls','laminas-grupo');
        const grupoDiagnostico=()=>{
          const principales=diagnostico.filter(m=>P.puestos.parte(m)==='lamina').length;
          const grupo=el('div',{clase:'laminas-grupo',id:'grupo-diag'},[el('div',{clase:'lamina-col'},[
            boton('🧪 Diagnóstico ('+principales+') ›',()=>ir(id+'/diagnostico'),'accion27'),
            ...diagnostico.filter(m=>m.archivo_ruta&&P.puestos.parte(m)==='tarea').map(m=>
              boton('📝 PDF 1',async()=>{
                try{await C.descargar(C.BUCKET_MATERIALES,m.archivo_ruta,m.archivo_nombre);}
                catch(e){aviso('No se pudo abrir el PDF. '+C.textoError(e),'error');}
              },'lamina-pdf-abrir'))
          ])]);
          grupo.hidden=true;
          const titulo='🧪 Prueba de diagnóstico ('+principales+') ';
          const b=boton(titulo+'›',()=>{
            grupo.hidden=!grupo.hidden;
            b.textContent=titulo+(grupo.hidden?'›':'▾');
            b.setAttribute?.('aria-expanded',String(!grupo.hidden));
          },'accion27');
          b.setAttribute?.('aria-expanded','false');b.setAttribute?.('aria-controls','grupo-diag');
          return [b,grupo];
        };
        const numerado=(clave,icono,titulo,nombre)=>{
          const propios=[...retos,...laboratorios].filter(m=>P.puestos.tiene(m,clave));
          const grupo=el('div',{clase:'laminas-grupo',id:'grupo-'+clave},[1,2,3].map(n=>{
            const delNumero=propios.filter(m=>P.puestos.numero(m)===n);
            return el('div',{clase:'lamina-col'},[
              boton(icono+' '+nombre+' '+n+' ('+delNumero.filter(m=>P.puestos.parte(m)==='lamina').length+') ›',()=>ir(id+'/p-'+clave+'-'+n),'accion27'),
              ...delNumero.filter(m=>m.archivo_ruta&&P.puestos.parte(m)==='tarea').map(m=>
                boton('📝 PDF '+n,async()=>{
                  try{await C.descargar(C.BUCKET_MATERIALES,m.archivo_ruta,m.archivo_nombre);}
                  catch(e){aviso('No se pudo abrir el PDF. '+C.textoError(e),'error');}
                },'lamina-pdf-abrir'))
            ]);
          }));
          grupo.hidden=true;
          const total=contar(clave);
          const b=boton(icono+' '+titulo+' ('+total+') ›',()=>{
            grupo.hidden=!grupo.hidden;
            b.textContent=icono+' '+titulo+' ('+total+') '+(grupo.hidden?'›':'▾');
            b.setAttribute?.('aria-expanded',String(!grupo.hidden));
          },'accion27');
          b.setAttribute?.('aria-expanded','false');b.setAttribute?.('aria-controls','grupo-'+clave);
          return [b,grupo];
        };
        const grupoInicio=()=>{
          if(!inicio.length)return [];
          const grupo=el('div',{clase:'laminas-grupo',id:'grupo-inicio'},inicio.map(m=>
            boton('📄 '+(m.titulo||m.archivo_nombre),async()=>{
              try{await C.descargar(C.BUCKET_MATERIALES,m.archivo_ruta,m.archivo_nombre);}
              catch(e){aviso('No se pudo abrir el archivo. '+C.textoError(e),'error');}
            },'lamina-pdf-abrir')));
          grupo.hidden=true;
          const titulo='🚀 Inicio de clase ('+inicio.length+') ';
          const b=boton(titulo+'›',()=>{grupo.hidden=!grupo.hidden;b.textContent=titulo+(grupo.hidden?'›':'▾');},'accion27');
          return [b,grupo];
        };
        panel.append(el('div',{clase:'accesos-clase-estudiante'},[
          ...grupoDiagnostico(),
          ...grupoInicio(),
          botonLaminas,panelLaminas,
          ...numerado('lab','🔬','Laboratorio','Laboratorio'),
          ...numerado('reto','🏆','Retos','Reto'),
          ...numerado('charla','🎤','Charlas','Charla'),
          boton('📝 Tareas ('+tareasNormales.length+') ›',()=>ir(id+'/tareas'),'accion27'),
          puesto('🏅 Evaluación final','fin')
        ]));
        if(!semana1)panel.append(el('div',{clase:'accesos-clase-estudiante'},[
          Number(c.numero)<=11?boton('👥 Grupo de esta clase ›',()=>ir(id+'/grupo'),'accion27 grupo-clase-acceso'):null,
          boton('📁 Materiales ('+archivos.length+') ›',()=>ir(id+'/materiales'),'accion27'),
          ([2,4,6,8,10,13].includes(Number(c.numero)))?boton((Number(c.numero)===13?'🎬 Entrega final · '+nombreProyecto:(esInfo?'📷 Seguimiento · '+nombreProyecto:'🎬 '+nombreProyecto+' · equipo y proyecto'))+' ('+proyectoFinal.length+') ›',()=>ir(id+'/proyecto'),'accion27 equipo-escena-acceso'):null
        ]));
      }else if(seccion==='grupo'){
        panel.append(seccionGrupoClase(c.id),el('section',{clase:'grupo-tareas27'},[
          el('h3',{texto:'📄 Cómo se trabaja y qué se evalúa en grupo'}),
          grupoguia.length?el('ul',{clase:'archivos-lista'},grupoguia.map(function(x){
            return el('li',{clase:'archivo-fila'},[
              el('div',{clase:'archivo-info'},[el('strong',{texto:x.titulo||x.archivo_nombre||'Guía'})]),
              el('div',{clase:'archivo-acciones'},[
                x.archivo_ruta?boton('⬇ Descargar',async function(){
                  try{await C.descargar(C.BUCKET_MATERIALES,x.archivo_ruta,x.archivo_nombre);}
                  catch(e){aviso('No se pudo descargar el archivo. '+C.textoError(e),'error');}
                },'boton-abrir'):null,
                x.enlace?C.enlace(x.enlace,'Abrir enlace'):null
              ])
            ]);
          })):el('p',{texto:'El profesor aún no ha publicado la guía de grupo.'})
        ]));
      }else if(seccion==='escena'){
        panel.append(seccionEquipo(c.id));
      }else if(seccion==='juegos'){
        panel.append(el('h3',{clase:'vista27-titulo',texto:'🎮 Juegos HTML'}));
        if(!juegos.length)panel.append(el('p',{texto:'El profesor aún no ha publicado juegos en esta clase.'}));
        var cuadriculaJuegos=el('div',{clase:'juegos-html-estudiante'});
        panel.append(cuadriculaJuegos);
        juegos.forEach(function(j,indice){
          var estado=el('span',{texto:''});
          var descargar=boton('Descargar HTML',async function(){
            descargar.disabled=true;estado.textContent='Descargando…';
            try{
              var r=await db.storage.from(C.BUCKET_MATERIALES).download(j.archivo_ruta);
              if(r.error)throw r.error;
              var url=URL.createObjectURL(new Blob([r.data],{type:'application/octet-stream'}));
              var a=document.createElement('a');a.href=url;a.download=j.archivo_nombre||'juego.html';
              document.body.append(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},60000);
              estado.textContent='Descarga iniciada.';
            }catch(e){estado.textContent='No se pudo descargar: '+C.textoError(e);}
            finally{descargar.disabled=false;}
          },'accion27');
          cuadriculaJuegos.append(el('article',{clase:'juego-html-tarjeta'},[el('span',{clase:'juego-html-numero',texto:String(indice+1).padStart(2,'0')}),el('strong',{texto:j.titulo||j.archivo_nombre}),descargar,estado]));
        });
      }else if(String(seccion).indexOf('p-')===0||seccion==='retos'||seccion==='laminas'||seccion==='laboratorios'||seccion==='diagnostico'){
        var titulosExtra={retos:'🎯 Retos',laminas:'🖼️ Láminas',laboratorios:'🔬 Laboratorios',diagnostico:'🧪 Prueba de diagnóstico'};
        var listaExtra=seccion==='retos'?retos:seccion==='laminas'?laminas:seccion==='laboratorios'?laboratorios:diagnostico;
        if(String(seccion).indexOf('p-')===0){
          const [clave,numero]=seccion.slice(2).split('-');
          titulosExtra[seccion]=(P.puestos.una(clave)||{nombre:'🗂️ Otras láminas'}).nombre;
          listaExtra=[...laminas,...retos,...laboratorios].filter(m=>P.puestos.tiene(m,clave)&&(!numero||P.puestos.numero(m)===Number(numero)));
          if(numero)titulosExtra[seccion]+=' '+numero;
        }
        panel.append(el('h3',{clase:'vista27-titulo',texto:titulosExtra[seccion]}));
        const pintar=(lista,destino)=>{
        if(!lista.length){
          destino.append(el('p',{texto:'El profesor aún no ha publicado elementos en esta sección.'}));
        }else{
          var limpios=lista.map(function(x){
            return Object.assign({},x,{descripcion:P.puestos.limpiar(String(x.descripcion||'').replace(/^\[(RETOS|LAMINAS|LABORATORIOS|DIAGNOSTICO|GRUPO)\]\s*/,''))});
          });
          var enlacesVideo=limpios.filter(function(x){return !esFoto(x)&&!!x.enlace&&(x.tipo==='enlace'||!x.archivo_ruta)&&!!videoDeEnlace(x);});
          var resto=limpios.filter(function(x){return enlacesVideo.indexOf(x)===-1;});
          var fotosConEnlace=resto.filter(function(x){return esFoto(x)&&!!x.enlace;});
          if(enlacesVideo.length){
            destino.append(el('div',{clase:'materiales-videos'},enlacesVideo.map(function(x){
              return el('article',{clase:'material-video-tarjeta'},[
                el('h4',{texto:x.titulo||'Video de la clase'}),
                el('div',{clase:'material-video-marco'},[videoDeEnlace(x)]),
                x.descripcion?el('p',{texto:x.descripcion}):null,
                C.enlace(x.enlace,'🔗 Abrir enlace original')
              ]);
            })));
          }
          if(fotosConEnlace.length){
            destino.append(el('ul',{clase:'archivos-lista'},fotosConEnlace.map(function(x){
              return filaArchivo(Object.assign({},x,{archivo_ruta:null,tipo:'enlace'}),aviso);
            })));
          }
          if(resto.length)destino.append(galeriaMateriales(resto,c,aviso));
        }
        };
        if(/^p-L[1-5]$/.test(seccion)){
          const destino=el('div');
          const botones=P.puestos.partes.map(([id,nombre])=>{
            const lista=listaExtra.filter(m=>P.puestos.parte(m)===id);
            const b=boton((id==='lamina'?'🖼️ Lámina':nombre)+' ('+lista.length+')',()=>ver(b,lista),'accion27');
            return b;
          });
          function ver(b,lista){
            botones.forEach(x=>x.setAttribute?.('aria-pressed',String(x===b)));
            destino.replaceChildren();pintar(lista,destino);
          }
          panel.append(el('div',{clase:'materiales-tipos',role:'group','aria-label':'Partes de la lámina'},botones),destino);
          ver(botones[0],listaExtra.filter(m=>P.puestos.parte(m)==='lamina'));
        }else pintar(listaExtra,panel);
      }else if(seccion==='materiales'){
        panel.append(el('h3',{clase:'vista27-titulo',texto:'📚 Materiales para aprender'}));
        if(!archivos.length)panel.append(el('p',{texto:'Sin materiales publicados.'}));
        else {
          var categorias=[
            {id:'imagenes',texto:'🖼️ Imágenes',filtrar:esFoto},
            {id:'pdf',texto:'📄 PDF',filtrar:function(x){return !esFoto(x)&&/\.pdf$/i.test(x.archivo_nombre||'');}},
            {id:'ppt',texto:'📊 PowerPoint',filtrar:function(x){return !esFoto(x)&&/\.(ppt|pptx)$/i.test(x.archivo_nombre||'');}},
            {id:'links',texto:'🔗 Enlaces',filtrar:function(x){return !esFoto(x)&&!!x.enlace&&(x.tipo==='enlace'||!x.archivo_ruta);}},
            {id:'otros',texto:'📁 Otros',filtrar:function(x){return !esFoto(x)&&!(/\.(pdf|ppt|pptx)$/i.test(x.archivo_nombre||''))&&!(x.enlace&&(x.tipo==='enlace'||!x.archivo_ruta));}}
          ].map(function(grupo){grupo.archivos=archivos.filter(grupo.filtrar);return grupo;}).filter(function(grupo){return grupo.archivos.length;});
          var barra=el('div',{clase:'materiales-tipos',role:'group','aria-label':'Tipos de materiales'});
          var contenidoMateriales=el('div',{clase:'materiales-tipo-contenido'});
          function mostrar(grupo){
            barra.querySelectorAll('button').forEach(function(b){
              b.setAttribute('aria-pressed',String(b.dataset.tipo===grupo.id));
            });
            if(grupo.id==='links'){
              contenidoMateriales.replaceChildren(el('div',{clase:'materiales-videos'},grupo.archivos.map(function(x){
                var video=videoDeEnlace(x);
                return el('article',{clase:'material-video-tarjeta'},[
                  el('h4',{texto:x.titulo||'Enlace de la clase'}),
                  video ? el('div',{clase:'material-video-marco'},[video]) : null,
                  !video ? el('p',{texto:'Este enlace se abre en otra página.'}) : null,
                  C.enlace(x.enlace,'🔗 Abrir enlace original')
                ]);
              })));
            } else contenidoMateriales.replaceChildren(galeriaMateriales(grupo.archivos,c,aviso));
          }
          categorias.forEach(function(grupo){
            var b=el('button',{type:'button',clase:'materiales-tipo-boton',texto:grupo.texto+' · '+grupo.archivos.length});
            b.dataset.tipo=grupo.id;b.addEventListener('click',function(){mostrar(grupo);});barra.append(b);
          });
          panel.append(barra,contenidoMateriales);
        }
      }else{
        const esProyecto=seccion==='proyecto';
        const visibles=esProyecto?proyectoFinal:tareasNormales;
        panel.append(el('h3',{clase:'vista27-titulo',texto:esProyecto?(esInfo?(Number(c.numero)===13?'🎬 Entrega final · Proyecto final':'📷 Seguimiento · Proyecto final'):(Number(c.numero)===2?'🎬 Mi proyecto Ciencia en Escena':Number(c.numero)===13?'🎬 Entrega final · Ciencias en Escena':'📷 Ciencias en Escena · proyecto final')):'✅ Mis tareas y retos'}));
        if(esProyecto){
          panel.append(el('p',{texto:esInfo?(Number(c.numero)===13?'Entrega final: sube aquí tu proyecto final. Es tu examen trimestral y vale el 100 % de la nota del examen; no hay prueba escrita.':'Seguimiento del proyecto final: sube archivos, fotografías o capturas de tus avances y escribe un resumen de lo realizado.'):Number(c.numero)===13?'Entrega final: sube por separado el video, la canción, los chistes, el PowerPoint, el informe y las fotografías. El proyecto representa el 50 % del examen trimestral; el examen escrito representa el otro 50 %.':Number(c.numero)===2?'Aquí encontrarás el proyecto completo y el anteproyecto. Organiza tu equipo y revisa todas las instrucciones.':'Seguimiento de Ciencias en Escena: sube fotografías, PDF, Word, MP3 o videos de tus avances y escribe un resumen de lo realizado.'}));
          if([2,4,6,8,10].includes(Number(c.numero)))panel.append(seccionEquipo(c.id));
          const FEST=P.proyectoFinal&&P.proyectoFinal.FESTIVAL;
          if(!esInfo && FEST && Number(c.numero)===2){
            const fechaF=(iso)=>new Date(iso+'T12:00:00').toLocaleDateString('es-PA',{weekday:'long',day:'numeric',month:'long'});
            panel.append(el('section',{clase:'grupo-tareas27'},[
              el('h4',{texto:'🎪 Festival Ciencia en Escena'}),
              el('p',{texto:FEST.intro}),
              el('ul',null,FEST.dias.map(d=>el('li',null,[el('strong',{texto:fechaF(d.fecha)+' · '+(d.salon?'Salón '+d.salon:'GRAN FINAL')+': '}),d.texto]))),
              el('p',null,[el('strong',{texto:'Las 4 actividades de cada equipo:'})]),
              el('ul',null,FEST.actividades.map(a=>el('li',null,[el('strong',{texto:a[0]+': '}),a[1]+'.']))),
              el('p',null,[el('strong',{texto:'📊 Tabla de evaluación del festival'})]),
              el('div',{clase:'tabla-contenedor'},[el('table',{clase:'tabla-datos'},[
                el('thead',null,[el('tr',null,['Criterio','Qué se evalúa','Puntos'].map(h=>el('th',{scope:'col',texto:h})))]),
                el('tbody',null,FEST.jurado.map(j=>el('tr',null,[el('td',{'data-label':'Criterio',texto:j[0]}),el('td',{'data-label':'Qué se evalúa',texto:j[1]}),el('td',{'data-label':'Puntos',texto:'1 a 5'})])))
              ])]),
              el('p',{texto:FEST.puntaje})
            ]));
          }
          const ideasPF=((P.proyectoFinalEstudiante?P.proyectoFinalEstudiante(P.gradoAlumnoPF,proyectoFinal):P.proyectoFinal)||{}).IDEAS||[];
          if(!esInfo && ideasPF.length && Number(c.numero)===2){
            let numeroIdea=0;
            panel.append(el('details',{clase:'grupo-tareas27'},[
              el('summary',null,[el('strong',{texto:'💡 Ideas de proyectos científicos ('+ideasPF.reduce((a,g)=>a+g[1].length,0)+' títulos)'})]),
              el('p',{texto:'Elige una idea o propón la tuya. Antes de empezar, pide la aprobación de tu profesor y revisa que sea segura y barata.'}),
              ...ideasPF.map(g=>el('details',null,[
                el('summary',null,[el('strong',{texto:g[0]})]),
                el('ul',null,g[1].map(x=>{numeroIdea++;return el('li',null,[el('strong',{texto:numeroIdea+'. '+x[0]+': '}),x[1]]);}))
              ]))
            ]));
          }

        }
        if(!visibles.length)panel.append(el('p',{texto:esProyecto?'El seguimiento está pendiente de habilitación por el profesor. Una vez habilitado, podrás subir tus archivos aquí.':'Sin tareas publicadas.'}));
        const obligatorias=el('ul',{clase:'lista-tareas tareas-estudiante-cuadricula'});
        const opcionales=el('ul',{clase:'lista-tareas tareas-estudiante-cuadricula'});
        const normales=tareasNormales.filter(t=>!C.esBono(t));
        const bonos=tareasNormales.filter(t=>C.esBono(t));
        panel.append(el('section',{clase:'grupo-tareas27'},[el('h4',{texto:esProyecto?'📤 Archivos y avances ('+visibles.length+')':'Obligatorias ('+normales.length+')'}),obligatorias]));
        if(bonos.length && !esProyecto)panel.append(el('section',{clase:'grupo-tareas27 grupo-retos27'},[el('h4',{texto:'Retos opcionales ⭐ ('+bonos.length+')'}),opcionales]));
        for(const t of visibles){
          const fila=tarjetaTarea(t,datos.matricula_id);
          const detalle=fila.querySelector('details');
          detalle.querySelector('summary').append(el('small',{texto:t.fecha_limite?'Entrega · '+new Date(t.fecha_limite).toLocaleString('es-PA',{timeZone:'America/Panama'}):'Sin fecha límite'}));
          if(/^LECTURA:|^PRACTICA:|^DUELO2027:/.test(t.instrucciones||'')){
            const nota=bloqueEvaluacion(t);if(nota)detalle.append(nota);
          }
          if(!t.entrega && !C.esBono(t))fila.classList.add('pendiente27');
          (C.esBono(t)?opcionales:obligatorias).append(fila);
        }
      }
      const detalles=cont.querySelectorAll('details');
      abiertos.forEach(i=>{if(detalles[i])detalles[i].open=true;});
      window.scrollTo(0,posicion);
    }


    var ultimaFirma = '';
    async function cargar(silencioso) {
      // No destruir una entrega en preparación por un refresco automático.
      if (silencioso === true && (entregaOcupada || cont.querySelector('details[open]:not(.duelo-tarjeta)') || Array.from(cont.querySelectorAll('audio,video')).some(x=>!x.paused))) return true;
      try {
        var r = await db.rpc('portal2027_mis_unidades', { p_trimestre: sel.value });
        if (r.error) { throw r.error; }
        var rc=await db.rpc('portal2027_mis_rubricas_clase',{p_trimestre:sel.value});
        if(rc.error)throw rc.error;
        var escritos=await db.rpc('portal2027_mis_ejercicios_escritos',{p_trimestre:sel.value});
        if(escritos.error)throw escritos.error;
        for(var materiaEscrita of (r.data.materias||[])){
          materiaEscrita.ejerciciosEscritos=(escritos.data||[]).filter(function(x){return x.materia===materiaEscrita.materia;});
        }
        try{var eqr=await db.rpc('portal2027_ce_mi_equipo');equipoEstado=eqr.error?null:eqr.data;}catch(eqe){equipoEstado=null;}
        var rubricasClase=new Map((rc.data||[]).map(function(x){return [x.clase_id,x.rubrica];}));
        for(var materiaRub of (r.data.materias||[]))for(var unidadRub of (materiaRub.plan||[])){
          unidadRub.rubrica_clase=rubricasClase.get(unidadRub.id)||null;
        }
        /* Semana 1 (introducción y diagnóstico): es igual para 7.º, 8.º y 9.º. Si el profesor aún no creó esa clase
           en Planificación, se muestra una clase de bienvenida automática (solo en el trimestre 1). No guarda nada. */
        var trimActual = trims.filter(function (t) { return t.id === sel.value; })[0];
        if (trimActual && Number(trimActual.numero) === 1) {
          /* Si el estudiante todavía no tiene ninguna materia asignada, igual ve la bienvenida de la semana 1. */
          if (!(r.data.materias || []).length) {
            r.data.materias = [{ materia: 'Bienvenida', materiales: [], tareas: [], plan: [], ejerciciosEscritos: [] }];
          }
          (r.data.materias || []).forEach(function (m) {
            m.plan = m.plan || [];
            if (!m.plan.some(function (p) { return Number(p.numero) === 1; })) {
              m.plan.push({ id: 'semana1-automatica', numero: 1, tema: 'Repaso y diagnóstico de conocimientos previos',
                fecha_inicio: '2027-03-01', fecha_fin: '2027-03-05', visible_estudiantes: true, automatica: true });
            }
          });
        }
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
          r.data.materias.forEach(function (m) { m.tareas.forEach(function (t) { if (porTarea[t.id]) { t.evaluacion = porTarea[t.id]; if(!t.entrega && t.evaluacion.nota!=null && !/^DUELO2027:/.test(t.instrucciones||''))t.entrega={estado:'revisada',soloNota:true}; } }); });
        } catch (e) { console.warn('Rúbricas del estudiante no disponibles', e); }
        // La entrega sigue vigente cuando el docente retira la nota; deja de estar revisada.
        r.data.materias.forEach(function(m){m.tareas.forEach(function(t){
          if(t.entrega && t.entrega.estado==='revisada' && !t.entrega.soloNota &&
             (Object.prototype.hasOwnProperty.call(t.entrega,'nota_profesor') ?
              t.entrega.nota_profesor == null : t.evaluacion && t.evaluacion.nota == null)){
            t.entrega.estado='entregada';
          }
        });});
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
