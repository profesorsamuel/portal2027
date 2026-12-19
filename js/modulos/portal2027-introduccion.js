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
  seleccion.addEventListener('click',e=>{
    const boton=e.target.closest('[data-diagnostico-grado]');if(!boton)return;
    seleccion.hidden=true;zona.hidden=false;
    marco.src='diagnostico-2027.html?g='+boton.dataset.diagnosticoGrado+'&integrado=1&v=20261302';
  });
  cambiar.addEventListener('click',()=>{marco.removeAttribute('src');zona.hidden=true;seleccion.hidden=false});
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
