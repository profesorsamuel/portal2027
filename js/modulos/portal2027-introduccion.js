/* INFORMATICA-INTRO */
/* Versión de Informática de la introducción (semana 1). Se activa con ?m=info y reutiliza el mismo formato de Ciencias:
   semana 1 de bienvenida, cinco clases de dos semanas y un proyecto final que es el 100 % del examen trimestral.
   Los temas de cada clase se leen en el portal (Planificación); aquí solo va la ruta general. */
(function () {
  'use strict';
  if (new URLSearchParams(location.search).get('m') !== 'info') return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function nodo(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
  document.title = 'Introducción 2027 · Informática · C.E.B.G. El Jiral';
  var strip = $('.strip'); if (strip) strip.textContent = 'Año escolar 2027 · Reglas y orientaciones de Informática';

  /* Saludo y presentación: solo octavo grado, sin hablar de ciencias */
  Array.prototype.forEach.call(document.querySelectorAll('#sec0 li'), function (li) {
    if (/observar, preguntar y experimentar/i.test(li.textContent))
      li.textContent = 'Soy el profesor Samuel Ortega. Este año vamos a aprender, practicar y crear con tecnología, con respeto, honestidad y curiosidad.';
  });
  Array.prototype.forEach.call(document.querySelectorAll('#sec0 p'), function (pp) {
    var st = pp.querySelector('strong');
    if (st && /^(séptimo|noveno) grado:/i.test(st.textContent.trim())) pp.remove();
  });
  Array.prototype.forEach.call(document.querySelectorAll('#sec0 h3'), function (h) {
    if (/^un saludo para cada grado$/i.test(h.textContent.trim())) h.textContent = 'Un saludo para ti';
  });

  /* Diagnóstico: solo Informática 8.º */
  Array.prototype.forEach.call(document.querySelectorAll('#seleccion-diagnostico button'), function (b) {
    if (b.getAttribute('data-diagnostico-grado') !== '8') b.remove();
  });

  /* Rúbrica de tareas: versión de Informática */
  Array.prototype.forEach.call(document.querySelectorAll('#sec4 p'), function (pp) {
    if (/contenido científico/i.test(pp.textContent))
      pp.innerHTML = pp.innerHTML.replace(/contenido científico/gi, 'contenido de Informática');
  });
  Array.prototype.forEach.call(document.querySelectorAll('#sec4 a[href*="rubrica-universal"]'), function (a) {
    a.href = a.href.split('?')[0] + '?m=info';
  });

  /* Objetivos del año */
  Array.prototype.forEach.call(document.querySelectorAll('#sec0 h3'), function (h) {
    if (!/^objetivos$/i.test(h.textContent.trim())) return;
    var ul = h.nextElementSibling; if (!ul || ul.tagName !== 'UL') return;
    ul.replaceChildren.apply(ul, [
      'Usar la computadora y los programas con responsabilidad para aprender.',
      'Crear documentos, presentaciones y recursos digitales con claridad y orden.',
      'Resolver problemas con tecnología y compartir lo aprendido en un proyecto final.'
    ].map(function (t) { return nodo('li', '', t); }));
  });

  /* Ruta del trimestre */
  var ruta = document.getElementById('ruta-primer-trimestre');
  if (ruta) {
    /* Solo la semana 1 es fija. Las clases aparecen aquí cuando el profesor las crea y las publica en Planificación. */
    var pasos = [
      ['🔎', '01–05 MAR · 1 semana', 'Bienvenida y diagnóstico', 'Conoce las reglas, completa tu ficha y descubre lo que ya sabes.']
    ];
    var banner = nodo('div', 'ruta-banner');
    banner.append(nodo('span', 'ruta-etiqueta', 'TU RUTA DE INFORMÁTICA · PRIMER TRIMESTRE 2027'),
      nodo('h3', '', 'De usar la tecnología a crear con ella'),
      (function () { var p = nodo('p'); p.append('Aprende paso a paso y termina con un proyecto propio. Esta es tu ruta del ', nodo('strong', '', '1 de marzo al 28 de mayo de 2027'), '.'); return p; })());
    var datos = nodo('div', 'ruta-datos');
    [['13', 'semanas'], ['5', 'clases'], ['1', 'proyecto final']].forEach(function (d) { var sp = nodo('span'); sp.append(nodo('strong', '', d[0]), ' ' + d[1]); datos.append(sp); });
    banner.append(datos);
    var cuad = nodo('div', 'ruta-cuadricula');
    pasos.forEach(function (x, i) {
      var a = nodo('article', 'ruta-paso'), cab = nodo('div', 'ruta-paso-cab');
      var ic = nodo('span', 'ruta-icono', x[0]); ic.setAttribute('aria-hidden', 'true');
      cab.append(ic, nodo('span', 'ruta-num', 'ETAPA ' + String(i + 1).padStart(2, '0')));
      a.append(cab, nodo('span', 'ruta-fecha', x[1]), nodo('h4', '', x[2]), nodo('p', '', x[3]));
      cuad.append(a);
    });
    var aviso = nodo('p', 'ruta-intro', 'Las clases del trimestre aparecerán aquí cuando el profesor las publique.');
    (async function () {
      try {
        var P = window.portal2027, db = P && P.db, C = P && P.clases;
        if (!db || !C) return;
        var ms = await db.from('portal2027_matriculas').select('anio_id,anio:portal2027_anios(anio)');
        if (ms.error || !ms.data || !ms.data.length) return;
        ms = ms.data.filter(function (m) { return m.anio; }).sort(function (x, y) { return y.anio.anio - x.anio.anio; });
        var ts = await db.from('portal2027_trimestres').select('id,numero').eq('anio_id', ms[0].anio_id).order('numero');
        if (ts.error || !ts.data || !ts.data.length) return;
        var r = await db.rpc('portal2027_mis_unidades', { p_trimestre: ts.data[0].id });
        if (r.error || !r.data) return;
        var mat = (r.data.materias || []).filter(function (m) { return /inform/i.test(String(m.materia)); })[0];
        if (!mat) return;
        var unidades = C.unidades(mat.plan || []).filter(function (u) { return Number(u.numero) !== 1; });
        unidades.forEach(function (u, i) {
          var a = nodo('article', 'ruta-paso'), cab = nodo('div', 'ruta-paso-cab');
          var ic = nodo('span', 'ruta-icono', '💻'); ic.setAttribute('aria-hidden', 'true');
          cab.append(ic, nodo('span', 'ruta-num', 'ETAPA ' + String(i + 2).padStart(2, '0')));
          a.append(cab, nodo('span', 'ruta-fecha', C.periodo(u)), nodo('h4', '', C.nombreUnidad(u.numero)), nodo('p', '', u.tema || ''));
          cuad.append(a);
        });
        if (unidades.length) aviso.remove();
      } catch (e) { /* si algo falla, queda solo la semana 1 */ }
    })();
    var dos = nodo('div', 'ruta-dos');
    var b1 = nodo('section', 'ruta-bloque');
    b1.append(nodo('span', 'ruta-etiqueta', 'APRENDE Y DEMUESTRA'), nodo('h3', '', '¿Cómo se calcula tu nota?'),
      nodo('p', '', 'En cada apreciación se valoran tus actividades, participación, comportamiento y asistencia.'));
    var b2 = nodo('section', 'ruta-bloque ruta-proyecto');
    var ev = nodo('div', 'ruta-evaluacion'), sp = nodo('span'); sp.append(nodo('strong', '', '100 %'), ' Proyecto final'); ev.append(sp);
    var pf = nodo('p'); pf.append('Durante la semana del ', nodo('strong', '', '24 al 28 de mayo'), ' entregarás tu proyecto final. No hay examen escrito.');
    b2.append(nodo('span', 'ruta-etiqueta', 'CREA · PRACTICA · COMPARTE'), nodo('h3', '', 'Proyecto final'),
      nodo('p', '', 'Tu profesor te explicará el proyecto. En las clases subirás evidencias de tus avances.'), ev, pf);
    dos.append(b1, b2);
    ruta.replaceChildren(banner, nodo('h3', 'ruta-subtitulo', 'Tu camino, paso a paso'),
      nodo('p', 'ruta-intro', 'Cada tarjeta indica cuándo es cada etapa.'),
      cuad, aviso, dos, nodo('p', 'ruta-nota', 'Las fechas son las programadas y pueden ajustarse según los feriados y las indicaciones del centro educativo.'));
  }

  /* Materiales y cuaderno */
  Array.prototype.forEach.call(document.querySelectorAll('#sec2 h3'), function (h) {
    if (/^libros base de ciencias$/i.test(h.textContent.trim())) { var u = h.nextElementSibling; if (u && u.tagName === 'UL') u.remove(); h.remove(); }
  });
  Array.prototype.forEach.call(document.querySelectorAll('#sec2 li'), function (li) {
    var t = li.textContent;
    if (/^Cuaderno de Ciencias con portada/i.test(t)) li.textContent = 'Cuaderno o carpeta de Informática con portada: nombre, materia y grado.';
    else if (/^El cuaderno de Ciencias es solo para/i.test(t)) li.remove();
  });

  /* Examen trimestral */
  var ex = $('.bloque-examen-escena');
  if (ex) {
    var g = nodo('div', 'evaluacion-simple-grid'), c = nodo('div');
    c.append(nodo('strong', '', '100 %'), nodo('span', '', 'Proyecto final'));
    g.append(c);
    ex.replaceChildren(nodo('h3', '', 'Mi examen trimestral es mi proyecto final'), g,
      nodo('p', '', 'En Informática no hay prueba escrita: la nota del examen trimestral es la nota de tu proyecto final.'),
      nodo('p', '', 'Consulta la sección «11. Proyecto final» para conocer el proyecto.'));
  }

  /* Sección 11: Ciencias en Escena → Proyecto final */
  var btn = $('nav button[data-i="10"]'); if (btn) btn.textContent = '11. Proyecto final';
  var s10 = document.getElementById('sec10');
  if (s10) {
    s10.replaceChildren(nodo('h2', '', 'Proyecto final de Informática'),
      nodo('p', '', 'En Informática tu examen trimestral es el proyecto final y vale el 100 % del examen.'),
      nodo('p', '', 'En cada clase encontrarás el apartado «Proyecto final» para subir las evidencias de tus avances. La entrega final es en la semana del 24 al 28 de mayo.'),
      nodo('p', '', 'Tu profesor publicará las instrucciones y los criterios de evaluación en el portal.'));
  }
})();

const buttons=[...document.querySelectorAll('[data-i]')];function show(i){buttons.forEach(b=>{let active=b.dataset.i==i;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active)});document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!=='sec'+i)}/*p*/buttons.forEach(b=>b.addEventListener('click',()=>show(Number(b.dataset.i))));show(0);

