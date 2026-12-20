/* portal2027-trimestre.js — UNA sola página con cuatro pestañas: Asistencia · Conducta · Apreciación · Preguntas y notas.
   Todo se ve con el TRIMESTRE COMPLETO (no por semana). El cálculo de la apreciación lo sigue haciendo la base
   (portal2027_apreciacion_resumen y portal2027_aplicar_asistencia_comportamiento); aquí se muestra, se compara con los
   registros diarios y se avisa cuando algo no cuadra. Cada aviso (y cada nota) lleva al lugar exacto donde se corrige. */
(function () {
  'use strict';

  var P = window.portal2027, el = P.el, db = P.db;
  var raiz = document.getElementById('contenido');

  var TABS = [
    { k: 'asistencia', t: 'Asistencia', i: '✅' },
    { k: 'conducta', t: 'Conducta', i: '⭐' },
    { k: 'apreciacion', t: 'Apreciación', i: '📊' },
    { k: 'preguntas', t: 'Preguntas y notas', i: '💬' }
  ];
  var ESTADOS = ['presente', 'tardanza', 'ausente', 'justificada'];
  var AB = { presente: 'P', tardanza: 'T', ausente: 'A', justificada: 'AJ' };
  var NOM = { presente: 'Presente', tardanza: 'Tardanza', ausente: 'Ausente', justificada: 'Ausencia justificada' };
  // Misma escala que usa la base (migraciones 0152 y 0153): P=5, T=4, A=1, AJ=5 · Bien=5, Mal=1.
  var VAL_A = { presente: 5, justificada: 5, tardanza: 4, ausente: 1, P: 5, J: 5, T: 4, A: 1 };
  var PARTES = [['diarias', 'Notas diarias'], ['comportamiento', 'Comportamiento'], ['asistencia', 'Asistencia'], ['extra', 'Preguntas y notas']];
  var EXTRA_TIPOS = ['Pregunta', 'Pregunta en salón', 'Participación en clase', 'Nota agregada', 'Donación', 'Tarea extra'];
  var TIPOS_NUEVOS = ['Pregunta en salón', 'Participación en clase', 'Nota agregada', 'Donación', 'Tarea extra'];
  var DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

  var S = {
    asig: null, rolPanel: '', trims: [], trimId: null, mats: [], ses: [], asis: {}, comp: {}, docs: {},
    evals: [], res: {}, fil: {}, regs: [], horario: [], tab: 'asistencia', buscar: '', vistaApre: 'semana',
    guardando: 0, alertas: [], alertasAbierto: true, fechaNueva: '', erroresCarga: []
  };
  var zonas = {};
  var cola = Promise.resolve();
  var syncFechas = {}, syncTimer = null, syncEjec = false;

  /* ---------- utilidades ---------- */
  async function consultar(q) { var r = await q; if (r.error) { throw r.error; } return r.data; }
  async function todas(fabrica) {
    var salida = [], desde = 0;
    for (;;) {
      var lote = await consultar(fabrica().range(desde, desde + 999));
      salida = salida.concat(lote);
      if (lote.length < 1000) { return salida; }
      desde += 1000;
    }
  }
  function encolar(fn) {
    S.guardando++;
    var p = cola.then(fn);
    cola = p.catch(function () { /* un fallo no bloquea lo siguiente */ }).then(function () { S.guardando--; });
    return p;
  }
  function clave(a, b) { return a + '|' + b; }
  function sinAcentos(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function redondear(n) { return Math.round(n * 100) / 100; }
  function num(v) { return v === null || v === undefined || !isFinite(Number(v)) ? '—' : P.notas.formato(v); }
  function claseNota(v) {
    if (v === null || v === undefined) { return 'nota-vacia'; }
    v = Number(v);
    return v < 3 ? 'nota-baja' : (v < 4 ? 'nota-media' : 'nota-alta');
  }
  function prom(lista) {
    var v = lista.filter(function (x) { return x !== null && x !== undefined && isFinite(x); });
    return v.length ? redondear(v.reduce(function (a, b) { return a + Number(b); }, 0) / v.length) : null;
  }
  function parseNota(t) {
    var r = P.notas.leer(t);
    return r.ok ? { ok: true, v: r.valor } : { ok: false };
  }
  function nuevoId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') { return window.crypto.randomUUID(); }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function pf(f) { var p = f.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function numDia(f) { return (pf(f).getDay() + 6) % 7 + 1; }
  function sumar(f, n) { var d = pf(f); d.setDate(d.getDate() + n); return iso(d); }
  function fcorta(f) { return f ? f.slice(8, 10) + '/' + f.slice(5, 7) : ''; }
  function ftxt(f) { return DIAS[numDia(f) - 1] + ' ' + fcorta(f); }
  function hoy() { return iso(P.fechaAcademica()); }
  function nombreEst(e) { return ((e.apellidos || '') + ', ' + (e.nombres || '')).replace(/^, |, $/g, ''); }
  function corto(m) { var e = m.estudiante; return (String(e.nombres || '').split(' ')[0] + ' ' + String(e.apellidos || '').split(' ')[0]).trim(); }
  function esActivo(m) { return !m.estado || m.estado === 'activo'; }
  function urlPagina(archivo, extra) {
    return P.raiz + 'pages/' + archivo + '?asignacion=' + encodeURIComponent(S.asig.id) + (extra || '');
  }

  /* ---------- datos derivados ---------- */
  function trimestre() { return S.trims.filter(function (t) { return t.id === S.trimId; })[0] || {}; }
  function filtradas() {
    var q = sinAcentos(S.buscar).trim();
    return S.mats.filter(function (m) { return !q || sinAcentos(nombreEst(m.estudiante)).indexOf(q) !== -1; });
  }
  function evDeFecha(f) {
    return S.evals.filter(function (e) { return e.semana_inicio && e.semana_fin && f >= e.semana_inicio && f <= e.semana_fin; })[0] || null;
  }
  function sesDe(ev) { return S.ses.filter(function (s) { return s.fecha >= ev.semana_inicio && s.fecha <= ev.semana_fin; }); }
  function config() {
    for (var i = 0; i < S.evals.length; i++) {
      var r = S.res[S.evals[i].id];
      if (r && r.config && r.config.existe) { return r.config; }
    }
    return null;
  }
  function filaDe(evId, mId) { return (S.fil[evId] && S.fil[evId][mId]) || { partes: {}, nota: null, manual: false }; }
  function notaMostrada(f) {
    if (f.manual) { return f.nota; }
    return config() ? (f.partes || {}).final : f.nota;
  }
  function notaAsis(m, lista) {
    var n = 0, t = 0;
    lista.forEach(function (s) { var a = S.asis[clave(s.id, m.id)]; if (a && a.estado) { n++; t += VAL_A[a.estado]; } });
    return n ? redondear(t / n) : null;
  }
  function notaComp(m, lista) {
    var n = 0, t = 0;
    lista.forEach(function (s) { var c = S.comp[clave(s.id, m.id)]; if (c && c.estado) { n++; t += c.estado === 'mal' ? 1 : 5; } });
    return n ? redondear(t / n) : null;
  }
  function conteoAsis(m) {
    var c = { presente: 0, tardanza: 0, ausente: 0, justificada: 0 };
    S.ses.forEach(function (s) { var a = S.asis[clave(s.id, m.id)]; if (a && a.estado && c[a.estado] !== undefined) { c[a.estado]++; } });
    return c;
  }
  function conteoComp(m) {
    var c = { bien: 0, mal: 0 };
    S.ses.forEach(function (s) { var x = S.comp[clave(s.id, m.id)]; if (x && x.estado && c[x.estado] !== undefined) { c[x.estado]++; } });
    return c;
  }
  function promedioTrimestre(m) {
    return prom(S.evals.map(function (ev) { return notaMostrada(filaDe(ev.id, m.id)); }));
  }
  function fueraHorario(s) {
    if (!S.horario.length) { return false; }
    var n = numDia(s.fecha);
    return !S.horario.some(function (h) { return Number(h.dia) === n; });
  }
  function columnasExtra() {
    var m = {};
    S.regs.filter(function (r) { return EXTRA_TIPOS.indexOf(r.tipo) !== -1; }).forEach(function (r) {
      var ev = S.evals.filter(function (e) { return e.id === r.evaluacion_id; })[0];
      if (!ev) { return; }
      var k = ev.id + '|' + (r.grupo || r.id);
      var c = m[k] || (m[k] = { clave: r.grupo || r.id, ev: ev, grupo: r.grupo, tipo: r.tipo, descripcion: r.descripcion, porMat: {} });
      c.porMat[r.matricula_id] = r;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) {
      return (a.ev.semana - b.ev.semana) || (a.tipo + a.descripcion).localeCompare(b.tipo + b.descripcion, 'es');
    });
  }
  function promedioExtra(m) {
    return prom(S.regs.filter(function (r) { return r.matricula_id === m.id && EXTRA_TIPOS.indexOf(r.tipo) !== -1; })
      .map(function (r) { return r.valor; }));
  }

  /* ---------- carga ---------- */
  async function cargarSesiones() {
    S.ses = await todas(function () {
      return db.from('portal2027_sesiones_asistencia').select('id,fecha,bloque,bloqueada')
        .eq('asignacion_id', S.asig.id).eq('trimestre_id', S.trimId).is('eliminada_en', null).order('fecha').order('bloque').order('id');
    });
  }
  async function cargarComp() {
    var filas = await todas(function () {
      return db.from('portal2027_comportamiento')
        .select('sesion_id,matricula_id,estado,version,comentario,sesion:portal2027_sesiones_asistencia!inner(asignacion_id,trimestre_id)')
        .eq('sesion.asignacion_id', S.asig.id).eq('sesion.trimestre_id', S.trimId).order('id');
    });
    S.comp = {};
    filas.forEach(function (x) { S.comp[clave(x.sesion_id, x.matricula_id)] = { estado: x.estado, version: x.version, comentario: x.comentario || '' }; });
  }
  async function cargarResumenes(ids) {
    await Promise.all(ids.map(async function (id) {
      try {
        var r = await consultar(db.rpc('portal2027_apreciacion_resumen', { p_evaluacion: id }));
        S.res[id] = r;
        S.fil[id] = {};
        (r && r.filas || []).forEach(function (f) { S.fil[id][f.matricula_id] = f; });
      } catch (e) { S.res[id] = null; S.fil[id] = {}; S.erroresCarga.push('No se pudo leer una apreciación: ' + P.traducirError(e)); }
    }));
  }
  async function cargarRegistros() {
    var ids = S.evals.map(function (e) { return e.id; });
    S.regs = ids.length ? await todas(function () {
      return db.from('portal2027_registros_semana').select('id,evaluacion_id,matricula_id,tipo,descripcion,valor,version,grupo,creado_en').in('evaluacion_id', ids).order('id');
    }) : [];
  }
  async function cargarTrimestre() {
    S.erroresCarga = []; S.res = {}; S.fil = {};
    var a = S.asig.id, t = S.trimId;
    var r = await Promise.all([
      cargarSesiones(),
      todas(function () {
        return db.from('portal2027_asistencia')
          .select('sesion_id,matricula_id,estado,version,sesion:portal2027_sesiones_asistencia!inner(asignacion_id,trimestre_id)')
          .eq('sesion.asignacion_id', a).eq('sesion.trimestre_id', t).order('id');
      }),
      cargarComp(),
      todas(function () {
        return db.from('portal2027_evaluaciones').select('id,tema,semana,semana_inicio,semana_fin,trimestre_id,bloqueada')
          .eq('asignacion_id', a).eq('trimestre_id', t).eq('categoria', 'apreciacion').not('semana', 'is', null).is('eliminada_en', null).order('semana');
      }),
      db.from('portal2027_justificantes_asistencia').select('sesion_id,matricula_id,ruta,nombre').eq('asignacion_id', a)
        .then(function (x) { return x.error ? [] : x.data; }),
      db.from('portal2027_horario').select('dia').eq('anio_id', S.asig.salon.anio_id).eq('asignacion_id', a).eq('tipo', 'clase')
        .then(function (x) { return x.error ? [] : x.data; })
    ]);
    S.asis = {};
    r[1].forEach(function (x) { S.asis[clave(x.sesion_id, x.matricula_id)] = { estado: x.estado, version: x.version }; });
    S.evals = r[3];
    S.evals.forEach(function (e, i) { e.n = i + 1; e.etiqueta = 'Apreciación ' + (i + 1); });
    S.docs = {};
    r[4].forEach(function (x) { S.docs[clave(x.sesion_id, x.matricula_id)] = x; });
    S.horario = r[5];
    await Promise.all([cargarResumenes(S.evals.map(function (e) { return e.id; })), cargarRegistros()]);
  }

  /* ---------- guardado de marcas ---------- */
  function marcar(tipo, s, m, nuevo) {
    var mapa = tipo === 'asis' ? S.asis : S.comp, k = clave(s.id, m.id);
    var reg = mapa[k] || (mapa[k] = { estado: null, version: 0, comentario: '' });
    var previo = reg.estado || null;
    if (previo === (nuevo || null)) { return Promise.resolve(); }
    reg.estado = nuevo || null;
    reg.pend = (reg.pend || 0) + 1;
    refrescarSuave();
    return encolar(async function () {
      try {
        var r = await consultar(db.rpc(tipo === 'asis' ? 'portal2027_guardar_asistencia' : 'portal2027_guardar_comportamiento',
          { p_sesion: s.id, p_matricula: m.id, p_estado: nuevo || null, p_version: reg.version || 0 }));
        reg.version = r.version;
        if (reg.pend <= 1) { reg.estado = r.estado || null; }
        programarSync(s.fecha);
      } catch (e) {
        reg.estado = previo;
        P.aviso('No se guardó ' + (tipo === 'asis' ? 'la asistencia' : 'la conducta') + ' de ' + nombreEst(m.estudiante) + ' (' + fcorta(s.fecha) + '). ' + P.traducirError(e), 'error');
      }
      reg.pend--;
      refrescarSuave();
    });
  }
  async function masivo(tipo, s) {
    var estado = tipo === 'asis' ? 'presente' : 'bien';
    var mapa = tipo === 'asis' ? S.asis : S.comp;
    var pend = S.mats.filter(function (m) { return esActivo(m) && !(mapa[clave(s.id, m.id)] || {}).estado; });
    if (!pend.length) { P.aviso('Todos los estudiantes ya tienen marca el ' + fcorta(s.fecha) + '.', 'info'); return; }
    var ok = await P.confirmar(tipo === 'asis' ? 'Marcar presentes' : 'Marcar conducta «Bien»',
      'Se pondrá ' + (tipo === 'asis' ? '«Presente»' : '«Bien»') + ' a ' + pend.length + (pend.length === 1 ? ' estudiante' : ' estudiantes') +
      ' sin marca el ' + ftxt(s.fecha) + '. Los que ya tienen marca no cambian.', 'Aplicar');
    if (!ok) { return; }
    pend.forEach(function (m) { marcar(tipo, s, m, estado); });
  }
  function programarSync(fecha) {
    syncFechas[fecha] = true;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(ejecutarSync, 1200);
  }
  async function ejecutarSync() {
    syncTimer = null; syncEjec = true; refrescar(true);
    var fechas = Object.keys(syncFechas); syncFechas = {};
    var evs = S.evals.filter(function (e) { return !e.bloqueada && fechas.some(function (f) { return f >= e.semana_inicio && f <= e.semana_fin; }); });
    try {
      for (var i = 0; i < evs.length; i++) { await consultar(db.rpc('portal2027_aplicar_asistencia_comportamiento', { p_evaluacion: evs[i].id })); }
      await cargarResumenes(evs.map(function (e) { return e.id; }));
    } catch (e) {
      P.aviso('Se guardó la marca, pero la apreciación no se actualizó sola. ' + P.traducirError(e) + ' Use «Actualizar apreciación» en la pestaña Apreciación.', 'error');
    }
    syncEjec = false;
    refrescar();
  }
  var tmrRef = null;
  function refrescarSuave() { clearTimeout(tmrRef); tmrRef = setTimeout(function () { refrescar(); }, 60); }
  function ocupado() { return !!syncTimer || syncEjec || S.guardando > 0; }

  async function actualizarApreciacion(ev) {
    try {
      await consultar(db.rpc('portal2027_aplicar_asistencia_comportamiento', { p_evaluacion: ev.id }));
      await cargarResumenes([ev.id]);
      P.aviso(ev.etiqueta + ' actualizada con la asistencia y la conducta registradas.', 'ok');
    } catch (e) {
      var pend = sinMarcasDe(ev);
      if (pend.length) {
        var p0 = pend[0];
        P.aviso('No se pudo actualizar ' + ev.etiqueta + ': ' + nombresDe(pend.map(function (x) { return x.m; })) + ' tiene nota guardada pero ninguna marca diaria en esas fechas. Marque la ' + (p0.tab === 'asistencia' ? 'asistencia' : 'conducta') + ' de ese estudiante.', 'error');
        refrescar();
        irA({ tab: p0.tab, ev: ev.id, mat: p0.m.id });
        return;
      }
      P.aviso('No se pudo actualizar ' + ev.etiqueta + '. ' + P.traducirError(e), 'error');
    }
    refrescar();
  }
  /* Estudiantes con nota guardada de asistencia/conducta pero sin marcas diarias en las fechas de la apreciación. */
  function sinMarcasDe(ev) {
    var ss = sesDe(ev), out = [];
    S.mats.filter(esActivo).forEach(function (m) {
      var pt = filaDe(ev.id, m.id).partes || {};
      var tieneA = pt.asistencia !== null && pt.asistencia !== undefined, tieneC = pt.comportamiento !== null && pt.comportamiento !== undefined;
      if (tieneA && notaAsis(m, ss) === null) { out.push({ m: m, tab: 'asistencia' }); }
      else if (tieneC && notaComp(m, ss) === null) { out.push({ m: m, tab: 'conducta' }); }
    });
    return out;
  }
  function nombresDe(l) { return l.slice(0, 3).map(corto).join(', ') + (l.length > 3 ? '…' : ''); }

  /* ---------- avisos: lo que está mal o no cuadra ---------- */
  function calcularAlertas() {
    var A = [], h = hoy(), act = S.mats.filter(esActivo), cfg = config(), tri = trimestre();
    function lista(max, items, resto) {
      items.slice(0, max).forEach(function (x) { A.push(x); });
      if (items.length > max) { var f = items[max]; A.push({ n: f.n, tab: f.tab, ir: f.ir, texto: '… y ' + (items.length - max) + ' más: ' + resto }); }
    }
    S.erroresCarga.forEach(function (t) { A.push({ n: 'error', tab: 'apreciacion', texto: t }); });

    // Apreciaciones y porcentajes
    if (!S.evals.length) {
      A.push({ n: 'aviso', tab: 'apreciacion', texto: 'Este trimestre no tiene apreciaciones. Se crean desde la Planificación; sin ellas no se calculan las notas.',
        enlace: { t: 'Abrir Planificación', href: urlPagina('portal2027-planificacion.html', '&trimestre=' + encodeURIComponent(S.trimId)) } });
    } else if (!cfg) {
      A.push({ n: 'aviso', tab: 'apreciacion', texto: 'Faltan los porcentajes de la apreciación (deben sumar 100 %). Mientras tanto se usa el promedio simple.', ir: { tab: 'apreciacion', foco: 'pct' } });
    } else {
      var suma = redondear(PARTES.reduce(function (t, p) { return t + Number(cfg[p[0]] || 0); }, 0));
      if (Math.abs(suma - 100) > 0.005) { A.push({ n: 'error', tab: 'apreciacion', texto: 'Los porcentajes guardados suman ' + suma + ' %. Deben sumar 100 %.', ir: { tab: 'apreciacion', foco: 'pct' } }); }
    }

    // Días de clase sin sesión (según el horario)
    if (S.horario.length && tri.fecha_inicio) {
      var dias = {}; S.horario.forEach(function (x) { dias[Number(x.dia)] = true; });
      var fin = tri.fecha_fin && tri.fecha_fin < h ? tri.fecha_fin : h, faltan = [];
      for (var d = tri.fecha_inicio, tope = 0; d <= fin && tope < 200; d = sumar(d, 1), tope++) {
        if (dias[numDia(d)] && !S.ses.some(function (s) { return s.fecha === d; })) {
          faltan.push({ n: 'aviso', tab: 'asistencia', texto: 'No hay sesión el ' + ftxt(d) + ' y el horario dice que hubo clase.', ir: { tab: 'asistencia', nuevaFecha: d }, boton: 'Registrar este día' });
        }
      }
      lista(4, faltan, 'días de clase sin registrar.');
    }

    // Marcas pendientes y sesiones raras
    var pa = [], pc = [], fuera = [], sinEv = [];
    S.ses.forEach(function (s) {
      if (s.fecha <= h) {
        var na = act.filter(function (m) { return !(S.asis[clave(s.id, m.id)] || {}).estado; }).length;
        var nc = act.filter(function (m) { return !(S.comp[clave(s.id, m.id)] || {}).estado; }).length;
        if (na) { pa.push({ n: 'aviso', tab: 'asistencia', texto: 'Asistencia sin marcar el ' + ftxt(s.fecha) + ': faltan ' + na + (na === 1 ? ' estudiante.' : ' estudiantes.'), ir: { tab: 'asistencia', ses: s.id } }); }
        if (nc) { pc.push({ n: 'aviso', tab: 'conducta', texto: 'Conducta sin marcar el ' + ftxt(s.fecha) + ': faltan ' + nc + (nc === 1 ? ' estudiante.' : ' estudiantes.'), ir: { tab: 'conducta', ses: s.id } }); }
      }
      if (fueraHorario(s)) { fuera.push({ n: 'aviso', tab: 'asistencia', texto: 'La sesión del ' + ftxt(s.fecha) + ' cae en un día sin clase en el horario.', ir: { tab: 'asistencia', ses: s.id } }); }
      if (S.evals.length && !evDeFecha(s.fecha)) { sinEv.push({ n: 'aviso', tab: 'asistencia', texto: 'La sesión del ' + ftxt(s.fecha) + ' no pertenece a ninguna apreciación: sus marcas no cuentan en las notas.', ir: { tab: 'asistencia', ses: s.id } }); }
    });
    lista(4, pa, 'fechas con asistencia pendiente.');
    lista(4, pc, 'fechas con conducta pendiente.');
    lista(3, fuera, 'sesiones fuera del horario.');
    lista(3, sinEv, 'sesiones sin apreciación.');

    // ¿Las notas de la apreciación cuadran con los registros?
    if (!ocupado()) {
      S.evals.forEach(function (ev) {
        if (!S.res[ev.id]) { return; }
        var ss = sesDe(ev), malA = [], malC = [], desf = [], sinNota = [];
        act.forEach(function (m) {
          var f = filaDe(ev.id, m.id), pt = f.partes || {};
          var a = notaAsis(m, ss), c = notaComp(m, ss);
          function distinto(x, y) { return x !== null && (y === null || y === undefined || Math.abs(x - Number(y)) > 0.015); } /* sin marcas diarias (x nulo) la nota guardada se respeta: no es error */
          if (distinto(a, pt.asistencia)) { malA.push(m); }
          if (distinto(c, pt.comportamiento)) { malC.push(m); }
          if (cfg && !f.manual && f.nota !== null && f.nota !== undefined && pt.final !== null && pt.final !== undefined && Math.abs(Number(f.nota) - Number(pt.final)) > 0.005) { desf.push(m); }
          if (ev.semana_fin < h && notaMostrada(f) === null && ss.length) { sinNota.push(m); }
        });
        function nombres(l) { return l.slice(0, 3).map(corto).join(', ') + (l.length > 3 ? '…' : ''); }
        if (malA.length || malC.length) {
          var q = []; if (malA.length) { q.push('asistencia (' + malA.length + ')'); } if (malC.length) { q.push('conducta (' + malC.length + ')'); }
          A.push({ n: ev.bloqueada ? 'info' : 'error', tab: 'apreciacion', texto: ev.etiqueta + (ev.bloqueada ? ' (bloqueada)' : '') + ': la nota de ' + q.join(' y ') + ' no coincide con los registros diarios · ' + nombres(malA.concat(malC)) + '.',
            ir: { tab: 'apreciacion', ev: ev.id }, boton: 'Ver cuál', accion: ev.bloqueada ? null : { t: 'Actualizar', fn: function () { return actualizarApreciacion(ev); } } });
        }
        var sm = sinMarcasDe(ev);
        if (sm.length) {
          A.push({ n: 'aviso', tab: sm[0].tab, texto: ev.etiqueta + ': ' + nombresDe(sm.map(function (x) { return x.m; })) + ' tiene nota de ' + (sm[0].tab === 'asistencia' ? 'asistencia' : 'conducta') + ' guardada sin marcas diarias en esas fechas (la nota se conserva).',
            ir: { tab: sm[0].tab, ev: ev.id, mat: sm[0].m.id }, boton: 'Ir a marcar' });
        }
        if (desf.length) { A.push({ n: 'error', tab: 'apreciacion', texto: ev.etiqueta + ': la libreta guarda una nota distinta de la calculada (' + desf.length + ') · ' + nombres(desf) + '.', ir: { tab: 'apreciacion', ev: ev.id } }); }
        if (sinNota.length) { A.push({ n: 'aviso', tab: 'apreciacion', texto: ev.etiqueta + ' ya terminó y ' + sinNota.length + (sinNota.length === 1 ? ' estudiante no tiene nota' : ' estudiantes no tienen nota') + ' · ' + nombres(sinNota) + '.', ir: { tab: 'apreciacion', ev: ev.id } }); }
      });
    }

    // Preguntas y notas
    S.regs.forEach(function (r) {
      if (r.valor !== null && r.valor !== undefined && (Number(r.valor) < 0 || Number(r.valor) > 5)) {
        A.push({ n: 'error', tab: 'preguntas', texto: 'Hay una nota fuera de 0 a 5 (' + Number(r.valor) + ') en «' + (r.descripcion || r.tipo) + '».', ir: { tab: 'preguntas', grupoClave: r.grupo || r.id, evId: r.evaluacion_id, mat: r.matricula_id } });
      }
    });
    columnasExtra().forEach(function (c) {
      if (!Object.keys(c.porMat).some(function (id) { var v = c.porMat[id].valor; return v !== null && v !== undefined; })) {
        A.push({ n: 'aviso', tab: 'preguntas', texto: 'La columna «' + (c.descripcion || c.tipo) + '» (' + c.ev.etiqueta + ') no tiene ninguna nota.', ir: { tab: 'preguntas', foco: 'col:' + c.ev.id + ':' + c.clave } });
      }
    });

    // Para vigilar (informativo)
    act.forEach(function (m) {
      var cA = conteoAsis(m), nC = notaComp(m, S.ses), nom = corto(m);
      if (cA.ausente >= 3) { A.push({ n: 'info', tab: 'asistencia', texto: nom + ' tiene ' + cA.ausente + ' ausencias sin justificar.', ir: { tab: 'asistencia', foco: 'fila:' + m.id } }); }
      if (nC !== null && nC < 3) { A.push({ n: 'info', tab: 'conducta', texto: nom + ' lleva un promedio de conducta de ' + nC + '.', ir: { tab: 'conducta', foco: 'fila:' + m.id } }); }
    });

    var orden = { error: 0, aviso: 1, info: 2 };
    return A.map(function (x, i) { x.i = i; return x; }).sort(function (a, b) { return (orden[a.n] - orden[b.n]) || (a.i - b.i); });
  }

  /* ---------- ir al lugar exacto donde se corrige ---------- */
  function buscarFoco(clave2) { return zonas.panel.querySelector('[data-foco="' + clave2 + '"]'); }
  function irA(d) {
    if (d.nuevaFecha) { S.fechaNueva = d.nuevaFecha; }
    var cambio = d.tab && d.tab !== S.tab;
    if (d.tab) { S.tab = d.tab; actualizarUrl(); }
    if (cambio || d.nuevaFecha) { pintarTabs(); pintarPanel(); }
    var nodos = [], ancla = null;
    var ev = d.ev ? S.evals.filter(function (e) { return e.id === d.ev; })[0] : null;
    if (d.foco === 'pct') { ancla = zonas.panel.querySelector('.tc-config'); if (ancla && ancla.tagName === 'DETAILS') { ancla.open = true; } nodos = [ancla]; }
    else if (d.ses && d.mat) { nodos = [buscarFoco('cel:' + d.ses + ':' + d.mat)]; }
    else if (d.ses) { nodos = [buscarFoco('ses:' + d.ses)];       zonas.panel.querySelectorAll('[data-ses="' + d.ses + '"]').forEach(function (n) { nodos.push(n); }); }
    else if (ev && d.mat && (S.tab === 'asistencia' || S.tab === 'conducta')) {
      sesDe(ev).forEach(function (s) { nodos.push(buscarFoco('cel:' + s.id + ':' + d.mat)); });
      nodos.push(buscarFoco('fila:' + d.mat));
    } else if (ev && d.mat && S.tab === 'preguntas') {
      columnasExtra().filter(function (c) { return c.ev.id === ev.id; }).forEach(function (c) { nodos.push(buscarFoco('pre:' + c.ev.id + ':' + c.clave + ':' + d.mat)); });
      nodos.push(buscarFoco('fila:' + d.mat));
    } else if (d.evId && d.grupoClave) { nodos = [buscarFoco('pre:' + d.evId + ':' + d.grupoClave + ':' + d.mat)]; }
    else if (ev) { nodos = [buscarFoco('ev:' + ev.id)]; zonas.panel.querySelectorAll('[data-ev="' + ev.id + '"]').forEach(function (n) { nodos.push(n); }); }
    else if (d.foco) { nodos = [buscarFoco(d.foco)]; }
    else if (d.nuevaFecha) { nodos = [zonas.panel.querySelector('.tc-nueva')]; }
    nodos = nodos.filter(Boolean);
    if (!nodos.length) { zonas.tabs.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    setTimeout(function () {
      var primero = nodos[0];
      if (primero.scrollIntoView) { primero.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }); }
      nodos.forEach(function (n) { n.classList.add('tc-resaltar'); setTimeout(function () { n.classList.remove('tc-resaltar'); }, 4200); });
      var foc = primero.matches && primero.matches('button,input') ? primero : primero.querySelector && primero.querySelector('button,input');
      if (foc && !foc.disabled) { foc.focus({ preventScroll: true }); }
    }, 120);
  }
  function actualizarUrl() {
    try {
      var u = new URL(window.location.href);
      ['evaluacion', 'parte', 'clase', 'inicio'].forEach(function (k) { u.searchParams.delete(k); });
      u.searchParams.set('vista', S.tab); u.searchParams.set('trimestre', S.trimId);
      window.history.replaceState(null, '', u.toString());
    } catch (e) { /* sin historial: no importa */ }
  }

  /* ---------- diálogos ---------- */
  function dialogo(titulo, hijos, acciones) {
    var d = el('dialog', { clase: 'tc-dialogo', 'aria-label': titulo });
    d.appendChild(el('h3', { texto: titulo }));
    hijos.forEach(function (h) { if (h) { d.appendChild(h); } });
    var pie = el('div', { clase: 'tc-dialogo-acciones' }, acciones);
    d.appendChild(pie);
    d.addEventListener('close', function () { d.remove(); });
    document.body.appendChild(d); d.showModal();
    return d;
  }
  function botonCerrar(d) { return el('button', { type: 'button', clase: 'boton boton-secundario', texto: 'Cerrar', onclick: function () { d.close(); } }); }

  /* Qué notas de «Preguntas y notas» tiene el estudiante en esta apreciación y en las demás. */
  function notasExtraDe(m, ev) {
    return columnasExtra().filter(function (c) { return c.ev.id === ev.id; }).map(function (c) {
      var r = c.porMat[m.id];
      return { c: c, v: r && r.valor !== null && r.valor !== undefined ? Number(r.valor) : null };
    });
  }
  function detalleExtra(m, ev) {
    var aqui = notasExtraDe(m, ev), conNota = aqui.filter(function (x) { return x.v !== null; });
    var otras = columnasExtra().filter(function (c) {
      if (c.ev.id === ev.id) { return false; }
      var r = c.porMat[m.id];
      return r && r.valor !== null && r.valor !== undefined;
    });
    var hijos = [];
    if (conNota.length) {
      hijos.push(el('strong', { texto: 'Preguntas y notas de esta apreciación' }));
      hijos.push(el('ul', { clase: 'tc-detalle-extra' }, conNota.map(function (x) {
        return el('li', { texto: x.c.tipo + (x.c.descripcion ? ' · ' + x.c.descripcion : '') + ': ' + num(x.v) });
      })));
    } else if (otras.length) {
      hijos.push(el('p', { clase: 'tc-detalle-alerta', texto: 'Sin notas de preguntas en ' + ev.etiqueta + '. Este estudiante sí tiene notas en otra apreciación (cada columna cuenta solo en la apreciación a la que pertenece):' }));
      hijos.push(el('ul', { clase: 'tc-detalle-extra' }, otras.map(function (c) {
        return el('li', null, [c.ev.etiqueta + ' · ' + c.tipo + (c.descripcion ? ' · ' + c.descripcion : '') + ': ' + num(c.porMat[m.id].valor) + ' ',
          el('button', { type: 'button', clase: 'boton boton-chico boton-secundario', texto: 'Ver / mover', onclick: function () { irA({ tab: 'preguntas', ev: c.ev.id, mat: m.id }); document.querySelectorAll('dialog.tc-dialogo').forEach(function (d) { d.close(); }); } })]);
      })));
    } else {
      hijos.push(el('p', { clase: 'tc-ayuda', texto: 'Sin notas de preguntas en esta apreciación. Su peso se reparte entre las otras partes.' }));
    }
    return el('div', { clase: 'tc-detalle-extra-caja' }, hijos);
  }
  function dialogoDetalle(m, ev) {
    var f = filaDe(ev.id, m.id), pt = f.partes || {}, cfg = config(), mostrada = notaMostrada(f);
    var filas = PARTES.map(function (p) {
      var acciones = [];
      var editar = function () { d.close(); irEditar(p[0], m, ev); };
      acciones.push(el('button', { type: 'button', clase: 'boton boton-chico', texto: p[0] === 'diarias' ? 'Abrir libreta →' : 'Editar aquí →', onclick: editar }));
      return el('tr', null, [el('th', { scope: 'row', texto: p[1] }), el('td', { texto: cfg ? Number(cfg[p[0]]) + ' %' : '—' }),
        el('td', null, [el('span', { clase: 'tc-nota ' + claseNota(pt[p[0]]), texto: num(pt[p[0]]) })]), el('td', null, acciones)]);
    });
    var desf = cfg && !f.manual && f.nota !== null && f.nota !== undefined && pt.final !== null && pt.final !== undefined && Math.abs(Number(f.nota) - Number(pt.final)) > 0.005;
    var cuerpo = [
      el('p', { clase: 'tc-detalle-sub', texto: ev.etiqueta + ' · ' + fcorta(ev.semana_inicio) + ' al ' + fcorta(ev.semana_fin) + (ev.bloqueada ? ' · 🔒 bloqueada' : '') }),
      el('p', { clase: 'tc-detalle-nota' }, ['Nota de la apreciación ', el('span', { clase: 'tc-nota tc-nota-grande ' + claseNota(mostrada), texto: num(mostrada) }),
        f.manual ? el('span', { clase: 'tc-chip tc-chip-manual', texto: 'corregida a mano' }) : null]),
      desf ? el('p', { clase: 'tc-detalle-alerta', texto: '⚠ La libreta guarda ' + num(f.nota) + ' pero el cálculo da ' + num(pt.final) + '. Pulse «Actualizar apreciación».' }) : null,
      el('div', { clase: 'tc-scroll tc-scroll-chico' }, [el('table', { clase: 'tc-tabla tc-tabla-detalle' }, [
        el('thead', null, [el('tr', null, [el('th', { texto: 'Parte' }), el('th', { texto: 'Peso' }), el('th', { texto: 'Nota' }), el('th', { texto: 'Corregir' })])]),
        el('tbody', null, filas)])]),
      detalleExtra(m, ev)
    ];
    var d = dialogo(nombreEst(m.estudiante), cuerpo, [
      el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Actualizar apreciación', disabled: !!ev.bloqueada, onclick: function () { d.close(); actualizarApreciacion(ev); } }),
      el('a', { clase: 'boton boton-secundario boton-chico', href: urlPagina('portal2027-libreta.html', '&trimestre=' + encodeURIComponent(S.trimId) + '&semana=' + ev.semana), texto: 'Corregir nota final en la libreta' }),
      botonCerrar({ close: function () { d.close(); } })
    ]);
    return d;
  }
  function dialogoParte(m, k, titulo) {
    var filas = S.evals.map(function (ev) {
      var v = (filaDe(ev.id, m.id).partes || {})[k];
      return el('tr', null, [el('th', { scope: 'row', texto: ev.etiqueta + ' (' + fcorta(ev.semana_inicio) + '–' + fcorta(ev.semana_fin) + ')' }),
        el('td', null, [el('span', { clase: 'tc-nota ' + claseNota(v), texto: num(v) })]),
        el('td', null, [el('button', { type: 'button', clase: 'boton boton-chico', texto: k === 'diarias' ? 'Abrir libreta →' : 'Editar aquí →', onclick: function () { d.close(); irEditar(k, m, ev); } })])]);
    });
    var d = dialogo(nombreEst(m.estudiante) + ' · ' + titulo, [el('div', { clase: 'tc-scroll tc-scroll-chico' }, [el('table', { clase: 'tc-tabla tc-tabla-detalle' }, [
      el('thead', null, [el('tr', null, [el('th', { texto: 'Apreciación' }), el('th', { texto: 'Nota' }), el('th', { texto: 'Corregir' })])]), el('tbody', null, filas)])])], []);
    d.querySelector('.tc-dialogo-acciones').appendChild(botonCerrar(d));
  }
  function irEditar(parte, m, ev) {
    if (parte === 'diarias') { window.location.href = urlPagina('portal2027-libreta.html', '&trimestre=' + encodeURIComponent(S.trimId) + '&semana=' + ev.semana); return; }
    irA({ tab: parte === 'comportamiento' ? 'conducta' : parte === 'asistencia' ? 'asistencia' : 'preguntas', ev: ev.id, mat: m.id });
  }
  function dialogoComentario(s, m) {
    var k = clave(s.id, m.id), c = S.comp[k] || { estado: null, comentario: '' };
    var ta = el('textarea', { maxlength: '500', 'aria-label': 'Comentario', placeholder: 'Qué hizo', value: c.comentario || '', disabled: !!s.bloqueada });
    var d = dialogo('Comentario · ' + nombreEst(m.estudiante), [el('p', { clase: 'tc-detalle-sub', texto: ftxt(s.fecha) + ' · ' + (c.estado === 'mal' ? 'Mal' : c.estado === 'bien' ? 'Bien' : 'Sin marca') }), ta], []);
    var guardar = el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Guardar y cerrar', disabled: !!s.bloqueada, onclick: function () {
      guardar.disabled = true;
      encolar(async function () {
        try {
          await consultar(db.rpc('portal2027_guardar_comentario_conducta', { p_sesion: s.id, p_matricula: m.id, p_comentario: ta.value.trim() }));
          await cargarComp(); d.close();
        } catch (e) { guardar.disabled = false; P.aviso('No se guardó el comentario. ' + P.traducirError(e), 'error'); }
        refrescar();
      });
    } });
    d.querySelector('.tc-dialogo-acciones').append(botonCerrar(d), guardar);
    ta.focus();
  }
  function dialogoJustificante(s, m) {
    var k = clave(s.id, m.id), doc = S.docs[k];
    var archivo = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,application/pdf', capture: 'environment', 'aria-label': 'Adjuntar justificante' });
    archivo.hidden = true;
    var d = dialogo('Justificante · ' + nombreEst(m.estudiante), [el('p', { clase: 'tc-detalle-sub', texto: ftxt(s.fecha) + (doc ? ' · ' + doc.nombre : ' · sin justificante') }), archivo], []);
    var ver = doc ? el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Ver', onclick: async function () {
      var r = await db.storage.from('portal2027-justificantes').createSignedUrl(doc.ruta, 60);
      if (r.error) { P.aviso('No se pudo abrir el justificante.', 'error'); return; }
      window.open(r.data.signedUrl, '_blank', 'noopener');
    } }) : null;
    var adj = el('button', { type: 'button', clase: 'boton boton-chico', texto: doc ? 'Cambiar' : 'Tomar foto o adjuntar', disabled: !!s.bloqueada, onclick: function () { archivo.click(); } });
    archivo.addEventListener('change', async function () {
      var f = archivo.files[0]; if (!f) { return; }
      if (f.size > 10485760 || !/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) { P.aviso('Use una foto JPG, PNG, WebP o PDF de máximo 10 MB.', 'error'); return; }
      var ruta = s.id + '/' + m.id + '/' + nuevoId() + '/' + f.name;
      try {
        var sub = await db.storage.from('portal2027-justificantes').upload(ruta, f, { contentType: f.type });
        if (sub.error) { throw sub.error; }
        try { await consultar(db.from('portal2027_justificantes_asistencia').upsert({ sesion_id: s.id, matricula_id: m.id, asignacion_id: S.asig.id, ruta: ruta, nombre: f.name }, { onConflict: 'sesion_id,matricula_id' })); }
        catch (e2) { await db.storage.from('portal2027-justificantes').remove([ruta]); throw e2; }
        S.docs[k] = { ruta: ruta, nombre: f.name }; d.close(); P.aviso('Justificante guardado.', 'ok'); refrescar();
      } catch (e) { P.aviso('No se guardó el justificante. ' + P.traducirError(e), 'error'); }
    });
    [botonCerrar(d), ver, adj].forEach(function (b) { if (b) { d.querySelector('.tc-dialogo-acciones').appendChild(b); } });
  }

  /* ---------- tablas de sesiones (Asistencia y Conducta) ---------- */
  function moverFoco(e, btn) {
    var td = btn.closest('td'), tr = td.parentNode, f = 0, c = 0, k = e.key;
    if (k === 'ArrowRight') { c = 1; } else if (k === 'ArrowLeft') { c = -1; } else if (k === 'ArrowDown') { f = 1; } else if (k === 'ArrowUp') { f = -1; } else { return false; }
    e.preventDefault();
    var fila = tr.parentNode.rows[tr.sectionRowIndex + f];
    var celda = fila && fila.cells[td.cellIndex + c];
    var b = celda && celda.querySelector('button.tc-cel');
    if (b) { b.focus(); }
    return true;
  }
  function celdaAsis(s, m) {
    var a = S.asis[clave(s.id, m.id)] || {}, est = a.estado || null, futuro = s.fecha > hoy();
    var pend = !est && !futuro && esActivo(m);
    var b = el('button', { type: 'button', clase: 'tc-cel tc-a-' + (est || 'vacio') + (pend ? ' tc-pend' : '') + (a.pend ? ' tc-guardando' : ''),
      texto: est ? AB[est] : '·', 'data-foco': 'cel:' + s.id + ':' + m.id, 'data-ses': s.id, 'data-mat': m.id,
      disabled: !!s.bloqueada || futuro,
      title: s.bloqueada ? 'Sesión bloqueada' : futuro ? 'Fecha futura: todavía no se puede marcar' : (est ? NOM[est] : 'Sin marcar') + ' · clic para cambiar · teclas P T A J',
      'aria-label': nombreEst(m.estudiante) + ' · ' + ftxt(s.fecha) + ': ' + (est ? NOM[est] : 'sin marcar') });
    b.addEventListener('click', function () { var i = est ? ESTADOS.indexOf(est) : -1; marcar('asis', s, m, i === ESTADOS.length - 1 ? null : ESTADOS[i + 1]); });
    b.addEventListener('keydown', function (e) {
      if (moverFoco(e, b)) { return; }
      var tecla = e.key.toLowerCase(), mapa = { p: 'presente', t: 'tardanza', a: 'ausente', j: 'justificada' };
      if (mapa[tecla]) { e.preventDefault(); marcar('asis', s, m, mapa[tecla]); } else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); marcar('asis', s, m, null); }
    });
    var extra = null;
    if (est === 'ausente' || est === 'justificada') {
      extra = el('button', { type: 'button', clase: 'tc-clip' + (S.docs[clave(s.id, m.id)] ? ' tiene' : ''), texto: '📎', title: S.docs[clave(s.id, m.id)] ? 'Ver o cambiar justificante' : 'Adjuntar justificante',
        'aria-label': 'Justificante de ' + nombreEst(m.estudiante), onclick: function () { dialogoJustificante(s, m); } });
    }
    return el('div', { clase: 'tc-cel-wrap' }, [b, extra]);
  }
  function celdaComp(s, m) {
    var c = S.comp[clave(s.id, m.id)] || {}, est = c.estado || null, futuro = s.fecha > hoy();
    var pend = !est && !futuro && esActivo(m);
    var b = el('button', { type: 'button', clase: 'tc-cel tc-c-' + (est || 'vacio') + (pend ? ' tc-pend' : '') + (c.pend ? ' tc-guardando' : ''),
      texto: est === 'bien' ? '✓' : est === 'mal' ? '✗' : '·', 'data-foco': 'cel:' + s.id + ':' + m.id, 'data-ses': s.id, 'data-mat': m.id,
      disabled: !!s.bloqueada || futuro,
      title: s.bloqueada ? 'Sesión bloqueada' : futuro ? 'Fecha futura' : (est === 'bien' ? 'Bien (5)' : est === 'mal' ? 'Mal (1)' : 'Sin marcar') + ' · clic para cambiar · teclas B M',
      'aria-label': nombreEst(m.estudiante) + ' · ' + ftxt(s.fecha) + ': ' + (est === 'bien' ? 'bien' : est === 'mal' ? 'mal' : 'sin marcar') });
    b.addEventListener('click', function () { marcar('comp', s, m, est === 'bien' ? 'mal' : est === 'mal' ? null : 'bien'); });
    b.addEventListener('keydown', function (e) {
      if (moverFoco(e, b)) { return; }
      var t = e.key.toLowerCase();
      if (t === 'b') { e.preventDefault(); marcar('comp', s, m, 'bien'); } else if (t === 'm') { e.preventDefault(); marcar('comp', s, m, 'mal'); } else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); marcar('comp', s, m, null); }
    });
    var nota = el('button', { type: 'button', clase: 'tc-clip' + (c.comentario ? ' tiene' : ''), texto: c.comentario ? '💬' : '＋', title: c.comentario ? 'Ver o editar comentario' : 'Escribir comentario',
      'aria-label': 'Comentario de ' + nombreEst(m.estudiante), onclick: function () { dialogoComentario(s, m); } });
    return el('div', { clase: 'tc-cel-wrap' }, [b, nota]);
  }
  function tablaSesiones(modo) {
    var mats = filtradas(), ses = S.ses, h = hoy(), act = S.mats.filter(esActivo), mapa = modo === 'asis' ? S.asis : S.comp;
    if (!ses.length) { return el('p', { clase: 'tc-vacio', texto: 'Todavía no hay sesiones en este trimestre. Agregue el primer día con el formulario de arriba.' }); }
    var bandas = [], ult = null;
    ses.forEach(function (s) {
      var ev = evDeFecha(s.fecha), id = ev ? ev.id : 'ninguna';
      if (!ult || ult.id !== id) { ult = { id: id, ev: ev, n: 0 }; bandas.push(ult); }
      ult.n++;
    });
    var totales = modo === 'asis' ? ['P', 'T', 'A', 'AJ', 'Nota'] : ['Bien', 'Mal', 'Nota'];
    var h1 = [el('th', { rowspan: '2', scope: 'col', clase: 'tc-nombre', texto: 'Estudiante' })];
    bandas.forEach(function (b) {
      h1.push(el('th', { colspan: String(b.n), clase: 'tc-banda' + (b.ev ? '' : ' tc-banda-sin'), 'data-foco': b.ev ? 'ev:' + b.ev.id : null, 'data-ev': b.ev ? b.ev.id : null,
        texto: b.ev ? b.ev.etiqueta + (b.ev.bloqueada ? ' 🔒' : '') : 'Sin apreciación' }));
    });
    h1.push(el('th', { colspan: String(totales.length), clase: 'tc-banda tc-banda-total', texto: 'Trimestre completo' }));
    var h2 = ses.map(function (s) {
      var futuro = s.fecha > h, pend = !futuro && act.some(function (m) { return !(mapa[clave(s.id, m.id)] || {}).estado; });
      return el('th', { scope: 'col', 'data-foco': 'ses:' + s.id, 'data-ses': s.id,
        clase: 'tc-ses' + (s.fecha === h ? ' tc-hoy' : '') + (futuro ? ' tc-futuro' : '') + (fueraHorario(s) ? ' tc-fuera' : '') + (pend ? ' tc-pend-col' : ''),
        title: ftxt(s.fecha) + (s.bloque > 1 ? ' · bloque ' + s.bloque : '') + (pend ? ' · faltan marcas' : '') + (fueraHorario(s) ? ' · sin clase en el horario' : '') },
      [el('span', { clase: 'tc-ses-dia', texto: DIAS[numDia(s.fecha) - 1] }), el('span', { clase: 'tc-ses-fecha', texto: fcorta(s.fecha) }),
        s.bloque > 1 ? el('small', { texto: 'B' + s.bloque }) : null, s.bloqueada ? el('small', { texto: '🔒' }) : null,
        !s.bloqueada && !futuro ? el('button', { type: 'button', clase: 'tc-masivo', texto: modo === 'asis' ? 'Todos P' : 'Todos ✓',
          title: modo === 'asis' ? 'Marcar «Presente» a quienes no tienen marca' : 'Marcar «Bien» a quienes no tienen marca', onclick: function () { masivo(modo, s); } }) : null]);
    });
    totales.forEach(function (t) { h2.push(el('th', { scope: 'col', clase: 'tc-th-total', texto: t })); });
    var filas = mats.map(function (m) {
      var tr = el('tr', { clase: esActivo(m) ? '' : 'tc-retirado' });
      tr.appendChild(el('th', { scope: 'row', clase: 'tc-nombre', 'data-foco': 'fila:' + m.id }, [nombreEst(m.estudiante), esActivo(m) ? null : el('small', { texto: ' (' + m.estado + ')' })]));
      ses.forEach(function (s) { tr.appendChild(el('td', { clase: 'tc-td' }, [modo === 'asis' ? celdaAsis(s, m) : celdaComp(s, m)])); });
      if (modo === 'asis') {
        var c = conteoAsis(m), n = notaAsis(m, ses);
        [c.presente, c.tardanza, c.ausente, c.justificada].forEach(function (v, i) { tr.appendChild(el('td', { clase: 'tc-tot' + (i === 2 && v >= 3 ? ' tc-tot-alerta' : ''), texto: String(v) })); });
        tr.appendChild(el('td', { clase: 'tc-tot' }, [el('span', { clase: 'tc-nota ' + claseNota(n), texto: num(n) })]));
      } else {
        var cc = conteoComp(m), nn = notaComp(m, ses);
        tr.appendChild(el('td', { clase: 'tc-tot', texto: String(cc.bien) })); tr.appendChild(el('td', { clase: 'tc-tot' + (cc.mal >= 3 ? ' tc-tot-alerta' : ''), texto: String(cc.mal) }));
        tr.appendChild(el('td', { clase: 'tc-tot' }, [el('span', { clase: 'tc-nota ' + claseNota(nn), texto: num(nn) })]));
      }
      return tr;
    });
    var pie = [el('th', { scope: 'row', clase: 'tc-nombre', texto: modo === 'asis' ? 'Presentes / con marca' : 'Bien / con marca' })];
    ses.forEach(function (s) {
      var con = act.filter(function (m) { return (mapa[clave(s.id, m.id)] || {}).estado; }), bien = con.filter(function (m) {
        var e = mapa[clave(s.id, m.id)].estado; return modo === 'asis' ? (e === 'presente' || e === 'tardanza' || e === 'justificada') : e === 'bien'; }).length;
      pie.push(el('td', { clase: 'tc-pie' + (con.length < act.length && s.fecha <= h ? ' tc-pie-pend' : ''), texto: con.length ? bien + '/' + con.length : '—' }));
    });
    pie.push(el('td', { colspan: String(totales.length), clase: 'tc-pie' }));
    return el('div', { clase: 'tc-scroll', tabindex: '0', role: 'region', 'aria-label': 'Tabla del trimestre completo' }, [el('table', { clase: 'tc-tabla tc-grid tc-grid-doble' }, [
      el('thead', null, [el('tr', null, h1), el('tr', null, h2)]), el('tbody', null, filas), el('tfoot', null, [el('tr', null, pie)])])]);
  }
  function formNueva() {
    var tri = trimestre(), h = hoy();
    var inFecha = el('input', { type: 'date', value: S.fechaNueva || (h >= (tri.fecha_inicio || '') && h <= (tri.fecha_fin || '9999') ? h : tri.fecha_inicio || ''), min: tri.fecha_inicio || null, max: tri.fecha_fin || null, 'aria-label': 'Fecha de la sesión' });
    var inBloque = el('input', { type: 'number', min: '1', max: '12', value: '1', 'aria-label': 'Bloque' });
    var form = el('form', { clase: 'tc-nueva', novalidate: true }, [
      el('strong', { texto: 'Agregar día de clase' }), el('label', null, ['Fecha ', inFecha]), el('label', null, ['Bloque ', inBloque]),
      el('button', { type: 'submit', clase: 'boton boton-chico', texto: 'Agregar sesión' })]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = inFecha.value, b = Number(inBloque.value);
      if (!f) { P.aviso('Elija la fecha de la sesión.', 'error'); return; }
      if ((tri.fecha_inicio && f < tri.fecha_inicio) || (tri.fecha_fin && f > tri.fecha_fin)) { P.aviso('La fecha debe estar dentro del trimestre (' + fcorta(tri.fecha_inicio) + ' al ' + fcorta(tri.fecha_fin) + ').', 'error'); return; }
      if (!(b >= 1 && b <= 12) || Math.floor(b) !== b) { P.aviso('El bloque debe ser un número de 1 a 12.', 'error'); return; }
      if (S.ses.some(function (s) { return s.fecha === f && s.bloque === b; })) { P.aviso('Ya existe una sesión ese día y bloque.', 'info'); return; }
      if (S.horario.length && !S.horario.some(function (x) { return Number(x.dia) === numDia(f); })) { P.aviso('El ' + ftxt(f) + ' no tiene clase de esta materia y grupo en el horario. Si realmente hubo clase, agréguela primero en Horario.', 'error'); return; }
      encolar(async function () {
        try {
          var id = await consultar(db.rpc('portal2027_crear_sesion', { p_asignacion: S.asig.id, p_trimestre: S.trimId, p_fecha: f, p_bloque: b, p_descripcion: '' }));
          await cargarSesiones(); S.fechaNueva = '';
          P.aviso('Sesión del ' + ftxt(f) + ' agregada. Marque la asistencia con un clic en cada casilla o use «Todos P».', 'ok');
          refrescar(); irA({ tab: 'asistencia', ses: id });
        } catch (er) { P.aviso('No se agregó la sesión. ' + P.traducirError(er), 'error'); }
      });
    });
    return form;
  }
  function panelAsistencia() {
    return el('div', null, [formNueva(),
      el('p', { clase: 'tc-ayuda', texto: 'Un clic cambia la casilla: P → T → A → AJ → vacío. También puede escribir P, T, A o J con el teclado y moverse con las flechas. Una casilla amarilla pendiente no cuenta como ausencia.' }),
      el('p', { clase: 'leyenda-asis' }, ESTADOS.map(function (e) { return el('span', { clase: 'tc-leyenda tc-a-' + e, texto: AB[e] + ' = ' + NOM[e] }); })),
      tablaSesiones('asis')]);
  }
  function panelConducta() {
    return el('div', null, [
      el('p', { clase: 'tc-ayuda', texto: 'Un clic cambia la casilla: Bien (5) → Mal (1) → vacío. Use la burbuja de cada casilla para escribir qué hizo. Los días de clase se agregan en la pestaña Asistencia.' }),
      tablaSesiones('comp')]);
  }

  /* ---------- Apreciación ---------- */
  function bloquePorcentajes() {
    var cfg = config(), suma0 = cfg ? redondear(PARTES.reduce(function (t, p) { return t + Number(cfg[p[0]] || 0); }, 0)) : 0;
    var cuerpo = el('div', { clase: 'tc-pct' }), inputs = {};
    PARTES.forEach(function (p) {
      var inp = el('input', { type: 'text', inputmode: 'decimal', maxlength: '6', value: cfg ? String(Number(cfg[p[0]])) : '', 'aria-label': 'Porcentaje de ' + p[1] });
      inputs[p[0]] = inp; cuerpo.appendChild(el('label', null, [p[1] + ' (%)', inp]));
    });
    var total = el('span', { clase: 'tc-total', role: 'status' });
    var boton = el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Guardar porcentajes', disabled: true });
    function leer() {
      var v = {}, s = 0, ok = true;
      PARTES.forEach(function (p) { var t = inputs[p[0]].value.trim().replace(',', '.'), n = Number(t); if (t === '' || !isFinite(n) || n < 0 || n > 100) { ok = false; v[p[0]] = null; } else { v[p[0]] = redondear(n); s += v[p[0]]; } });
      return { v: v, s: redondear(s), ok: ok };
    }
    function revisar() { var l = leer(), bien = l.ok && Math.abs(l.s - 100) < 0.005; total.textContent = 'Total: ' + l.s + ' %' + (bien ? ' ✓' : ' (debe ser 100)'); total.className = 'tc-total ' + (bien ? 'ok' : 'mal'); boton.disabled = !bien; }
    PARTES.forEach(function (p) { inputs[p[0]].addEventListener('input', revisar); });
    boton.addEventListener('click', function () {
      var l = leer(); boton.disabled = true;
      encolar(async function () {
        try {
          var d = await consultar(db.rpc('portal2027_apreciacion_config_guardar', { p_asignacion: S.asig.id, p_diarias: l.v.diarias, p_comportamiento: l.v.comportamiento, p_asistencia: l.v.asistencia, p_extra: l.v.extra }));
          await cargarResumenes(S.evals.map(function (e) { return e.id; }));
          P.aviso('Porcentajes guardados. Notas recalculadas: ' + (d && d.notas_recalculadas || 0) + '.', 'ok');
        } catch (e) { boton.disabled = false; P.aviso('No se guardaron los porcentajes. ' + P.traducirError(e), 'error'); }
        refrescar();
      });
    });
    cuerpo.appendChild(total); cuerpo.appendChild(boton); revisar();
    var abierta = !cfg || Math.abs(suma0 - 100) > 0.005;
    var det = el('details', { clase: 'tc-config', 'data-foco': 'pct' }, [
      el('summary', null, ['⚖️ Porcentajes de la apreciación ', cfg ? el('span', { clase: 'tc-chip', texto: PARTES.map(function (p) { return Number(cfg[p[0]]) + '%'; }).join(' · ') }) : el('span', { clase: 'tc-chip tc-chip-mal', texto: 'sin configurar' })]),
      el('p', { clase: 'tc-ayuda', texto: 'Los escribe usted y deben sumar 100 %. Valen para todos sus salones de este año. Una parte sin nota no cuenta como cero: su peso se reparte entre las que sí tienen nota.' }), cuerpo]);
    if (abierta) { det.open = true; }
    return det;
  }
  function tablaPorSemana() {
    var mats = filtradas(), cfg = config();
    if (!S.evals.length) { return el('p', { clase: 'tc-vacio', texto: 'Este trimestre todavía no tiene apreciaciones. Se crean desde la Planificación.' }); }
    var cab = [el('th', { scope: 'col', clase: 'tc-nombre', texto: 'Estudiante' })];
    S.evals.forEach(function (ev) {
      cab.push(el('th', { scope: 'col', clase: 'tc-ev', 'data-foco': 'ev:' + ev.id, 'data-ev': ev.id }, [el('span', { texto: ev.etiqueta }), el('small', { texto: fcorta(ev.semana_inicio) + '–' + fcorta(ev.semana_fin) + (ev.bloqueada ? ' 🔒' : '') })]));
    });
    cab.push(el('th', { scope: 'col', clase: 'tc-th-total', texto: 'Promedio del trimestre' }));
    var filas = mats.map(function (m) {
      var tr = el('tr', { clase: esActivo(m) ? '' : 'tc-retirado' }, [el('th', { scope: 'row', clase: 'tc-nombre', 'data-foco': 'fila:' + m.id, texto: nombreEst(m.estudiante) })]);
      S.evals.forEach(function (ev) {
        var f = filaDe(ev.id, m.id), v = notaMostrada(f), pt = f.partes || {};
        var desf = cfg && !f.manual && f.nota !== null && f.nota !== undefined && pt.final !== null && pt.final !== undefined && Math.abs(Number(f.nota) - Number(pt.final)) > 0.005;
        var b = el('button', { type: 'button', clase: 'tc-nota tc-nota-btn ' + claseNota(v) + (desf ? ' tc-desfase' : ''), 'data-ev': ev.id, 'data-mat': m.id,
          title: desf ? 'No cuadra: la libreta guarda ' + num(f.nota) + ' y el cálculo da ' + num(pt.final) : 'Ver de dónde sale esta nota y corregirla',
          'aria-label': nombreEst(m.estudiante) + ' · ' + ev.etiqueta + ': ' + num(v), onclick: function () { dialogoDetalle(m, ev); } },
        [num(v), desf ? el('sup', { texto: '⚠' }) : null, f.manual ? el('sup', { texto: '✎' }) : null]);
        tr.appendChild(el('td', { clase: 'tc-td' }, [b]));
      });
      var p = promedioTrimestre(m);
      tr.appendChild(el('td', { clase: 'tc-tot' }, [el('span', { clase: 'tc-nota tc-nota-fuerte ' + claseNota(p), texto: num(p) })]));
      return tr;
    });
    var pie = [el('th', { scope: 'row', clase: 'tc-nombre', texto: 'Promedio del grupo' })];
    S.evals.forEach(function (ev) { pie.push(el('td', { clase: 'tc-pie', texto: num(prom(S.mats.filter(esActivo).map(function (m) { return notaMostrada(filaDe(ev.id, m.id)); }))) })); });
    pie.push(el('td', { clase: 'tc-pie', texto: num(prom(S.mats.filter(esActivo).map(promedioTrimestre))) }));
    return el('div', { clase: 'tc-scroll', tabindex: '0', role: 'region', 'aria-label': 'Apreciaciones del trimestre' }, [el('table', { clase: 'tc-tabla tc-grid' }, [
      el('thead', null, [el('tr', null, cab)]), el('tbody', null, filas), el('tfoot', null, [el('tr', null, pie)])])]);
  }
  function tablaPorParte() {
    var mats = filtradas(), cfg = config();
    if (!S.evals.length) { return el('p', { clase: 'tc-vacio', texto: 'Este trimestre todavía no tiene apreciaciones.' }); }
    var cab = [el('th', { scope: 'col', clase: 'tc-nombre', texto: 'Estudiante' })].concat(PARTES.map(function (p) {
      return el('th', { scope: 'col', clase: 'tc-ev' }, [el('span', { texto: p[1] }), el('small', { texto: cfg ? Number(cfg[p[0]]) + ' %' : 'sin %' })]); }));
    cab.push(el('th', { scope: 'col', clase: 'tc-th-total', texto: 'Promedio del trimestre' }));
    var filas = mats.map(function (m) {
      var tr = el('tr', { clase: esActivo(m) ? '' : 'tc-retirado' }, [el('th', { scope: 'row', clase: 'tc-nombre', 'data-foco': 'fila:' + m.id, texto: nombreEst(m.estudiante) })]);
      PARTES.forEach(function (p) {
        var v = prom(S.evals.map(function (ev) { return (filaDe(ev.id, m.id).partes || {})[p[0]]; }));
        tr.appendChild(el('td', { clase: 'tc-td' }, [el('button', { type: 'button', clase: 'tc-nota tc-nota-btn ' + claseNota(v), texto: num(v), title: 'Ver semana por semana y corregir',
          'aria-label': nombreEst(m.estudiante) + ' · ' + p[1] + ': ' + num(v), onclick: function () { dialogoParte(m, p[0], p[1]); } })]));
      });
      tr.appendChild(el('td', { clase: 'tc-tot' }, [el('span', { clase: 'tc-nota tc-nota-fuerte ' + claseNota(promedioTrimestre(m)), texto: num(promedioTrimestre(m)) })]));
      return tr;
    });
    var pie = [el('th', { scope: 'row', clase: 'tc-nombre', texto: 'Promedio del grupo' })];
    PARTES.forEach(function (p) { pie.push(el('td', { clase: 'tc-pie', texto: num(prom(S.mats.filter(esActivo).map(function (m) { return prom(S.evals.map(function (ev) { return (filaDe(ev.id, m.id).partes || {})[p[0]]; })); }))) })); });
    pie.push(el('td', { clase: 'tc-pie', texto: num(prom(S.mats.filter(esActivo).map(promedioTrimestre))) }));
    return el('div', { clase: 'tc-scroll', tabindex: '0', role: 'region', 'aria-label': 'Notas por parte' }, [el('table', { clase: 'tc-tabla tc-grid' }, [
      el('thead', null, [el('tr', null, cab)]), el('tbody', null, filas), el('tfoot', null, [el('tr', null, pie)])])]);
  }
  function panelApreciacion() {
    var segm = el('div', { clase: 'tc-segmentos', role: 'group', 'aria-label': 'Forma de ver las notas' }, [['semana', 'Por apreciación'], ['parte', 'Por parte']].map(function (x) {
      return el('button', { type: 'button', clase: 'tc-segmento' + (S.vistaApre === x[0] ? ' activo' : ''), 'aria-pressed': String(S.vistaApre === x[0]), texto: x[1], onclick: function () { S.vistaApre = x[0]; pintarPanel(); } }); }));
    var actualizar = el('button', { type: 'button', clase: 'boton boton-secundario boton-chico', texto: '🔄 Actualizar todas las apreciaciones', disabled: !S.evals.length, onclick: async function () {
      var libres = S.evals.filter(function (e) { return !e.bloqueada; });
      for (var i = 0; i < libres.length; i++) { await actualizarApreciacion(libres[i]); }
    } });
    return el('div', null, [bloquePorcentajes(),
      el('div', { clase: 'tc-barra-sec' }, [segm, actualizar]),
      el('p', { clase: 'tc-ayuda', texto: 'Cada nota es un botón: púlselo para ver de dónde sale y saltar al lugar donde se corrige. ⚠ = no cuadra con el cálculo · ✎ = corregida a mano en la libreta. La nota oficial del trimestre se sigue cerrando en la libreta; aquí el promedio es simple.' }),
      S.vistaApre === 'semana' ? tablaPorSemana() : tablaPorParte()]);
  }

  /* ---------- Preguntas y notas ---------- */
  function guardarExtra(c, m, inp) {
    return encolar(async function () {
      var reg = c.porMat[m.id], p = parseNota(inp.value);
      function restaurar() { inp.value = reg && reg.valor !== null && reg.valor !== undefined ? P.notas.formato(reg.valor) : ''; inp.classList.remove('tc-invalido'); }
      if (!p.ok) { P.aviso(P.notas.MENSAJE, 'error'); restaurar(); return; }
      var actual = reg && reg.valor !== null && reg.valor !== undefined ? Number(reg.valor) : null;
      if (actual === p.v) { return; }
      try {
        var q = await consultar(p.v === null && reg ? db.rpc('portal2027_quitar_nota_agregada', { p_id: reg.id, p_version: reg.version }) : db.rpc('portal2027_guardar_registro_semana', {
          p_id: reg ? reg.id : null, p_evaluacion: c.ev.id, p_matricula: m.id, p_tipo: c.tipo, p_descripcion: c.descripcion || '', p_valor: p.v, p_version: reg ? reg.version : 0, p_grupo: c.grupo }));
        if (reg) { reg.version = q.version; reg.valor = p.v; }
        else { reg = { id: q.id, version: q.version, valor: p.v, matricula_id: m.id, evaluacion_id: c.ev.id, tipo: c.tipo, descripcion: c.descripcion, grupo: c.grupo }; c.porMat[m.id] = reg; S.regs.push(reg); }
        await cargarResumenes([c.ev.id]);
        var celda = zonas.panel.querySelector('[data-promextra="' + m.id + '"]');
        if (celda) { var v = promedioExtra(m); celda.textContent = num(v); celda.className = 'tc-nota ' + claseNota(v); }
        refrescar(true);
      } catch (e) { P.aviso('No se guardó. ' + P.traducirError(e), 'error'); restaurar(); }
    });
  }
  function dialogoColumna(c) {
    var tipo = el('select', { 'aria-label': 'Tipo' }, TIPOS_NUEVOS.concat(TIPOS_NUEVOS.indexOf(c.tipo) === -1 ? [c.tipo] : []).map(function (t) { return el('option', { value: t, texto: t }); }));
    tipo.value = c.tipo;
    var desc = el('input', { type: 'text', maxlength: '120', value: c.descripcion || '', 'aria-label': 'Descripción' });
    var d = dialogo('Editar columna · ' + c.ev.etiqueta, [el('label', null, ['Tipo ', tipo]), el('label', null, ['Descripción ', desc])], []);
    var eliminar = el('button', { type: 'button', clase: 'boton boton-peligro boton-chico', texto: 'Eliminar columna', onclick: function () {
      if (Object.keys(c.porMat).some(function (id) { var v = c.porMat[id].valor; return v !== null && v !== undefined; })) { P.aviso('Borre primero las notas de esta columna.', 'error'); return; }
      d.close();
      encolar(async function () {
        if (!(await P.confirmarEscribiendo('⚠ Eliminar columna', 'Va a eliminar la columna «' + (c.descripcion || c.tipo) + '» (está vacía, no tiene notas). Queda un respaldo en el historial.', 'ELIMINAR', 'Eliminar columna'))) { return; }
        try { await consultar(db.rpc('portal2027_borrar_columna_agregada', { p_evaluacion: c.ev.id, p_grupo: c.grupo })); await cargarRegistros(); await cargarResumenes([c.ev.id]); P.aviso('Columna eliminada.', 'ok'); }
        catch (e) { P.aviso('No se eliminó la columna. ' + P.traducirError(e), 'error'); }
        refrescar();
      });
    } });
    var guardar = el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Guardar', onclick: function () {
      if (!desc.value.trim()) { P.aviso('Escriba la descripción de la columna.', 'error'); return; }
      d.close();
      encolar(async function () {
        try { await consultar(db.rpc('portal2027_editar_encabezado_agregado', { p_evaluacion: c.ev.id, p_grupo: c.grupo, p_tipo: tipo.value, p_descripcion: desc.value.trim() })); await cargarRegistros(); P.aviso('Encabezado actualizado.', 'ok'); }
        catch (e) { P.aviso('No se pudo editar el encabezado. ' + P.traducirError(e), 'error'); }
        refrescar();
      });
    } });
    d.querySelector('.tc-dialogo-acciones').append(eliminar, botonCerrar(d), guardar);
  }
  function formColumna() {
    var h = hoy();
    var actual = evDeFecha(h) || S.evals.filter(function (e) { return e.semana_inicio <= h; }).slice(-1)[0] || S.evals[0];
    var selEv = el('select', { 'aria-label': 'Apreciación de la columna' }, S.evals.map(function (e) { return el('option', { value: e.id, texto: e.etiqueta + ' (' + fcorta(e.semana_inicio) + '–' + fcorta(e.semana_fin) + ')' + (e.bloqueada ? ' 🔒' : '') }); }));
    if (actual) { selEv.value = actual.id; }
    var tipo = el('select', { 'aria-label': 'Tipo de nota' }, TIPOS_NUEVOS.map(function (t) { return el('option', { value: t, texto: t }); }));
    var desc = el('input', { type: 'text', maxlength: '120', placeholder: 'Ej.: Pregunta sobre la célula', 'aria-label': 'Descripción de la nota' });
    var agregar = el('button', { type: 'button', clase: 'boton boton-chico', texto: 'Agregar columna', onclick: function () {
      var ev = S.evals.filter(function (e) { return e.id === selEv.value; })[0];
      if (!ev) { return; }
      if (ev.bloqueada) { P.aviso(ev.etiqueta + ' está bloqueada.', 'error'); return; }
      if (!desc.value.trim()) { P.aviso('Escriba una descripción para la columna.', 'error'); desc.focus(); return; }
      agregar.disabled = true;
      encolar(async function () {
        try { await consultar(db.rpc('portal2027_crear_columna_registro_semana', { p_evaluacion: ev.id, p_tipo: tipo.value, p_descripcion: desc.value.trim(), p_grupo: nuevoId() })); await cargarRegistros(); }
        catch (e) { P.aviso('No se pudo agregar. ' + P.traducirError(e), 'error'); }
        refrescar();
      });
    } });
    return el('div', { clase: 'tc-nueva' }, [el('strong', { texto: 'Nueva columna' }), el('label', null, ['Apreciación ', selEv]), el('label', null, ['Tipo ', tipo]), el('label', null, ['Descripción ', desc]), agregar]);
  }
  function panelPreguntas() {
    if (!S.evals.length) { return el('p', { clase: 'tc-vacio', texto: 'Este trimestre todavía no tiene apreciaciones. Se crean desde la Planificación y luego podrá agregar aquí las preguntas y notas.' }); }
    var cols = columnasExtra(), mats = filtradas();
    var cont = el('div', null, [formColumna(),
      el('p', { clase: 'tc-ayuda', texto: 'Preguntas en el salón, donaciones, tareas extras… Escriba la nota de 0.0 a 5.0 con un solo decimal, por ejemplo 4.5 (vacío = no cuenta). Enter baja a la siguiente casilla. Cada columna pertenece a una apreciación, pero aquí se ven todas juntas.' })]);
    if (!cols.length) { cont.appendChild(el('p', { clase: 'tc-vacio', texto: 'Todavía no hay columnas en este trimestre. Agregue la primera con el formulario de arriba.' })); return cont; }
    var bandas = [], ult = null;
    cols.forEach(function (c) { if (!ult || ult.ev.id !== c.ev.id) { ult = { ev: c.ev, n: 0 }; bandas.push(ult); } ult.n++; });
    var h1 = [el('th', { rowspan: '2', scope: 'col', clase: 'tc-nombre', texto: 'Estudiante' })];
    bandas.forEach(function (b) { h1.push(el('th', { colspan: String(b.n), clase: 'tc-banda', 'data-foco': 'ev:' + b.ev.id, 'data-ev': b.ev.id, texto: b.ev.etiqueta + (b.ev.bloqueada ? ' 🔒' : '') })); });
    h1.push(el('th', { rowspan: '2', scope: 'col', clase: 'tc-th-total', texto: 'Promedio' }));
    var h2 = cols.map(function (c) {
      return el('th', { scope: 'col', clase: 'tc-colextra', 'data-foco': 'col:' + c.ev.id + ':' + c.clave }, [el('span', { clase: 'tc-col-tipo', texto: c.tipo }), el('span', { clase: 'tc-col-desc', texto: c.descripcion || '—' }),
        c.grupo && !c.ev.bloqueada ? el('button', { type: 'button', clase: 'tc-clip tiene', texto: '✎', title: 'Editar o eliminar columna', 'aria-label': 'Editar columna ' + (c.descripcion || c.tipo), onclick: function () { dialogoColumna(c); } }) : null]);
    });
    var filas = mats.map(function (m) {
      var tr = el('tr', { clase: esActivo(m) ? '' : 'tc-retirado' }, [el('th', { scope: 'row', clase: 'tc-nombre', 'data-foco': 'fila:' + m.id, texto: nombreEst(m.estudiante) })]);
      cols.forEach(function (c) {
        var reg = c.porMat[m.id], v = reg && reg.valor !== null && reg.valor !== undefined ? String(Number(reg.valor)) : '';
        var inp = el('input', { type: 'text', inputmode: 'decimal', maxlength: '4', clase: 'tc-nota-in', value: v, disabled: !!c.ev.bloqueada, 'data-foco': 'pre:' + c.ev.id + ':' + c.clave + ':' + m.id,
          'aria-label': 'Nota de ' + nombreEst(m.estudiante) + ' en ' + c.tipo + ' ' + (c.descripcion || '') });
        inp.addEventListener('input', function () { inp.classList.toggle('tc-invalido', !parseNota(inp.value).ok); });
        inp.addEventListener('change', function () { guardarExtra(c, m, inp); });
        inp.addEventListener('keydown', function (k) {
          if (k.key !== 'Enter') { return; }
          k.preventDefault();
          var td = inp.closest('td'), fila = td.parentNode.parentNode.rows[td.parentNode.sectionRowIndex + 1], sig = fila && fila.cells[td.cellIndex] && fila.cells[td.cellIndex].querySelector('input');
          if (sig) { sig.focus(); sig.select(); } else { inp.blur(); }
        });
        tr.appendChild(el('td', { clase: 'tc-td' }, [inp]));
      });
      var p = promedioExtra(m);
      tr.appendChild(el('td', { clase: 'tc-tot' }, [el('span', { clase: 'tc-nota ' + claseNota(p), 'data-promextra': m.id, texto: num(p) })]));
      return tr;
    });
    cont.appendChild(el('div', { clase: 'tc-scroll', tabindex: '0', role: 'region', 'aria-label': 'Preguntas y notas del trimestre' }, [el('table', { clase: 'tc-tabla tc-grid tc-grid-doble' }, [
      el('thead', null, [el('tr', null, h1), el('tr', null, h2)]), el('tbody', null, filas)])]));
    return cont;
  }

  /* ---------- pintar ---------- */
  function pintarKpis() {
    var act = S.mats.filter(esActivo), h = hoy(), marcas = 0, pres = 0;
    S.ses.forEach(function (s) { act.forEach(function (m) { var a = S.asis[clave(s.id, m.id)]; if (a && a.estado) { marcas++; if (a.estado !== 'ausente') { pres++; } } }); });
    var pasadas = S.ses.filter(function (s) { return s.fecha <= h; }).length;
    var errores = S.alertas.filter(function (a) { return a.n === 'error'; }).length, avisos = S.alertas.filter(function (a) { return a.n === 'aviso'; }).length;
    var gProm = prom(act.map(promedioTrimestre));
    function kpi(t, v, sub, cls) { return el('div', { clase: 'tc-kpi ' + (cls || '') }, [el('span', { clase: 'tc-kpi-t', texto: t }), el('strong', { clase: 'tc-kpi-v', texto: v }), el('small', { texto: sub })]); }
    zonas.kpis.textContent = '';
    [kpi('Estudiantes', String(act.length), S.mats.length > act.length ? (S.mats.length - act.length) + ' retirados' : 'activos'),
      kpi('Sesiones', String(S.ses.length), pasadas + ' ya dadas'),
      kpi('Asistencia', marcas ? Math.round(pres * 100 / marcas) + ' %' : '—', 'presentes, tardanzas y justificadas'),
      kpi('Promedio de apreciación', num(gProm), S.evals.length + (S.evals.length === 1 ? ' apreciación' : ' apreciaciones'), claseNota(gProm)),
      kpi('Revisión', errores ? errores + (errores === 1 ? ' error' : ' errores') : avisos ? avisos + (avisos === 1 ? ' aviso' : ' avisos') : 'Todo cuadra ✓', errores ? 'algo no cuadra' : avisos ? 'hay pendientes' : 'sin problemas', errores ? 'kpi-error' : avisos ? 'kpi-aviso' : 'kpi-ok')
    ].forEach(function (k) { zonas.kpis.appendChild(k); });
  }
  function pintarAlertas() {
    S.alertas = calcularAlertas();
    var e = S.alertas.filter(function (a) { return a.n === 'error'; }).length, v = S.alertas.filter(function (a) { return a.n === 'aviso'; }).length, i = S.alertas.filter(function (a) { return a.n === 'info'; }).length;
    var iconos = { error: '⛔', aviso: '⚠️', info: 'ℹ️' };
    var det = el('details', { clase: 'tc-alertas ' + (e ? 'con-error' : v ? 'con-aviso' : 'todo-ok'), open: S.alertasAbierto });
    det.addEventListener('toggle', function () { S.alertasAbierto = det.open; });
    det.appendChild(el('summary', null, [el('strong', { texto: e || v ? 'Revisión del trimestre' : 'Revisión del trimestre: todo cuadra ✓' }),
      e ? el('span', { clase: 'tc-chip tc-chip-error', texto: e + (e === 1 ? ' error' : ' errores') }) : null,
      v ? el('span', { clase: 'tc-chip tc-chip-aviso', texto: v + (v === 1 ? ' aviso' : ' avisos') }) : null,
      i ? el('span', { clase: 'tc-chip tc-chip-info', texto: i + ' para vigilar' }) : null,
      ocupado() ? el('span', { clase: 'tc-chip tc-chip-info', texto: 'actualizando…' }) : null]));
    if (S.alertas.length) {
      det.appendChild(el('ul', { clase: 'tc-lista-alertas' }, S.alertas.map(function (a) {
        var tabNombre = TABS.filter(function (t) { return t.k === a.tab; })[0];
        var botones = [];
        if (a.ir) { botones.push(el('button', { type: 'button', clase: 'boton boton-chico', texto: (a.boton || 'Ir a corregir') + ' →', onclick: function () { irA(a.ir); } })); }
        if (a.accion) { botones.push(el('button', { type: 'button', clase: 'boton boton-secundario boton-chico', texto: a.accion.t, onclick: a.accion.fn })); }
        if (a.enlace) { botones.push(el('a', { clase: 'boton boton-secundario boton-chico', href: a.enlace.href, texto: a.enlace.t })); }
        return el('li', { clase: 'tc-alerta tc-alerta-' + a.n }, [el('span', { clase: 'tc-alerta-icono', 'aria-hidden': 'true', texto: iconos[a.n] }),
          el('span', { clase: 'tc-alerta-texto' }, [el('small', { clase: 'tc-alerta-tab', texto: tabNombre ? tabNombre.t : '' }), a.texto]), el('span', { clase: 'tc-alerta-botones' }, botones)]);
      })));
    }
    zonas.alertas.textContent = ''; zonas.alertas.appendChild(det);
  }
  function pintarTabs() {
    zonas.tabs.textContent = '';
    TABS.forEach(function (t) {
      var lista = S.alertas.filter(function (a) { return a.tab === t.k && a.n !== 'info'; }), err = lista.some(function (a) { return a.n === 'error'; });
      zonas.tabs.appendChild(el('button', { type: 'button', role: 'tab', id: 'tc-tab-' + t.k, 'aria-selected': String(S.tab === t.k), 'aria-controls': 'tc-panel', clase: 'tc-tab' + (S.tab === t.k ? ' activa' : ''),
        onclick: function () { if (S.tab !== t.k) { S.tab = t.k; actualizarUrl(); pintarTabs(); pintarPanel(); } } },
      [el('span', { clase: 'tc-tab-icono', 'aria-hidden': 'true', texto: t.i }), el('span', { texto: t.t }),
        lista.length ? el('span', { clase: 'tc-insignia ' + (err ? 'error' : 'aviso'), texto: String(lista.length), title: lista.length + ' por revisar' }) : null]));
    });
  }
  function pintarPanel() {
    var sc = zonas.panel.querySelector('.tc-scroll'), x = sc ? sc.scrollLeft : 0, y = sc ? sc.scrollTop : 0;
    var fa = document.activeElement, kf = fa && fa.getAttribute && fa.dataset ? fa.getAttribute('data-foco') : null;
    zonas.panel.textContent = '';
    zonas.panel.setAttribute('aria-labelledby', 'tc-tab-' + S.tab);
    var f = { asistencia: panelAsistencia, conducta: panelConducta, apreciacion: panelApreciacion, preguntas: panelPreguntas }[S.tab];
    zonas.panel.appendChild(f());
    var n = zonas.panel.querySelector('.tc-scroll');
    if (n) { n.scrollLeft = x; n.scrollTop = y; }
    if (kf) { var q = zonas.panel.querySelector('[data-foco="' + kf + '"]'); if (q && q.focus) { q.focus({ preventScroll: true }); } }
  }
  function pintarEstado() {
    var t = S.guardando > 0 ? 'Guardando…' : (syncTimer || syncEjec) ? 'Actualizando apreciación…' : 'Todo guardado ✓';
    zonas.estado.textContent = t; zonas.estado.className = 'tc-estado' + (S.guardando > 0 || syncTimer || syncEjec ? ' ocupado' : '');
  }
  function refrescar(sinPanel) {
    if (!zonas.kpis) { return; }
    pintarAlertas(); pintarKpis(); pintarTabs(); pintarEstado();
    if (!sinPanel) { pintarPanel(); }
  }

  /* ---------- inicio ---------- */
  function errorPantalla(texto) {
    raiz.textContent = '';
    raiz.appendChild(el('p', { clase: 'mensaje error', role: 'alert', texto: texto }));
    raiz.appendChild(el('a', { clase: 'boton boton-secundario', href: P.rutaInicio(), texto: 'Volver al inicio' }));
  }
  function armarPagina() {
    var tri = trimestre();
    raiz.textContent = '';
    var selTrim = el('select', { 'aria-label': 'Trimestre' }, S.trims.map(function (t) { return el('option', { value: t.id, texto: 'Trimestre ' + t.numero, selected: t.id === S.trimId }); }));
    selTrim.addEventListener('change', async function () {
      S.trimId = selTrim.value; zonas.panel.textContent = ''; zonas.panel.appendChild(el('p', { clase: 'tc-vacio', texto: 'Cargando el trimestre…' }));
      try { await cargarTrimestre(); } catch (e) { P.aviso('No se pudo cargar el trimestre. ' + P.traducirError(e), 'error'); }
      actualizarUrl(); armarPagina();
    });
    var buscar = el('input', { type: 'search', placeholder: 'Buscar estudiante', value: S.buscar, 'aria-label': 'Buscar estudiante' });
    buscar.addEventListener('input', function () { S.buscar = buscar.value; pintarPanel(); });
    zonas.kpis = el('div', { clase: 'tc-kpis' }); zonas.alertas = el('section', { clase: 'tc-alertas-zona', 'aria-label': 'Revisión del trimestre' });
    zonas.tabs = el('div', { clase: 'tc-tabs', role: 'tablist', 'aria-label': 'Secciones' });
    zonas.panel = el('section', { clase: 'tc-panel', id: 'tc-panel', role: 'tabpanel' });
    zonas.estado = el('span', { clase: 'tc-estado', role: 'status', 'aria-live': 'polite' });
    raiz.appendChild(el('header', { clase: 'tc-cabecera' }, [
      el('div', null, [el('p', { clase: 'tc-centro', texto: 'C.E.B.G. El Jiral · Asistencia, conducta y apreciación' }), el('h1', { texto: S.asig.materia.nombre + ' · ' + S.asig.salon.nombre }),
        el('p', { clase: 'tc-datos', texto: 'Año lectivo ' + S.asig.salon.anio.anio + ' · Trimestre ' + (tri.numero || '') + (tri.fecha_inicio && tri.fecha_fin ? ' · del ' + fcorta(tri.fecha_inicio) + ' al ' + fcorta(tri.fecha_fin) : '') })]),
      el('div', { clase: 'tc-cabecera-acciones' }, [
        el('a', { clase: 'boton boton-secundario', href: urlPagina('portal2027-libreta.html'), texto: 'Ir a la libreta' }),
        el('a', { clase: 'boton boton-secundario', href: P.rutaPanel(S.rolPanel), texto: 'Volver al panel' }),
        el('details', { clase: 'asis-menu' }, [el('summary', { texto: '⋯ Más' }), el('div', { clase: 'asis-menu-contenido' }, [
          el('a', { clase: 'boton boton-secundario', href: urlPagina('portal2027-planificacion.html', '&trimestre=' + encodeURIComponent(S.trimId)), texto: 'Planificación' }),
          el('button', { clase: 'boton boton-secundario', type: 'button', texto: 'Cerrar sesión', onclick: P.cerrarSesion })])])])]));
    raiz.appendChild(el('div', { clase: 'tc-barra' }, [el('label', null, ['Trimestre ', selTrim]), el('label', null, ['Estudiante ', buscar]), zonas.estado,
      el('button', { type: 'button', clase: 'boton boton-secundario boton-chico', texto: '↻ Recargar', onclick: async function () {
        try { await cargarTrimestre(); P.aviso('Trimestre recargado.', 'ok'); } catch (e) { P.aviso('No se pudo recargar. ' + P.traducirError(e), 'error'); }
        refrescar(); } })]));
    raiz.appendChild(zonas.kpis); raiz.appendChild(zonas.alertas); raiz.appendChild(zonas.tabs); raiz.appendChild(zonas.panel);
    refrescar();
  }

  async function iniciar() {
    if (!db) { errorPantalla(P.errorCarga); return; }
    var info;
    try { info = await P.cargarSesion(); } catch (e) { errorPantalla(P.traducirError(e)); return; }
    var rol = info && (info.roles.indexOf('profesor') !== -1 ? 'profesor' : (info.roles.indexOf('administrador') !== -1 ? 'administrador' : null));
    if (!info || !rol) { window.location.replace(P.rutaInicio()); return; }
    db.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') { window.location.replace(P.rutaInicio()); } });
    S.rolPanel = rol;
    var qs = new URLSearchParams(window.location.search), id = qs.get('asignacion');
    try {
      S.asig = id ? await consultar(db.from('portal2027_asignaciones').select('id, salon:portal2027_salones(id,nombre,anio_id,anio:portal2027_anios(anio)), materia:portal2027_materias(nombre)').eq('id', id).maybeSingle()) : null;
      if (!S.asig) { errorPantalla('No se encontró esta asistencia o no tiene acceso a ella.'); return; }
      var r = await Promise.all([
        consultar(db.from('portal2027_trimestres').select('id,numero,fecha_inicio,fecha_fin').eq('anio_id', S.asig.salon.anio_id).order('numero')),
        todas(function () { return db.from('portal2027_matriculas').select('id,estado,estudiante:portal2027_estudiantes(codigo,nombres,apellidos)').eq('salon_id', S.asig.salon.id).eq('anio_id', S.asig.salon.anio_id).order('id'); })
      ]);
      S.trims = r[0];
      S.mats = r[1].filter(function (m) { return m.estudiante; }).sort(function (a, b) { return nombreEst(a.estudiante).localeCompare(nombreEst(b.estudiante), 'es'); });
      // Compatibilidad con los enlaces anteriores (vista, parte, evaluacion, trimestre, inicio).
      var pedidoTrim = qs.get('trimestre'), evPedida = qs.get('evaluacion');
      if (evPedida) {
        try { var e0 = await consultar(db.from('portal2027_evaluaciones').select('trimestre_id').eq('id', evPedida).maybeSingle()); if (e0) { pedidoTrim = e0.trimestre_id; } } catch (e) { /* se usa el trimestre pedido */ }
      }
      S.trimId = (pedidoTrim && S.trims.some(function (t) { return t.id === pedidoTrim; })) ? pedidoTrim : (S.trims[0] ? S.trims[0].id : null);
      if (!S.trimId) { errorPantalla('Este año no tiene trimestres.'); return; }
      var vista = qs.get('vista'), parte = qs.get('parte');
      var mapaParte = { comportamiento: 'conducta', asistencia: 'asistencia', extra: 'preguntas', diarias: 'apreciacion' };
      if (!TABS.some(function (t) { return t.k === vista; })) { vista = (evPedida ? 'apreciacion' : mapaParte[parte]) || 'asistencia'; }
      S.tab = vista;
      await cargarTrimestre();
      armarPagina();
      var inicio = qs.get('inicio');
      if (inicio) { var s0 = S.ses.filter(function (s) { return s.fecha === inicio; })[0]; irA(s0 ? { tab: 'asistencia', ses: s0.id } : { tab: 'asistencia', nuevaFecha: inicio }); }
      else if (evPedida) { irA({ tab: 'apreciacion', ev: evPedida }); }
    } catch (e) { errorPantalla('No se pudo abrir la página. ' + P.traducirError(e)); }
  }
  iniciar();
})();
