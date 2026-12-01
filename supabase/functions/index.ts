import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { comprobarSolicitudPortal, comprobarAdministradorPortal, responderPortal as responder } from '../_shared/portal2027-seguridad.ts';
Deno.serve(async req => {
 const rechazo=comprobarSolicitudPortal(req); if(rechazo)return rechazo;
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const permiso=await comprobarAdministradorPortal(req,db); if(permiso.respuesta)return permiso.respuesta;
 if(!permiso.usuario)return responder({error:'Inicie sesión'},401);
 try {
  const raw=await req.text(); if(raw.length>2000)return responder({error:'Solicitud inválida'},400);
  const b=JSON.parse(raw); const id=String(b.estudiante_id||''); const ced=String(b.cedula||'');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||!/^[A-Z0-9]{6,30}$/.test(ced))return responder({error:'Datos inválidos'},400);
  const {data:f,error:ef}=await db.from('portal2027_estudiantes').select('usuario_id').eq('id',id).single();
  if(ef||!f?.usuario_id)return responder({error:'Estudiante sin cuenta vinculada'},400);
  const {data:roles,error:er}=await db.from('portal2027_roles_usuario').select('rol').eq('usuario_id',f.usuario_id);
  if(er||!roles?.length||roles.some(r=>r.rol!=='estudiante'))return responder({error:'La cuenta no es exclusivamente estudiantil'},403);
  const reserva=await db.rpc('portal2027_reservar_cedula_corregida',{p_id:id,p_cedula:ced});
  if(reserva.error)return responder({error:'No se pudo reservar la cédula. Compruebe si está duplicada o si se ejecutó el SQL.'},400);
  const cambio=await db.auth.admin.updateUserById(f.usuario_id,{password:ced});
  if(cambio.error)return responder({error:'No se pudo cambiar la contraseña. La cédula queda reservada para este estudiante; puede reintentar.'},500);
  return responder({ok:true});
 }catch{return responder({error:'No se pudo confirmar el cambio de acceso'},500);}
});
