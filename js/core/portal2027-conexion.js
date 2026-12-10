/* portal2027-conexion.js — conexión con Supabase (proyecto meduca2027).
   Aquí solo van la URL y la clave PUBLICABLE (pública por diseño).
   Nunca ponga en este archivo la clave secret ni service_role. */
(function () {
  'use strict';

  var CONFIG = {
    url: 'https://PROYECTO_SIMULACION.supabase.co',
    clavePublicable: 'CLAVE_PUBLICABLE_SIMULACION'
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
    var r = await P.db.from('portal2027_simulacion').select('fecha').eq('id',1).single();
    if (r.error) throw r.error;
    P.simulacion.fecha = r.data.fecha;
    var b = document.getElementById('simulacion-aviso');
    if (b) b.textContent = 'ENTORNO DE PRUEBAS · ' + (r.data.fecha || 'Fecha real') + ' · Sin datos reales';
  };
  function banner() {
    var b = document.createElement('p'); b.id = 'simulacion-aviso'; b.className = 'simulacion-aviso';
    b.textContent = 'ENTORNO DE PRUEBAS · nunca introducir datos reales';
    document.body.prepend(b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner); else banner();
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(CONFIG.url) || CONFIG.url.includes('gwxghgpsgvaletrqmwcn') || CONFIG.clavePublicable === 'CLAVE_PUBLICABLE_SIMULACION') {
    P.db = null; P.errorCarga = 'Configure un proyecto Supabase exclusivo de simulación.'; return;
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
      detectSessionInUrl: true,
      storageKey: 'portal2027_simulacion_sesion'
    }
  });
})();
