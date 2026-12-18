(function(){'use strict';
 const db=window.portal2027?.db, destino=document.getElementById('grupos'),estado=document.getElementById('estado');
 const el=(tag,text,parent)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n};
 const bucket=db?.storage.from('portal2027-horarios');
 async function mostrar(){
  const sesion=await db.auth.getSession();
  if(!sesion.data.session){estado.textContent='Inicia sesión en el portal del profesor.';return}
  const r=await db.rpc('portal2027_horarios_listar');
  if(r.error){estado.textContent='No se pudieron cargar los grupos. Comprueba que ejecutaste la migración 0160.';return}
  const grupos=(r.data||[]).filter(x=>x.puede_editar);
  estado.textContent=grupos.length?'Elige un archivo para cada grupo. Máximo 10 MB.':'No tienes grupos asignados para 2027.';
  destino.replaceChildren();
  const seleccionado=new URLSearchParams(location.search).get('asignacion');
  grupos.forEach(x=>{
   const card=el('article',null,destino);if(x.asignacion_id===seleccionado)card.classList.add('seleccionado');el('h2',x.salon+' · '+x.materia,card);
   const actual=el('p',x.archivo_nombre?'Publicado: '+x.archivo_nombre:'Aún no hay horario publicado.',card);
   const entrada=el('input',null,card);entrada.type='file';entrada.accept='.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp';entrada.setAttribute('aria-label','Archivo del horario de '+x.salon);
   const guardar=el('button','Publicar horario',card);guardar.type='button';
   const quitar=el('button','Retirar horario',card);quitar.type='button';quitar.hidden=!x.archivo_ruta;
   const aviso=el('p',null,card);aviso.setAttribute('role','status');
   guardar.onclick=async()=>{
    const archivo=entrada.files?.[0];if(!archivo){aviso.textContent='Selecciona un archivo.';return}
    const tipos={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
    const ext=tipos[archivo.type];if(!ext||archivo.size>10*1024*1024){aviso.textContent='Usa PDF, JPG, PNG o WebP de hasta 10 MB.';return}
    guardar.disabled=true;aviso.textContent='Subiendo horario…';
    const ruta=x.asignacion_id+'/'+crypto.randomUUID()+'.'+ext;
    try{
     const subida=await bucket.upload(ruta,archivo,{contentType:archivo.type,upsert:false});if(subida.error)throw subida.error;
     const registro=await db.rpc('portal2027_horario_publicar',{p_asignacion:x.asignacion_id,p_ruta:ruta,p_nombre:archivo.name.slice(0,150)});
     if(registro.error){await bucket.remove([ruta]);throw registro.error}
     const anterior=x.archivo_ruta;x.archivo_ruta=ruta;actual.textContent='Publicado: '+archivo.name;quitar.hidden=false;entrada.value='';aviso.textContent='Horario publicado para '+x.salon+'.';
     if(anterior&&anterior!==ruta)await bucket.remove([anterior]);
    }catch(e){aviso.textContent='No se pudo publicar: '+(e.message||'error desconocido')}
    guardar.disabled=false;
   };
   quitar.onclick=async()=>{
    if(!confirm('¿Retirar el horario de '+x.salon+'?'))return;
    quitar.disabled=true;const r=await db.rpc('portal2027_horario_retirar',{p_asignacion:x.asignacion_id});
    if(r.error)aviso.textContent='No se pudo retirar: '+r.error.message;
    else{const ruta=x.archivo_ruta;x.archivo_ruta=null;actual.textContent='Aún no hay horario publicado.';quitar.hidden=true;aviso.textContent='Horario retirado.';if(ruta)await bucket.remove([ruta])}
    quitar.disabled=false;
   };
  });
 }
 if(db)mostrar();else estado.textContent='No se pudo conectar al portal.';
})();
