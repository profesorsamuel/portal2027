import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { comprobarSolicitudPortal, responderPortal as responder } from '../_shared/portal2027-seguridad.ts';
import { consumirIntentoPortal } from '../_shared/portal2027-intentos.ts';
Deno.serve(async req => {
 const rechazo=comprobarSolicitudPortal(req); if(rechazo)return rechazo;
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const ip=(req.headers.get('x-forwarded-for')||'').split(',').pop()?.trim();
 if(!ip || !/^[0-9a-f:.]+$/i.test(ip))return responder({error:'Conexión no verificable'},503);
 const limite=await consumirIntentoPortal(db,'buscar_ip','inscripcion:'+ip);if(limite)return limite;
 let id:string|undefined, uid:string|undefined; let subida=false; let finalizando=false;
 try {
 const raw=await req.text();if(raw.length>710000)return responder({error:'Solicitud demasiado grande'},400);
 const b=JSON.parse(raw);const ced=String(b.p_cedula||'').replace(/[^A-Za-z0-9]/g,'').toUpperCase();
 const reserva=await db.rpc('portal2027_inscripcion_reservar',{p_datos:b.p_datos,p_cedula:ced,p_foto:b.p_foto});
 if(reserva.error)return responder({error:reserva.error.message},400);id=reserva.data;
 if(!id)throw Error('Reserva no disponible');
 const foto=Uint8Array.from(atob(b.p_foto.split(',')[1]),c=>c.charCodeAt(0));
 const f=await db.storage.from('portal2027-fotos').upload(id+'/foto',foto,{contentType:'image/jpeg',upsert:false});if(f.error)throw f.error;subida=true;
 const u=await db.auth.admin.createUser({email:('REG2027-'+id).toLowerCase().replace(/[^a-z0-9]/g,'')+'@estudiantes.portal2027.app',password:ced,email_confirm:true,user_metadata:{nombres:b.p_datos.nombres,apellidos:b.p_datos.apellidos}});
 if(u.error||!u.data.user)throw Error('No se pudo crear acceso');uid=u.data.user.id;
 finalizando=true;
 const fin=await db.rpc('portal2027_inscripcion_finalizar',{p_id:id,p_uid:uid});
 if(fin.error){if(fin.error.code && /^[0-9A-Z]{5}$/.test(fin.error.code))finalizando=false;throw fin.error;}
 return responder({ok:true});
 }catch(_e){
 // Ante resultado incierto de la transacción, no borrar una cuenta posiblemente matriculada.
 if(!finalizando){if(uid)await db.auth.admin.deleteUser(uid);if(subida&&id)await db.storage.from('portal2027-fotos').remove([id+'/foto']);if(id)await db.from('portal2027_inscripciones').delete().eq('id',id);}
 return responder({error:'No se pudo completar la inscripción. Consulte al administrador antes de repetir.'},500);
 }
});
