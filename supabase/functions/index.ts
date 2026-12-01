import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { comprobarSolicitudPortal, comprobarAdministradorPortal, responderPortal as responder } from '../_shared/portal2027-seguridad.ts';
Deno.serve(async req=>{
 const rechazo=comprobarSolicitudPortal(req); if(rechazo)return rechazo;
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const permiso=await comprobarAdministradorPortal(req,db);if(permiso.respuesta)return permiso.respuesta;
 try{
 const b=await req.json(); const id=String(b.estudiante_id||'');const ced=String(b.cedula||'').replace(/[^A-Za-z0-9]/g,'').toUpperCase();
 if(!/^[0-9a-f-]{36}$/i.test(id)||!/^[A-Z0-9]{6,30}$/.test(ced))return responder({error:'Datos inválidos'},400);
 const {data:e,error:ee}=await db.from('portal2027_estudiantes').select('usuario_id').eq('id',id).single();if(ee||!e?.usuario_id)return responder({error:'Cuenta no vinculada'},400);
 const reserva=await db.rpc('portal2027_reservar_cedula_corregida',{p_id:id,p_cedula:ced});if(reserva.error)return responder({error:'No se pudo reservar la cédula; compruebe duplicados'},400);
 const cambio=await db.auth.admin.updateUserById(e.usuario_id,{password:ced});if(cambio.error)return responder({error:'No se pudo cambiar la contraseña'},500);
 const guardado=await db.rpc('portal2027_guardar_cedula_privada',{p_id:id,p_cedula:ced});if(guardado.error)return responder({error:'Contraseña cambiada, pero no se guardó la cédula visible. Repita la operación.'},500);
 return responder({ok:true});
 }catch{return responder({error:'No se pudo completar la operación'},500);}
});
