begin;
create table if not exists public.portal2027_cedulas_privadas (
 estudiante_id uuid primary key references public.portal2027_estudiantes(id) on delete cascade,
 cedula_cifrada bytea not null
);
alter table public.portal2027_cedulas_privadas enable row level security;
revoke all on public.portal2027_cedulas_privadas from public,anon,authenticated;
create or replace function public.portal2027_guardar_cedula_privada(p_id uuid,p_cedula text) returns void
language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare k text; c text;
begin
 c:=upper(regexp_replace(coalesce(p_cedula,''),'[^a-zA-Z0-9]','','g'));
 if length(c) not between 6 and 30 then raise exception 'Cédula inválida'; end if;
 select llave into strict k from public.portal2027_inscripcion_control where id=1;
 insert into public.portal2027_cedulas_privadas values(p_id,extensions.pgp_sym_encrypt(c,k))
 on conflict(estudiante_id) do update set cedula_cifrada=excluded.cedula_cifrada;
end $$;
create or replace function public.portal2027_ver_cedula_privada(p_id uuid) returns text
language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin
 if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if;
 return (select extensions.pgp_sym_decrypt(p.cedula_cifrada,c.llave) from public.portal2027_cedulas_privadas p cross join public.portal2027_inscripcion_control c where p.estudiante_id=p_id and c.id=1);
end $$;
revoke all on function public.portal2027_guardar_cedula_privada(uuid,text),public.portal2027_ver_cedula_privada(uuid) from public,anon,authenticated;
grant execute on function public.portal2027_guardar_cedula_privada(uuid,text) to service_role;
grant execute on function public.portal2027_ver_cedula_privada(uuid) to authenticated;
create or replace function public.portal2027_inscripcion_finalizar(p_id uuid,p_uid uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.portal2027_inscripciones%rowtype; d jsonb; a uuid; salon uuid;
begin
 select * into strict i from public.portal2027_inscripciones where id=p_id for update;
 d:=i.datos;
 select s.anio_id,s.id into strict a,salon from public.portal2027_salones s join public.portal2027_anios y on y.id=s.anio_id where y.anio=2027 and s.grado=d->>'grado' and s.seccion=d->>'seccion';
 insert into public.portal2027_estudiantes(id,codigo,nombres,apellidos,sexo,correo_estudiante,nombre_acudiente,telefono_acudiente,telefono_estudiante,usuario_id,invitado_en,foto_ruta)
 values(p_id,'REG2027-'||p_id::text,d->>'nombres',d->>'apellidos',d->>'sexo',nullif(lower(trim(d->>'correo_estudiante')),''),d->>'nombre_acudiente',d->>'telefono_acudiente',d->>'telefono_estudiante',p_uid,now(),p_id::text||'/foto');
 insert into public.portal2027_inscripcion_huellas values(i.huella,p_id);
 insert into public.portal2027_matriculas(estudiante_id,anio_id,salon_id,estado) values(p_id,a,salon,'activo');
 insert into public.portal2027_roles_usuario(usuario_id,rol) values(p_uid,'estudiante');
 perform public.portal2027_inscripcion_calificar_interna(p_id);
 insert into public.portal2027_cedulas_privadas values(p_id,i.cedula_cifrada) on conflict(estudiante_id) do update set cedula_cifrada=excluded.cedula_cifrada;
 delete from public.portal2027_inscripciones where id=p_id;
end $$;
notify pgrst,'reload schema';
commit;
