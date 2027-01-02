/* portal2027-clases-comun.js — utilidades compartidas de materiales, tareas y entregas (profesor y estudiante).
   Valida archivos en el navegador (la base y Storage vuelven a validar), construye nombres seguros y abre
   archivos privados con un enlace temporal de 10 minutos. */
(function () {
  'use strict';

  var P = window.portal2027;
  /* Orden fijo de cada clase (todos los grados). La marca [P:x] en la descripción indica el puesto. */
  P.puestos = (function () {
    var lista = [['L1','🖼️ Lámina 1','laminas'],['L2','🖼️ Lámina 2','laminas'],['L3','🖼️ Lámina 3','laminas'],['L4','🖼️ Lámina 4','laminas'],['L5','🖼️ Lámina 5','laminas'],
      ['charla','🎤 Charla','retos'],['reto','🏆 Reto','retos'],['lab','🔬 Laboratorio','laboratorios'],['t1','📝 Tarea 1','tareas'],['t2','📘 Tarea 2','tareas'],['fin','🏅 Evaluación final','laminas']]
      .map(function (x) { return { clave: x[0], nombre: x[1], seccion: x[2] }; });
    function de(m) { var r = /\[P:(\w+)\]/.exec(String((m && m.descripcion) || '')); return r ? r[1] : ''; }
    function tiene(m, clave) {
      var d = String((m && m.descripcion) || ''), p = de(m);
      if (clave === 'diag') return d.indexOf('[DIAGNOSTICO]') === 0;
      if (clave === 'lab') return d.indexOf('[LABORATORIOS]') === 0;
      if (clave === 'reto') return d.indexOf('[RETOS]') === 0 && p !== 'charla';
      if (clave === 'charla') return d.indexOf('[RETOS]') === 0 && p === 'charla';
      return d.indexOf('[LAMINAS]') === 0 && (clave === 'otras' ? !p : p === clave);
    }
    /* Partes de una lámina: la marca [T:x] separa tareas y ejercicio virtual; sin marca es la lámina. */
    var partes = [['lamina','🖼️ Subir lámina'],['tarea','📝 Tareas en clase'],['virtual','💻 Ejercicio virtual']];
    function parte(m) { var r = /\[T:(tarea|virtual|video)\]/.exec(String((m && m.descripcion) || '')); return r ? r[1] : 'lamina'; }
    /* Laboratorios, retos y charlas numerados: la marca [N:x] indica el número; sin marca es el 1. */
    function numero(m) { var r = /\[N:(\d)\]/.exec(String((m && m.descripcion) || '')); return r ? Number(r[1]) : 1; }
    return { lista: lista, de: de, tiene: tiene, partes: partes, parte: parte, numero: numero,
      marcaNumero: function (n) { return Number(n) > 1 ? ' [N:' + Number(n) + ']' : ''; },
      marcaParte: function (p) { return p === 'tarea' || p === 'virtual' ? ' [T:' + p + ']' : ''; },
      una: function (clave) { return lista.filter(function (x) { return x.clave === clave; })[0]; },
      marca: function (clave) { return /^(L[1-5]|charla|fin)$/.test(clave || '') ? ' [P:' + clave + ']' : ''; },
      limpiar: function (t) { return String(t || '').replace(/\s*\[[PTN]:\w+\]/g, '').trim(); } };
  })();
  var db = P.db;
  var F = P.archivos;

  var MIME = {
    pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', txt: 'text/plain',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    mp3: 'audio/mpeg', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm'
  };

  var C = (P.clases = {
    BUCKET_MATERIALES: F.LIMITES.materiales.bucket,
    BUCKET_ENTREGAS: F.LIMITES.entregas.bucket,
    MAX: F.LIMITES.materiales.maxBytes,
    ACEPTAR: '.pdf,.jpg,.jpeg,.png,.txt,.docx,.pptx,.xlsx,.mp3,.mp4,.mov,.webm'
  });

  // Conserva archivos pequeños, documentos y PNG transparentes. El decodificador
  // del navegador aplica EXIF antes de dibujar; no se aplica una segunda rotación.
  C.reducirImagen = async function (archivo, opciones) {
    var o = opciones || {};
    var umbral = o.umbralBytes == null ? F.COMPRESION.umbralBytes : o.umbralBytes;
    // WEBP (fotos de WhatsApp o del celular) se convierte siempre a JPG: el resto del portal solo guarda JPG o PNG.
    var esWebp = !!archivo && (/^image\/webp$/i.test(archivo.type || '') || /\.webp$/i.test(archivo.name || ''));
    if (!archivo || (!esWebp && !/^image\//i.test(archivo.type || '')) || (!esWebp && archivo.size <= umbral)) { return archivo; }
    var origen;
    try {
      if (window.createImageBitmap) {
        try { origen = await window.createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch (e) { /* alternativa abajo */ }
      }
      if (!origen) {
        origen = await new Promise(function (ok, mal) {
          var url = URL.createObjectURL(archivo), img = new Image();
          img.onload = function () { URL.revokeObjectURL(url); ok(img); };
          img.onerror = function () { URL.revokeObjectURL(url); mal(new Error('No se pudo leer la imagen.')); };
          img.src = url;
        });
      }
      var ancho = origen.width || origen.naturalWidth, alto = origen.height || origen.naturalHeight;
      if (!esWebp && Math.max(ancho, alto) <= 320 && !o.pasos) { return archivo; }
      var canvas = document.createElement('canvas'), cx = canvas.getContext('2d');
      if (!cx) { throw new Error('No se pudo preparar la imagen.'); }
      if (archivo.type === 'image/png') {
        canvas.width = ancho; canvas.height = alto;
        cx.drawImage(origen, 0, 0);
        var datos = cx.getImageData(0, 0, ancho, alto).data;
        for (var a = 3; a < datos.length; a += 4) {
          if (datos[a] < 255) { return archivo; }
        }
      }
      var limite = o.maxBytes || F.COMPRESION.maxBytes;
      var lado = Math.min(o.maxLado || F.COMPRESION.maxLado, Math.max(ancho, alto));
      var pasos = o.pasos || [];
      if (!o.pasos) {
        while (true) {
          [0.85, 0.7, 0.6].forEach(function (q) { pasos.push([lado, q]); });
          if (lado <= 160) { break; }
          lado = Math.max(160, Math.floor(lado * 0.8));
        }
      }
      for (var i = 0; i < pasos.length; i++) {
        var k = Math.min(1, pasos[i][0] / Math.max(ancho, alto));
        canvas.width = Math.max(1, Math.round(ancho * k));
        canvas.height = Math.max(1, Math.round(alto * k));
        cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, canvas.width, canvas.height);
        cx.drawImage(origen, 0, 0, canvas.width, canvas.height);
        var blob = await new Promise(function (ok) { canvas.toBlob(ok, 'image/jpeg', pasos[i][1]); });
        if (blob && blob.size < limite) {
          return new File([blob], (archivo.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: archivo.lastModified });
        }
      }
      throw new Error('No se pudo reducir la imagen al tamaño permitido.');
    } finally {
      if (origen && origen.close) { origen.close(); }
    }
  };

  C.urlSegura = function(valor) { try { var u = new URL(valor); return /^https?:$/.test(u.protocol) ? u.href : null; } catch(e) { return null; } };
  // Los audios se guardan como enlaces existentes, sin cambios de base de datos.
  C.audioDescarga = function(valor) {
    try {
      var u = new URL(valor), id = null;
      if (u.protocol !== 'https:') return null;
      if (u.hostname === 'drive.google.com') {
        var m = u.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/);
        id = m ? m[1] : (/^\/(uc|open)$/.test(u.pathname) ? u.searchParams.get('id') : null);
      } else if (u.hostname === 'drive.usercontent.google.com' && u.pathname === '/download') id = u.searchParams.get('id');
      if (id && /^[\w-]+$/.test(id)) {
        var d = new URL('https://drive.usercontent.google.com/download');
        d.searchParams.set('id', id); d.searchParams.set('export','download'); d.searchParams.set('confirm','t');
        if (u.searchParams.has('resourcekey')) d.searchParams.set('resourcekey',u.searchParams.get('resourcekey'));
        return d.href;
      }
      return /\.mp3$/i.test(u.pathname) ? u.href : null;
    } catch(e) { return null; }
  };
  C.esAudioEnlace = function(a) { return !!(a && /^🎵 /.test(a.titulo || '') && C.audioDescarga(a.enlace)); };
  C.enlace = function(valor, titulo) { var url = C.urlSegura(valor); return url ? P.el('a', { clase: 'boton boton-secundario boton-chico', href: url, target: '_blank', rel: 'noopener noreferrer', texto: titulo || 'Abrir enlace' }) : null; };

  // Orden único para la cuadrícula docente y la galería del estudiante.
  C.tituloFoto = function(m) { return String(m.titulo || m.archivo_nombre || 'Foto').replace(/\.(jpe?g|png)$/i, '').trim(); };
  C.grupoFoto = function(m) { return C.tituloFoto(m).replace(/\s*\d+\s*$/, '').trim() || 'Fotos'; };
  C.estadoFoto = function(m) { return m.eliminado_en ? 2 : m.publicado === false ? 1 : 0; };
  C.ordenarFotos = function(lista) {
    var min = new Map();
    function rango(m) { return m.orden_presentacion == null ? Infinity : Number(m.orden_presentacion); }
    function clave(m) { return C.estadoFoto(m) + ':' + C.grupoFoto(m); }
    function natural(a,b) { return a.localeCompare(b,'es',{numeric:true,sensitivity:'base'}); }
    lista.forEach(function(m) { var k=clave(m); min.set(k,Math.min(min.has(k)?min.get(k):Infinity,rango(m))); });
    return lista.slice().sort(function(a,b) {
      var ga=C.grupoFoto(a), gb=C.grupoFoto(b);
      return C.estadoFoto(a)-C.estadoFoto(b) || min.get(clave(a))-min.get(clave(b)) ||
        Number(/^clase\b/i.test(gb))-Number(/^clase\b/i.test(ga)) || natural(ga,gb) || ga.localeCompare(gb) ||
        rango(a)-rango(b) || natural(C.tituloFoto(a),C.tituloFoto(b)) || String(a.material_compartido||a.id).localeCompare(String(b.material_compartido||b.id));
    });
  };

  C.visorImagenes = function(materiales, inicial, bucket) {
    bucket = bucket || C.BUCKET_MATERIALES;
    var fotos = materiales.filter(function(m) { return m.archivo_ruta && /\.(jpe?g|png|webp|gif)$/i.test(m.archivo_nombre || '') && !m.eliminado_en; });
    var indice = fotos.findIndex(function(m) { return m.id === inicial.id; });
    if (indice < 0) return;
    var escala=1, x=0, y=0, cerrado=false, simulado=false, activo=false, ocupado=false, secuencia=0, orientacion=0;
    var puntos=new Map(), gesto=null, ultimo=null, toqueTimer=null;
    function cancelarToque(){clearTimeout(toqueTimer);toqueTimer=null;}
    function menuVisible(valor){capa.classList.toggle("visor-menu-oculto",activo&&!valor);}
    function alternarMenu(){if(activo)menuVisible(capa.classList.contains("visor-menu-oculto"));}
    var foco=document.activeElement, overflow=document.body.style.overflow, overflowHtml=document.documentElement.style.overflow;
    var capa=P.el('div',{clase:'visor-clases',role:'dialog','aria-modal':'true','aria-label':'Presentación de imágenes'});
    var imagen=P.el('img',{alt:'',draggable:false}), titulo=P.el('p'), contador=P.el('p');
    var marco=P.el('div',{clase:'visor-marco'}), controles=P.el('div',{clase:'controles'});
    imagen.draggable=false; marco.appendChild(imagen);
    function btn(nombre,fn){var b=P.el('button',{type:'button',texto:nombre});b.addEventListener('click',fn);controles.appendChild(b);return b;}
    function limitar(v,min,max){return Math.max(min,Math.min(max,v));}
    function pintar(){
      var w=marco.clientWidth,h=marco.clientHeight,iw=imagen.naturalWidth,ih=imagen.naturalHeight;
      var ratio=iw&&ih?Math.min(w/iw,h/ih):0;
      var mx=Math.max(0,(iw*ratio*escala-w)/2),my=Math.max(0,(ih*ratio*escala-h)/2);
      x=limitar(x,-mx,mx);y=limitar(y,-my,my);
      imagen.style.transform='translate('+x+'px,'+y+'px) scale('+escala+')';
      marco.classList.toggle('visor-ampliado',escala>1);
    }
    function reset(){cancelarToque();escala=1;x=y=0;puntos.clear();gesto=null;ultimo=null;pintar();}
    function zoomA(n,px,py){
      var r=marco.getBoundingClientRect(),cx=px==null?0:px-r.left-r.width/2,cy=py==null?0:py-r.top-r.height/2;
      n=limitar(n,1,5);var k=n/escala;x=cx-(cx-x)*k;y=cy-(cy-y)*k;escala=n;pintar();
    }
    function zoom(n){zoomA(escala+n);}
    function elementoFull(){return document.fullscreenElement||document.webkitFullscreenElement||null;}
    function desbloquear(){orientacion++;try{if(screen.orientation&&screen.orientation.unlock)screen.orientation.unlock();}catch(e){}}
    async function orientar(){
      if(!activo||!imagen.naturalWidth||!screen.orientation||!screen.orientation.lock)return;
      var ticket=++orientacion;
      try{await screen.orientation.lock(imagen.naturalHeight>imagen.naturalWidth?'portrait':'landscape');if(ticket!==orientacion&&!activo)desbloquear();}catch(e){}
    }
    function estadoFull(valor){var cambio=activo!==valor;activo=valor;if(cambio){cancelarToque();menuVisible(!valor);if(valor&&capa.contains(document.activeElement)){capa.tabIndex=-1;capa.focus();}}capa.classList.toggle('visor-full',valor);fullBtn.textContent=valor?'Salir de pantalla completa':'Pantalla completa';fullBtn.setAttribute('aria-pressed',String(valor));if(!valor)desbloquear();requestAnimationFrame(pintar);}
    function cambioFull(){if(elementoFull()===capa){estadoFull(true);orientar();}else if(activo&&!simulado){estadoFull(false);}}
    async function salirFull(){
      simulado=false;
      if(elementoFull()===capa){try{var salir=document.exitFullscreen||document.webkitExitFullscreen;if(salir)await salir.call(document);}catch(e){}}
      estadoFull(elementoFull()===capa);
    }
    async function alternarFull(){
      if(ocupado||cerrado)return;ocupado=true;
      try{
        if(activo){await salirFull();return;}
        var entrar=capa.requestFullscreen||capa.webkitRequestFullscreen||capa.webkitRequestFullScreen;
        if(entrar){try{await entrar.call(capa);}catch(e){}}
        if(cerrado){if(elementoFull()===capa)await salirFull();return;}
        simulado=elementoFull()!==capa;estadoFull(true);await orientar();
      }finally{ocupado=false;}
    }
    function cerrar(){
      if(cerrado)return;cerrado=true;cancelarToque();salirFull();desbloquear();
      document.removeEventListener('keydown',teclado);document.removeEventListener('fullscreenchange',cambioFull);document.removeEventListener('webkitfullscreenchange',cambioFull);window.removeEventListener('resize',pintar);
      if(observador)observador.disconnect();capa.remove();document.body.style.overflow=overflow;document.documentElement.style.overflow=overflowHtml;
      if(foco&&foco.isConnected)foco.focus();
    }
    function mostrar(){
      var m=fotos[indice],ticket=++secuencia;imagen.removeAttribute('src');imagen.alt=m.titulo||'Imagen de clase';titulo.textContent=m.titulo||'';contador.textContent=(indice+1)+' / '+fotos.length;controles.setAttribute('data-contador',contador.textContent);reset();
      db.storage.from(bucket).createSignedUrl(m.archivo_ruta,600).then(function(r){if(cerrado||ticket!==secuencia)return;if(r.error||!r.data)throw new Error('imagen');imagen.src=r.data.signedUrl;}).catch(function(){if(!cerrado&&ticket===secuencia)contador.textContent='No se pudo cargar la imagen.';});
    }
    imagen.addEventListener('load',function(){pintar();orientar();});
    imagen.addEventListener('error',function(){contador.textContent='No se pudo cargar la imagen.';});
    function pasar(n){indice=(indice+n+fotos.length)%fotos.length;mostrar();}
    function teclado(e){
      if(e.key==='Escape'){if(activo){if(simulado){e.preventDefault();salirFull();}return;}cerrar();}
      if(activo&&(e.key==='Tab'||e.key==='Enter'||e.key===' '&&e.target===capa)){menuVisible(true);if(e.target===capa&&e.key!=='Tab'){e.preventDefault();return;}}
      if(e.key==='ArrowRight'){e.preventDefault();pasar(1);}if(e.key==='ArrowLeft'){e.preventDefault();pasar(-1);}if(e.key==='+'||e.key==='=')zoom(.25);if(e.key==='-')zoom(-.25);
    }
    btn('◀ Anterior',function(){pasar(-1);});btn('Siguiente ▶',function(){pasar(1);});btn('Zoom +',function(){zoom(.25);});btn('Zoom −',function(){zoom(-.25);});btn('Restablecer',reset);
    var fullBtn=btn('Pantalla completa',alternarFull);fullBtn.setAttribute('aria-pressed','false');
    btn('Descargar',async function(){var m=fotos[indice];try{var r=await db.storage.from(bucket).download(m.archivo_ruta);if(r.error)throw r.error;var url=URL.createObjectURL(r.data),a=document.createElement('a');a.href=url;a.download=m.archivo_nombre||'imagen.jpg';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);}catch(e){contador.textContent='No se pudo descargar la imagen.';}});
    function par(){var a=Array.from(puntos.values()),p=a[0],q=a[1];return {d:Math.max(1,Math.hypot(p.x-q.x,p.y-q.y)),x:(p.x+q.x)/2,y:(p.y+q.y)/2};}
    function iniciar(id,px,py){
      puntos.set(id,{x:px,y:py});
      if(puntos.size===1)gesto={sx:px,sy:py,lx:px,ly:py,t:Date.now(),multi:false,mov:false,pan:escala>1};
      else if(puntos.size===2){cancelarToque();gesto={multi:true,prev:par()};ultimo=null;}
    }
    function mover(id,px,py){
      if(!puntos.has(id)||!gesto)return;puntos.set(id,{x:px,y:py});
      if(puntos.size>=2){var p=par(),a=gesto.prev;if(a){zoomA(escala*p.d/a.d,a.x,a.y);x+=p.x-a.x;y+=p.y-a.y;pintar();}gesto.prev=p;return;}
      if(gesto.multi){if(escala>1&&gesto.lx!=null){x+=px-gesto.lx;y+=py-gesto.ly;pintar();}gesto.lx=px;gesto.ly=py;return;}
      if(Math.hypot(px-gesto.sx,py-gesto.sy)>10){gesto.mov=true;cancelarToque();}
      if(escala>1){x+=px-gesto.lx;y+=py-gesto.ly;pintar();}gesto.lx=px;gesto.ly=py;
    }
    function terminar(id,px,py,cancelado){
      if(!puntos.has(id))return;puntos.delete(id);var g=gesto;
      if(puntos.size){if(g){g.multi=true;g.prev=puntos.size>=2?par():null;var p=Array.from(puntos.values())[0];g.lx=p.x;g.ly=p.y;}return;}
      gesto=null;if(cancelado||!g||g.multi){ultimo=null;return;}
      var dx=px-g.sx,dy=py-g.sy,dt=Date.now()-g.t;
      if(!g.pan&&escala===1&&Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.3){pasar(dx<0?1:-1);return;}
      if(!g.mov&&Math.hypot(dx,dy)<12&&dt<350){var ahora=Date.now();if(ultimo&&ahora-ultimo.t<320&&Math.hypot(px-ultimo.x,py-ultimo.y)<35){cancelarToque();zoomA(escala>1?1:2.5,px,py);ultimo=null;}else{ultimo={t:ahora,x:px,y:py};if(activo){cancelarToque();toqueTimer=setTimeout(function(){toqueTimer=null;ultimo=null;if(!cerrado)alternarMenu();},325);}}}else ultimo=null;
    }
    // La rueda amplía/reduce alrededor del puntero, sin desplazar la página.
    marco.addEventListener('wheel',function(e){
      e.preventDefault();
      var delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?marco.clientHeight:1);
      zoomA(escala*Math.exp(-limitar(delta,-240,240)*.0025),e.clientX,e.clientY);
    },{passive:false});
    if(window.PointerEvent){
      marco.addEventListener('pointerdown',function(e){if(e.pointerType==='mouse'&&e.button!==0)return;e.preventDefault();try{marco.setPointerCapture(e.pointerId);}catch(err){}iniciar(e.pointerId,e.clientX,e.clientY);});
      marco.addEventListener('pointermove',function(e){mover(e.pointerId,e.clientX,e.clientY);});
      ['pointerup','pointercancel','lostpointercapture'].forEach(function(tipo){marco.addEventListener(tipo,function(e){terminar(e.pointerId,e.clientX,e.clientY,tipo!=='pointerup');});});
    }else{
      ['touchstart','touchmove','touchend','touchcancel'].forEach(function(tipo){marco.addEventListener(tipo,function(e){e.preventDefault();Array.from(e.changedTouches).forEach(function(t){if(tipo==='touchstart')iniciar(t.identifier,t.clientX,t.clientY);else if(tipo==='touchmove')mover(t.identifier,t.clientX,t.clientY);else terminar(t.identifier,t.clientX,t.clientY,tipo==='touchcancel');});},{passive:false});});
    }
    var cerrarBtn=P.el('button',{type:'button',clase:'visor-cerrar','aria-label':'Cerrar',texto:'✕'});cerrarBtn.addEventListener('click',cerrar);
    capa.appendChild(cerrarBtn);capa.appendChild(titulo);capa.appendChild(marco);capa.appendChild(contador);capa.appendChild(controles);
    document.body.appendChild(capa);document.body.style.overflow='hidden';document.documentElement.style.overflow='hidden';
    document.addEventListener('keydown',teclado);document.addEventListener('fullscreenchange',cambioFull);document.addEventListener('webkitfullscreenchange',cambioFull);window.addEventListener('resize',pintar);
    var observador=window.ResizeObserver?new ResizeObserver(pintar):null;if(observador)observador.observe(marco);
    cerrarBtn.focus();mostrar();
  };

  C.miniatura = function(m) {
    if (!m.archivo_ruta || !/\.(jpe?g|png)$/i.test(m.archivo_nombre || '')) return null;
    var img = P.el('img', { alt: m.titulo, loading: 'lazy', clase: 'recurso-miniatura', hidden: true });
    db.storage.from(C.BUCKET_MATERIALES).createSignedUrl(m.archivo_ruta, 600).then(function(r) { if (!r.error && r.data) { img.src = r.data.signedUrl; img.hidden = false; } }).catch(function() {});
    return img;
  };

  // Devuelve { tipo } si el archivo es válido, o { error }.
  C.validar = function (archivo, uso) {
    if (!archivo) { return { error: 'Elija un archivo.' }; }
    var m = /\.([A-Za-z0-9]+)$/.exec(archivo.name || '');
    var tipo = m ? MIME[m[1].toLowerCase()] : null;
    if (!tipo || (tipo==='audio/mpeg' && uso==='entregas')) { return { error: 'Tipo de archivo no permitido. Use PDF, JPG, PNG, TXT, Word, PowerPoint, Excel o video (MP4, MOV, WEBM).' }; }
    var problema = F.errorTamano(archivo, uso || 'materiales');
    if (problema) { return { error: problema }; }
    return { tipo: tipo };
  };

  // Nombre apto para la ruta de Storage: sin acentos, espacios ni símbolos; conserva la extensión.
  C.nombreSeguro = function (nombre) {
    var limpio = String(nombre || 'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_');
    var m = /(\.[A-Za-z0-9]+)$/.exec(limpio);
    var ext = m ? m[1] : '';
    var base = ext ? limpio.slice(0, -ext.length) : limpio;
    return (base.slice(0, 60) || 'archivo') + ext.toLowerCase();
  };

  // Abre un archivo privado en otra pestaña con enlace temporal.
  C.abrir = async function (bucket, ruta) {
    var w = window.open('', '_blank');
    try {
      var r = await db.storage.from(bucket).createSignedUrl(ruta, 600);
      if (r.error) { throw r.error; }
      if (w) { w.location.href = r.data.signedUrl; } else { window.location.assign(r.data.signedUrl); }
    } catch (e) {
      if (w) { w.close(); }
      throw e;
    }
  };

  C.fechaHora = function (iso) {
    if (!iso) { return ''; }
    var d = new Date(iso);
    if (isNaN(d.getTime())) { return ''; }
    return d.toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' });
  };

  // ISO → valor para <input type="datetime-local"> (hora local).
  C.aInputFecha = function (iso) {
    if (!iso) { return ''; }
    var d = new Date(iso);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  };

  // <input datetime-local> → ISO (o null si está vacío).
  C.deInputFecha = function (valor) {
    if (!valor) { return null; }
    var d = new Date(valor);
    return isNaN(d.getTime()) ? null : d.toISOString();
  };


  /* ---------- Videos de las entregas ---------- */
  C.esVideo = function (nombre) { return /\.(mp4|mov|webm)$/i.test(nombre || ''); };

  // Enlace temporal (1 hora por defecto). Con `descargarComo` el navegador guarda el archivo en vez de reproducirlo.
  C.urlFirmada = async function (bucket, ruta, segundos, descargarComo) {
    var r = await db.storage.from(bucket).createSignedUrl(ruta, segundos || 3600, descargarComo ? { download: descargarComo } : undefined);
    if (r.error || !r.data) { throw r.error || new Error('No se pudo abrir el archivo'); }
    return r.data.signedUrl;
  };

  // Reproductor dentro de la página: se ve, se adelanta y se pone en pantalla completa sin descargar nada antes.
  C.reproductor = function (bucket, ruta, nombre) {
    var video = P.el('video', { clase: 'entrega-video', controls: true, preload: 'metadata', playsinline: true, 'aria-label': 'Video entregado: ' + nombre });
    var aviso = P.el('p', { clase: 'bloque-ayuda', texto: 'Cargando video…' });
    C.urlFirmada(bucket, ruta, 3600).then(function (url) { video.src = url; aviso.hidden = true; })
      .catch(function (e) { console.error('Cargar video', e); aviso.textContent = 'No se pudo cargar el video. Recargue la página.'; });
    return P.el('div', { clase: 'entrega-video-caja' }, [video, aviso]);
  };

  // Nombre claro para guardar en la PC: «9B - Apellido Nombre - Tarea.mp4». Sin los símbolos que Windows no admite.
  C.nombreParaPC = function (partes, original) {
    var m = /(\.[A-Za-z0-9]+)$/.exec(original || '');
    var base = partes.filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150);
    return (base || 'video') + (m ? m[1].toLowerCase() : '');
  };

  // Descarga normal (carpeta Descargas del navegador).
  C.descargar = async function (bucket, ruta, nombre) {
    var resultado = await db.storage.from(bucket).download(ruta);
    if (resultado.error || !resultado.data) { throw resultado.error || new Error('No se pudo descargar el archivo'); }
    var url = URL.createObjectURL(resultado.data);
    var a = document.createElement('a');
    a.href = url; a.download = nombre || ruta.split('/').pop() || 'archivo.pdf'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  };

  C.puedeElegirCarpeta = function () { return typeof window.showDirectoryPicker === 'function'; };

  // Guarda varios archivos en UNA carpeta de la PC (Chrome o Edge: se elige la carpeta una sola vez).
  // Debe llamarse directamente desde un clic. archivos: [{ bucket, ruta, nombre }]. Devuelve { guardados, omitidos, fallidos }.
  C.guardarEnCarpeta = async function (archivos, avance) {
    var carpeta = await window.showDirectoryPicker({ mode: 'readwrite', id: 'portal2027-videos' });
    var res = { guardados: 0, omitidos: 0, fallidos: [] };
    for (var i = 0; i < archivos.length; i++) {
      var a = archivos[i];
      if (avance) { avance(i + 1, archivos.length, a.nombre); }
      try {
        var r = await db.storage.from(a.bucket).download(a.ruta);
        if (r.error || !r.data) { throw r.error || new Error('descarga'); }
        var yaEsta = null;
        try { yaEsta = await (await carpeta.getFileHandle(a.nombre)).getFile(); } catch (e) { /* no existe todavía */ }
        if (yaEsta && yaEsta.size === r.data.size) { res.omitidos++; continue; }
        var h = await carpeta.getFileHandle(a.nombre, { create: true });
        var w = await h.createWritable();
        await w.write(r.data); await w.close();
        res.guardados++;
      } catch (e) { console.error('Guardar en la PC', a.nombre, e); res.fallidos.push(a.nombre); }
    }
    return res;
  };

  C.textoError = function (e, uso) { return F.textoError(e, uso || 'materiales'); };

  // ---- Rúbrica vista por el estudiante (etapa 3) ----
  // Menor nota que cubre un nivel: «5.0» -> 5, «4.0–4.9» -> 4. Devuelve null si el texto no trae números.
  C.notaMinimaNivel = function (texto) {
    var m = String(texto === null || texto === undefined ? '' : texto).match(/\d+(?:[.,]\d+)?/);
    return m ? Number(m[0].replace(',', '.')) : null;
  };
  // Índice del nivel de la rúbrica donde cae la nota: el de mayor mínimo que no supere la nota.
  // Si la nota queda por debajo de todos, es el nivel más bajo. -1 si no se puede decidir.
  C.nivelRubrica = function (rubrica, nota) {
    if (!Array.isArray(rubrica) || !rubrica.length || nota === null || nota === undefined || nota === '' || isNaN(Number(nota))) { return -1; }
    var n = Number(nota), mejor = -1, mejorMin = -Infinity, bajo = -1, bajoMin = Infinity;
    rubrica.forEach(function (nivel, i) {
      var min = C.notaMinimaNivel(nivel && nivel.nota);
      if (min === null) { return; }
      if (min <= n + 1e-9 && min > mejorMin) { mejor = i; mejorMin = min; }
      if (min < bajoMin) { bajo = i; bajoMin = min; }
    });
    return mejor !== -1 ? mejor : bajo;
  };
  // Tabla simple «Nota · Nivel · Qué se revisará»; marca con «Tu nivel» la fila donde quedó el estudiante.
  C.tablaRubricaEstudiante = function (niveles, indiceActual) {
    var el = P.el;
    return el('div', { clase: 'tabla-contenedor tabla-contenedor-rubrica' }, [el('table', { clase: 'tabla-datos tabla-rubrica' }, [
      el('thead', null, [el('tr', null, ['Nota', 'Nivel', 'Qué se revisará'].map(function (h) { return el('th', { scope: 'col', texto: h }); }))]),
      el('tbody', null, niveles.map(function (n, i) {
        var es = i === indiceActual;
        return el('tr', { clase: es ? 'rubrica-fila-actual' : null }, [
          el('td', { clase: 'rubrica-nota', 'data-label': 'Nota', texto: n.nota }),
          el('td', { clase: 'rubrica-nivel-nombre', 'data-label': 'Nivel' }, [n.nombre, es ? el('span', { clase: 'rubrica-tu-nivel', texto: 'Tu nivel' }) : null]),
          el('td', { clase: 'rubrica-descripcion', 'data-label': 'Qué se revisará', texto: n.descripcion })
        ]);
      }))
    ])]);
  };

  // ---- Etapa 4: calificar con un toque, filtro por semana, duplicar y plantillas de tarea ----
  // Un toque en 1-5 guarda al instante solo si el estudiante aún no tiene nota (cambiar una nota ya puesta exige motivo).
  C.puedeGuardarAlTocar = function (notaPrevia, activado) {
    return activado !== false && (notaPrevia === undefined || notaPrevia === null);
  };
  // Qué tareas se ven: null = la clase abierta; 'todas' = todo el trimestre; '__sin__' = sin clase; otro valor = id de clase.
  C.tareaEnFiltro = function (tarea, filtro, claseAbierta) {
    var clase = (tarea && tarea.clase_id) || null;
    if (filtro === null || filtro === undefined || filtro === '') { return clase === (claseAbierta || null); }
    if (filtro === 'todas') { return true; }
    if (filtro === '__sin__') { return clase === null; }
    return clase === filtro;
  };
  // Tipo de nota de una tarea: 'apreciacion' (semanal), 'ejercicio_escrito' o 'sin_nota'.
  C.tipoNotaTarea = function (tarea, evaluacion) {
    if (evaluacion) { return evaluacion.categoria === 'ejercicio_escrito' ? 'ejercicio_escrito' : 'apreciacion'; }
    return tarea && tarea.clase_id ? 'apreciacion' : 'sin_nota';
  };
  // Columna nueva de la libreta que necesita la copia: el ejercicio escrito siempre tiene su columna;
  // la apreciación solo crea columna si la copia queda sin clase (con clase entra al desglose de esa semana).
  C.columnaParaCopia = function (tipoNota, tieneClaseDestino) {
    if (tipoNota === 'ejercicio_escrito') { return 'ejercicio_escrito'; }
    if (tipoNota === 'apreciacion' && !tieneClaseDestino) { return 'apreciacion'; }
    return null;
  };
  // Título de la copia: en la misma clase se distingue con «(copia)»; el límite es 120 caracteres.
  C.tituloCopia = function (titulo, mismaClase) {
    var base = String(titulo === null || titulo === undefined ? '' : titulo).trim();
    if (!mismaClase) { return base.slice(0, 120); }
    var marca = ' (copia)';
    return base.slice(0, 120 - marca.length).trim() + marca;
  };
  // Las lecturas, prácticas con chatbot, juegos y fichas tienen estructura propia: no se duplican ni se guardan como plantilla.
  C.tareaDuplicable = function (tarea) {
    var i = (tarea && tarea.instrucciones) || '';
    return !!tarea && !tarea.eliminada_en && !/^(LECTURA|PRACTICA):\d+\n/.test(i) && !/^(DUELO2027|FICHA2027):/.test(i);
  };

  C.inicioUnidad = n => n>=2 && n<=11 ? n-n%2 : n;
  C.nombreUnidad = n => ({1:'Introducción y diagnóstico',12:'Ejercicio 5',13:'Examen trimestral'})[n] ||
    (n ? 'Clase '+(n<=11 ? Math.floor(n/2) : n-8) : 'Sin clase asignada');
  C.unidades = function(plan) {
    const grupos=new Map();
    for(const c of plan.slice().sort((a,b)=>a.numero-b.numero)){
      const k=C.inicioUnidad(c.numero);
      if(!grupos.has(k)) grupos.set(k,{...c,ids:[],numero:k,inicio:c.inicio_unidad||c.fecha_inicio});
      const u=grupos.get(k);
      u.ids.push(c.id);
      u.fin=u.fin_unidad||c.fin_unidad||c.fecha_fin;
      u.visible_estudiantes=u.visible_estudiantes!==false && c.visible_estudiantes!==false;
    }
    return Array.from(grupos.values());
  };
  C.periodo = function(c){
    const n=c.numero, fmt=d=>d?new Date(d+'T12:00:00').toLocaleDateString('es-PA',{day:'numeric',month:'short',year:'numeric'}):'—';
    return (n>=2 && n<=10?'Semanas '+n+' y '+(n+1):'Semana '+n)+' · '+fmt(c.inicio)+' – '+fmt(c.fin);
  };
  C.lectura=t=>/^LECTURA:\d+\n/.test(t.instrucciones||'');
  C.esBono=t=>/(?:^|\n)\[BONO2027\](?=\n|$)/.test(t?.instrucciones||'');
  C.PROMPT_JUEGO_IA = `Actúa como diseñador de videojuegos educativos y desarrollador web. Crea un juego interactivo para aprender y repasar exclusivamente el contenido del PDF que adjunto.

Mi temática favorita: [fútbol / carros / muñecas / anime / pesca / música urbana / otra].
Mecánica preferida: [trivia, carrera de preguntas, combinaciones, reto contrarreloj u otra]. Si no la indico, elige la que mejor se adapte al tema.

Primero, crea el juego como un artefacto o aplicación interactiva de Gemini, con vista previa jugable aquí mismo. Quiero poder abrirlo y probarlo de inmediato y usar las opciones disponibles para compartirlo o exportarlo. Entrega también todo el código en un único archivo HTML, con CSS y JavaScript incorporados, para descargarlo y abrirlo sin internet.

Requisitos del juego:
- Usa únicamente conceptos, definiciones, ejemplos y datos presentes en el PDF. No inventes contenido académico. Si no puedes leer el PDF, pídeme el texto antes de crear las preguntas.
- Incluye una pantalla inicial donde pueda escribir mi nombre y elegir la temática.
- Usa un diseño divertido, colorido y adaptable a celular y computadora, con texto legible y botones grandes.
- Combina varias formas de jugar cuando el contenido lo permita: preguntas de selección, emparejamiento, ordenar pasos o identificar conceptos.
- Da puntos, goles, turbo, estrellas o progreso relacionados con la temática elegida cuando acierte.
- Si fallo, muestra una explicación breve basada en el PDF y ofrece una pista o segunda oportunidad.
- Incluye marcador, barra de progreso, efectos visuales y un botón para activar o desactivar sonidos creados con Web Audio API.
- Al terminar, muestra mi resultado, un resumen de lo aprendido y un botón «Jugar de nuevo».
- No uses librerías externas ni recursos gráficos que necesiten internet. Comprueba que los botones, las respuestas, el progreso y el reinicio funcionen.

PDF adjunto: [adjunta aquí el PDF].`;
  C.promptGuiaActual = function(prompt) {
    var texto=String(prompt||'');
    return /^Actúa como un diseñador de videojuegos educativos y desarrollador web\. Quiero que crees una página web interactiva en un solo archivo HTML/.test(texto.trim())
      ? C.PROMPT_JUEGO_IA : texto;
  };
  C.separarPromptGuia = function(valor) {
    var texto = String(valor || ''), marca = '\n\n[PROMPT GUIA]\n', indice = texto.lastIndexOf(marca);
    var limpiar=s=>s.replace(/(?:^|\n\n)\[BONO2027\](?=\n|$)/,'');
    return indice < 0 ? {instrucciones:limpiar(texto),prompt:''} :
      {instrucciones:limpiar(texto.slice(0,indice)),prompt:C.promptGuiaActual(texto.slice(indice+marca.length))};
  };
  C.unirPromptGuia = function(instrucciones,prompt) {
    return String(instrucciones || '').trim() + (String(prompt || '').trim() ? '\n\n[PROMPT GUIA]\n' + String(prompt).trim() : '');
  };
  C.ordenUnidad=(a,b)=>Number(C.lectura(b))-Number(C.lectura(a)) ||
    (a.orden_presentacion??Infinity)-(b.orden_presentacion??Infinity) ||
    String(a.creado_en||'').localeCompare(b.creado_en||'') || a.titulo.localeCompare(b.titulo,'es',{numeric:true}) || a.id.localeCompare(b.id);
  // La explicación para estudiantes (juegos) va al final de las instrucciones, tras esta marca.
  C.MARCA_EXPLICACION='\n[EXPLICACION2027]\n';
  C.separarExplicacion=function(instr){
    const s=String(instr||''), i=s.indexOf(C.MARCA_EXPLICACION);
    return i<0?{base:s,explicacion:''}:{base:s.slice(0,i),explicacion:s.slice(i+C.MARCA_EXPLICACION.length).trim()};
  };
  C.ordenTareasUnidad=(a,b)=>{
    // Si el profesor ya fijó posiciones, se respeta ese orden tal cual (incluso mezclando
    // tareas, laboratorios y BONO). Lo que aún no tiene posición va después, en su grupo habitual.
    const grupo=t=>C.esBono(t)?2:/^LAB2027:/.test(t.instrucciones||'')?1:0;
    const fa=a.orden_presentacion!=null, fb=b.orden_presentacion!=null;
    if(fa&&fb)return (a.orden_presentacion-b.orden_presentacion) || C.ordenUnidad(a,b);
    if(fa!==fb)return fa?-1:1;
    return grupo(a)-grupo(b) || C.ordenUnidad(a,b);
  };
  C.reproductorMaterial=function(m){
    if(!/\.(mp3|mp4|webm|mov)$/i.test(m.archivo_nombre||'')||!m.archivo_ruta)return null;
    const box=P.el('div'), b=P.el('button',{type:'button',clase:'boton boton-secundario',texto:'▶ Reproducir'});
    box.append(b);
    b.onclick=async()=>{
      b.disabled=true;
      try{
        const r=await db.storage.from(C.BUCKET_MATERIALES).createSignedUrl(m.archivo_ruta,3600);
        if(r.error)throw r.error;
        const player=document.createElement(/\.mp3$/i.test(m.archivo_nombre)?'audio':'video');
        player.controls=true;player.src=r.data.signedUrl;box.replaceChildren(player);
        player.play().catch(()=>{});
      }catch(e){b.disabled=false;b.textContent='Reintentar reproducción';}
    };
    return box;
  };
})();
