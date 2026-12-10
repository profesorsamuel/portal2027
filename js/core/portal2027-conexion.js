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
  P.instanteAcademico = function () {
    if (!P.simulacion.fecha) return Date.now();
    var reloj = new Intl.DateTimeFormat('en-GB', {timeZone:'America/Panama',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date());
    return Date.parse(P.simulacion.fecha + 'T' + reloj + '-05:00');
  };
  P.cargarSimulacion = async function () {
    // Si la tabla aún no existe (0128 sin ejecutar) o falla, se usa la fecha real y NO se bloquea el ingreso.
    var r;
    try { r = await P.db.from('portal2027_simulacion').select('fecha').eq('id',1).single(); }
    catch (e) { P.simulacion.fecha = null; return; }
    if (r.error || !r.data) { P.simulacion.fecha = null; return; }
    P.simulacion.fecha = r.data.fecha;
    var b = document.getElementById('simulacion-aviso');
    if (b) {
      if (r.data.fecha) { b.textContent = 'MODO DE SIMULACIÓN · fecha académica simulada: ' + r.data.fecha; b.hidden = false; }
      else { b.hidden = true; }
    }
  };
  function banner() {
    var b = document.createElement('p'); b.id = 'simulacion-aviso'; b.className = 'simulacion-aviso';
    b.hidden = true; // solo se muestra cuando el administrador activa una fecha simulada
    document.body.prepend(b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner); else banner();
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