let cur=0;const $=id=>document.getElementById(id),base=show;show=i=>{cur=i;base(i);$('prev').disabled=!i;$('next').disabled=i==buttons.length-1;$('pos').textContent=(i+1)+' de '+buttons.length};show(0);
const go=i=>{show(i);document.querySelector('.layout').scrollIntoView()};$('prev').onclick=()=>go(cur-1);$('next').onclick=()=>go(cur+1);
const d=document.createElement('dialog');document.body.append(d);d.onclick=()=>d.close();document.querySelectorAll('figure img').forEach(m=>m.onclick=()=>{d.innerHTML='';d.append(m.cloneNode());d.showModal()});
document.getElementById('regresar').addEventListener('click',e=>{if(history.length>1){e.preventDefault();history.back()}});
if(window.self!==window.top)document.getElementById('regresar').hidden=true;

(function(){if(window.self!==window.top)document.documentElement.classList.add('incrustado');})();


// Usa la misma ficha del portal de estudiantes dentro del panel 8.
(function(){
  const zona=document.getElementById('ficha-en-introduccion');
  let cargando=false;
  async function cargarFicha(){
    if(cargando||!zona)return;
    cargando=true;zona.textContent='Cargando tu ficha…';
    try{
      const db=window.portal2027.db;
      const r=await db.auth.getSession();
      if(r.error)throw r.error;
      if(!r.data.session){zona.textContent='Inicia sesión como estudiante para completar tu ficha.';return}
      zona.replaceChildren();
      await window.portal2027.renderEstudianteFicha(zona,{sesion:r.data.session});
    }catch(err){zona.textContent='No se pudo cargar tu ficha. Recarga la página e inténtalo de nuevo.';console.error('Ficha de introducción',err)}finally{cargando=false}
  }
  buttons.find(b=>b.dataset.i==='7').addEventListener('click',cargarFicha);
  $('prev').addEventListener('click',()=>{if(cur===7)cargarFicha()});
  $('next').addEventListener('click',()=>{if(cur===7)cargarFicha()});
  window.addEventListener('storage',ev=>{if(ev.key==='portal2027-ficha-cambio'&&cur===7)cargarFicha()});
})();

