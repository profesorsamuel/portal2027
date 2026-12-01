begin;
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.portal2027_inscripcion_control (id int primary key check(id=1), codigo text, llave text not null);
insert into public.portal2027_inscripcion_control values (1,null,encode(extensions.gen_random_bytes(32),'hex')) on conflict do nothing;
create table if not exists public.portal2027_inscripciones (id uuid primary key default gen_random_uuid(), creado timestamptz default now(), datos jsonb not null, cedula_cifrada bytea not null, huella text not null unique, foto text not null);
alter table public.portal2027_inscripcion_control enable row level security;
alter table public.portal2027_inscripciones enable row level security;
revoke all on public.portal2027_inscripcion_control, public.portal2027_inscripciones from public, anon, authenticated;
create or replace function public.portal2027_inscripcion_config(p_accion text default 'ver') returns text language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare c text; begin
if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if;
if p_accion='abrir' then update public.portal2027_inscripcion_control set codigo=encode(extensions.gen_random_bytes(8),'hex') where id=1;
elsif p_accion='cerrar' then update public.portal2027_inscripcion_control set codigo=null where id=1; end if;
select codigo into c from public.portal2027_inscripcion_control where id=1; return c; end $$;
create or replace function public.portal2027_inscripcion_enviar(p_codigo text,p_datos jsonb,p_cedula text,p_foto text) returns void language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare c public.portal2027_inscripcion_control%rowtype; d jsonb; ced text; begin
select * into c from public.portal2027_inscripcion_control where id=1;
if c.codigo is null or p_codigo is distinct from c.codigo then raise exception 'Inscripción cerrada o código incorrecto'; end if;
ced:=upper(regexp_replace(coalesce(p_cedula,''),'[^a-zA-Z0-9]','','g'));
if length(ced) not between 6 and 30 or length(p_datos::text)>3000 or p_datos is null or p_datos->>'permiso' is distinct from 'true' then raise exception 'Datos inválidos'; end if;
if coalesce(trim(p_datos->>'nombres'),'')='' or coalesce(trim(p_datos->>'apellidos'),'')='' or coalesce(p_datos->>'sexo','') not in ('F','M') or coalesce(trim(p_datos->>'nombre_acudiente'),'')='' or coalesce(trim(p_datos->>'telefono_acudiente'),'')='' then raise exception 'Complete los datos obligatorios'; end if;
if not exists(select 1 from public.portal2027_salones s join public.portal2027_anios a on a.id=s.anio_id where a.anio=2027 and s.grado=p_datos->>'grado' and s.seccion=p_datos->>'seccion') then raise exception 'Salón no disponible'; end if;
if p_foto is null or length(p_foto)>700000 or p_foto !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$' then raise exception 'Foto JPEG inválida'; end if;
d:=jsonb_build_object('nombres',trim(p_datos->>'nombres'),'apellidos',trim(p_datos->>'apellidos'),'sexo',p_datos->>'sexo','grado',p_datos->>'grado','seccion',p_datos->>'seccion','correo_estudiante',p_datos->>'correo_estudiante','nombre_acudiente',p_datos->>'nombre_acudiente','telefono_acudiente',p_datos->>'telefono_acudiente','anio_lectivo','2027','estado','activo');
insert into public.portal2027_inscripciones(datos,cedula_cifrada,huella,foto) values(d,extensions.pgp_sym_encrypt(ced,c.llave),encode(extensions.hmac(ced,c.llave,'sha256'),'hex'),p_foto);
exception when unique_violation then raise exception 'Ya existe una solicitud pendiente con esa cédula'; end $$;
create or replace function public.portal2027_inscripcion_lista() returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$ begin
if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if;
return coalesce((select jsonb_agg(jsonb_build_object('id',id,'datos',datos,'creado',creado) order by creado) from public.portal2027_inscripciones),'[]'::jsonb); end $$;
create or replace function public.portal2027_inscripcion_detalle(p_id uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$ begin
if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if;
return (select jsonb_build_object('datos',i.datos,'foto',i.foto,'cedula',extensions.pgp_sym_decrypt(i.cedula_cifrada,c.llave)) from public.portal2027_inscripciones i cross join public.portal2027_inscripcion_control c where i.id=p_id and c.id=1); end $$;
create or replace function public.portal2027_inscripcion_quitar(p_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if; delete from public.portal2027_inscripciones where id=p_id; end $$;
revoke all on function public.portal2027_inscripcion_config(text),public.portal2027_inscripcion_enviar(text,jsonb,text,text),public.portal2027_inscripcion_lista(),public.portal2027_inscripcion_detalle(uuid),public.portal2027_inscripcion_quitar(uuid) from public,anon,authenticated;
grant execute on function public.portal2027_inscripcion_enviar(text,jsonb,text,text) to anon,authenticated;
grant execute on function public.portal2027_inscripcion_config(text),public.portal2027_inscripcion_lista(),public.portal2027_inscripcion_detalle(uuid),public.portal2027_inscripcion_quitar(uuid) to authenticated;
commit;
