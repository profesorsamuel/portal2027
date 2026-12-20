/* portal2027-conexion.js — conexión con Supabase (proyecto meduca2027).
   Aquí solo van la URL y la clave PUBLICABLE (pública por diseño).
   Nunca ponga en este archivo la clave secret ni service_role. */
(function () {
  'use strict';

  var CONFIG = {
    url: 'https://gwxghgpsgvaletrqmwcn.supabase.co',
    clavePublicable: 'sb_publishable_WVj76515YeMpQYDTmHFn5g_AggPu3rx'
  };

  var P = (window.portal2027 = window.portal2027 || {});

  P.simulacion = { fecha: null };
  P.fechaAcademica = function () {
    var d = new Date();
    if (P.simulacion.fecha) {
      var a = P.simulacion.fecha.split('-').map(Number);
      d.setFullYear(a[0], a[1]-1, a[2]);
    }
    return d;
  };
  // Trimestre que corresponde a la fecha de hoy (o de la simulación). Si hoy no cae dentro de ninguno
  // (receso), el último que ya empezó; si todavía no empezó ninguno, el primero. Recibe trimestres ordenados por número.
  P.trimestreVigente = function (trims) {
    trims = trims || [];
    var d = P.fechaAcademica();
    var h = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var dentro = trims.filter(function (t) { return t.fecha_inicio && t.fecha_fin && h >= t.fecha_inicio && h <= t.fecha_fin; })[0];
    if (dentro) return dentro;
    var iniciados = trims.filter(function (t) { return t.fecha_inicio && t.fecha_inicio <= h; });
    return iniciados.length ? iniciados[iniciados.length - 1] : (trims[0] || null);
  };
  P.trimestreVigenteId = function (trims) { var t = P.trimestreVigente(trims); return t ? t.id : null; };
  P.instanteAcademico = function () {
    if (!P.simulacion.fecha) return Date.now();
    var reloj = new Intl.DateTimeFormat('en-GB', {timeZone:'America/Panama',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date());
    return Date.parse(P.simulacion.fecha + 'T' + reloj + '-05:00');
  };

  /* ---------- Modo de simulación: estado, barra visible e interruptor ---------- */
  var estado = { cargada: false, cambio: false, propio: false, admin: null, periodos: null };
  var canal = null;
  try {
    if (typeof BroadcastChannel === 'function') {
      canal = new BroadcastChannel('portal2027-simulacion');
      canal.onmessage = function () { P.cargarSimulacion(true); };
    }
  } catch (e) { canal = null; }

  function h(tag, clase, texto) {
    var n = document.createElement(tag);
    if (clase) { n.className = clase; }
    if (texto !== undefined && texto !== null) { n.textContent = texto; }
    return n;
  }
  function fechaLarga(f) {
    try {
      var t = new Date(f + 'T12:00:00Z').toLocaleDateString('es-PA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      return t.charAt(0).toUpperCase() + t.slice(1);
    } catch (e) { return f; }
  }
  // Semanas de cada trimestre (cada 7 días desde el inicio). Usado por la barra y por Configuración.
  P.simulacionSemanas = function (trimestres) {
    var salida = [];
    (trimestres || []).forEach(function (t) {
      var d = new Date(t.fecha_inicio + 'T12:00:00Z'), n = 1;
      while (d.toISOString().slice(0, 10) <= t.fecha_fin) {
        salida.push({ trimestre: t.numero, semana: n++, fecha: d.toISOString().slice(0, 10) });
        d.setUTCDate(d.getUTCDate() + 7);
      }
    });
    return salida;
  };
  P.simulacionEtiqueta = function (f, trimestres) {
    var t = (trimestres || []).filter(function (x) { return f >= x.fecha_inicio && f <= x.fecha_fin; })[0];
    if (!t) { return ''; }
    var dias = Math.round((new Date(f + 'T12:00:00Z') - new Date(t.fecha_inicio + 'T12:00:00Z')) / 86400000);
    return 'Trimestre ' + t.numero + ' · Semana ' + (Math.floor(dias / 7) + 1);
  };
  async function periodos() {
    if (estado.periodos) { return estado.periodos; }
    try {
      var r = await P.db.from('portal2027_anios').select('activo,trimestres:portal2027_trimestres(numero,fecha_inicio,fecha_fin)').eq('activo', true);
      if (r.error) { return []; }
      var a = (r.data || [])[0];
      estado.periodos = a ? (a.trimestres || []).filter(function (t) { return t.fecha_inicio && t.fecha_fin; }).sort(function (x, y) { return x.numero - y.numero; }) : [];
    } catch (e) { return []; }
    return estado.periodos;
  }
  async function esAdmin() {
    if (estado.admin !== null) { return estado.admin; }
    try {
      var s = await P.db.auth.getSession();
      var ses = s && s.data && s.data.session;
      if (!ses) { return false; }
      var r = await P.db.from('portal2027_roles_usuario').select('rol').eq('usuario_id', ses.user.id);
      estado.admin = !!(r.data && r.data.some(function (x) { return x.rol === 'administrador'; }));
      return estado.admin;
    } catch (e) { return false; }
  }

  // Guarda la fecha simulada (null = volver a fecha real). Solo el administrador puede (RLS).
  P.guardarSimulacion = async function (f) {
    estado.propio = true;
    try {
      var r = await P.db.from('portal2027_simulacion').update({ fecha: f }).eq('id', 1).select('id').single();
      if (r.error) { throw r.error; }
      await P.cargarSimulacion(true);
      estado.cambio = false;
      if (canal) { try { canal.postMessage('cambio'); } catch (e) { /* sin aviso entre pestañas */ } }
      await pintar();
    } finally { estado.propio = false; }
  };
  async function guardarYRecargar(f, aviso) {
    try { await P.guardarSimulacion(f); window.location.reload(); }
    catch (e) { aviso.textContent = 'No se guardó. Solo el administrador puede cambiar la fecha; revise su conexión.'; }
  }
  async function confirmarDesactivar(boton) {
    if (typeof P.confirmar === 'function') {
      return !!(await P.confirmar('Desactivar simulación', 'El portal volverá a usar la fecha real. Los registros de prueba se conservan.', 'Desactivar'));
    }
    if (!boton.getAttribute('data-seguro')) {
      boton.setAttribute('data-seguro', '1'); boton.textContent = '¿Seguro? Toque otra vez';
      return false;
    }
    return true;
  }

  var panel = null;
  async function abrirPanel() {
    cerrarPanel();
    var per = await periodos();
    panel = h('div', 'simulacion-panel');
    panel.id = 'simulacion-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Activar modo simulación');
    panel.appendChild(h('h2', 'simulacion-panel-titulo', 'Modo simulación'));
    panel.appendChild(h('p', 'simulacion-panel-texto', 'Elija la fecha académica que quiere simular. Solo afecta a este entorno de pruebas.'));
    var fecha = h('input', 'simulacion-fecha');
    fecha.type = 'date';
    fecha.value = P.simulacion.fecha || (per[0] || {}).fecha_inicio || '';
    fecha.setAttribute('aria-label', 'Fecha académica simulada');
    panel.appendChild(fecha);
    var msg = h('p', 'simulacion-msg', per.length ? '' : 'Primero defina las fechas de los trimestres en Configuración.');
    msg.setAttribute('aria-live', 'polite');
    var botonesPanel = [];
    function aplicar(valor) {
      if (!valor) { msg.textContent = 'Elija una fecha.'; return; }
      if (!per.some(function (t) { return valor >= t.fecha_inicio && valor <= t.fecha_fin; })) { msg.textContent = 'Elija una fecha dentro de un trimestre configurado.'; return; }
      msg.textContent = 'Aplicando la fecha…';
      botonesPanel.forEach(function (b) { b.disabled = true; });
      guardarYRecargar(valor, msg).then(function () { botonesPanel.forEach(function (b) { b.disabled = false; }); });
    }
    var activar = h('button', 'simulacion-boton', P.simulacion.fecha ? 'Aplicar esta fecha' : 'Activar con esta fecha');
    activar.type = 'button';
    activar.addEventListener('click', function () { aplicar(fecha.value); });
    var cerrar = h('button', 'simulacion-boton simulacion-boton-claro', 'Cerrar');
    cerrar.type = 'button';
    cerrar.addEventListener('click', cerrarPanel);
    botonesPanel.push(activar);
    var fila = h('div', 'simulacion-semanas');
    fila.appendChild(activar); fila.appendChild(cerrar);
    panel.appendChild(fila);
    panel.appendChild(msg);
    panel.appendChild(h('p', 'simulacion-panel-texto', 'O toque una semana para aplicarla de inmediato:'));
    var semanas = h('div', 'simulacion-semanas');
    P.simulacionSemanas(per).forEach(function (s) {
      var b = h('button', 'simulacion-boton simulacion-boton-claro', 'T' + s.trimestre + ' · Semana ' + s.semana);
      b.type = 'button';
      b.addEventListener('click', function () { fecha.value = s.fecha; aplicar(s.fecha); });
      botonesPanel.push(b);
      semanas.appendChild(b);
    });
    panel.appendChild(semanas);
    document.body.appendChild(panel);
  }
  function cerrarPanel() { if (panel && panel.parentNode) { panel.parentNode.removeChild(panel); } panel = null; }

  function nodo(id, tag, clase) {
    var n = document.getElementById(id);
    if (!n) { n = document.createElement(tag); n.id = id; n.className = clase; }
    return n;
  }
  async function pintar() {
    if (typeof document === 'undefined' || !document.body) { return; }
    var f = P.simulacion.fecha;
    var admin = estado.cargada ? await esAdmin() : false;
    var per = f ? await periodos() : [];
    var barra = nodo('simulacion-aviso', 'div', 'simulacion-aviso');
    if (!barra.parentNode) { document.body.prepend(barra); }
    barra.setAttribute('role', 'status');
    barra.setAttribute('aria-live', 'polite');
    while (barra.firstChild) { barra.removeChild(barra.firstChild); }
    var raiz = document.documentElement;
    if (f) {
      raiz.classList.add('simulacion-activa');
      var et = P.simulacionEtiqueta(f, per);
      barra.appendChild(h('span', 'simulacion-etiqueta', '🧪 MODO SIMULACIÓN ACTIVO'));
      barra.appendChild(h('span', 'simulacion-dato', 'Fecha simulada: ' + fechaLarga(f) + (et ? ' · ' + et : '')));
      if (admin) {
        var cambiar = h('button', 'simulacion-boton simulacion-boton-claro', 'Cambiar fecha');
        cambiar.type = 'button';
        cambiar.addEventListener('click', abrirPanel);
        var off = h('button', 'simulacion-boton simulacion-boton-oscuro', 'Desactivar simulación');
        off.type = 'button';
        off.addEventListener('click', async function () {
          if (!(await confirmarDesactivar(off))) { return; }
          off.disabled = true;
          guardarYRecargar(null, barra.appendChild(h('span', 'simulacion-msg'))).then(function () { off.disabled = false; });
        });
        barra.appendChild(cambiar); barra.appendChild(off);
      }
    } else {
      raiz.classList.remove('simulacion-activa');
    }
    if (estado.cambio) {
      barra.appendChild(h('span', 'simulacion-dato', f ? 'La fecha de simulación cambió.' : 'La simulación fue desactivada.'));
      var rec = h('button', 'simulacion-boton simulacion-boton-oscuro', 'Recargar');
      rec.type = 'button';
      rec.addEventListener('click', function () { window.location.reload(); });
      barra.appendChild(rec);
    }
    barra.hidden = !(f || estado.cambio);
    // Píldora fija para que el administrador active la simulación desde cualquier pantalla.
    var pil = document.getElementById('simulacion-pildora');
    if (admin && !f) {
      if (!pil) {
        pil = h('button', 'simulacion-pildora', 'Fecha real · Activar simulación');
        pil.id = 'simulacion-pildora'; pil.type = 'button';
        pil.addEventListener('click', abrirPanel);
        document.body.appendChild(pil);
      }
    } else if (pil && pil.parentNode) { pil.parentNode.removeChild(pil); }
    if (!admin) { cerrarPanel(); }
  }

  P.cargarSimulacion = async function (silencioso) {
    // Si la tabla aún no existe (0128 sin ejecutar) o falla la red, se conserva el valor actual
    // (al inicio es "fecha real") y NO se bloquea el ingreso.
    var r;
    try { r = await P.db.from('portal2027_simulacion').select('fecha').eq('id',1).single(); }
    catch (e) { return; }
    if (!r || r.error || !r.data) { return; }
    var previa = P.simulacion.fecha;
    P.simulacion.fecha = r.data.fecha;
    if (estado.cargada && previa !== r.data.fecha && !estado.propio) { estado.cambio = true; }
    estado.cargada = true;
    if (!silencioso) { estado.admin = null; }
    await pintar();
  };

  // Sincronización: al volver a la pestaña y cada 60 s (solo si hay sesión y la pestaña está visible).
  async function sincronizar() {
    if (!P.db || !estado.cargada) { return; }
    if (document.visibilityState && document.visibilityState !== 'visible') { return; }
    try {
      var s = await P.db.auth.getSession();
      if (s && s.data && s.data.session) { await P.cargarSimulacion(true); }
    } catch (e) { /* se reintenta en el siguiente ciclo */ }
  }
  if (typeof document.addEventListener === 'function') { document.addEventListener('visibilitychange', sincronizar); }
  if (typeof setInterval === 'function') { setInterval(sincronizar, 60000); }
  function arranque() { if (estado.cargada) { pintar(); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arranque); else arranque();
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(CONFIG.url) || /PEGUE_AQUI/.test(CONFIG.clavePublicable)) {
    P.db = null; P.errorCarga = 'Falta configurar la clave publicable de Supabase en js/core/portal2027-conexion.js.'; return;
  }
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    P.db = null;
    P.errorCarga = 'No se pudo cargar la biblioteca de conexión. Revise su internet y recargue la página.';
    return;
  }

  P.db = window.supabase.createClient(CONFIG.url, CONFIG.clavePublicable, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
})();
