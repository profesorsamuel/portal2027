(function(){'use strict';
const P=window.portal2027, db=P.db;
const $=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e};
const days=['','Lunes','Martes','Miércoles','Jueves','Viernes'];
async function query(q){const r=await q;if(r.error)throw r.error;return r.data}
function boton(txt,fn){const b=$('button',txt,'boton boton-secundario boton-chico');b.type='button';b.addEventListener('click',fn);return b}
function input(tipo,placeholder){const e=$('input');e.type=tipo;e.placeholder=placeholder;e.setAttribute('aria-label',placeholder);return e}
function aviso(z,e){z.textContent=e.message||String(e);z.className='mensaje error'}
function encabezado(z,t){z.appendChild($('h3',t));}
function horarioEstudiante(z,alFinal){
 z.replaceChildren();encabezado(z,'Mi horario de clases');
 const estado=$('p','Cargando horario…','con-estado'),contenedor=$('div'),acciones=$('div',undefined,'con-extra-nav');
 z.append(estado,acciones,contenedor);
 if(alFinal)alFinal(z);
 query(db.rpc('portal2027_mi_horario_semanal')).then(rows=>{
  const clases=rows.filter(r=>r.tipo==='clase');estado.textContent='';
  if(!clases.length){estado.textContent='Tu profesor aún no ha guardado clases para tu salón en el horario semanal.';return}
  const salon=clases[0].salon||'mi salón';
  contenedor.appendChild($('p','Clases de '+salon+' · C.E.B.G. El Jiral'));
  const rangos=[...new Set(clases.map(r=>String(r.hora_inicio).slice(0,5)+'|'+String(r.hora_fin).slice(0,5)))].sort();
  const scroll=$('div',undefined,'con-horario-scroll'),tabla=$('table',undefined,'con-horario-tabla'),cab=$('thead'),fila=$('tr');
  ['Hora',...days.slice(1)].forEach(t=>fila.appendChild($('th',t)));cab.appendChild(fila);tabla.appendChild(cab);
  const cuerpo=$('tbody');rangos.forEach(rango=>{const [inicio,fin]=rango.split('|'),tr=$('tr');tr.appendChild($('th',inicio+'–'+fin));for(let d=1;d<=5;d++){const materias=clases.filter(c=>c.dia===d&&String(c.hora_inicio).slice(0,5)===inicio&&String(c.hora_fin).slice(0,5)===fin).map(c=>c.materia);tr.appendChild($('td',materias.join(' / ')))}cuerpo.appendChild(tr)});tabla.appendChild(cuerpo);scroll.appendChild(tabla);contenedor.appendChild(scroll);
  acciones.appendChild(boton('📄 Guardar horario en PDF',()=>{
   const panel=z.querySelector('.agenda-debajo-horario');if(panel&&panel.dataset.ready!=='1'){estado.textContent='Espera a que carguen las actividades para incluirlas en el PDF.';return}
   const w=window.open('','_blank');if(!w){estado.textContent='Permite las ventanas emergentes para guardar el horario en PDF.';return}
   const doc=w.document;doc.title='Horario '+salon+' · 2027';
   const css=doc.createElement('link');css.rel='stylesheet';css.href=new URL('../assets/css/portal2027-horario-pdf.css?v=20261300',location.href).href;doc.head.appendChild(css);
   const encabezado=doc.createElement('header');encabezado.className='encabezado';const escuela=doc.createElement('small');escuela.textContent='C.E.B.G. El Jiral · Portal 2027';const titulo=doc.createElement('h1');titulo.textContent='Horario semanal · '+salon;const subtitulo=doc.createElement('p');subtitulo.textContent='Clases de lunes a viernes';encabezado.append(escuela,titulo,subtitulo);doc.body.appendChild(encabezado);
   doc.body.appendChild(tabla.cloneNode(true));
   const actividades=z.querySelector('.agenda-debajo-horario');
   if(actividades){const tituloActividades=doc.createElement('h2');tituloActividades.textContent='Actividades y ejercicios';doc.body.appendChild(tituloActividades);doc.body.appendChild(actividades.cloneNode(true));}
   const pie=doc.createElement('footer');pie.textContent='C.E.B.G. El Jiral · '+salon+' · Portal 2027';doc.body.appendChild(pie);
   css.onload=()=>{w.focus();w.print()};
   css.onerror=()=>{estado.textContent='No se cargó el diseño del PDF. Recarga la página e inténtalo de nuevo.'};
   doc.close();
  }));
 }).catch(e=>aviso(estado,e));
}
function horario(z,salon,editar,alFinal){
 if(!editar){horarioEstudiante(z,alFinal);return}
 z.replaceChildren();encabezado(z,editar?'Horario de consejería':'Mi horario de clases');
 const estado=$('p',undefined,'con-estado');z.appendChild(estado);
 const herramientas=$('div',undefined,'con-extra-nav');z.appendChild(herramientas);
 const listado=$('div');z.appendChild(listado);
 let registros=[];
 const horas=[['12:20','12:55'],['12:55','13:30'],['13:30','14:05'],['14:05','14:40'],['15:00','15:35'],['15:35','16:10'],['16:10','16:45'],['16:45','17:20']];
 const matriz=()=>{const m=Array.from({length:8},()=>Array(5).fill(''));registros.forEach(r=>{const i=horas.findIndex(h=>h[0]===String(r.hora_inicio).slice(0,5)&&h[1]===String(r.hora_fin).slice(0,5));if(i>=0&&r.dia>=1&&r.dia<=5)m[i][r.dia-1]=r.materia});return m};
 function vista(){listado.replaceChildren();if(!registros.length){listado.appendChild($('p','Aún no se ha publicado el horario.'));return}
 const cont=$('div',undefined,'con-horario-scroll'),tabla=$('table',undefined,'con-horario-tabla'),thead=$('thead'),tr=$('tr');['Hora',...days.slice(1)].forEach(t=>tr.appendChild($('th',t)));thead.appendChild(tr);tabla.appendChild(thead);const tbody=$('tbody'),m=matriz();horas.forEach((h,i)=>{if(i===4){const rr=$('tr'),cc=$('td','☕ RECREO','con-recreo');cc.colSpan=6;rr.appendChild(cc);tbody.appendChild(rr)}const rr=$('tr');rr.appendChild($('th','Hora '+(i+1)));m[i].forEach(x=>rr.appendChild($('td',x)));tbody.appendChild(rr)});tabla.appendChild(tbody);cont.appendChild(tabla);listado.appendChild(cont);
 if(editar){const detalles=$('details',undefined,'con-detalles');detalles.appendChild($('summary','Ver y quitar franjas registradas'));registros.forEach(r=>{const linea=$('div',undefined,'con-linea');linea.appendChild($('span',days[r.dia]+' · '+r.hora_inicio.slice(0,5)+'–'+r.hora_fin.slice(0,5)+' · '+r.materia+(r.docente?' · '+r.docente:'')));linea.appendChild(boton('Quitar',async()=>{if(!confirm('¿Quitar esta franja?'))return;try{await query(db.from('portal2027_horario_grupo').delete().eq('id',r.id));await cargar()}catch(e){aviso(estado,e)}}));detalles.appendChild(linea)});listado.appendChild(detalles)}}
 function jpg(){if(!registros.length){estado.textContent='Primero registre o importe el horario.';return}const scale=2,w=1120,rowH=55,top=180,h=top+10*rowH+65,canvas=document.createElement('canvas');canvas.width=w*scale;canvas.height=h*scale;const ctx=canvas.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);const rect=(x,y,ww,hh,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,ww,hh)},txt=(str,x,y,color,size=16,bold=false)=>{ctx.fillStyle=color;ctx.font=(bold?'bold ':'')+size+'px Arial';ctx.textAlign='center';ctx.fillText(str,x,y)};
 rect(0,0,w,72,'#7e2023');txt('HORARIO DE CLASES · CONSEJERÍA 9C',w/2,46,'white',27,true);txt('C.E.B.G. El Jiral · Portal 2027',w/2,108,'#17343d',20,true);txt('Horario del grupo · Lunes a viernes',w/2,142,'#43535c',16);const cw=[170,190,190,190,190,190],xs=[0,170,360,550,740,930];rect(0,top,w,44,'#a8242d');['Hora',...days.slice(1)].forEach((d,j)=>txt(d,xs[j]+cw[j]/2,top+28,'white',16,true));let y=top+44;const m=matriz();horas.forEach((hours,i)=>{if(i===4){rect(0,y,w,rowH,'#f7a41a');txt('☕ RECREO',w/2,y+34,'white',18,true);y+=rowH}for(let j=0;j<6;j++){rect(xs[j],y,cw[j],rowH,j===0?'#eff2fa':(i%2?'#f7f9fa':'#ffffff'));ctx.strokeStyle='#dce1e5';ctx.strokeRect(xs[j],y,cw[j],rowH);let value=j===0?'Hora '+(i+1):m[i][j-1];if(value.length>23)value=value.slice(0,21)+'…';txt(value,xs[j]+cw[j]/2,y+33,'#1e3039',14,j===0)}y+=rowH});txt('Generado desde Portal 2027',w/2,h-20,'#63747c',13);canvas.toBlob(blob=>{if(!blob){estado.textContent='No se pudo crear la imagen';return}const u=URL.createObjectURL(blob),link=document.createElement('a');link.href=u;link.download='horario-consejeria-9C.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(u),2000)},'image/jpeg',.94)}
 herramientas.appendChild(boton('📷 Descargar horario JPG',jpg));
 if(editar){const descarga=boton('📊 Descargar plantilla Excel',()=>{const url='../plantillas/horario-consejeria-9C.xlsx';const a=document.createElement('a');a.href=url;a.download='horario-consejeria-9C.xlsx';a.click()});herramientas.appendChild(descarga);
 const file=input('file','Importar Excel');file.accept='.xlsx,.xls';file.className='con-importar-archivo';const label=$('label','📥 Importar Excel: ');label.appendChild(file);herramientas.appendChild(label);
 const ayuda=$('p','Edite las materias directamente en la hoja «Horario visual 9C». El portal leerá esa tabla y le pedirá confirmar antes de reemplazar el horario.','con-ayuda');z.appendChild(ayuda);
 file.addEventListener('change',async()=>{const f=file.files&&file.files[0];if(!f)return;try{if(!window.XLSX)throw Error('No se cargó el lector de Excel. Actualice la página.');const bytes=await f.arrayBuffer(),wb=XLSX.read(bytes,{type:'array'}),sheet=undefined;const visual=wb.Sheets['Horario visual 9C'];let rows=[];if(visual){const cells=XLSX.utils.sheet_to_json(visual,{header:1,defval:'',raw:false});const header=cells.findIndex(r=>String(r[0]||'').trim().toLowerCase()==='hora'&&String(r[1]||'').trim().toLowerCase()==='lunes');if(header<0)throw Error('No se encontró la fila Hora / Lunes / Martes en la hoja visual.');for(let i=header+1;i<cells.length;i++){const r=cells[i],franja=String(r[0]||'').trim();if(!franja||/recreo/i.test(franja))continue;const match=franja.match(/(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})/);if(!match&&!/^hora\s*[1-8]$/i.test(franja))continue;const numero=Number((franja.match(/^hora\s*([1-8])$/i)||[])[1]);const rango=numero?horas[numero-1]:null;const inicio=rango?rango[0]:match[1].padStart(2,'0')+':'+match[2],fin=rango?rango[1]:match[3].padStart(2,'0')+':'+match[4];for(let d=1;d<=5;d++){const materia=String(r[d]||'').trim();if(materia)rows.push({Grupo:'9C','Día':['','Lunes','Martes','Miércoles','Jueves','Viernes'][d],Inicio:inicio,Fin:fin,Materia:materia,Profesor:''})}}}else{const sheet=wb.Sheets['Datos para importar']||wb.Sheets[wb.SheetNames[0]];rows=XLSX.utils.sheet_to_json(sheet,{defval:''})} const norm=t=>String(t||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');const toTime=v=>{if(typeof v==='number'){const total=Math.round(v*1440)%1440;return String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0')}const m=String(v).match(/(\d{1,2}):(\d{2})/);return m?m[1].padStart(2,'0')+':'+m[2]:''};const parsed=rows.map((r,i)=>{const get=(...keys)=>{const key=Object.keys(r).find(k=>keys.includes(norm(k)));return key===undefined?'':r[key]};const d=norm(get('dia','día')),dia=days.findIndex((x,i)=>i>0&&norm(x)===d);return {salon_id:salon,dia,hora_inicio:toTime(get('inicio','hora inicio','hora de inicio')),hora_fin:toTime(get('fin','hora fin','hora de fin')),materia:String(get('materia','asignatura')).trim(),docente:String(get('profesor','docente')).trim(),grupo:String(get('grupo')).trim(),linea:i+2}}).filter(x=>x.materia||x.dia);if(!parsed.length)throw Error('No se encontraron materias en el horario visual o en los datos de importación.');const invalid=parsed.filter(x=>x.dia<1||!x.hora_inicio||!x.hora_fin||x.hora_inicio>=x.hora_fin||!x.materia||x.grupo&&!/^9\s*°?\s*c$/i.test(x.grupo));if(invalid.length)throw Error('Revise las filas: '+invalid.map(x=>x.linea).join(', ')+'. Deben corresponder a 9C y tener día, inicio, fin y materia.');if(parsed.length>100)throw Error('El archivo supera las 100 franjas permitidas.');const unique=new Set(parsed.map(x=>x.dia+'|'+x.hora_inicio));if(unique.size!==parsed.length)throw Error('El Excel tiene días y horas de inicio repetidos.');const ok=confirm('Se importará la hoja visual si existe.\nVista previa: '+parsed.length+' franjas para 9C.\n'+parsed.slice(0,8).map(x=>days[x.dia]+' '+x.hora_inicio+' '+x.materia).join('\n')+'\n\n¿Reemplazar el horario actual por este Excel?');if(!ok)return;
 estado.textContent='Importando horario…';const old=registros.map(r=>({salon_id:r.salon_id,dia:r.dia,hora_inicio:r.hora_inicio,hora_fin:r.hora_fin,materia:r.materia,docente:r.docente}));await query(db.from('portal2027_horario_grupo').delete().eq('salon_id',salon));try{for(let i=0;i<parsed.length;i+=40)await query(db.from('portal2027_horario_grupo').insert(parsed.slice(i,i+40).map(({grupo,linea,...r})=>r)))}catch(err){try{await query(db.from('portal2027_horario_grupo').delete().eq('salon_id',salon));if(old.length)await query(db.from('portal2027_horario_grupo').insert(old))}catch(_){/* restoration may require manual review */}throw Error('Falló la importación. Revise el horario antes de repetir: '+err.message)}await cargar();estado.textContent='Horario importado y publicado para el grupo.'}catch(e){aviso(estado,e)}finally{file.value=''}});
 const form=$('form',undefined,'con-compact-form'),dia=$('select');days.slice(1).forEach((d,i)=>{const o=$('option',d);o.value=i+1;dia.appendChild(o)});const inicio=input('time','Hora de inicio'),fin=input('time','Hora de fin'),materia=input('text','Materia'),docente=input('text','Docente');inicio.value='12:20';fin.value='12:55';[dia,inicio,fin,materia,docente].forEach(x=>form.appendChild(x));const guardar=$('button','Agregar franja','boton');guardar.type='submit';form.appendChild(guardar);const details=$('details',undefined,'con-detalles');details.appendChild($('summary','➕ Crear o editar horario manualmente'));details.appendChild(form);z.appendChild(details);form.addEventListener('submit',async ev=>{ev.preventDefault();try{if(!materia.value.trim()||inicio.value>=fin.value)throw Error('Escriba la materia y revise las horas');await query(db.from('portal2027_horario_grupo').insert({salon_id:salon,dia:+dia.value,hora_inicio:inicio.value,hora_fin:fin.value,materia:materia.value.trim(),docente:docente.value.trim()}));materia.value='';docente.value='';await cargar()}catch(e){aviso(estado,e)}})}
 async function cargar(){try{const rows=await query(db.from('portal2027_horario_grupo').select('*').eq('salon_id',salon).order('dia').order('hora_inicio'));registros=rows;vista()}catch(e){aviso(estado,e)}}cargar();
}
function pagos(z,salon){z.replaceChildren();encabezado(z,'Actividades y pagos');const msg=$('p');z.appendChild(msg);const form=$('form',undefined,'con-compact-form'),titulo=input('text','Actividad'),monto=input('number','Monto B/.');monto.min='0';monto.step='.01';const fecha=input('date','Fecha límite');const add=$('button','Crear actividad','boton');add.type='submit';[titulo,monto,fecha,add].forEach(x=>form.appendChild(x));z.appendChild(form);const lista=$('div');z.appendChild(lista);
async function cargar(){try{msg.textContent='';lista.replaceChildren();const [acts,mats]=await Promise.all([query(db.from('portal2027_actividades_consejeria').select('*').eq('salon_id',salon).order('creado_en',{ascending:false})),query(db.from('portal2027_matriculas').select('estudiante_id,estudiante:portal2027_estudiantes(nombres,apellidos)').eq('salon_id',salon))]);for(const a of acts){const card=$('section',undefined,'con-pago-card');card.appendChild($('strong',a.titulo+' · B/.'+Number(a.monto).toFixed(2)));card.appendChild($('p','Fecha límite: '+(a.fecha_limite||'Sin fecha')));const registros=await query(db.from('portal2027_pagos_consejeria').select('estudiante_id,abono').eq('actividad_id',a.id));const map=new Map(registros.map(x=>[x.estudiante_id,Number(x.abono)]));mats.sort((x,y)=>(x.estudiante?.apellidos||'').localeCompare(y.estudiante?.apellidos||'','es')).forEach(m=>{const fila=$('div',undefined,'con-linea');const paid=map.get(m.estudiante_id)||0;fila.appendChild($('span',(m.estudiante?.apellidos||'')+', '+(m.estudiante?.nombres||'')+' · '+(paid>=a.monto?'Pagó':paid>0?'Abono':'Pendiente')+' · Saldo B/.'+Math.max(0,a.monto-paid).toFixed(2)));const inp=input('number','Abono acumulado B/.');inp.min='0';inp.max=String(a.monto);inp.step='.01';inp.value=String(paid);inp.className='con-monto';fila.appendChild(inp);fila.appendChild(boton('Guardar',async()=>{try{const n=Number(inp.value);if(!Number.isFinite(n)||n<0||n>Number(a.monto))throw Error('El abono debe estar entre 0 y el monto total');await query(db.from('portal2027_pagos_consejeria').upsert({actividad_id:a.id,estudiante_id:m.estudiante_id,abono:n},{onConflict:'actividad_id,estudiante_id'}));await cargar()}catch(e){aviso(msg,e)}}));card.appendChild(fila)});card.appendChild(boton('Eliminar actividad',async()=>{if(!confirm('¿Eliminar actividad y todos sus pagos?'))return;try{await query(db.from('portal2027_actividades_consejeria').delete().eq('id',a.id));await cargar()}catch(e){aviso(msg,e)}}));lista.appendChild(card)}if(!acts.length)lista.appendChild($('p','No hay actividades registradas.'))}catch(e){aviso(msg,e)}}
form.addEventListener('submit',async ev=>{ev.preventDefault();try{if(!titulo.value.trim()||monto.value==='')throw Error('Indique actividad y monto');await query(db.from('portal2027_actividades_consejeria').insert({salon_id:salon,titulo:titulo.value.trim(),monto:Number(monto.value),fecha_limite:fecha.value||null}));titulo.value='';monto.value='';await cargar()}catch(e){aviso(msg,e)}});cargar()}

