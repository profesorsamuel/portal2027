/* portal2027-aportes-creativos.js — tres espacios al final de «Ciencia en Escena»:
   🎥 video · 🎵🎭 canción o drama · 😄 chistes. Aceptan PDF, imagen, MP3 o un enlace (p. ej. YouTube).
   Módulo independiente: se engancha debajo de «Partes del proyecto» sin modificar los demás archivos. */
(function () {
  'use strict';
  var P = window.portal2027;
  if (!P || !P.db || !P.el) { return; }
  var el = P.el, db = P.db, C = P.clases || {};
  var BUCKET = 'portal2027-entregas', MAX = 15 * 1024 * 1024;
  var TIPOS = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', mp3: 'audio/mpeg' };
  var ESPACIOS = [
    { tipo: 'video', icono: '🎥', titulo: 'Mi video', ayuda: 'Pega el enlace de YouTube donde subiste tu video. También puedes subir un PDF o una imagen.' },
    { tipo: 'cancion_drama', icono: '🎵', titulo: 'Mi canción o drama', ayuda: 'Sube la letra o el guion (PDF), una imagen, tu canción en MP3, o pega el enlace de YouTube.' },
    { tipo: 'chiste', icono: '😄', titulo: 'Mis chistes', ayuda: 'Sube tus chistes en PDF, imagen o MP3, o pega un enlace.' }
  ];
  var datos = null, cargando = false, error = '', borradores = {}, abiertos = {};

  function seguro(u) { try { var x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch (e) { return null; } }
  function idYoutube(u) {
    try {
      var x = new URL(u), h = x.hostname.replace(/^(www\.|m\.)/, ''), v = null;
      if (h === 'youtu.be') { v = x.pathname.slice(1); }
      else if (h === 'youtube.com') { v = x.searchParams.get('v') || (x.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/) || [])[1]; }
      return v && /^[\w-]{11}$/.test(v) ? v : null;
    } catch (e) { return null; }
  }
  function nombreSeguro(n) {
    var l = String(n || 'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_');
    var m = /(\.[A-Za-z0-9]+)$/.exec(l), ext = m ? m[1].toLowerCase() : '';
    return (ext ? l.slice(0, -ext.length) : l).slice(0, 60) + ext;
  }
  function msgError(e) {
    var t = (e && e.message) || '';
    if (e && (e.code === 'PGRST202' || /Could not find the function/i.test(t))) { return 'Falta instalar la actualización 0171 en Supabase.'; }
    return t || 'Ocurrió un error. Inténtalo de nuevo.';
  }

  async function cargar() {
    if (cargando) { return; }
    cargando = true;
    try {
      var r = await db.rpc('portal2027_aportes_mios');
      if (r.error) { throw r.error; }
      datos = r.data; error = '';
    } catch (e) { error = msgError(e); datos = datos || { estudiante_id: null, aportes: [] }; }
    cargando = false; pintar(true);
  }

  function vistaAporte(a) {
    var cuerpo = [];
    var yt = a.enlace ? idYoutube(a.enlace) : null;
    if (yt) {
      var marco = el('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + yt, title: a.titulo || 'Video', loading: 'lazy', allowfullscreen: '' });
      marco.style.width = '100%'; marco.style.maxWidth = '480px'; marco.style.aspectRatio = '16/9'; marco.style.border = '0'; marco.style.borderRadius = '8px';
      cuerpo.push(marco);
    } else if (a.enlace && seguro(a.enlace)) {
      cuerpo.push(el('a', { href: seguro(a.enlace), target: '_blank', rel: 'noopener noreferrer', texto: '🔗 Abrir enlace' }));
    }
    if (a.ruta) {
      var nom = a.nombre || 'archivo', cont = el('div', null, []);
      if (/\.mp3$/i.test(nom) || /\.(jpe?g|png)$/i.test(nom)) {
        var esAudio = /\.mp3$/i.test(nom);
        var medio = el(esAudio ? 'audio' : 'img', esAudio ? { controls: '', preload: 'none' } : { alt: nom });
        if (!esAudio) { medio.style.maxWidth = '100%'; medio.style.maxHeight = '260px'; medio.style.borderRadius = '8px'; }
        cont.append(medio);
        db.storage.from(BUCKET).createSignedUrl(a.ruta, 3600).then(function (r) { if (r.data) { medio.src = r.data.signedUrl; } });
      }
      var abrir = el('button', { type: 'button', clase: 'boton boton-secundario', texto: '📎 Abrir ' + nom });
      abrir.addEventListener('click', async function () {
        try { if (C.abrir) { await C.abrir(BUCKET, a.ruta); } else { var r = await db.storage.from(BUCKET).createSignedUrl(a.ruta, 600); window.open(r.data.signedUrl, '_blank', 'noopener'); } }
        catch (e) { window.alert(msgError(e)); }
      });
      cont.append(abrir); cuerpo.push(cont);
    }
    var borrar = el('button', { type: 'button', clase: 'boton boton-secundario', texto: '🗑 Quitar' });
    borrar.addEventListener('click', async function () {
      if (!window.confirm('¿Quitar este envío?')) { return; }
      borrar.disabled = true;
      try {
        var r = await db.rpc('portal2027_aporte_borrar', { p_id: a.id });
        if (r.error) { throw r.error; }
        if (r.data && r.data.ruta) { try { await db.storage.from(BUCKET).remove([r.data.ruta]); } catch (e) { /* el registro ya se quitó */ } }
        await cargar();
      } catch (e) { borrar.disabled = false; window.alert(msgError(e)); }
    });
    return el('li', { clase: 'aporte27' }, [el('strong', { texto: a.titulo || 'Sin título' }), ' ', el('small', { texto: new Date(a.creado_en).toLocaleDateString('es-PA') })].concat(cuerpo, [borrar]));
  }

  function formulario(esp) {
    var b = borradores[esp.tipo] = borradores[esp.tipo] || { titulo: '', enlace: '' };
    var titulo = el('input', { type: 'text', maxlength: '120', placeholder: 'Título (opcional)', 'aria-label': 'Título de ' + esp.titulo, value: b.titulo });
    var enlace = el('input', { type: 'url', inputmode: 'url', maxlength: '2048', placeholder: 'https://youtu.be/…', 'aria-label': 'Enlace', value: b.enlace });
    var archivo = el('input', { type: 'file', accept: '.pdf,.jpg,.jpeg,.png,.mp3', 'aria-label': 'Archivo PDF, imagen o MP3' });
    var estado = el('p', { role: 'status', 'aria-live': 'polite' });
    var enviar = el('button', { type: 'submit', clase: 'boton boton-principal', texto: 'Enviar' });
    titulo.addEventListener('input', function () { b.titulo = titulo.value; });
    enlace.addEventListener('input', function () { b.enlace = enlace.value; });
    var f = el('form', { clase: 'formulario-clases' }, [
      el('label', { clase: 'campo-comentario' }, ['Título', titulo]),
      el('label', { clase: 'campo-comentario' }, ['Enlace (YouTube u otro)', enlace]),
      el('label', { clase: 'campo-comentario' }, ['O sube un archivo (PDF, imagen JPG/PNG o MP3, máx. 15 MB)', archivo]),
      enviar, estado
    ]);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var url = enlace.value.trim(), file = archivo.files[0], ruta = null, nombre = null;
      if (!url && !file) { estado.textContent = 'Pega un enlace o elige un archivo.'; return; }
      if (url && !seguro(url)) { estado.textContent = 'El enlace debe comenzar con https://'; return; }
      if (file) {
        var m = /\.([A-Za-z0-9]+)$/.exec(file.name || ''), tipoMime = m ? TIPOS[m[1].toLowerCase()] : null;
        if (!tipoMime) { estado.textContent = 'Solo se aceptan PDF, JPG, PNG o MP3.'; return; }
        if (file.size > MAX) { estado.textContent = 'El archivo pesa más de 15 MB.'; return; }
      }
      if (!datos || !datos.estudiante_id) { estado.textContent = error || 'No se pudo identificar tu cuenta. Recarga la página.'; return; }
      enviar.disabled = true; estado.textContent = file ? 'Subiendo el archivo…' : 'Guardando…';
      try {
        if (file) {
          ruta = 'aportes/' + datos.estudiante_id + '/' + esp.tipo + '/' + Date.now() + '-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)) + '-' + nombreSeguro(file.name);
          nombre = file.name;
          var s = await db.storage.from(BUCKET).upload(ruta, file, { contentType: tipoMime, cacheControl: '0', upsert: false });
          if (s.error) { throw s.error; }
        }
        var r = await db.rpc('portal2027_aporte_guardar', { p_tipo: esp.tipo, p_titulo: titulo.value, p_enlace: url || null, p_ruta: ruta, p_nombre: nombre });
        if (r.error) { if (ruta) { try { await db.storage.from(BUCKET).remove([ruta]); } catch (e) { /* nada */ } } throw r.error; }
        borradores[esp.tipo] = { titulo: '', enlace: '' };
        await cargar();
      } catch (e) { enviar.disabled = false; estado.textContent = 'No se pudo enviar: ' + msgError(e); }
    });
    return f;
  }

  function seccion() {
    var hijos = [el('h4', { texto: '🌟 Mis espacios creativos' }),
      el('p', { texto: 'Comparte tu video, tu canción o drama y tus chistes. Puedes subir PDF, imagen o MP3, o pegar el enlace de YouTube donde subiste tu video.' })];
    if (error) { hijos.push(el('p', { clase: 'mensaje error', texto: error })); }
    ESPACIOS.forEach(function (esp) {
      var lista = ((datos && datos.aportes) || []).filter(function (a) { return a.tipo === esp.tipo; });
      var d = el('details', { clase: 'grupo-tareas27', 'data-aporte': esp.tipo }, [
        el('summary', null, [el('strong', { texto: esp.icono + ' ' + esp.titulo + ' (' + lista.length + ')' })]),
        el('p', { texto: esp.ayuda }),
        lista.length ? el('ul', { clase: 'lista-tareas' }, lista.map(vistaAporte)) : el('p', { texto: 'Aún no has enviado nada aquí.' }),
        formulario(esp)
      ]);
      if (abiertos[esp.tipo]) { d.open = true; }
      d.addEventListener('toggle', function () { abiertos[esp.tipo] = d.open; });
      hijos.push(d);
    });
    return el('section', { clase: 'grupo-tareas27', id: 'aportes-creativos27' }, hijos);
  }

  function pintar(forzar) {
    var viejo = document.getElementById('aportes-creativos27');
    var titulos = document.querySelectorAll('section.grupo-tareas27 > h4');
    var ancla = null;
    for (var i = 0; i < titulos.length; i++) { if (/^Partes del proyecto/.test(titulos[i].textContent)) { ancla = titulos[i].parentNode; } }
    if (!ancla) { return; }
    if (viejo && !forzar && viejo.previousElementSibling === ancla) { return; }
    var nuevo = seccion();
    if (viejo) { viejo.remove(); }
    ancla.parentNode.insertBefore(nuevo, ancla.nextSibling);
    if (!datos && !cargando) { cargar(); }
  }

  var programado = false;
  new MutationObserver(function () {
    if (programado) { return; }
    programado = true;
    requestAnimationFrame(function () { programado = false; pintar(false); });
  }).observe(document.body, { childList: true, subtree: true });
})();
