-- Ejecutar una vez desde SQL Editor. No borra entregas al instalar.
begin;
create table if not exists public.portal2027_retiros_adjuntos (
 ruta text primary key, objeto uuid, usuario uuid not null, entrega uuid not null,
 retirado_en timestamptz not null default now()
);
alter table public.portal2027_retiros_adjuntos enable row level security;
revoke all on public.portal2027_retiros_adjuntos from public,anon,authenticated;

-- Una ruta retirada no puede volver a usarse desde una pestaña antigua.
create or replace function public.portal2027_verificar_ruta_retirada()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if exists (select 1 from public.portal2027_retiros_adjuntos r
   where r.ruta=new.archivo_ruta or r.ruta in
   (select x->>'ruta' from jsonb_array_elements(new.archivos) x))
 then raise exception 'Archivo retirado. Selecciona el archivo de nuevo.'; end if;
 return new;
end $$;
revoke all on function public.portal2027_verificar_ruta_retirada() from public,anon,authenticated;
drop trigger if exists portal2027_validar_retiro on public.portal2027_entregas;
create trigger portal2027_validar_retiro before insert or update of archivos,archivo_ruta
on public.portal2027_entregas for each row execute function public.portal2027_verificar_ruta_retirada();

create or replace function public.portal2027_retirar_mi_archivo(
 p_tarea uuid,p_entrega uuid,p_version integer,p_ruta text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare t record; en record; mat uuid; restantes jsonb; obj uuid; u uuid:=auth.uid();
begin
 if u is null then raise exception 'Sin sesión'; end if;
 select * into t from public.portal2027_tareas where id=p_tarea for share;
 if not found or t.publicada is not true or t.eliminada_en is not null then raise exception 'Tarea no disponible'; end if;
 mat:=public.portal2027_mi_matricula_en_asignacion(t.asignacion_id);
 if mat is null or p_ruta is null or p_ruta !~ ('^'||p_tarea::text||'/'||mat::text||'/[^/]+$')
 or split_part(p_ruta,'/',3) in ('.','..') then raise exception 'Archivo ajeno'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tarea::text||'/'||mat::text,0));
 select * into en from public.portal2027_entregas
 where tarea_id=p_tarea and matricula_id=mat and id=p_entrega for update;
 if not found or en.version is distinct from p_version then raise exception 'CONFLICTO de versión'; end if;
 if en.estado is distinct from 'entregada' or en.revisada_en is not null or en.nota_profesor is not null
 or public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id)
 or exists(select 1 from public.portal2027_tareas_desglose d
   join public.portal2027_registros_semana r on r.evaluacion_id=d.evaluacion_id and r.grupo=d.grupo
   where d.tarea_id=t.id and r.matricula_id=mat and r.valor is not null)
 or exists(select 1 from public.portal2027_notas where evaluacion_id=t.evaluacion_id and matricula_id=mat and valor is not null)
 then raise exception 'PROTEGIDA'; end if;
 if not exists(select 1 from jsonb_array_elements(en.archivos) a where a->>'ruta'=p_ruta)
 then raise exception 'Archivo no encontrado'; end if;
 select coalesce(jsonb_agg(a order by pos),'[]'::jsonb) into restantes
 from jsonb_array_elements(en.archivos) with ordinality as lista(a,pos)
 where a->>'ruta' is distinct from p_ruta;
 select id into obj from storage.objects where bucket_id='portal2027-entregas' and name=p_ruta;
 insert into public.portal2027_retiros_adjuntos(ruta,objeto,usuario,entrega) values(p_ruta,obj,u,en.id);
 if jsonb_array_length(restantes)=0 then
   delete from public.portal2027_entregas where id=en.id;
 else
   update public.portal2027_entregas set archivos=restantes,archivo_ruta=restantes->0->>'ruta',
     archivo_nombre=restantes->0->>'nombre',version=version+1 where id=en.id;
 end if;
 return jsonb_build_object('restantes',jsonb_array_length(restantes),'en_storage',obj is not null);
end $$;
revoke all on function public.portal2027_retirar_mi_archivo(uuid,uuid,integer,text) from public,anon;
grant execute on function public.portal2027_retirar_mi_archivo(uuid,uuid,integer,text) to authenticated;

-- Storage solo permite al titular quitar el objeto exacto ya retirado de su entrega.
create or replace function public.portal2027_objeto_retirado(p_objeto uuid,p_ruta text)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.portal2027_retiros_adjuntos r
 where r.usuario=auth.uid() and r.objeto=p_objeto and r.ruta=p_ruta)
$$;
revoke all on function public.portal2027_objeto_retirado(uuid,text) from public,anon;
grant execute on function public.portal2027_objeto_retirado(uuid,text) to authenticated;
drop policy if exists portal2027_quitar_mi_retiro on storage.objects;
create policy portal2027_quitar_mi_retiro on storage.objects for delete to authenticated
using (bucket_id='portal2027-entregas' and public.portal2027_objeto_retirado(id,name));
commit;