function actividadesGenerales(z,salon){
 z.replaceChildren();encabezado(z,'📋 Actividades para estudiantes');
 z.appendChild($('p','Cree actividades para todo el grupo. Puede publicarlas u ocultarlas sin eliminarlas.'));
 const form=$('form',undefined,'con-compact-form'),titulo=input('text','Título de la actividad'),descripcion=$('textarea'),enlace=input('url','Enlace opcional (https://...)'),fecha=input('date','Fecha límite opcional'),publicar=$('input');
 descripcion.placeholder='Instrucciones para los estudiantes';descripcion.setAttribute('aria-label','Instrucciones');descripcion.rows=3;publicar.type='checkbox';publicar.checked=true;
 const linea=$('label');linea.appendChild(publicar);linea.appendChild(document.createTextNode(' Visible para los estudiantes'));
 const guardar=$('button','➕ Publicar actividad','boton');guardar.type='submit';[titulo,descripcion,enlace,fecha,linea,guardar].forEach(e=>form.appendChild(e));z.appendChild(form);
 const estado=$('p');z.appendChild(estado);const lista=$('div');z.appendChild(lista);
 async function cargar(){try{lista.replaceChildren();const acts=await query(db.from('portal2027_actividades_generales').select('*').eq('salon_id',salon).order('creado_en',{ascending:true}));acts.forEach((a,i)=>{const c=$('section',undefined,'con-pago-card');c.appendChild($('strong','Actividad '+(i+1)+' · '+a.titulo));c.appendChild($('p',a.descripcion||''));c.appendChild($('p',a.visible?'🟢 Publicada':'⚪ Oculta'));const actions=$('div',undefined,'con-extra-nav');actions.appendChild(boton(a.visible?'Ocultar':'Publicar',async()=>{try{await query(db.from('portal2027_actividades_generales').update({visible:!a.visible}).eq('id',a.id));await cargar()}catch(e){aviso(estado,e)}}));actions.appendChild(boton('Editar',()=>{titulo.value=a.titulo;descripcion.value=a.descripcion||'';enlace.value=a.enlace||'';fecha.value=a.fecha_limite||'';publicar.checked=a.visible;form.dataset.editar=a.id;guardar.textContent='Guardar cambios';form.scrollIntoView({behavior:'smooth',block:'center'})}));actions.appendChild(boton('Eliminar',async()=>{if(!confirm('¿Eliminar esta actividad?'))return;try{await query(db.from('portal2027_actividades_generales').delete().eq('id',a.id));await cargar()}catch(e){aviso(estado,e)}}));c.appendChild(actions);lista.appendChild(c)});if(!acts.length)lista.appendChild($('p','Todavía no hay actividades generales.'))}catch(e){aviso(estado,e)}}
 form.addEventListener('submit',async ev=>{ev.preventDefault();try{if(!titulo.value.trim())throw Error('Escriba el título');const datos={titulo:titulo.value.trim(),descripcion:descripcion.value.trim(),enlace:enlace.value.trim()||null,fecha_limite:fecha.value||null,visible:publicar.checked};if(datos.enlace&&!/^https:\/\//i.test(datos.enlace))throw Error('El enlace debe comenzar con https://');if(form.dataset.editar){await query(db.from('portal2027_actividades_generales').update(datos).eq('id',form.dataset.editar))}else{await query(db.from('portal2027_actividades_generales').insert({...datos,salon_id:salon}))}form.reset();publicar.checked=true;delete form.dataset.editar;guardar.textContent='➕ Publicar actividad';estado.textContent='Actividad guardada correctamente.';await cargar()}catch(e){aviso(estado,e)}});cargar();
}
P.renderConsejeriaExtra=function(z,salon){const nav=$('div',undefined,'con-extra-nav'),c=$('div');z.appendChild(nav);z.appendChild(c);[['horario','🗓️ Horario del grupo'],['generales','📋 Actividades para estudiantes'],['pagos','💰 Actividades y pagos']].forEach(([id,label])=>nav.appendChild(boton(label,()=>{if(id==='horario')horario(c,salon,true);else if(id==='generales')actividadesGenerales(c,salon);else pagos(c,salon)})));horario(c,salon,true)};
P.renderConsejeriaEstudianteExtra=async function(z){
 const sec=$('section',undefined,'bloque agenda-estudiante-nueva');sec.appendChild($('h2','Mi horario y actividades'));z.appendChild(sec);
 const estado=$('p');sec.appendChild(estado);
 try{
  const mats=await query(db.from('portal2027_matriculas').select('salon_id,estudiante_id,anio_id,anio:portal2027_anios(anio)'));
  mats.sort((a,b)=>(b.anio?.anio||0)-(a.anio?.anio||0));if(!mats.length){estado.textContent='No hay un salón asignado.';return}
  const m=mats[0],tabs=$('div',undefined,'con-extra-nav'),body=$('div');sec.append(tabs,body);
  function mostrarHorario(){horario(body,m.salon_id,false,function(destino){const panel=$('div',undefined,'agenda-debajo-horario');destino.appendChild(panel);actividades(panel);});}
  tabs.appendChild(boton('🗓️ Mi horario',mostrarHorario));
  async function actividades(destino){
   const salida=destino instanceof HTMLElement?destino:body;salida.replaceChildren();salida.appendChild($('h3','Mis tareas con nota'));const mensaje=$('p','Cargando tareas con nota…');salida.appendChild(mensaje);
   try{
    const trimestres=await query(db.from('portal2027_trimestres').select('id,numero').eq('anio_id',m.anio_id).order('numero'));
    const listas=await Promise.all(trimestres.map(async tr=>{
     const datos=await query(db.rpc('portal2027_mis_unidades',{p_trimestre:tr.id}));
     let notas=[];try{notas=await query(db.rpc('portal2027_mis_rubricas',{p_trimestre:tr.id}))}catch(e){console.warn('Notas no disponibles',e)}
     const calificaciones=new Map(notas.map(n=>[n.tarea_id,n.nota]));
     const materias=(datos.materias||[]).flatMap(mat=>{
      const grupos=new Map(),salida=[];
      for(const t of (mat.tareas||[])){
       const match=/^DUELO2027:/.test(t.instrucciones||'')&&/^(.*) · (\d+)\. (.+)$/.exec(t.titulo||'');
       if(match){const clave=t.clase_id+'|'+match[1];if(!grupos.has(clave)){const grupo={...t,titulo:match[1],etapas:[]};grupos.set(clave,grupo);salida.push(grupo)}grupos.get(clave).etapas.push(t)}
       else salida.push(t);
      }
      return salida.filter(t=>t.vale_nota&&!/^DUELO2027:\s*PRACTICA/i.test(t.instrucciones||'')).map(t=>{
       const etapas=t.etapas||[t],calificadas=etapas.every(x=>calificaciones.get(x.id)!=null),entregadas=etapas.every(x=>!!x.entrega);
       return {...t,materia:mat.materia,trimestre:tr.numero,bono:!!(P.clases&&P.clases.esBono&&P.clases.esBono(t)),estado:calificadas?'Calificada':entregadas?'Entregada':'Pendiente'};
      });
     });
     let escritos=[];try{escritos=await query(db.rpc('portal2027_mis_ejercicios_escritos',{p_trimestre:tr.id}))}catch(e){console.warn('Fechas de ejercicios escritos no disponibles',e)}
     let notasEscritas=[];try{const reporte=await query(db.rpc('portal2027_mis_notas_completas',{p_trimestre:tr.id}));notasEscritas=(reporte.materias||[])}catch(e){console.warn('Notas de ejercicios escritos no disponibles',e)}
     const ejercicios=(datos.materias||[]).flatMap(mat=>{
      const clases=[...new Set((mat.plan||[]).map(c=>Number(c.numero)).filter(n=>n>=2&&n<=10).map(n=>Math.floor(n/2)))];
      const notasMateria=notasEscritas.find(x=>x.asignacion_id===mat.asignacion_id);
      const evaluaciones=(notasMateria?.evaluaciones||[]).filter(e=>e.categoria==='ejercicio_escrito');
      return clases.map(numero=>{
       const evaluacion=evaluaciones.find(e=>Number(e.semana)>=numero*2&&Number(e.semana)<=numero*2+1)
         ||evaluaciones.find(e=>new RegExp('^Ejercicio\\s+'+numero+'\\b','i').test(e.tema||''))
         ||evaluaciones[numero-1];
       const fecha=escritos.find(e=>e.id===evaluacion?.id)
         ||escritos.find(e=>e.materia===mat.materia&&new RegExp('^Ejercicio escrito\\s+'+numero+'\\b','i').test(e.titulo||''));
       return {id:evaluacion?.id||'escrito-'+mat.asignacion_id+'-'+numero,titulo:'Ejercicio escrito · Clase '+numero,
        materia:mat.materia,trimestre:tr.numero,fecha_limite:fecha?.fecha_limite||null,bono:false,
        estado:evaluacion?.valor!=null||fecha?.valor!=null?'Calificada':'Pendiente',escrito:true};
      });
     });
     return materias.concat(ejercicios);
    }));
    const tareas=listas.flat();mensaje.textContent='';salida.dataset.ready='1';
    const ahora=typeof P.instanteAcademico==='function'?P.instanteAcademico():Date.now();
    function plazo(t){if(!t.fecha_limite)return '';const fin=new Date(String(t.fecha_limite).slice(0,10)+'T23:59:59-05:00').getTime();if(!Number.isFinite(fin))return '';const dias=Math.ceil((fin-ahora)/86400000);return dias<0?'Venció hace '+Math.abs(dias)+' día'+(Math.abs(dias)===1?'':'s'):dias===0?'Vence hoy':'Faltan '+dias+' día'+(dias===1?'':'s');}
    function tituloUniforme(t){let v=String(t||'').trim().replace(/\s+/g,' ');if(v===v.toLocaleUpperCase('es'))v=v.toLocaleLowerCase('es');return v.charAt(0).toLocaleUpperCase('es')+v.slice(1);}
    const orden={Pendiente:0,Entregada:1,Calificada:2};tareas.sort((a,b)=>orden[a.estado]-orden[b.estado]||((a.fecha_limite||'9999').localeCompare(b.fecha_limite||'9999'))||a.titulo.localeCompare(b.titulo,'es'));
    for(const bono of [false,true]){
     const bloque=$('section',undefined,'agenda-categoria'+(bono?' agenda-bonos':''));bloque.appendChild($('h3',(bono?'⭐ Bonos opcionales':'Tareas obligatorias')+' ('+tareas.filter(t=>t.bono===bono).length+')'));
     for(const etiqueta of ['Pendiente','Entregada','Calificada']){
      const grupo=tareas.filter(t=>t.bono===bono&&t.estado===etiqueta);
      if(!grupo.length)continue;
      const seccion=$('div',undefined,'agenda-tareas-grupo'+(!bono?' agenda-obligatorias':''));seccion.appendChild($('h4',(etiqueta==='Pendiente'?'Pendientes':etiqueta+'s')+' ('+grupo.length+')'));
      grupo.forEach(t=>{const fila=$('div',undefined,'agenda-tarea-fila');fila.appendChild($('strong',tituloUniforme(t.titulo)));const restante=etiqueta==='Pendiente'?plazo(t):'';if(restante)fila.appendChild($('small',restante,'agenda-plazo'));seccion.appendChild(fila)});bloque.appendChild(seccion);
     }
     if(!bloque.querySelector('.agenda-tareas-grupo'))bloque.appendChild($('p','No hay actividades en esta sección.'));
     salida.appendChild(bloque);
    }
   }catch(e){aviso(mensaje,e)}
  }
  tabs.appendChild(boton('📋 Mis actividades',()=>actividades()));mostrarHorario();
 }catch(e){aviso(estado,e)}
};
})();