// El ejercicio se responde dentro del panel de introducción.
(function(){
  const seleccion=document.getElementById('seleccion-diagnostico');
  const zona=document.getElementById('diagnostico-en-panel');
  const marco=document.getElementById('marco-diagnostico');
  const cambiar=document.getElementById('cambiar-diagnostico');
  function ajustar(){try{const doc=marco.contentDocument;if(doc&&doc.documentElement)marco.style.height=Math.max(380,Math.ceil(doc.documentElement.scrollHeight)+12)+'px'}catch(e){}}
  function abrir(grado){
    seleccion.hidden=true;zona.hidden=false;
    marco.src='diagnostico-2027.html?g='+grado+'&integrado=1&v=20261221';
  }
  seleccion.addEventListener('click',e=>{
    const boton=e.target.closest('[data-diagnostico-grado]');if(!boton)return;
    abrir(boton.dataset.diagnosticoGrado);
  });
  cambiar.addEventListener('click',()=>{marco.removeAttribute('src');zona.hidden=true;seleccion.hidden=false});
  /* Apertura directa: según el grado del estudiante se abre su diagnóstico sin pulsar nada (7.º Ciencias, 8.º Informática, 9.º Ciencias).
     Si no se puede saber el grado (sin sesión, otro grado o error), quedan los tres botones para elegir. */
  let automatico=false,buscando=false;
  async function abrirSegunGrado(){
    if(automatico||buscando)return;
    const params=new URLSearchParams(location.search);
    let grado=params.get('m')==='info'?'8':String(params.get('g')||'').replace(/[^0-9]/g,'');
    if(!['7','8','9'].includes(grado)){
      const db=window.portal2027&&window.portal2027.db;if(!db)return;
      buscando=true;
      try{
        const r=await db.from('portal2027_matriculas').select('estado,salon:portal2027_salones(grado)').eq('estado','activo').limit(1);
        if(r.error)throw r.error;
        const fila=(r.data||[])[0];
        grado=String(fila&&fila.salon&&fila.salon.grado||'').replace(/[^0-9]/g,'');
      }catch(err){console.error('Diagnóstico: no se pudo conocer el grado',err);grado=''}
      finally{buscando=false}
    }
    if(!['7','8','9'].includes(grado))return;
    automatico=true;cambiar.hidden=true;abrir(grado);
  }
  abrirSegunGrado();
  window.addEventListener('load',abrirSegunGrado);
  document.addEventListener('click',e=>{if(e.target.closest('[data-i="8"]'))abrirSegunGrado()});
  marco.addEventListener('load',()=>{ajustar();try{const doc=marco.contentDocument;if(doc&&typeof ResizeObserver!=='undefined')new ResizeObserver(ajustar).observe(doc.body)}catch(e){}});
})();

