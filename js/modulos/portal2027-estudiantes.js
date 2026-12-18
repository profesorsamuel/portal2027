/* portal2027-estudiantes.js — etapa 2: fichas, importación de Excel, invitación y foto de perfil.
   Administración: importar, listar, invitar y ayudar con fotos.
   Profesor: ve a los estudiantes de sus grupos y puede ayudar con la foto.
   Estudiante: ve su ficha y cambia su propia foto.
   Los permisos reales los aplica la base (RLS y políticas de Storage). */
(function () {
  'use strict';

  var P = window.portal2027;
  var el = P.el;
  var db = P.db;

  function numerosContacto(valor) {
    return String(valor || '').split(/[\/;,\n]+/).map(function (parte) {
      var limpio = parte.trim();
      var n = limpio.replace(/[\s().-]/g, '').replace(/^\+/, '');
      if (/^507\d{7,8}$/.test(n)) n = n.slice(3);
      return { texto: limpio, numero: /^(?:6\d{7}|[2-9]\d{6})$/.test(n) ? '507' + n : '' };
    }).filter(function (x) { return x.texto; });
  }
  function contactoDirecto(valor) {
    var items = numerosContacto(valor);
    return el('div', { clase: 'contacto-directo' }, items.length ? items.map(function (x) {
      return el('div', { clase: 'contacto-linea' }, x.numero ? [
        el('a', { href: 'https://wa.me/' + x.numero, target: '_blank', rel: 'noopener noreferrer', texto: x.texto + ' · WhatsApp' }),
        el('a', { href: 'tel:+' + x.numero, texto: 'Llamar' })
      ] : [el('span', { clase: 'contacto-invalido', texto: x.texto + ' · Número inválido' })]);
    }) : [el('small', { texto: 'Sin teléfono' })]);
  }
  P.contactoDirecto = contactoDirecto;

  var COLUMNAS = ['codigo_estudiante', 'nombres', 'cedula', 'sexo', 'grado', 'seccion', 'anio_lectivo',
    'correo_estudiante', 'nombre_acudiente', 'telefono_acudiente', 'estado', 'foto', 'telefono_estudiante'];
  // La cédula nunca viaja a la función de importación de la base: solo va a la función de accesos.
  // Lo que recibe la base: sin cédula y con los apellidos ya separados del nombre.
  var COLUMNAS_BD = COLUMNAS.filter(function (c) { return c !== 'cedula' && c !== 'foto'; }).concat(['apellidos']);
  var OBLIGATORIAS = ['codigo_estudiante', 'nombres', 'cedula', 'sexo', 'grado', 'seccion', 'anio_lectivo'];
  var MIN_CEDULA = 6;
  var BUCKET = P.archivos.LIMITES.fotos.bucket;
  var MAX_FOTO = P.archivos.LIMITES.fotos.maxBytes;
  var MAX_FILAS = 3000;
  var RE_CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/i;

  /* ---------- utilidades ---------- */
  async function consultar(q) {
    var r = await q;
    if (r.error) { throw r.error; }
    return r.data;
  }

  // Trae todas las filas aunque pasen de 1000 (límite por consulta de la API).
  async function todas(fabrica) {
    var salida = [];
    var desde = 0;
    for (;;) {
      var lote = await consultar(fabrica().range(desde, desde + 999));
      salida = salida.concat(lote);
      if (lote.length < 1000) { return salida; }
      desde += 1000;
    }
  }

  function crearAviso() {
    var n = el('p', { clase: 'mensaje', role: 'status', hidden: true });
    n.mostrar = function (texto, tipo) {
      n.textContent = texto || '';
      n.className = 'mensaje ' + (tipo || 'info');
      n.hidden = !texto;
    };
    return n;
  }

  // Pasa «BEST; LIANELYS» o «Abrego, Yerlyn» a Title Case, sin tocar lo que ya viene bien escrito.
  function arreglarMayusculas(t) {
    if (!t || t !== t.toUpperCase()) { return t; }
    return t.toLowerCase().replace(/(^|[\s'-])([a-záéíóúüñ])/g, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/\s(De|Del|La|Las|Los|Y)(?=\s)/g, function (m) { return m.toLowerCase(); });
  }

  // La hoja trae el nombre completo en una columna. Con coma o punto y coma («Pérez Gómez, Ana María») se separa
  // el apellido (antes) del nombre (después). Sin separador, todo queda en «nombres» y los apellidos vacíos.
  function partirNombre(texto) {
    var t = norm(texto).replace(/\s+/g, ' ');
    var i = t.search(/[;,]/);
    if (i === -1) { return { nombres: arreglarMayusculas(t), apellidos: '' }; }
    var ape = norm(t.slice(0, i)).replace(/\s+/g, ' ');
    var nom = norm(t.slice(i + 1).replace(/[;,]/g, ' ')).replace(/\s+/g, ' ');
    if (!nom) { return { nombres: arreglarMayusculas(ape), apellidos: '' }; }
    return { nombres: arreglarMayusculas(nom), apellidos: arreglarMayusculas(ape) };
  }

  // Igual que en la pantalla de entrada y en el servidor: solo letras y números, en mayúsculas.
  function normCedula(c) { return String(c || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(); }
  // Acepta Femenino/Masculino o F/M (sin importar mayúsculas). Devuelve 'F', 'M', '' (vacío) o null (no válido).
  function normSexo(v) {
    var t = String(v || '').trim().toLowerCase();
    if (t === '') { return ''; }
    if (t === 'f' || t === 'femenino') { return 'F'; }
    if (t === 'm' || t === 'masculino') { return 'M'; }
    return null;
  }
  function textoSexo(v) { return v === 'F' ? 'Femenino' : (v === 'M' ? 'Masculino' : ''); }
  function ocultarCedula(c) { var n = normCedula(c); return n ? '••••' + n.slice(-3) : ''; }

  function norm(t) { return String(t === null || t === undefined ? '' : t).trim(); }

  function urlBase() { return new URL(P.raiz, window.location.href).href; }

  function textoTabla(cabeceras, filas, vacio, tarjetas) {
    if (filas.length === 0) { return el('p', { clase: 'vacio-texto', texto: vacio }); }
    if (tarjetas) filas.forEach(function (fila) { Array.from(fila.children).forEach(function (celda, i) { celda.setAttribute('data-etiqueta', cabeceras[i] || 'Acciones'); }); });
    return el('div', { clase: 'tabla-contenedor' }, [el('table', { clase: 'tabla-datos' + (tarjetas ? ' tabla-tarjetas' : ''), role: 'table' }, [
      el('thead', null, [el('tr', null, cabeceras.map(function (t) { return el('th', { scope: 'col', texto: t }); }))]),
      el('tbody', null, filas)
    ])]);
  }

  function nombreEst(e) { return (norm(e.nombres) + ' ' + norm(e.apellidos)).trim(); }

  /* ---------- foto ---------- */
  function tipoImagen(bytes) {
    if (bytes.length > 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) { return 'image/jpeg'; }
    if (bytes.length > 7 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) { return 'image/png'; }
    return null;
  }

  // Tarjeta con la foto del estudiante y, si se permite, botones para subir o quitar.
  // alCambiar(): se llama tras un cambio real y guardado.
  function tarjetaFoto(est, alCambiar) {
    var aviso = crearAviso();
    var imagen = el('div', { clase: 'foto-marco' }, [el('span', { clase: 'foto-vacia', texto: 'Sin foto' })]);
    var entrada = el('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': 'Elegir foto de la galería de ' + nombreEst(est) });
    var camara = el('input', { type: 'file', accept: 'image/*', capture: 'user', hidden: true, 'aria-label': 'Tomar foto de ' + nombreEst(est) });
    var seleccionado = null;
    var nombreArchivo = el('p', { clase: 'foto-archivo', texto: 'Ninguna foto elegida todavía.' });
    var btnCamara = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: '📷 Tomar foto', onclick: function () { camara.click(); } });
    var btnGaleria = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: '🖼️ Elegir de la galería', onclick: function () { entrada.click(); } });
    var subir = {disabled:false};
    var quitar = el('button', { clase: 'boton boton-secundario boton-chico boton-peligro', type: 'button', texto: 'Quitar foto', hidden: !est.foto_ruta });

    function ocupado(si) { subir.disabled = si; quitar.disabled = si; entrada.disabled = si; camara.disabled = si; btnCamara.disabled = si; btnGaleria.disabled = si; }

    function elegir(ev) {
      var a = ev.target.files && ev.target.files[0];
      if (!a) { return; }
      seleccionado = a;
      nombreArchivo.textContent = 'Guardando foto: ' + (a.name || 'foto') + '…';
      aviso.mostrar('', 'info');
      var url = URL.createObjectURL(a);
      var vista = el('img', { src: url, alt: 'Vista previa', clase: 'foto-img' });
      vista.addEventListener('load', function () { URL.revokeObjectURL(url); });
      imagen.textContent = '';
      imagen.appendChild(vista);
      subirFoto();
    }
    entrada.addEventListener('change', elegir);
    camara.addEventListener('change', elegir);

    async function mostrarFoto() {
      if (!est.foto_ruta) { return; }
      var r = await db.storage.from(BUCKET).createSignedUrl(est.foto_ruta, 600);
      if (r.error || !r.data) { aviso.mostrar('No se pudo cargar la foto.', 'error'); return; }
      imagen.textContent = '';
      imagen.appendChild(el('img', { src: r.data.signedUrl, alt: 'Foto de ' + nombreEst(est), clase: 'foto-img' }));
    }

    async function subirFoto() {
      var archivo = seleccionado;
      if (!archivo) { aviso.mostrar('Elija primero una foto: tómela con la cámara o elíjala de la galería.', 'error'); return; }
      ocupado(true);
      aviso.mostrar('Preparando la foto…', 'info');
      try {
        var bytes = new Uint8Array(await archivo.slice(0, 8).arrayBuffer());
        var tipo = tipoImagen(bytes);
        var envio = archivo;
        if (!tipo || archivo.size > MAX_FOTO) {
          try { envio = await P.clases.reducirImagen(archivo, { umbralBytes: tipo ? MAX_FOTO : P.archivos.COMPRESION.umbralBytes, maxBytes: MAX_FOTO, pasos: [[1280, 0.85], [1280, 0.7], [1024, 0.7], [800, 0.65], [640, 0.6]] }); } catch (e) { console.error('Preparar foto de perfil', e); envio = null; }
          if (!envio) { aviso.mostrar('No se pudo preparar esa foto. Pruebe con otra imagen JPG o PNG.', 'error'); ocupado(false); return; }
          tipo = tipoImagen(new Uint8Array(await envio.slice(0, 8).arrayBuffer()));
          if (!tipo) { aviso.mostrar('El archivo no es una imagen válida.', 'error'); ocupado(false); return; }
        }
        var problemaPeso = P.archivos.errorTamano(envio, 'fotos');
        if (problemaPeso) { aviso.mostrar(problemaPeso, 'error'); ocupado(false); return; }
        aviso.mostrar('Subiendo foto…', 'info');
        var ruta = est.id + '/foto';
        var s = await db.storage.from(BUCKET).upload(ruta, envio, { upsert: true, contentType: tipo, cacheControl: '0' });
        if (s.error) { throw s.error; }
        var g = await db.rpc('portal2027_guardar_foto_ruta', { p_estudiante: est.id, p_ruta: ruta });
        if (g.error) { throw g.error; }
        est.foto_ruta = ruta;
        quitar.hidden = false;
        entrada.value = ''; camara.value = ''; seleccionado = null;
        nombreArchivo.textContent = 'Ninguna foto elegida todavía.';
        await mostrarFoto();
        aviso.mostrar('Foto guardada.', 'ok');
        if (alCambiar) { alCambiar(); }
      } catch (e) {
        aviso.mostrar('No se guardó la foto. ' + P.archivos.textoError(e, 'fotos'), 'error');
      }
      ocupado(false);
    }

    var quitarPendiente = false;
    quitar.addEventListener('click', async function () {
      if (quitarPendiente || quitar.disabled) { return; }
      quitarPendiente = true;
      try {
        if (!(await P.confirmar('Quitar foto del estudiante', '¿Quitar la foto de ' + nombreEst(est) + '?', 'Quitar foto'))) { return; }
        ocupado(true);
        var d = await db.storage.from(BUCKET).remove([est.foto_ruta]);
        if (d.error) { throw d.error; }
        var g = await db.rpc('portal2027_guardar_foto_ruta', { p_estudiante: est.id, p_ruta: null });
        if (g.error) { throw g.error; }
        est.foto_ruta = null;
        imagen.textContent = '';
        imagen.appendChild(el('span', { clase: 'foto-vacia', texto: 'Sin foto' }));
        quitar.hidden = true;
        aviso.mostrar('Foto quitada.', 'ok');
        if (alCambiar) { alCambiar(); }
      } catch (e) {
        aviso.mostrar('No se quitó la foto. ' + P.archivos.textoError(e, 'fotos'), 'error');
      } finally {
        quitarPendiente = false;
        ocupado(false);
      }
    });

    mostrarFoto().catch(function () { aviso.mostrar('No se pudo cargar la foto.', 'error'); });

    return el('div', { clase: 'foto-tarjeta' }, [
      imagen,
      el('div', { clase: 'foto-controles' }, [
        el('p', { clase: 'bloque-ayuda', texto: 'Tome una foto con la cámara o elija una de la galería. Si pesa más de ' + P.archivos.maxMB('fotos') + ' MB, se reduce sola.' }),
        el('div', { clase: 'cabecera-acciones' }, [btnCamara, btnGaleria]),
        entrada,
        camara,
        nombreArchivo,
        el('div', { clase: 'cabecera-acciones' }, [quitar]),
        aviso
      ])
    ]);
  }

  /* ================= ADMINISTRACIÓN ================= */
  async function renderAdmin(zona, info) {
    var aviso = crearAviso();
    var sec = el('section', { clase: 'bloque admin-estudiantes' }, [
      el('h2', { texto: 'Estudiantes' }),
      el('p', { clase: 'bloque-ayuda', texto: 'Importe la hoja «Importar» del Excel, revise la vista previa y confirme. Reimportar el mismo archivo no duplica: actualiza lo que cambió.' }),
      aviso
    ]);
    zona.appendChild(sec);

    var zonaImport = el('details', { clase: 'zona-importar admin-herramienta' }, [el('summary', { texto: 'Importar estudiantes desde Excel' })]);
    var zonaLista = el('div', { clase: 'zona-lista' });
    sec.appendChild(zonaImport);
    var zonaAccesos = el('details', { clase: 'admin-herramienta admin-accesos' }, [el('summary', { texto: 'Gestionar accesos y cédulas' })]);
    sec.appendChild(zonaAccesos);
    var zonaBorrarPrueba = el('details', { clase: 'admin-herramienta admin-borrar-prueba' }, [el('summary', { texto: 'Borrar estudiantes de prueba' })]);
    sec.appendChild(zonaBorrarPrueba);
    sec.appendChild(el('h3', { texto: 'Lista de estudiantes' }));
    sec.appendChild(zonaLista);

    var anios = [];
    var existentes = { estudiantes: [], matriculas: [], salones: [] };

    async function cargarBase() {
      var r = await Promise.all([
        consultar(db.from('portal2027_anios').select('id,anio,activo').order('anio', { ascending: false })),
        todas(function () { return db.from('portal2027_estudiantes').select('id,codigo,nombres,apellidos,correo_estudiante,telefono_estudiante,nombre_acudiente,telefono_acudiente,usuario_id,sexo,direccion,fecha_nacimiento,foto_ruta').order('id'); }),
        todas(function () { return db.from('portal2027_matriculas').select('estudiante_id,anio_id,estado,salon_id').order('id'); }),
        consultar(db.from('portal2027_salones').select('id,anio_id,nombre'))
      ]);
      anios = r[0];
      existentes = { estudiantes: r[1], matriculas: r[2], salones: r[3] };
    }

    async function validarCedulas(filas) {
      await consultar(db.rpc('portal2027_validar_cedulas_admin',{p_filas:filas.filter(function(f){return normCedula(f.cedula);}).map(function(f){return {codigo:f.codigo_estudiante,cedula:normCedula(f.cedula)};})}));
    }
    // Envía códigos y cédulas a la función de servidor, de 200 en 200. No guarda la cédula en ninguna tabla.
    async function crearAccesosEnLotes(filas, alAvanzar) {
      var res = { creados: 0, actualizados: 0, errores: [], claves: [] };
      for (var d = 0; d < filas.length; d += 200) {
        if (alAvanzar) { alAvanzar(Math.min(d + 200, filas.length), filas.length); }
        var r = await db.functions.invoke('portal2027-crear-accesos', { body: { accesos: filas.slice(d, d + 200) } });
        if (r.error) {
          var det = '';
          try { det = (await r.error.context.json()).error; } catch (x) { /* sin detalle */ }
          if (!det && r.error.name === 'FunctionsFetchError') {
            det = 'no se pudo contactar la función «portal2027-crear-accesos». Revise que la función esté desplegada, su configuración de autenticación y la sesión del administrador.';
          }
          var fallo = new Error(det || r.error.message);
          fallo.resultadoParcial = res;
          throw fallo;
        }
        r.data.resultados.forEach(function (x) {
          if (x.estado === 'creado') { res.creados++; if (typeof x.clave_temporal === 'string' && x.clave_temporal) { res.claves.push({ codigo: x.codigo, clave: x.clave_temporal }); } } else if (x.estado === 'actualizado') { res.actualizados++; } else { res.errores.push(x); }
        });
      }
      return res;
    }

    async function guardarFotoRegistro(id, archivo) {
      var tipo = tipoImagen(new Uint8Array(await archivo.slice(0,8).arrayBuffer()));
      if (!tipo || archivo.size > MAX_FOTO) {
        archivo = await P.clases.reducirImagen(archivo, {umbralBytes: 0, maxBytes: MAX_FOTO, pasos: [[800,0.8],[640,0.65]]});
        if (!archivo) throw new Error('No se pudo preparar la foto');
        tipo = tipoImagen(new Uint8Array(await archivo.slice(0,8).arrayBuffer()));
      }
      if (!tipo || archivo.size > MAX_FOTO) throw new Error('Foto inválida o demasiado grande');
      var ruta = id + '/foto';
      await consultar(db.storage.from(BUCKET).upload(ruta, archivo, {upsert:true, contentType:tipo}));
      await consultar(db.rpc('portal2027_guardar_foto_ruta',{p_estudiante:id,p_ruta:ruta}));
    }
    function registroIndividual() {
      var panel = el('details', {clase:'registro-individual'}, [el('summary',{texto:'Registrar nuevo estudiante'})]);
      var form = el('form',{clase:'registro-form'}); var campos = {};
      function seccionRegistro(t){var bloque=el('div',{clase:'registro-grid'},[el('h3',{texto:t})]);form.appendChild(bloque);return bloque;}
      var bloque=seccionRegistro('01 · Datos personales');
      [['apellidos','Apellidos'],['nombres','Nombres'],['cedula','Cédula'],['sexo','Sexo (F o M)'],['correo_estudiante','Correo'],['nombre_acudiente','Nombre del acudiente'],['telefono_acudiente','Teléfonos del acudiente'],['telefono_estudiante','Teléfono del estudiante (opcional)']].forEach(function(x,i){
        if(i===4) bloque=seccionRegistro('02 · Información de contacto');
        var input = el('input',{type:i===4?'email':x[0].startsWith('telefono_')?'tel':'text',required:i<4,autocomplete:'off'}); campos[x[0]]=input; bloque.appendChild(el('label',null,[x[1],input]));
      });
      var grupo = el('select',{required:true}, existentes.salones.filter(function(g){return anios.some(function(a){return a.id===g.anio_id && a.anio===2027;});}).map(function(g){return el('option',{value:g.nombre,texto:g.nombre});}));
      var foto = el('input',{type:'file',accept:'image/*'}); var cam = el('input',{type:'file',accept:'image/*',capture:'user'});
      var boton = el('button',{type:'submit',clase:'boton',texto:'Guardar estudiante'}); var mensaje = crearAviso();
      bloque=seccionRegistro('03 · Información escolar y fotografía'); bloque.appendChild(el('label',null,['Salón 2027',grupo])); bloque.appendChild(el('label',null,['Foto de galería',foto])); bloque.appendChild(el('label',null,['Tomar foto',cam])); form.appendChild(boton); form.appendChild(mensaje);
      var codigo = null; var guardado = false;
      form.addEventListener('submit',async function(ev){ev.preventDefault(); boton.disabled=true;
        try {
          var f={}; Object.keys(campos).forEach(function(k){f[k]=norm(campos[k].value);});
          if (!codigo) codigo='REG2027-'+crypto.randomUUID();
          f.codigo_estudiante=codigo; f.grado=grupo.value.replace(/[^0-9]/g,''); f.seccion=grupo.value.replace(/[0-9]/g,''); f.anio_lectivo='2027'; f.estado='activo'; f.foto='';
          await cargarBase(); var resultado=analizar([f]); f=resultado.filas[0]; if(f.errores.length) throw new Error(f.errores.join('; '));
          await validarCedulas([f]);
          var envio={}; COLUMNAS_BD.forEach(function(k){envio[k]=f[k];});
          await consultar(db.rpc('portal2027_importar_estudiantes',{p_filas:[envio]})); guardado=true;
          var acc=await crearAccesosEnLotes([{codigo:codigo,cedula:f.cedula}]); if(acc.errores.length) throw new Error('No se creó el acceso: '+acc.errores[0].detalle);
          var archivo=cam.files[0]||foto.files[0]; if(archivo){var est=await consultar(db.from('portal2027_estudiantes').select('id').eq('codigo',codigo).single()); await guardarFotoRegistro(est.id,archivo);}
          form.reset(); codigo=null; guardado=false; mensaje.mostrar('Estudiante registrado. Puede registrar al siguiente.','ok'); await cargarBase(); await dibujarLista();
        } catch(e){mensaje.mostrar((guardado?'Registro guardado parcialmente. Reintente sin cambiar los datos. ':'')+(e.message||'Error'),'error');} finally{boton.disabled=false;}
      }); panel.appendChild(form); sec.insertBefore(panel,zonaImport);
    }
    function inscripcionesPublicas() {
      var panel=el('details',{clase:'admin-herramienta admin-inscripciones'},[el('summary',{texto:'Inscripciones desde el portal público'})]);
      var estado=el('p'), lista=el('div'), avisoLocal=crearAviso();
      async function actualizar(accion) {
        try {
          var codigo=await consultar(db.rpc('portal2027_inscripcion_config',{p_accion:accion||'ver'}));
          estado.textContent=codigo?'Inscripciones abiertas':'Inscripciones cerradas';
          var filas=await consultar(db.rpc('portal2027_inscripcion_lista'));
          lista.textContent='';
          filas.forEach(function(r){
            var d=r.datos, fila=el('div',{},[el('p',{texto:d.apellidos+', '+d.nombres+' — '+d.grado+d.seccion})]);
            var revisar=el('button',{type:'button',clase:'boton',texto:'Revisar'});
            revisar.onclick=async function(){revisar.disabled=true;try{
              var x=await consultar(db.rpc('portal2027_inscripcion_detalle',{p_id:r.id}));
              var img=el('img',{src:x.foto,alt:'Foto de inscripción',width:'120'});fila.appendChild(img);
              fila.appendChild(el('p',{texto:'Teléfono del estudiante: '+(d.telefono_estudiante||'Sin teléfono')}));
              fila.appendChild(el('p',{texto:'Acudiente: '+d.nombre_acudiente+' / '+d.telefono_acudiente+' / '+(d.correo_estudiante||'Sin correo')}));
              var aprobar=el('button',{type:'button',clase:'boton',texto:'Aprobar'});fila.appendChild(aprobar);
              aprobar.onclick=async function(){if(!await P.confirmar('Aprobar inscripción','Confirme que verificó identidad y que no existe una matrícula duplicada.','Aprobar'))return;aprobar.disabled=true;try{
                var codigo='REG2027-'+r.id;var envio=Object.assign({},d,{codigo_estudiante:codigo});
                await consultar(db.rpc('portal2027_importar_estudiantes',{p_filas:[envio]}));
                var acc=await crearAccesosEnLotes([{codigo:codigo,cedula:x.cedula}]);if(acc.errores.length)throw Error('No se creó el acceso: '+acc.errores[0].detalle);
                var est=await consultar(db.from('portal2027_estudiantes').select('id').eq('codigo',codigo).single());
                var bytes=Uint8Array.from(atob(x.foto.split(',')[1]),function(c){return c.charCodeAt(0);});var blob=new Blob([bytes],{type:'image/jpeg'});await guardarFotoRegistro(est.id,blob);
                await consultar(db.rpc('portal2027_inscripcion_calificar',{p_id:r.id}));await cargarBase();await dibujarLista();await actualizar();avisoLocal.mostrar('Inscripción aprobada','ok');
              }catch(e){avisoLocal.mostrar('Puede haber un registro parcial; reintente la misma solicitud. '+e.message,'error');aprobar.disabled=false;}};
            }catch(e){avisoLocal.mostrar(e.message,'error');revisar.disabled=false;}};
            var quitar=el('button',{type:'button',clase:'boton',texto:'Rechazar'});quitar.onclick=async function(){if(!await P.confirmar('Rechazar','¿Eliminar la solicitud pendiente? No elimina matrículas ya creadas.','Rechazar'))return;try{await consultar(db.rpc('portal2027_inscripcion_quitar',{p_id:r.id}));await actualizar();}catch(e){avisoLocal.mostrar(e.message,'error');}};
            fila.appendChild(revisar);fila.appendChild(quitar);lista.appendChild(fila);
          });
        }catch(e){avisoLocal.mostrar(e.message,'error');}
      }
      panel.appendChild(estado);['abrir','cerrar','ver'].forEach(function(a){var b=el('button',{type:'button',clase:'boton',texto:a==='abrir'?'Abrir inscripciones':a==='cerrar'?'Cerrar inscripciones':'Actualizar'});b.onclick=function(){actualizar(a);};panel.appendChild(b);});panel.appendChild(avisoLocal);panel.appendChild(lista);sec.insertBefore(panel,zonaImport);panel.addEventListener('toggle',function(){if(panel.open)actualizar();});
    }
    /* ----- importación ----- */
    function leerHoja(buffer, nombreArchivo) {
      if (!window.XLSX) { throw new Error('No se pudo cargar la biblioteca para leer Excel. Revise su internet y recargue.'); }
      var libro = window.XLSX.read(buffer, { type: 'array' });
      var nombre = libro.SheetNames.filter(function (n) { return n.trim().toLowerCase() === 'importar'; })[0];
      if (!nombre) {
        if (/\.csv$/i.test(nombreArchivo) && libro.SheetNames.length === 1) { nombre = libro.SheetNames[0]; }
        else { throw new Error('No se encontró la hoja «Importar» en el archivo.'); }
      }
      var matriz = window.XLSX.utils.sheet_to_json(libro.Sheets[nombre], { header: 1, raw: false, defval: '', blankrows: false });
      if (matriz.length === 0) { throw new Error('La hoja «Importar» está vacía.'); }
      var cab = matriz[0].map(function (c) { return norm(c).replace(/^\uFEFF/, '').toLowerCase().replace(/\s+/g, '_'); });
      var faltan = OBLIGATORIAS.filter(function (c) { return cab.indexOf(c) === -1; });
      if (faltan.length) { throw new Error('Faltan columnas en la hoja: ' + faltan.join(', ') + '. Si su Excel es antiguo, descargue la plantilla nueva (trae las columnas cedula y sexo).'); }
      var filas = [];
      for (var i = 1; i < matriz.length; i++) {
        var o = { _fila: i + 1 };
        COLUMNAS.forEach(function (c) {
          var pos = cab.indexOf(c);
          o[c] = pos === -1 ? '' : norm(matriz[i][pos]);
        });
        var vacia = COLUMNAS.every(function (c) { return o[c] === ''; });
        if (vacia) { continue; }
        o.nombre_original = o.nombres;
        var posApe = cab.indexOf('apellidos'); // Excel antiguo: si trae apellidos aparte, se respetan.
        var apeAparte = posApe === -1 ? '' : norm(matriz[i][posApe]);
        if (apeAparte) { o.apellidos = apeAparte; o.nombre_original = (o.nombres + ' ' + apeAparte).trim(); }
        else { var par = partirNombre(o.nombres); o.nombres = par.nombres; o.apellidos = par.apellidos; }
        filas.push(o);
      }
      return filas;
    }

    function analizar(filas) {
      var aniosPorNum = {};
      anios.forEach(function (a) { aniosPorNum[a.anio] = a; });
      var porCodigo = {};
      existentes.estudiantes.forEach(function (e) { porCodigo[e.codigo.toLowerCase()] = e; });
      var correoDe = {};
      existentes.estudiantes.forEach(function (e) { if (e.correo_estudiante) { correoDe[e.correo_estudiante.toLowerCase()] = e.codigo.toLowerCase(); } });
      var gruposPorAnio = {};
      existentes.salones.forEach(function (s) { gruposPorAnio[s.anio_id + '|' + s.nombre] = s; });

      var vistos = {};
      var cedulasArchivo = {};
      var correosArchivo = {};
      var gruposNuevos = {};

      filas.forEach(function (f) {
        f.errores = [];
        var cod = f.codigo_estudiante.toLowerCase();
        f.seccion = f.seccion.toUpperCase();
        f.estadoNorm = f.estado ? f.estado.toLowerCase() : 'activo';
        if (!f.codigo_estudiante || !f.nombres) { f.errores.push('Faltan el código o el nombre'); }
        if (!/^[0-9]{1,2}$/.test(f.grado)) { f.errores.push('Grado no válido'); }
        if (!/^[A-Z]{1,2}$/.test(f.seccion)) { f.errores.push('Sección no válida'); }
        var anio = /^[0-9]{4}$/.test(f.anio_lectivo) ? parseInt(f.anio_lectivo, 10) : NaN;
        var filaAnio = aniosPorNum[anio];
        if (isNaN(anio)) { f.errores.push('Año lectivo no válido'); }
        else if (!filaAnio) { f.errores.push('El año ' + anio + ' no existe; créelo en Años lectivos'); }
        // Cédula: obligatoria si el estudiante aún no tiene acceso; opcional si ya lo tiene (si viene, cambia su contraseña).
        var yaTieneCuenta = !!(porCodigo[cod] && porCodigo[cod].usuario_id);
        var ced = normCedula(f.cedula);
        if (!ced && !yaTieneCuenta) { f.errores.push('Falta la cédula'); }
        else if (ced && ced.length < MIN_CEDULA) { f.errores.push('Cédula demasiado corta (mínimo ' + MIN_CEDULA + ' letras o números)'); }
        else if (ced) {
          if (cedulasArchivo[ced] && cedulasArchivo[ced] !== cod) { f.errores.push('La cédula está repetida en otro código del archivo'); }
          cedulasArchivo[ced] = cod;
        }
        // Sexo: obligatorio si el estudiante es nuevo o aún no lo tiene registrado.
        var sx = normSexo(f.sexo);
        if (sx === null) { f.errores.push('Sexo no válido (escriba Femenino o Masculino)'); }
        else if (sx === '' && !(porCodigo[cod] && porCodigo[cod].sexo)) { f.errores.push('Falta el sexo (Femenino o Masculino)'); }
        f.sexo = sx === null ? f.sexo : sx;
        var correo = f.correo_estudiante.toLowerCase();
        if (correo && !RE_CORREO.test(correo)) { f.errores.push('Correo no válido'); }
        if (correo) {
          if (correosArchivo[correo] && correosArchivo[correo] !== cod) { f.errores.push('El correo está en otro código del archivo'); }
          if (correoDe[correo] && correoDe[correo] !== cod) { f.errores.push('El correo ya pertenece a otro estudiante'); }
          correosArchivo[correo] = cod;
        }
        var clave = cod + '|' + anio;
        if (cod && vistos[clave]) { f.errores.push('Código repetido en el archivo para ' + anio + ' (fila ' + vistos[clave] + ')'); }
        else if (cod) { vistos[clave] = f._fila; }

        // Qué pasará con esta fila.
        var ex = porCodigo[cod];
        var grupo = f.grado + f.seccion;
        f.accion = 'Estudiante nuevo';
        if (ex) {
          var mat = filaAnio ? existentes.matriculas.filter(function (m) { return m.estudiante_id === ex.id && m.anio_id === filaAnio.id; })[0] : null;
          var salonActual = mat ? existentes.salones.filter(function (s) { return s.id === mat.salon_id; })[0] : null;
          if (mat) {
            var igual = salonActual && salonActual.nombre === grupo && mat.estado === f.estadoNorm
              && ex.nombres === f.nombres && ex.apellidos === f.apellidos
              && (!f.sexo || ex.sexo === f.sexo)
              && (!f.correo_estudiante || (ex.correo_estudiante || '').toLowerCase() === correo)
              && (!f.nombre_acudiente || ex.nombre_acudiente === f.nombre_acudiente)
              && (!f.telefono_acudiente || ex.telefono_acudiente === f.telefono_acudiente)
              && (!f.telefono_estudiante || ex.telefono_estudiante === f.telefono_estudiante);
            f.accion = igual ? 'Sin cambios' : 'Se actualiza';
          } else { f.accion = 'Existe; matrícula nueva'; }
        }
        if (filaAnio && !gruposPorAnio[filaAnio.id + '|' + grupo] && /^[0-9]{1,2}$/.test(f.grado) && /^[A-Z]{1,2}$/.test(f.seccion)) {
          gruposNuevos[anio + '|' + grupo] = true;
        }
      });
      return { filas: filas, gruposNuevos: Object.keys(gruposNuevos).map(function (k) { return k.replace('|', ' · '); }) };
    }

    function pintarVistaPrevia(contenedor, resultado) {
      contenedor.textContent = '';
      var filas = resultado.filas;
      var conError = filas.filter(function (f) { return f.errores.length > 0; });
      var cuenta = {};
      filas.forEach(function (f) { if (!f.errores.length) { cuenta[f.accion] = (cuenta[f.accion] || 0) + 1; } });

      var resumen = ['Filas leídas: ' + filas.length, 'Con errores: ' + conError.length]
        .concat(Object.keys(cuenta).map(function (k) { return k + ': ' + cuenta[k]; }));
      contenedor.appendChild(el('p', { clase: 'mensaje ' + (conError.length ? 'error' : 'info'), texto: resumen.join(' · ') }));
      if (resultado.gruposNuevos.length) {
        contenedor.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Grupos que se crearán: ' + resultado.gruposNuevos.join(', ') + '. Revise que no haya letras mal escritas.' }));
      }
      var estados = {};
      filas.forEach(function (f) { estados[f.estadoNorm] = true; });
      contenedor.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Valores de «estado» encontrados: ' + Object.keys(estados).join(', ') + '.' }));

      var mostrar = conError.concat(filas.filter(function (f) { return !f.errores.length; })).slice(0, 60);
      var cuerpo = mostrar.map(function (f) {
        return el('tr', null, [
          el('td', { texto: String(f._fila) }),
          el('td', { texto: f.codigo_estudiante }),
          el('td', { texto: (f.apellidos ? f.apellidos + ', ' + f.nombres : f.nombres) }),
          el('td', { texto: ocultarCedula(f.cedula) }),
          el('td', { texto: textoSexo(f.sexo) }),
          el('td', { texto: f.grado + f.seccion }),
          el('td', { texto: f.anio_lectivo }),
          el('td', { texto: f.errores.length ? f.errores.join('; ') : f.accion, clase: f.errores.length ? 'celda-error' : '' })
        ]);
      });
      contenedor.appendChild(textoTabla(['Fila', 'Código', 'Nombre', 'Cédula', 'Sexo', 'Grupo', 'Año', 'Resultado'], cuerpo, ''));
      if (filas.length > mostrar.length) {
        contenedor.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Se muestran las filas con error primero y un máximo de 60. Se importan todas.' }));
      }
    }

    function dibujarImportacion() {
      zonaImport.textContent = '';
      zonaImport.appendChild(el('summary', { texto: 'Importar estudiantes desde Excel' }));
      var entrada = el('input', { type: 'file', accept: '.xlsx,.xls,.csv', 'aria-label': 'Archivo de Excel' });
      var fotosExcel = el('input',{type:'file',accept:'image/*',multiple:true});
      var vista = el('div', { clase: 'vista-previa' });
      var confirmar = el('button', { clase: 'boton', type: 'button', texto: 'Confirmar importación', hidden: true });
      var resultadoActual = null;
      var importacionPendiente = false;

      entrada.addEventListener('change', async function () {
        vista.textContent = '';
        confirmar.hidden = true;
        resultadoActual = null;
        aviso.mostrar('', 'info');
        var archivo = entrada.files && entrada.files[0];
        if (!archivo) { return; }
        try {
          aviso.mostrar('Leyendo archivo…', 'info');
          var filas = leerHoja(await archivo.arrayBuffer(), archivo.name);
          if (filas.length === 0) { throw new Error('La hoja «Importar» no tiene filas con datos.'); }
          if (filas.length > MAX_FILAS) { throw new Error('El archivo tiene más de ' + MAX_FILAS + ' filas. Divídalo en partes.'); }
          await cargarBase(); // datos al día para comparar
          resultadoActual = analizar(filas);
          pintarVistaPrevia(vista, resultadoActual);
          var hayErrores = resultadoActual.filas.some(function (f) { return f.errores.length > 0; });
          confirmar.hidden = hayErrores;
          aviso.mostrar(hayErrores
            ? 'Corrija los errores en el Excel y vuelva a cargarlo. No se importó nada.'
            : 'Vista previa lista. Revise y confirme para importar.', hayErrores ? 'error' : 'info');
        } catch (e) {
          aviso.mostrar(e.message && !e.code ? e.message : P.traducirError(e), 'error');
        }
      });

      confirmar.addEventListener('click', async function () {
        if (!resultadoActual || importacionPendiente) { return; }
        importacionPendiente = true;
        var datosImportar = resultadoActual;
        entrada.disabled = true;
        try {
          if (!(await P.confirmar('Importar estudiantes', '¿Importar ' + datosImportar.filas.length + ' filas?', 'Importar estudiantes'))) { return; }
          confirmar.disabled = true;
          aviso.mostrar('Importando…', 'info');
          var envio = datosImportar.filas.map(function (f) {
            var o = {};
            COLUMNAS_BD.forEach(function (c) { o[c] = f[c]; });
            return o;
          });
          var conCedula = datosImportar.filas.filter(function (f) { return normCedula(f.cedula); })
            .map(function (f) { return { codigo: f.codigo_estudiante, cedula: f.cedula }; });
          await validarCedulas(datosImportar.filas);
          var r = await db.rpc('portal2027_importar_estudiantes', { p_filas: envio });
          if (r.error) { throw r.error; }
          var d = r.data;
          var fallosFoto=[];
          for (var fila of datosImportar.filas) {
            if (!fila.foto) continue;
            try {
              var archivoFoto=Array.from(fotosExcel.files).find(function(a){return a.name===fila.foto;});
              if(!archivoFoto) throw new Error('Archivo no seleccionado');
              var estudianteFoto=await consultar(db.from('portal2027_estudiantes').select('id').eq('codigo',fila.codigo_estudiante).single());
              await guardarFotoRegistro(estudianteFoto.id,archivoFoto);
            } catch(e){fallosFoto.push(fila.codigo_estudiante+': '+e.message);}
          }
          aviso.mostrar('Estudiantes importados. Creando accesos con cédula…', 'info');
          var acc;
          try { acc = await crearAccesosEnLotes(conCedula); }
          catch (errAcc) {
            vista.textContent = '';
            confirmar.hidden = true;
            entrada.value = '';
            resultadoActual = null;
            aviso.mostrar('Los estudiantes SÍ se importaron, pero NO se pudieron crear los accesos con cédula: ' + (errAcc.message || 'error')
              + ' Cuando la función esté lista, vuelva a subir el mismo Excel (no duplica) para crear los accesos.', 'error');
            await cargarBase();
            dibujarLista();
            confirmar.disabled = false;
            entrada.disabled = false;
            return;
          }
          vista.textContent = '';
          confirmar.hidden = true;
          entrada.value = '';
          resultadoActual = null;
          aviso.mostrar('Importación guardada. Estudiantes nuevos: ' + d.estudiantes_nuevos + ', actualizados: ' + d.estudiantes_actualizados
            + '. Matrículas nuevas: ' + d.matriculas_nuevas + ', actualizadas: ' + d.matriculas_actualizadas
            + '. Grupos creados: ' + d.grupos_creados + '. Accesos con cédula creados: ' + acc.creados + ', actualizados: ' + acc.actualizados
            + (acc.errores.length ? ', con problema: ' + acc.errores.length + ' (' + acc.errores.slice(0, 5).map(function (x) { return x.codigo + ': ' + x.detalle; }).join('; ')
              + (acc.errores.length > 5 ? '; …' : '') + '). Corríjalos y súbalos en «Accesos de estudiantes con cédula».' : '.'),
            acc.errores.length ? 'error' : 'ok');
          if(fallosFoto.length) aviso.mostrar('Estudiantes importados. Fotos pendientes: '+fallosFoto.join('; '),'error');
          await cargarBase();
          dibujarLista();
        } catch (e) {
          var m = (e && e.message) || '';
          aviso.mostrar(/^Fila \d+/.test(m) || /^(No hay filas|Máximo)/.test(m) ? 'No se importó nada. ' + m : 'No se importó nada. ' + P.traducirError(e), 'error');
        }
        finally {
          importacionPendiente = false;
          confirmar.disabled = false;
          entrada.disabled = false;
        }
      });

      /* ----- plantilla incrustada: ejemplo en pantalla y Excel generado en el navegador ----- */
      var EJEMPLO = [
        ['E0001', 'Pérez Gómez, Ana María', '8-123-456', 'Femenino', '9', 'C', '2027', 'ana.perez.prueba@example.com', 'Carmen Gómez', '6000-0001 / 6500-0002', 'activo'],
        ['E0002', 'Rodríguez Díaz, Luis Carlos', '4-567-890', 'Masculino', '9', 'C', '2027', 'luis.rodriguez.prueba@example.com', 'Jorge Rodríguez', '6000-0002; 6500-0003 (trabajo)', ''],
        ['E0003', 'Castillo Ruiz, María José', 'E-8-123456', 'Femenino', '10', 'A', '2027', '', 'Rosa Ruiz', '6000-0003', 'activo'],
        ['E0004', 'Santos Vega, Pedro', 'PE-12-345', 'Masculino', '7', 'B', '2027', '', '', '', '']
      ];
      EJEMPLO.forEach(function(f,i){ f.push('',i===0?'6000-0010':''); });
      var AYUDA_COLUMNAS = [
        ['Columna', '¿Obligatoria?', 'Qué escribir', 'Ejemplo'],
        ['codigo_estudiante', 'Sí', 'Código único del estudiante. No se repite. Es la llave para reimportar: no lo cambie después.', 'E0001'],
        ['nombres', 'Sí', 'Nombre completo del estudiante en una sola celda. Se recomienda «Apellidos, Nombres» (con coma o punto y coma) para que el portal separe el apellido y ordene bien las listas. Sin coma, todo se guarda como nombre.', 'Pérez Gómez, Ana María'],
        ['cedula', 'Sí', 'Cédula del estudiante. Es su contraseña de entrada al portal; puede llevar guiones. No se repite. Mínimo 6 letras o números. Dé a la columna formato «Texto». Si el estudiante ya tiene acceso, puede dejarla vacía.', '8-123-456'],
        ['sexo', 'Sí', 'Escriba Femenino o Masculino (también vale F o M). Si el estudiante ya tiene el sexo registrado, puede dejarla vacía.', 'Femenino'],
        ['grado', 'Sí', 'Solo el número del grado (uno o dos dígitos).', '9'],
        ['seccion', 'Sí', 'Solo la letra de la sección. Grado 9 + sección C = grupo 9C.', 'C'],
        ['anio_lectivo', 'Sí', 'Año con cuatro cifras. Debe existir en Años lectivos.', '2027'],
        ['correo_estudiante', 'No', 'Correo propio del estudiante, para invitarlo. No puede repetirse.', 'ana@example.com'],
        ['nombre_acudiente', 'No', 'Nombre del acudiente.', 'Carmen Gómez'],
        ['telefono_acudiente', 'No', 'Uno o varios teléfonos en la misma celda, separados por « / » o «; ».', '6000-0001 / 6500-0002'],
        ['estado', 'No', 'Estado de la matrícula. Vacío = activo.', 'activo'],
        ['telefono_estudiante','No','Teléfono propio del estudiante.','6000-0010'],
        ['foto','No','Nombre exacto del archivo JPG o PNG. Seleccione las fotos junto al Excel. No incruste imágenes en celdas.','E0001.jpg']
      ];

      function tablaSimple(cabecera, filas) {
        return el('div', { clase: 'tabla-contenedor' }, [el('table', null, [
          el('thead', null, [el('tr', null, cabecera.map(function (c) { return el('th', { texto: c }); }))]),
          el('tbody', null, filas.map(function (f) { return el('tr', null, f.map(function (v) { return el('td', { texto: v }); })); }))
        ])]);
      }

      var botonPlantilla = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Descargar plantilla de Excel' });
      botonPlantilla.addEventListener('click', function () {
        if (!window.XLSX) { aviso.mostrar('No se cargó la biblioteca de Excel. Recargue la página e intente de nuevo.', 'error'); return; }
        var libro = XLSX.utils.book_new();
        var hojaImportar = XLSX.utils.aoa_to_sheet([COLUMNAS].concat(EJEMPLO));
        hojaImportar['!cols'] = [18, 34, 16, 12, 8, 10, 13, 34, 22, 32, 10, 24, 22].map(function (w) { return { wch: w }; });
        // Columna cedula como texto, para que Excel no quite guiones ni ceros.
        var colCed = COLUMNAS.indexOf('cedula');
        for (var rr = 1; rr <= 300; rr++) {
          var dir = XLSX.utils.encode_cell({ r: rr, c: colCed });
          if (!hojaImportar[dir]) { hojaImportar[dir] = { t: 's', v: '' }; }
          hojaImportar[dir].t = 's'; hojaImportar[dir].z = '@';
        }
        hojaImportar['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 300, c: COLUMNAS.length - 1 } });
        XLSX.utils.book_append_sheet(libro, hojaImportar, 'Importar');
        var hojaAyuda = XLSX.utils.aoa_to_sheet([
          ['Cómo llenar la hoja «Importar»'],
          ['Las 4 filas de ejemplo son ficticias: bórrelas y escriba sus estudiantes, una fila por estudiante.'],
          ['No cambie los nombres de la fila 1 ni el nombre de la hoja «Importar». Esta hoja puede quedarse en el archivo.'],
          ['El año debe existir antes en Administración → Años lectivos. Máximo 3000 filas por importación.'],
          []
        ].concat(AYUDA_COLUMNAS));
        hojaAyuda['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 80 }, { wch: 24 }];
        XLSX.utils.book_append_sheet(libro, hojaAyuda, 'Instrucciones');
        XLSX.writeFile(libro, 'portal2027-plantilla-importar-estudiantes.xlsx');
      });

      zonaImport.appendChild(el('p', { clase: 'bloque-ayuda' }, [botonPlantilla, ' Llénela (borre las filas de ejemplo) y súbala aquí abajo.']));
      zonaImport.appendChild(el('details', null, [
        el('summary', { texto: 'Ver cómo llenar el Excel (ejemplo)' }),
        el('p', { clase: 'bloque-ayuda', texto: 'La hoja se llama «Importar»; la primera fila son estos nombres de columna, y cada estudiante va en una fila.' }),
        tablaSimple(COLUMNAS, EJEMPLO),
        el('p', { clase: 'bloque-ayuda', texto: 'Qué lleva cada columna:' }),
        tablaSimple(AYUDA_COLUMNAS[0], AYUDA_COLUMNAS.slice(1))
      ]));
      zonaImport.appendChild(el('label', null, ['Archivo Excel (.xlsx) con la hoja «Importar»', entrada]));
      zonaImport.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Plantilla versión 5 (nombre completo en una columna). Columnas: ' + COLUMNAS.join(', ') + '. La cédula es la contraseña del estudiante y el sexo es Femenino o Masculino. El correo y el estado son opcionales (sin estado se usa «activo»).' }));
      zonaImport.appendChild(el('label',null,['Seleccionar fotografías del Excel (opcional)',fotosExcel]));
      zonaImport.appendChild(vista);
      zonaImport.appendChild(confirmar);
    }


    /* ----- accesos con cédula (el estudiante entra con grado + nombre + cédula) ----- */
    function dibujarBorrarPrueba() {
      var zona = el('div', { clase: 'zona-importar' });
      zona.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Borra solo a los estudiantes de prueba (códigos PRB-… y P8A01, P9C06…) y todo lo ligado a ellos: matrícula, notas, asistencia, entregas, intentos y su acceso. '
        + 'No borra clases, tareas, profesores, grupos ni estudiantes reales. Primero vea la lista; después confirme.' }));
      var avisoP = crearAviso();
      var resumenP = el('div');
      var buscar = el('button', { clase: 'boton', type: 'button', texto: 'Ver estudiantes de prueba' });
      var borrarP = el('button', { clase: 'boton boton-peligro', type: 'button', texto: 'Borrar estos estudiantes' });
      borrarP.disabled = true;
      zona.appendChild(el('div', { clase: 'cabecera-acciones' }, [buscar, borrarP]));
      zona.appendChild(avisoP);
      zona.appendChild(resumenP);

      var previa = [];

      function pintar(lista) {
        previa = lista || [];
        resumenP.textContent = '';
        if (!previa.length) {
          resumenP.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'No hay estudiantes de prueba. No hay nada que borrar.' }));
          borrarP.disabled = true;
          return;
        }
        resumenP.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Se borrarán ' + previa.length + ' estudiantes de prueba:' }));
        resumenP.appendChild(el('ul', null, previa.map(function (x) {
          return el('li', { texto: x.codigo + ' · ' + x.estudiante });
        })));
        borrarP.disabled = false;
      }

      buscar.addEventListener('click', async function () {
        avisoP.mostrar('Buscando…', 'info');
        try {
          var r = await consultar(db.rpc('portal2027_borrar_estudiantes_prueba', { p_ejecutar: false }));
          avisoP.mostrar('Lista lista. Revise antes de borrar.', 'info');
          pintar((r && r.estudiantes) || []);
        } catch (e) {
          borrarP.disabled = true;
          avisoP.mostrar('No se pudo consultar: ' + e.message, 'error');
        }
      });

      borrarP.addEventListener('click', async function () {
        var cantidad = previa.length;
        if (!cantidad) { return; }
        if (!(await P.confirmar('Borrar estudiantes de prueba',
            '¿Borrar definitivamente ' + cantidad + ' estudiantes de prueba y todos sus datos? Esta acción no se puede deshacer. Los estudiantes reales no se tocan.',
            'Borrar'))) { return; }
        borrarP.disabled = true;
        buscar.disabled = true;
        avisoP.mostrar('Borrando… puede tardar hasta un minuto. No cierre ni recargue la página.', 'info');
        try {
          var r2 = await consultar(db.rpc('portal2027_borrar_estudiantes_prueba', { p_ejecutar: true }));
          var borrados = ((r2 && r2.estudiantes) || []).length;
          resumenP.textContent = '';
          previa = [];
          await cargarBase();
          await dibujarLista();
          avisoP.mostrar('Listo: se borraron ' + borrados + ' estudiantes de prueba.', 'ok');
        } catch (e) {
          avisoP.mostrar('No se pudo borrar: ' + e.message, 'error');
          borrarP.disabled = previa.length === 0;
        } finally {
          buscar.disabled = false;
        }
      });

      return zona;
    }

    function dibujarAccesos() {
      var zona = el('div', { clase: 'zona-importar' });
      zona.appendChild(el('h3', { texto: 'Accesos de estudiantes con cédula (solo para corregir o cambiar)' }));
      zona.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'La importación de arriba ya crea los accesos con la columna cedula. Use este bloque solo para corregir o cambiar cédulas: suba un Excel o CSV con dos columnas: codigo_estudiante y cedula (una fila por estudiante). '
        + 'Una cuenta nueva entra con la cédula; una cuenta vinculada conserva su contraseña personal. '
        + 'La cédula se almacena cifrada. Volver a subir el mismo código no cambia la contraseña; para hacerlo use «Restablecer acceso» en la lista. '
        + 'En Excel, dé a la columna cedula formato «Texto» para que no se pierdan guiones ni ceros.' }));
      var aviso2 = crearAviso();
      var entrada = el('input', { type: 'file', accept: '.xlsx,.xls,.csv', 'aria-label': 'Archivo con códigos y cédulas' });
      var resumen = el('div');
      zona.appendChild(el('label', null, ['Archivo (.xlsx o .csv)', entrada]));
      zona.appendChild(aviso2);
      zona.appendChild(resumen);

      // Claves exclusivamente en memoria de esta vista; no se guardan en navegador ni base de datos.
      var clavesVisibles = [];
      function mostrarClaves(nuevas) {
        if (nuevas && nuevas.length) { clavesVisibles = clavesVisibles.concat(nuevas); }
        var anterior = resumen.querySelector('[data-claves-temporales]');
        if (anterior) { anterior.remove(); }
        if (!clavesVisibles.length) { return; }
        var bloque = el('div', { 'data-claves-temporales': 'si' });
        bloque.appendChild(el('h4', { texto: 'Claves temporales — entregar individualmente' }));
        bloque.appendChild(el('p', { texto: 'Información confidencial. Copie una clave por estudiante. Si descarga el archivo, guárdelo en lugar seguro y elimínelo después de la entrega.' }));
        var tabla = el('table');
        var cuerpo = el('tbody');
        clavesVisibles.forEach(function (dato) {
          var boton = el('button', { type: 'button', texto: 'Copiar clave' });
          boton.addEventListener('click', function () {
            navigator.clipboard.writeText(dato.clave).then(function () { boton.textContent = 'Copiada'; })
              .catch(function () { aviso2.mostrar('No se pudo copiar automáticamente. Seleccione la clave manualmente.', 'error'); });
          });
          cuerpo.appendChild(el('tr', null, [el('td', { texto: dato.codigo }), el('td', { texto: dato.clave }), el('td', null, [boton])]));
        });
        tabla.appendChild(cuerpo);
        bloque.appendChild(tabla);
        var descargar = el('button', { type: 'button', texto: 'Descargar CSV de claves' });
        descargar.addEventListener('click', function () {
          var csv = 'codigo_estudiante,clave_temporal\r\n' + clavesVisibles.map(function (x) {
            return [x.codigo, x.clave].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(',');
          }).join('\r\n');
          var url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
          var a = document.createElement('a'); a.href = url; a.download = 'claves-temporales-confidencial.csv'; a.click();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        });
        bloque.appendChild(descargar);
        var borrar = el('button', { type: 'button', texto: 'Borrar claves de esta pantalla' });
        borrar.addEventListener('click', function () { clavesVisibles = []; mostrarClaves(); });
        bloque.appendChild(borrar);
        resumen.appendChild(bloque);
      }

      function leer(buffer) {
        if (!window.XLSX) { throw new Error('No se pudo cargar la biblioteca para leer Excel. Revise su internet y recargue.'); }
        var libro = window.XLSX.read(buffer, { type: 'array', raw: true });
        var hoja = libro.SheetNames.filter(function (n) { return n.trim().toLowerCase() === 'accesos'; })[0] || libro.SheetNames[0];
        var matriz = window.XLSX.utils.sheet_to_json(libro.Sheets[hoja], { header: 1, raw: false, defval: '', blankrows: false });
        if (matriz.length < 2) { throw new Error('El archivo no tiene filas con datos.'); }
        var cab = matriz[0].map(function (c) { return norm(c).replace(/^\uFEFF/, '').toLowerCase().replace(/\s+/g, '_'); });
        var iCod = cab.indexOf('codigo_estudiante'), iCed = cab.indexOf('cedula');
        if (iCod === -1 || iCed === -1) { throw new Error('Faltan las columnas codigo_estudiante y cedula en la primera fila.'); }
        var filas = [];
        for (var i = 1; i < matriz.length; i++) {
          var cod = norm(matriz[i][iCod]), ced = norm(matriz[i][iCed]);
          if (cod || ced) { filas.push({ codigo: cod, cedula: ced }); }
        }
        return filas;
      }

      var accesosPendientes = false;
      entrada.addEventListener('change', async function () {
        if (accesosPendientes) { return; }
        if (clavesVisibles.length && !window.confirm('Hay claves temporales visibles. Se conservarán durante este proceso. Continúe solo si ya las entregó o desea acumularlas.')) { entrada.value = ''; return; }
        resumen.textContent = '';
        mostrarClaves();
        aviso2.mostrar('', 'info');
        var archivo = entrada.files && entrada.files[0];
        if (!archivo) { return; }
        accesosPendientes = true;
        try {
          var filas = leer(await archivo.arrayBuffer());
          if (!(await P.confirmar('Crear o actualizar accesos', '¿Crear o actualizar el acceso de ' + filas.length + ' estudiantes?', 'Procesar accesos'))) { entrada.value = ''; return; }
          entrada.disabled = true;
          var rr = await crearAccesosEnLotes(filas, function (n, t) { aviso2.mostrar('Procesando ' + n + ' de ' + t + '…', 'info'); });
          mostrarClaves(rr.claves);
          var creados = rr.creados, actualizados = rr.actualizados, errores = rr.errores;
          entrada.value = '';
          aviso2.mostrar('Listo. Accesos creados: ' + creados + ', actualizados: ' + actualizados + ', con error: ' + errores.length + '.', errores.length ? 'error' : 'ok');
          if (errores.length) {
            resumen.appendChild(textoTabla(['Código', 'Problema'], errores.map(function (x) {
              return el('tr', null, [el('td', { texto: x.codigo || '(vacío)' }), el('td', { texto: x.detalle || '' })]);
            }), ''));
          }
          await cargarBase();
          dibujarLista();
        } catch (e) {
          if (e.resultadoParcial) { mostrarClaves(e.resultadoParcial.claves); }
          aviso2.mostrar((e.message || P.traducirError(e)) + (e.resultadoParcial && e.resultadoParcial.claves.length ? ' Las claves de los lotes anteriores permanecen visibles para entregarlas.' : ''), 'error');
        } finally {
          accesosPendientes = false;
          entrada.disabled = false;
        }
      });
      return zona;
    }

    /* ----- lista, invitación y foto ----- */
    var anioElegido = null;
    var salonElegido = 'TODOS';
    var texto = '';

    // Cédula registrada, que puede diferir de la contraseña personal de una cuenta ya vinculada.
    var cacheCedulas = {};
    function celdaCedula(e) {
      var valor = el('strong', { texto: '...', 'aria-live': 'polite' });
      var nota = el('small', { texto: '' });
      function poner(t) {
        if (t) { valor.textContent = t; nota.textContent = /^REG2027-/i.test(e.codigo||'') ? 'Cédula del formulario de inscripción' : /^PRB-/i.test(e.codigo||'') ? 'Cuenta de prueba · cédula de prueba' : 'Cédula registrada en Administración'; }
        else { valor.textContent = 'Sin guardar'; nota.textContent = 'Use Editar para registrarla'; }
      }
      if (Object.prototype.hasOwnProperty.call(cacheCedulas, e.id)) { poner(cacheCedulas[e.id]); }
      else {
        db.rpc('portal2027_ver_cedula_privada', { p_id: e.id }).then(function (r) {
          if (r.error) { valor.textContent = 'No se pudo consultar'; nota.textContent = r.error.message || ''; return; }
          cacheCedulas[e.id] = r.data || ''; poner(cacheCedulas[e.id]);
        }, function () { valor.textContent = 'No se pudo consultar'; });
      }
      return el('td', { clase: 'cedula-acceso' }, [el('div', null, [valor]), nota]);
    }

    async function dibujarLista() {
      zonaLista.textContent = '';
      if (!anioElegido && anios.length) {
        var act = anios.filter(function (a) { return a.activo; })[0] || anios[0];
        anioElegido = act.id;
      }
      var selAnio = el('select', { 'aria-label': 'Año' }, anios.map(function (a) {
        return el('option', { value: a.id, texto: String(a.anio), selected: a.id === anioElegido });
      }));
      var buscar = el('input', { type: 'search', placeholder: 'Buscar por código o nombre', value: texto, 'aria-label': 'Buscar estudiante' });
      zonaLista.appendChild(el('div', { clase: 'formulario-fila' }, [el('label', null, ['Año', selAnio]), el('label', null, ['Buscar', buscar])]));
      zonaLista.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Use «Inscritos en el portal» para ver la cédula que cada estudiante escribió al registrarse. Las cuentas PRB son de prueba y muestran datos de prueba. Si una cuenta tiene otra contraseña, use «Restablecer acceso» en ese estudiante.' }));
      var pestanasSalones = el('div', { clase: 'pestanas', role: 'tablist', 'aria-label': 'Salones de estudiantes' });
      zonaLista.appendChild(pestanasSalones);
      var resumenSalon = el('p', { clase: 'bloque-ayuda', 'aria-live': 'polite' });
      zonaLista.appendChild(resumenSalon);
      var cuerpo = el('div');
      var detalle = el('div', { clase: 'detalle-ficha' });
      zonaLista.appendChild(cuerpo);
      zonaLista.appendChild(detalle);

      selAnio.addEventListener('change', function () { anioElegido = selAnio.value; dibujarLista(); });
      buscar.addEventListener('input', function () { texto = buscar.value; pintar(); });

      var matAnio = [];
      try {
        matAnio = await todas(function () {
          return db.from('portal2027_matriculas')
            .select('estado, salon:portal2027_salones(nombre), estudiante:portal2027_estudiantes(id,codigo,nombres,apellidos,sexo,correo_estudiante,telefono_estudiante,nombre_acudiente,telefono_acudiente,direccion,fecha_nacimiento,usuario_id,invitado_en,foto_ruta)')
            .eq('anio_id', anioElegido).order('id');
        });
      } catch (e) { cuerpo.appendChild(el('p', { clase: 'mensaje error', texto: P.traducirError(e) })); return; }

      matAnio = matAnio.filter(function (m) { return m.estudiante; }).sort(function (a, b) {
        var ga = a.salon ? a.salon.nombre : '', gb = b.salon ? b.salon.nombre : '';
        return ga.localeCompare(gb, 'es', { numeric: true }) || a.estudiante.apellidos.localeCompare(b.estudiante.apellidos, 'es');
      });

      var idsAnio = new Set(matAnio.map(function(m){return m.estudiante.id;}));
      var matriculados = matAnio.length;
      existentes.estudiantes.forEach(function(e){if(!idsAnio.has(e.id)) matAnio.push({estudiante:e,salon:null,estado:'Sin matrícula en este año'});});
      zonaLista.insertBefore(el('p',{clase:'bloque-ayuda',texto:'Total de fichas: '+existentes.estudiantes.length+' · Matriculados en el año: '+matriculados+' · Sin matrícula en el año: '+(existentes.estudiantes.length-matriculados)}),pestanasSalones);
      try { var auditoria=await consultar(db.rpc('portal2027_auditar_cedulas')); auditoria.forEach(function(a){zonaLista.insertBefore(el('p',{clase:'mensaje error',texto:a}),pestanasSalones);}); } catch(err){zonaLista.insertBefore(el('p',{clase:'mensaje error',texto:'No se pudo auditar cédulas: '+err.message}),pestanasSalones);}
      var gruposLista = ['TODOS','INSCRITOS','7A', '7B', '7C', '8A', '8B', '8C', '9A', '9B', '9C'];
      function grupoDe(m) { return m.salon ? String(m.salon.nombre || '').trim().toUpperCase() : 'Sin salón'; }
      function pertenece(m,g){return g==='TODOS'||(g==='INSCRITOS'?/^REG2027-/i.test(m.estudiante.codigo||''):grupoDe(m)===g);}
      matAnio.forEach(function (m) { var g = grupoDe(m); if (gruposLista.indexOf(g) === -1) { gruposLista.push(g); } });
      var botonesSalones = [];
      gruposLista.forEach(function (g) {
        var total = matAnio.filter(function (m) { return pertenece(m,g); }).length;
        var boton = el('button', { type: 'button', role: 'tab', clase: 'pestana', 'aria-selected': 'false' }, [el('strong', { texto: g==='INSCRITOS'?'Inscritos en el portal':g }), el('small', { texto: total + (total === 1 ? ' estudiante' : ' estudiantes') })]);
        boton.addEventListener('click', function () { salonElegido = g; detalle.textContent = ''; pintar(); });
        botonesSalones.push({ grupo: g, boton: boton });
        pestanasSalones.appendChild(boton);
      });
      if (salonElegido !== 'TODOS' && !matAnio.some(function (m) { return grupoDe(m) === salonElegido; }) && matAnio.length) { salonElegido = grupoDe(matAnio[0]); }
      function pintar() {
        cuerpo.textContent = '';
        botonesSalones.forEach(function (b) { b.boton.classList.toggle('activa', b.grupo === salonElegido); b.boton.setAttribute('aria-selected', String(b.grupo === salonElegido)); });
        var q = texto.trim().toLowerCase();
        var lista = matAnio.filter(function (m) {
          return pertenece(m,salonElegido) && (!q || m.estudiante.codigo.toLowerCase().indexOf(q) !== -1 || nombreEst(m.estudiante).toLowerCase().indexOf(q) !== -1);
        });
        var totalSalon = matAnio.filter(function (m) { return pertenece(m,salonElegido); }).length;
        resumenSalon.textContent = (salonElegido==='INSCRITOS'?'Inscritos desde el formulario':'Salón '+salonElegido) + ' · ' + totalSalon + ' estudiantes' + (q ? ' · ' + lista.length + ' encontrados' : '');
        var filas = lista.map(function (m) {
          var e = m.estudiante;
          var cuenta = e.usuario_id ? 'Vinculada' : (e.correo_estudiante ? 'Sin cuenta' : 'Sin correo');
          var invitar = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Invitar', disabled: !!e.usuario_id || !e.correo_estudiante });
          var invitacionPendiente = false;
          invitar.addEventListener('click', async function () {
            if (invitacionPendiente || invitar.disabled) { return; }
            invitacionPendiente = true;
            try {
              if (!(await P.confirmar('Invitar estudiante', '¿Enviar invitación a ' + e.correo_estudiante + '?', 'Enviar invitación'))) { return; }
              invitar.disabled = true;
              aviso.mostrar('Enviando invitación…', 'info');
              var r = await db.functions.invoke('portal2027-invitar-estudiante', { body: { estudiante_id: e.id, redirect_to: urlBase() } });
              if (r.error) {
                var detalleError = '';
                try { detalleError = (await r.error.context.json()).error; } catch (x) { /* sin detalle */ }
                throw new Error(detalleError || r.error.message);
              }
              aviso.mostrar(r.data.accion === 'invitada'
                ? 'Invitación enviada a ' + r.data.correo + '.' : 'Cuenta existente vinculada a la ficha.', 'ok');
              await dibujarLista();
            } catch (err) {
              aviso.mostrar('No se pudo invitar. ' + (err.message || ''), 'error');
              invitar.disabled = false;
            } finally { invitacionPendiente = false; }
          });
          var editar = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Editar', onclick: function () {
            detalle.textContent = '';
            var tarjeta = el('section', {clase:'edicion-estudiante'});
            tarjeta.appendChild(el('header',{clase:'edicion-cabecera'},[el('small',{texto:'C.E.B.G. EL JIRAL · '+grupoDe(m)}),el('h3',{texto:'Editar datos de '+nombreEst(e)})]));
            var form = el('form', {clase:'edicion-form'});
            var campos = {};
            var rejilla = el('div', {clase:'edicion-rejilla'});
            [['apellidos','Apellidos','text'],['nombres','Nombres','text'],['sexo','Sexo','select'],['fecha_nacimiento','Fecha de nacimiento','date'],['correo_estudiante','Correo electrónico','email'],['telefono_estudiante','Teléfono del estudiante','tel'],['nombre_acudiente','Nombre del acudiente','text'],['telefono_acudiente','Teléfonos del acudiente','tel'],['direccion','Dirección','text']].forEach(function (c) {
              var control = c[2] === 'select' ? el('select', null, [el('option',{value:'',texto:'Sin especificar'}),el('option',{value:'F',texto:'Femenino'}),el('option',{value:'M',texto:'Masculino'})]) : el('input',{type:c[2],maxlength: c[0]==='direccion'?500:200});
              control.value = e[c[0]] || '';
              if(c[0]==='fecha_nacimiento') control.max=new Date().toLocaleDateString('en-CA');
              control.required = c[0] === 'nombres' || c[0] === 'apellidos';
              campos[c[0]] = control;
              if(c[0]==='apellidos' || c[0]==='nombre_acudiente') rejilla.appendChild(el('h4',{clase:'edicion-seccion',texto:c[0]==='apellidos'?'Datos del estudiante':'Datos del acudiente'}));
              rejilla.appendChild(el('label', {clase:'edicion-campo'}, [c[1],control]));
            });
            form.appendChild(rejilla);
            var cedula = el('input',{type:'text',autocomplete:'off',spellcheck:'false',maxlength:40,placeholder:'Escriba la cédula corregida'});
            var cambiar = el('button',{type:'button',clase:'boton boton-secundario',texto:'Actualizar cédula y contraseña',disabled:!e.usuario_id});
            var estadoCed = el('p',{role:'status','aria-live':'polite'});
            cedula.type='text';
            var acceso=el('section',{clase:'edicion-acceso'});
            acceso.appendChild(el('h4',{texto:'Cédula y acceso'}));
            var actualCed=el('input',{type:'text',readonly:'readonly',placeholder:'Consultando…'}); actualCed.readOnly=true;
            acceso.appendChild(el('label',{clase:'edicion-campo'},['Cédula registrada actualmente',actualCed]));
            async function cargarCedula(){try{var x=await db.rpc('portal2027_ver_cedula_privada',{p_id:e.id});if(x.error)throw x.error;actualCed.value=x.data||'';actualCed.placeholder=x.data?'':'No recuperable: registre nuevamente';}catch(err){actualCed.placeholder='No se pudo consultar';estadoCed.textContent=err.message||'Error de consulta';}}
            cargarCedula();
            acceso.appendChild(el('label',{clase:'edicion-campo'},['Nueva cédula o cédula corregida',cedula]));
            acceso.appendChild(el('p',{clase:'bloque-ayuda',texto:'Si no aparece una cédula, debe registrarla nuevamente. Esta acción cambia la contraseña de acceso de la cuenta vinculada. No modifica los otros campos.'}));
            acceso.appendChild(cambiar); acceso.appendChild(estadoCed); form.appendChild(acceso);
            if(grupoDe(m)==='9B' && m.estado==='activo' && anios.some(function(a){return a.id===anioElegido && Number(a.anio)===2027;})) {
              var documentos=el('section',{clase:'edicion-acceso'});
              documentos.appendChild(el('h4',{texto:'Fotografías privadas de la cédula · 9B'}));
              documentos.appendChild(el('p',{clase:'bloque-ayuda',texto:'JPG, PNG o WebP, máximo 10 MB por cara. Solo administración. Cada foto se guarda por separado.'}));
              ['delante','detras'].forEach(function(lado){
                var ruta=e.id+'/'+lado;
                var bucket=db.storage.from('portal2027-cedulas-9b');
                var archivo=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp'});
                var estado=el('p',{role:'status','aria-live':'polite'});
                var subir=el('button',{type:'button',clase:'boton',texto:'Guardar foto'});
                var verFoto=el('button',{type:'button',clase:'boton boton-secundario',texto:'Ver foto guardada'});
                var vista=el('img',{alt:'Cédula '+lado}); vista.hidden=true; vista.style.maxWidth='100%'; vista.style.maxHeight='300px';
                documentos.appendChild(el('div',{clase:'edicion-campo'},[el('label',null,[lado==='delante'?'Cédula por delante':'Cédula por detrás',archivo]),el('div',{clase:'cabecera-acciones'},[subir,verFoto]),estado,vista]));
                subir.addEventListener('click',async function(){
                  var f=archivo.files[0]; if(!f || !['image/jpeg','image/png','image/webp'].includes(f.type) || f.size>10485760){estado.textContent='Seleccione una imagen válida de hasta 10 MB.';return;}
                  subir.disabled=true; try{var r=await bucket.upload(ruta,f,{upsert:true,contentType:f.type});if(r.error)throw r.error;archivo.value='';vista.hidden=true;vista.removeAttribute('src');estado.textContent='Foto guardada correctamente.';}catch(err){estado.textContent=err.message||'No se pudo guardar.';}finally{subir.disabled=false;}
                });
                verFoto.addEventListener('click',async function(){try{var r=await bucket.createSignedUrl(ruta,60);if(r.error)throw r.error;vista.src=r.data.signedUrl;vista.hidden=false;estado.textContent='Vista privada temporal.';}catch(err){estado.textContent='No se pudo abrir la foto: '+(err.message||'');}});
              });
              form.appendChild(documentos);
            }
            cambiar.addEventListener('click',async function(){
              var clave=normCedula(cedula.value);
              if(clave.length<6 || clave.length>30){estadoCed.textContent='Ingrese una cédula de 6 a 30 letras o números.';return;}
              cambiar.disabled=true;
              try {
                if(!(await P.confirmar('Restablecer acceso','¿Actualizar la cédula y sustituir la contraseña actual de este estudiante?','Actualizar'))) return;
                var r=await db.functions.invoke('portal2027-crear-accesos',{body:{accesos:[{codigo:e.codigo,cedula:cedula.value.trim()}],restablecer:true}});
                if(r.error){var msg='';try{msg=(await r.error.context.json()).error;}catch(x){} throw Error(msg||r.error.message);}
                var resultado=r.data&&r.data.resultados&&r.data.resultados[0];
                if(!resultado||resultado.estado!=='actualizado'||!/restablecida/.test(resultado.detalle||''))throw Error(resultado&&resultado.detalle||'No se confirmó el cambio.');
                cedula.value='';delete cacheCedulas[e.id];await cargarCedula();estadoCed.textContent='Cédula y contraseña actualizadas. Las notas y asistencias se conservan.';
              }catch(err){estadoCed.textContent=err.message||'No se pudo actualizar el acceso.';}finally{cambiar.disabled=false;}
            });
            form.appendChild(el('p',{clase:'bloque-ayuda',texto:'Salón: '+grupoDe(m)+'. Se conservan la matrícula, cuenta, notas y asistencias. La cédula se actualiza con su propio botón.'}));
            var guardar = el('button',{type:'submit',clase:'boton',texto:'Guardar cambios'});
            var cancelar = el('button',{type:'button',clase:'boton boton-secundario',texto:'Cancelar',onclick:function(){detalle.textContent='';}});
            var mensaje = el('p',{role:'status','aria-live':'polite'});
            form.appendChild(el('div',{clase:'cabecera-acciones'},[guardar,cancelar]));
            form.appendChild(mensaje);
            form.addEventListener('submit',async function(ev){
              ev.preventDefault();
              if(guardar.disabled) return;
              var datos = {};
              Object.keys(campos).forEach(function(k){datos[k]=campos[k].value.trim() || null;});
              if(!datos.nombres || !datos.apellidos){mensaje.textContent='Complete nombres y apellidos.';return;}
              if(datos.correo_estudiante) datos.correo_estudiante=datos.correo_estudiante.toLowerCase();
              guardar.disabled=true; cancelar.disabled=true;
              try {
                await consultar(db.from('portal2027_estudiantes').update(datos).eq('id',e.id).select('id').single());
                await cargarBase();
                await dibujarLista();
                aviso.mostrar('Datos del estudiante actualizados.','ok');
              } catch(err){mensaje.textContent=P.traducirError(err);guardar.disabled=false;cancelar.disabled=false;}
            });
            tarjeta.appendChild(form); detalle.appendChild(tarjeta);
            detalle.scrollIntoView({behavior:'smooth',block:'nearest'});
          } });
          var ver = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Foto', onclick: function () {
            detalle.textContent = '';
            detalle.appendChild(el('h3', { texto: 'Foto de ' + nombreEst(e) }));
            detalle.appendChild(tarjetaFoto(e, null));
            detalle.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          } });
          var restablecer = el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Restablecer acceso', disabled: !e.usuario_id });
          restablecer.addEventListener('click',async function(){
            if(restablecer.disabled)return;
            restablecer.disabled=true;
            try{
              var cedula=cacheCedulas[e.id];
              if(!cedula){var consulta=await db.rpc('portal2027_ver_cedula_privada',{p_id:e.id});if(consulta.error)throw consulta.error;cedula=consulta.data||'';}
              if(!cedula)throw Error('No hay cédula registrada. Abra Editar para corregirla antes de restablecer el acceso.');
              if(!(await P.confirmar('Restablecer acceso de '+nombreEst(e),'Se sustituirá la contraseña personal de este estudiante por su cédula registrada. Su contraseña anterior dejará de funcionar. ¿Continuar?','Restablecer')))return;
              var r=await db.functions.invoke('portal2027-crear-accesos',{body:{accesos:[{codigo:e.codigo,cedula:cedula}],restablecer:true}});
              if(r.error)throw r.error;
              var resultado=r.data&&r.data.resultados&&r.data.resultados[0];
              if(!resultado||resultado.estado!=='actualizado'||!/restablecida/.test(resultado.detalle||''))throw Error(resultado&&resultado.detalle||'No se confirmó el restablecimiento.');
              aviso.mostrar('Acceso restablecido para '+nombreEst(e)+'. Ya puede entrar con su cédula registrada.','ok');
            }catch(err){aviso.mostrar('No se pudo restablecer el acceso: '+(err.message||P.traducirError(err)),'error');}
            finally{restablecer.disabled=false;}
          });
          return el('tr', null, [
            el('td', { clase: 'codigo-estudiante', title: e.codigo, texto: e.codigo }), el('td', { texto: nombreEst(e) }),
            celdaCedula(e),
            el('td', { texto: textoSexo(e.sexo) || 'Sin especificar' }),
            el('td', { texto: m.salon ? m.salon.nombre : '' }), el('td', { texto: m.estado }),
            el('td', null, [el('div', { texto: e.correo_estudiante || 'Sin correo' }), contactoDirecto(e.telefono_estudiante)]),
            el('td', null, [el('div', { texto: e.nombre_acudiente || 'Pendiente' }), contactoDirecto(e.telefono_acudiente)]),
            el('td', { texto: cuenta + (e.foto_ruta ? ' · con foto' : '') }),
            el('td', null, [el('div', { clase: 'cabecera-acciones' }, [editar, ver, invitar, restablecer, el('button',{type:'button',clase:'boton boton-secundario boton-chico',texto:'Eliminar',onclick:async function(){if(!await P.confirmar('Eliminar estudiante','Eliminar definitivamente a '+nombreEst(e)+' y sus datos académicos asociados de todos los años. Esta acción no se puede deshacer.','Eliminar'))return;try{await consultar(db.from('portal2027_estudiantes').delete().eq('id',e.id).select('id').single());delete cacheCedulas[e.id];await cargarBase();await dibujarLista();aviso.mostrar('Estudiante eliminado.','ok');}catch(err){aviso.mostrar('No se pudo eliminar: '+err.message,'error');}}})])])
          ]);
        });
        cuerpo.appendChild(textoTabla(['Código', 'Nombre', 'Cédula registrada', 'Sexo', 'Grupo', 'Estado', 'Contacto del estudiante', 'Acudiente y teléfonos', 'Cuenta', 'Acciones'], filas,
          anios.length ? (q ? 'No hay coincidencias en este salón.' : 'No hay estudiantes matriculados en el salón ' + salonElegido + ' para este año.') : 'Primero cree un año lectivo.', true));

      }
      pintar();
    }

    await cargarBase();
    inscripcionesPublicas();
    registroIndividual();
    dibujarImportacion();
    zonaAccesos.appendChild(dibujarAccesos());
    zonaBorrarPrueba.appendChild(dibujarBorrarPrueba());
    await dibujarLista();
  }

  /* ================= PROFESOR ================= */
  async function renderProfesor(zona, info) {
    // Panel plegable nativo: cerrado al entrar y accesible por teclado.
    var sec = el('section', { clase: 'bloque' });
    var plegable = document.createElement('details');
    plegable.className = 'portal2027-estudiantes-plegable';
    var encabezado = document.createElement('summary');
    encabezado.textContent = 'Mis estudiantes';
    plegable.appendChild(encabezado);
    var interior = document.createElement('div');
    interior.className = 'portal2027-estudiantes-interior';
    plegable.appendChild(interior);
    sec.appendChild(plegable);
    zona.appendChild(sec);
    var asig = await consultar(db.from('portal2027_asignaciones').select('salon_id').eq('profesor_id', info.sesion.user.id));
    // Administración sin grupos propios: igual que en «Mis grupos y materias», ve los estudiantes de todos los grupos.
    if (asig.length === 0 && info.roles && info.roles.indexOf('administrador') !== -1) {
      asig = await consultar(db.from('portal2027_asignaciones').select('salon_id'));
    }
    var ids = asig.map(function (a) { return a.salon_id; }).filter(function (id, i, arr) { return arr.indexOf(id) === i; });
    var mats = ids.length === 0 ? [] : await todas(function () {
      return db.from('portal2027_matriculas')
        .select('salon:portal2027_salones(nombre, anio:portal2027_anios(anio)), estudiante:portal2027_estudiantes(id,codigo,nombres,apellidos,foto_ruta,telefono_estudiante,nombre_acudiente,telefono_acudiente)')
        .in('salon_id', ids).order('id');
    });
    mats = mats.filter(function (m) { return m.estudiante && m.salon; });
    if (mats.length === 0) {
      interior.appendChild(el('p', { clase: 'vacio-texto', texto: 'Todavía no hay estudiantes en sus grupos.' }));
      return;
    }
    mats.sort(function (a, b) {
      return (b.salon.anio ? b.salon.anio.anio : 0) - (a.salon.anio ? a.salon.anio.anio : 0)
        || a.salon.nombre.localeCompare(b.salon.nombre, 'es', { numeric: true })
        || a.estudiante.apellidos.localeCompare(b.estudiante.apellidos, 'es');
    });
    var detalle = el('div', { clase: 'detalle-ficha' });
    var filas = mats.map(function (m) {
      var e = m.estudiante;
      return el('tr', null, [
        el('td', { texto: String(m.salon.anio ? m.salon.anio.anio : '') }), el('td', { texto: m.salon.nombre }),
        el('td', { clase: 'codigo-estudiante', title: e.codigo, texto: e.codigo }), el('td', { texto: nombreEst(e) }),
        el('td', null, [contactoDirecto(e.telefono_estudiante)]),
        el('td', null, [el('div', { texto: e.nombre_acudiente || 'Pendiente' }), contactoDirecto(e.telefono_acudiente)]),
        el('td', null, [el('button', { clase: 'boton boton-secundario boton-chico', type: 'button', texto: 'Foto', onclick: function () {
          detalle.textContent = '';
          detalle.appendChild(el('h3', { texto: 'Foto de ' + nombreEst(e) }));
          detalle.appendChild(tarjetaFoto(e, null));
        } })])
      ]);
    });
    interior.appendChild(textoTabla(['Año', 'Grupo', 'Código', 'Nombre', 'Teléfono estudiante', 'Acudiente', ''], filas, '', true));
    interior.appendChild(detalle);
  }

  /* ================= ESTUDIANTE ================= */
  async function renderEstudiante(zona, info, alCargarNombre) {
    var sec = el('section', { clase: 'bloque ficha-estudiante-nueva' }, [el('h2', { texto: 'Mi información' })]);
    zona.appendChild(sec);
    var fichas = await consultar(db.from('portal2027_estudiantes')
      .select('id,codigo,nombres,apellidos,fecha_nacimiento,correo_estudiante,telefono_estudiante,nombre_acudiente,telefono_acudiente,direccion,foto_ruta,matriculas:portal2027_matriculas(estado, salon:portal2027_salones(nombre), anio:portal2027_anios(anio))')
      .eq('usuario_id', info.sesion.user.id));
    if (fichas.length === 0) {
      sec.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Su cuenta está activa, pero todavía no está vinculada a una ficha de estudiante. Consulte con la administración.' }));
      return;
    }
    var f = fichas[0];
    function avisarOtrasVistas(){try{localStorage.setItem('portal2027-ficha-cambio',String(Date.now())+'-'+Math.random());}catch(_){} }
    if (fichas.length === 1 && typeof alCargarNombre === 'function') alCargarNombre(nombreEst(f));
    var mats = (f.matriculas || []).slice().sort(function (a, b) { return (b.anio ? b.anio.anio : 0) - (a.anio ? a.anio.anio : 0); });
    sec.appendChild(el('p', null, [el('strong', { texto: nombreEst(f) }), ' · Código ' + f.codigo]));
    sec.appendChild(textoTabla(['Año', 'Grupo', 'Estado'], mats.map(function (m) {
      return el('tr', null, [el('td', { texto: m.anio ? String(m.anio.anio) : '' }), el('td', { texto: m.salon ? m.salon.nombre : '' }), el('td', { texto: m.estado })]);
    }), 'Aún no tiene matrícula registrada.', true));
    sec.appendChild(el('h3', { texto: 'Completar mis datos de contacto' }));
    sec.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Complete los datos pendientes o actualice sus contactos. El correo de contacto no cambia su contraseña ni su forma de entrar. El nombre, código y grupo los administra la escuela.' }));
    var campos = [
      ['fecha_nacimiento', 'Fecha de nacimiento', 'date', 10],
      ['correo_estudiante', 'Mi correo', 'email', 254],
      ['telefono_estudiante', 'Mi teléfono', 'tel', 100],
      ['nombre_acudiente', 'Nombre completo del acudiente', 'text', 150],
      ['telefono_acudiente', 'Teléfono(s) del acudiente', 'tel', 200],
      ['direccion', 'Dirección o comunidad', 'text', 500]
    ];
    function fechaHoyLocal(){var hoy=typeof P.fechaAcademica==='function'?P.fechaAcademica():new Date();return [hoy.getFullYear(),String(hoy.getMonth()+1).padStart(2,'0'),String(hoy.getDate()).padStart(2,'0')].join('-');}
    var controles = {};
    var avisoContacto = crearAviso();
    var formContacto = el('form', { clase: 'formulario-ficha' });
    campos.forEach(function (c) {
      var input = el('input', { type: c[2], value: f[c[0]] || '', maxlength: String(c[3]), required: ['correo_estudiante','telefono_estudiante','nombre_acudiente','telefono_acudiente'].indexOf(c[0]) !== -1 });
      controles[c[0]] = input;
      var obligatorio = ['fecha_nacimiento','correo_estudiante','telefono_estudiante','nombre_acudiente','telefono_acudiente','direccion'].indexOf(c[0]) !== -1;
      var nota = el('small', { clase: 'contacto-invalido', 'aria-live': 'polite' });
      var etiqueta = el('label', null, [c[1] + (obligatorio ? ' *' : ''), input, nota]);
      function revisar() {
        var valor = input.value.trim();
        var mensaje = obligatorio && !valor ? 'Dato pendiente' : '';
        if (valor && c[2] === 'tel' && numerosContacto(valor).some(function(x){return !x.numero;})) mensaje = 'Número inválido: revise los dígitos.';
        if (valor && c[2] === 'tel' && !numerosContacto(valor).length) mensaje = 'Número inválido.';
        if (valor && c[2] === 'email' && input.validity.typeMismatch) mensaje = 'Correo inválido.';
        etiqueta.classList.toggle('ficha-pendiente', !!mensaje);
        input.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
        nota.textContent = mensaje;
        nota.hidden = !mensaje;
      }
      input.addEventListener('input', revisar);
      input.addEventListener('change', revisar);
      revisar();
      formContacto.appendChild(etiqueta);
    });
    formContacto.appendChild(el('p', { clase: 'bloque-ayuda', texto: 'Si tiene un solo teléfono, escríbalo normalmente. Si tiene varios, puede separarlos con /, por ejemplo: 6000-0001 / 6500-0002.' }));
    formContacto.appendChild(avisoContacto);
    if (!f.nombre_acudiente || !f.telefono_acudiente) { avisoContacto.mostrar('Falta completar el nombre o teléfono de su acudiente.', 'info'); }
    var guardandoContacto = false, cambiosPendientes = false, temporizadorContacto;
    async function guardarAutomaticamente() {
      if (guardandoContacto) { cambiosPendientes = true; return; }
      if (!formContacto.checkValidity()) { avisoContacto.mostrar('Complete los datos obligatorios con valores válidos para guardarlos.', 'info'); return; }
      guardandoContacto = true;
      var datos = Object.fromEntries(campos.map(function(c){return [c[0], controles[c[0]].value.trim()];}));
      avisoContacto.mostrar('Guardando cambios…', 'info');
      try {
        var r = await db.rpc('portal2027_completar_mis_datos', {
          p_correo: datos.correo_estudiante, p_telefono: datos.telefono_estudiante,
          p_acudiente: datos.nombre_acudiente, p_telefono_acudiente: datos.telefono_acudiente,
          p_direccion: datos.direccion
        });
        if (r.error) throw r.error;
        // La fecha se guarda por separado: una fecha errónea no deshace los contactos.
        if (datos.fecha_nacimiento && datos.fecha_nacimiento > fechaHoyLocal()) {
          avisoContacto.mostrar('Los contactos se guardaron. La fecha de nacimiento debe ser anterior o igual a la fecha académica mostrada. Revísala.', 'error');
          window.dispatchEvent(new Event('portal2027-ficha-actualizada'));avisarOtrasVistas();
          return;
        }
        if (datos.fecha_nacimiento) {
          var fecha = await db.rpc('portal2027_mi_fecha_nacimiento', {p_fecha: datos.fecha_nacimiento});
          if (fecha.error) throw fecha.error;
        }
        avisoContacto.mostrar('Datos guardados automáticamente.', 'ok');
        window.dispatchEvent(new Event('portal2027-ficha-actualizada'));avisarOtrasVistas();
      } catch (e) { avisoContacto.mostrar(P.traducirError(e), 'error'); }
      finally {
        guardandoContacto = false;
        if (cambiosPendientes || campos.some(function(c){return controles[c[0]].value.trim() !== datos[c[0]];})) {
          cambiosPendientes = false; programarGuardado();
        }
      }
    }
    function programarGuardado(){clearTimeout(temporizadorContacto);temporizadorContacto=setTimeout(guardarAutomaticamente,650);}
    campos.forEach(function(c){var control=controles[c[0]];control.addEventListener('input',programarGuardado);control.addEventListener('change',programarGuardado);control.addEventListener('blur',function(){if(temporizadorContacto){clearTimeout(temporizadorContacto);temporizadorContacto=null;guardarAutomaticamente();}});});
    formContacto.addEventListener('submit',function(ev){ev.preventDefault();guardarAutomaticamente();});
    sec.appendChild(formContacto);
    sec.appendChild(el('h3', { texto: 'Mi foto' }));
    var estadoFoto = el('p', { clase: f.foto_ruta ? 'con-estado' : 'contacto-invalido', texto: f.foto_ruta ? 'Foto registrada.' : 'Foto pendiente: sube tu foto personal.' });
    sec.appendChild(estadoFoto);
    var tarjeta=tarjetaFoto(f, function(){estadoFoto.textContent=f.foto_ruta?'Foto registrada.':'Foto pendiente: sube tu foto personal.';estadoFoto.className=f.foto_ruta?'con-estado':'contacto-invalido';window.dispatchEvent(new Event('portal2027-ficha-actualizada'));avisarOtrasVistas();});
    sec.appendChild(tarjeta);
    async function actualizarDesdeOtraVista(ev){
      if(ev.key!=='portal2027-ficha-cambio')return;
      if(!sec.isConnected){window.removeEventListener('storage',actualizarDesdeOtraVista);return}
      try{
        var datos=await consultar(db.from('portal2027_estudiantes').select('fecha_nacimiento,correo_estudiante,telefono_estudiante,nombre_acudiente,telefono_acudiente,direccion,foto_ruta').eq('id',f.id));
        if(!datos.length)return;
        var nuevo=datos[0];
        campos.forEach(function(c){var control=controles[c[0]];if(document.activeElement!==control){control.value=nuevo[c[0]]||'';var etiqueta=control.closest('label');if(etiqueta){var nota=etiqueta.querySelector('.contacto-invalido');if(nota){nota.textContent=control.value?'':'Dato pendiente';nota.hidden=!!control.value;etiqueta.classList.toggle('ficha-pendiente',!control.value);}}}});
        if(nuevo.foto_ruta!==f.foto_ruta){f.foto_ruta=nuevo.foto_ruta;var reemplazo=tarjetaFoto(f,function(){avisarOtrasVistas();});tarjeta.replaceWith(reemplazo);tarjeta=reemplazo;estadoFoto.textContent=f.foto_ruta?'Foto registrada.':'Foto pendiente: sube tu foto personal.';estadoFoto.className=f.foto_ruta?'con-estado':'contacto-invalido';}
      }catch(e){console.warn('Actualizar ficha',e)}
    }
    window.addEventListener('storage',actualizarDesdeOtraVista);
  }

  P.renderEstudiantesAdmin = renderAdmin;
  P.renderEstudiantesProfesor = renderProfesor;
  P.renderEstudianteFicha = renderEstudiante;
})();
