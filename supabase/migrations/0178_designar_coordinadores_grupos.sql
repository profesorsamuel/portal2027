-- Solo estudiantes designados por el docente pueden iniciar un grupo nuevo.
-- Los líderes de grupos ya existentes conservan sus permisos e integrantes.
begin;
create table public.portal2027_coordinadores_clase (
 clase_id uuid not null references public.portal2027_plan_clases(id) on delete restrict,
 estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete restrict,
 creado_en timestamptz not null default now(), primary key(clase_id,estudiante_id)
);
create table public.portal2027_coordinadores_escena (
 salon_id uuid not null references public.portal2027_salones(id) on delete restrict,
 estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete restrict,
 creado_en timestamptz not null default now(), primary key(salon_id,estudiante_id)
);
alter table public.portal2027_coordinadores_clase enable row level security;
alter table public.portal2027_coordinadores_escena enable row level security;
revoke all on public.portal2027_coordinadores_clase,public.portal2027_coordinadores_escena from public,anon,authenticated;

create or replace function public.portal2027_designar_coordinador(p_clase uuid,p_estudiante uuid,p_escena boolean)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare c record; v_salon uuid;
begin
 select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
 if not found or public.portal2027_puede_editar_asignacion(c.asignacion_id) is not true
   then raise exception 'Clase no disponible'; end if;
 if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
 select salon_id into v_salon from public.portal2027_asignaciones where id=c.asignacion_id;
 if not exists(select 1 from public.portal2027_matriculas m where m.estudiante_id=p_estudiante
   and m.salon_id=v_salon and m.anio_id=(select anio_id from public.portal2027_trimestres where id=c.trimestre_id))
   then raise exception 'Estudiante fuera del salón'; end if;
 if p_escena then
   insert into public.portal2027_coordinadores_escena(salon_id,estudiante_id) values(v_salon,p_estudiante)
     on conflict do nothing;
 else
   insert into public.portal2027_coordinadores_clase(clase_id,estudiante_id) values(p_clase,p_estudiante)
     on conflict do nothing;
 end if;
end $$;

create or replace function public.portal2027_puedo_crear_grupo(p_clase uuid,p_escena boolean)
returns boolean language plpgsql stable security definer set search_path=public,pg_temp as $$
declare y record;c record;v_salon uuid;
begin
 select * into y from public.portal2027_ce_yo();
 select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
 if y.estudiante_id is null or not found then return false; end if;
 select salon_id into v_salon from public.portal2027_asignaciones where id=c.asignacion_id;
 if y.salon_id<>v_salon then return false; end if;
 if p_escena then
  return exists(select 1 from public.portal2027_coordinadores_escena
    where salon_id=v_salon and estudiante_id=y.estudiante_id);
 end if;
 return exists(select 1 from public.portal2027_coordinadores_clase
   where clase_id=p_clase and estudiante_id=y.estudiante_id);
end $$;

create or replace function public.portal2027_clase_crear_grupo(p_clase uuid,p_nombre text)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; v_num integer; v_id uuid;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null for update;
  if y.estudiante_id is null or not found or c.numero not between 2 and 11
    or not exists(select 1 from public.portal2027_asignaciones where id=c.asignacion_id and salon_id=y.salon_id)
    then raise exception 'Clase no disponible'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  if length(btrim(coalesce(p_nombre,''))) not between 2 and 60 then raise exception 'Escribe un nombre entre 2 y 60 caracteres'; end if;
  if exists(select 1 from public.portal2027_grupos_clase_integrantes where clase_id=p_clase and estudiante_id=y.estudiante_id) then raise exception 'Ya tienes grupo en esta clase'; end if;
  if public.portal2027_puedo_crear_grupo(p_clase,false) is not true then raise exception 'El profesor debe designarte coordinador de esta clase'; end if;
  select coalesce(max(numero),0)+1 into v_num from public.portal2027_grupos_clase where clase_id=p_clase;
  insert into public.portal2027_grupos_clase(clase_id,numero,nombre,lider_id)
    values(p_clase,v_num,btrim(p_nombre),y.estudiante_id) returning id into v_id;
  insert into public.portal2027_grupos_clase_integrantes(grupo_id,clase_id,estudiante_id)
    values(v_id,p_clase,y.estudiante_id);
  return v_id;
end $$;

create or replace function public.portal2027_ce_crear_equipo(p_nombre text, p_grito text default '')
returns uuid language plpgsql security definer set search_path=public as $$
declare y record; v_id uuid;
begin
  select * into y from portal2027_ce_yo();
  if y.estudiante_id is null then raise exception 'Solo los estudiantes pueden crear un equipo'; end if;
  if length(btrim(coalesce(p_nombre,''))) < 2 or length(btrim(p_nombre)) > 60 then
    raise exception 'El nombre del equipo debe tener entre 2 y 60 letras'; end if;
  if exists(select 1 from portal2027_ce_integrantes where estudiante_id=y.estudiante_id) then
    raise exception 'Ya perteneces a un equipo'; end if;
  if not exists(select 1 from public.portal2027_coordinadores_escena where salon_id=y.salon_id and estudiante_id=y.estudiante_id) then
    raise exception 'El profesor debe designarte coordinador de Ciencias en Escena'; end if;
  insert into portal2027_ce_equipos(salon_id,lider_id,nombre,grito)
    values(y.salon_id,y.estudiante_id,btrim(p_nombre),left(btrim(coalesce(p_grito,'')),200)) returning id into v_id;
  insert into portal2027_ce_integrantes(equipo_id,estudiante_id,rol) values(v_id,y.estudiante_id,'Líder');
  return v_id;
exception when unique_violation then raise exception 'Ya perteneces a un equipo';
end $$;

revoke all on function public.portal2027_designar_coordinador(uuid,uuid,boolean),
 public.portal2027_puedo_crear_grupo(uuid,boolean) from public,anon;
grant execute on function public.portal2027_designar_coordinador(uuid,uuid,boolean),
 public.portal2027_puedo_crear_grupo(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