// El horario del profesor se reparte por asignación; los archivos son complementarios.
(function(){
 const zona=document.getElementById('horarios-estudiante');let cargando=false;
 const E=(tag,text,parent)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n};
 async function cargar(){
  if(cargando)return;cargando=true;zona.textContent='Cargando tus horarios…';
  try{
   const db=window.portal2027.db;
   const [semana,adjuntos]=await Promise.all([db.rpc('portal2027_mi_horario_semanal'),db.rpc('portal2027_horarios_listar')]);
   if(semana.error)throw semana.error;
   zona.replaceChildren();
   const filas=semana.data||[];
   if(filas.length){
    E('h3','Mi horario semanal',zona);
    const cont=E('div',null,zona);cont.className='horario-tabla-contenedor';
    const tabla=E('table',null,cont);tabla.className='horario-tabla';
    const head=E('thead',null,tabla),tr=E('tr',null,head);
    ['Hora','Lunes','Martes','Miércoles','Jueves','Viernes'].forEach(t=>E('th',t,tr));
    const body=E('tbody',null,tabla);
    const franjas=[...new Set(filas.map(f=>f.hora_inicio.slice(0,5)+'|'+f.hora_fin.slice(0,5)))].sort();
    franjas.forEach(f=>{
     const [inicio,fin]=f.split('|'),row=E('tr',null,body);E('th',inicio+'–'+fin,row);
     for(let dia=1;dia<=5;dia++){
      const celda=E('td',null,row),items=filas.filter(x=>x.dia===dia&&x.hora_inicio.slice(0,5)===inicio&&x.hora_fin.slice(0,5)===fin);
      celda.textContent=items.length?items.map(x=>x.tipo==='recreo'?'Recreo':x.materia+' · '+x.salon).join(' / '):'—';
      if(items.some(x=>x.tipo==='recreo'))celda.className='horario-recreo';
     }
    });
    E('p','Se actualiza cuando el profesor guarda cambios en su horario.',zona);
   }else E('p','Tu profesor todavía no ha guardado clases en el horario semanal de tu grupo.',zona);
   if(!adjuntos.error){
    const lista=(adjuntos.data||[]).filter(x=>x.archivo_ruta&&!x.puede_editar);
    if(lista.length)E('h3','Archivos de horario publicados',zona);
    for(const h of lista){
     const card=E('article',null,zona);card.className='horario-publicado';E('h3',h.materia+' · '+h.salon,card);
     const url=await db.storage.from('portal2027-horarios').createSignedUrl(h.archivo_ruta,600);
     if(url.error){E('p','No se pudo abrir este archivo. Actualiza la página.',card);continue}
     const enlace=E('a','Abrir '+h.archivo_nombre,card);enlace.href=url.data.signedUrl;enlace.target='_blank';enlace.rel='noopener noreferrer';
     if(/\.(png|jpe?g|webp)$/i.test(h.archivo_ruta)){const imagen=E('img',null,card);imagen.src=url.data.signedUrl;imagen.alt='Horario de '+h.materia+' '+h.salon;imagen.loading='lazy'}
    }
   }
  }catch(e){zona.textContent='No se pudo cargar tu horario. Pide al profesor que revise el horario guardado y la actualización 0161.';console.error('Horario semanal del estudiante',e)}
  finally{cargando=false}
 }
 buttons.find(b=>b.dataset.i==='9').addEventListener('click',cargar);
 $('next').addEventListener('click',()=>{if(cur===9)cargar()});
})();
