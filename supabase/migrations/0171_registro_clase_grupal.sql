-- Registro de 100 puntos por clase. Requiere la migración 0170 (equipos de Ciencia en Escena).
-- Instalar en Supabase SQL Editor antes de publicar el módulo del profesor.
begin;

create table if not exists public.portal2027_registro_clase_puntos (
  clase_id uuid not null references public.portal2027_plan_clases(id) on delete restrict,
  matricula_id uuid not null references public.portal2027_matriculas(id) on delete restrict,
  criterio text not null check (criterio in ('laminas','reto','cuaderno','laboratorio')),
  puntos numeric(5,2) not null check (puntos >= 0 and puntos <= 45),
  actualizado_por uuid default auth.uid(),
  actualizado_en timestamptz not null default now(),
  primary key (clase_id,matricula_id,criterio)
);
create table if not exists public.portal2027_registro_clase_tareas (
  clase_id uuid primary key references public.portal2027_plan_clases(id) on delete restrict,
  tarea_id uuid not null unique references public.portal2027_tareas(id) on delete restrict
);
alter table public.portal2027_registro_clase_puntos enable row level security;
alter table public.portal2027_registro_clase_tareas enable row level security;
revoke all on public.portal2027_registro_clase_puntos,public.portal2027_registro_clase_tareas from public,anon,authenticated;

create or replace function public.portal2027_registro_clase(p_clase uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare c record; v_filas jsonb; v_grupos jsonb;
begin
  select * into c from portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if not found or c.numero not between 2 and 11 or portal2027_puede_editar_asignacion(c.asignacion_id) is not true then raise exception 'Clase no disponible'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('matricula_id',m.id,'equipo_id',q.id,'equipo',q.nombre,
    'laminas',(select puntos from portal2027_registro_clase_puntos where clase_id=p_clase and matricula_id=m.id and criterio='laminas'),
    'reto',(select puntos from portal2027_registro_clase_puntos where clase_id=p_clase and matricula_id=m.id and criterio='reto'),
    'cuaderno',(select puntos from portal2027_registro_clase_puntos where clase_id=p_clase and matricula_id=m.id and criterio='cuaderno'),
    'laboratorio',(select puntos from portal2027_registro_clase_puntos where clase_id=p_clase and matricula_id=m.id and criterio='laboratorio')) order by e.apellidos,e.nombres),'[]'::jsonb)
    into v_filas
  from portal2027_matriculas m join portal2027_estudiantes e on e.id=m.estudiante_id
  left join portal2027_ce_integrantes i on i.estudiante_id=e.id
  left join portal2027_ce_equipos q on q.id=i.equipo_id and q.salon_id=(select salon_id from portal2027_asignaciones where id=c.asignacion_id)
  where m.salon_id=(select salon_id from portal2027_asignaciones where id=c.asignacion_id);
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'nombre',q.nombre) order by q.creado_en),'[]'::jsonb)
    into v_grupos from portal2027_ce_equipos q
    where q.salon_id=(select salon_id from portal2027_asignaciones where id=c.asignacion_id);
  return jsonb_build_object('filas',v_filas,'equipos',v_grupos);
end $$;

create or replace function public.portal2027_registro_crear_equipo(p_clase uuid,p_nombre text,p_matriculas uuid[])
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare c record; v_salon uuid; v_id uuid; v_lider uuid; v_total integer;
begin
  select * into c from portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if not found or c.numero not between 2 and 11 or portal2027_puede_editar_asignacion(c.asignacion_id) is not true then raise exception 'Clase no disponible'; end if;
  if portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select salon_id into v_salon from portal2027_asignaciones where id=c.asignacion_id;
  if length(btrim(coalesce(p_nombre,''))) not between 2 and 60 then raise exception 'Nombre de equipo: entre 2 y 60 caracteres'; end if;
  select count(distinct u.id) into v_total from unnest(p_matriculas) u(id);
  if v_total not between 2 and 6 or v_total<>coalesce(cardinality(p_matriculas),0) then raise exception 'Elija de 2 a 6 estudiantes distintos'; end if;
  if (select count(*) from portal2027_matriculas m where m.id=any(p_matriculas) and m.salon_id=v_salon)<>v_total then
    raise exception 'Los estudiantes deben pertenecer al salón'; end if;
  if exists(select 1 from portal2027_matriculas m join portal2027_ce_integrantes i on i.estudiante_id=m.estudiante_id
    where m.id=any(p_matriculas)) then raise exception 'Un estudiante ya pertenece a un equipo'; end if;
  select estudiante_id into v_lider from portal2027_matriculas where id=p_matriculas[1];
  insert into portal2027_ce_equipos(salon_id,lider_id,nombre) values(v_salon,v_lider,btrim(p_nombre)) returning id into v_id;
  insert into portal2027_ce_integrantes(equipo_id,estudiante_id,rol)
    select v_id,m.estudiante_id,case when m.estudiante_id=v_lider then 'Líder' else 'Integrante' end
    from portal2027_matriculas m where m.id=any(p_matriculas);
  return v_id;
exception when unique_violation then raise exception 'Un estudiante ya pertenece a un equipo';
end $$;

create or replace function public.portal2027_registro_guardar(p_clase uuid,p_matricula uuid,p_criterio text,p_puntos numeric)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare c record; v_salon uuid; v_equipo uuid; v_tarea uuid; v_count integer:=0; v_reg record;
  v_total numeric; v_num integer;
begin
  select * into c from portal2027_plan_clases where id=p_clase and eliminada_en is null for share;
  if not found or c.numero not between 2 and 11 or portal2027_puede_editar_asignacion(c.asignacion_id) is not true then raise exception 'Clase no disponible'; end if;
  if portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select salon_id into v_salon from portal2027_asignaciones where id=c.asignacion_id;
  if not exists(select 1 from portal2027_matriculas where id=p_matricula and salon_id=v_salon) then raise exception 'Estudiante fuera del salón'; end if;
  if p_criterio not in ('laminas','reto','cuaderno','laboratorio') or p_criterio is null then raise exception 'Criterio inválido'; end if;
  if p_puntos is null or p_puntos < 0 or p_puntos > (case p_criterio when 'laminas' then 45 when 'reto' then 15 else 20 end) then
    raise exception 'Puntos fuera del máximo permitido'; end if;
  if p_criterio<>'cuaderno' then
    select i.equipo_id into v_equipo from portal2027_matriculas m
      join portal2027_ce_integrantes i on i.estudiante_id=m.estudiante_id
      join portal2027_ce_equipos q on q.id=i.equipo_id and q.salon_id=v_salon where m.id=p_matricula;
    if v_equipo is null then raise exception 'Arme un equipo antes de calificar el trabajo grupal'; end if;
  end if;
  for v_reg in select m.id from portal2027_matriculas m
    where m.salon_id=v_salon and (m.id=p_matricula or (v_equipo is not null and exists(
      select 1 from portal2027_ce_integrantes i where i.estudiante_id=m.estudiante_id and i.equipo_id=v_equipo)))
  loop
    insert into portal2027_registro_clase_puntos(clase_id,matricula_id,criterio,puntos)
      values(p_clase,v_reg.id,p_criterio,p_puntos)
      on conflict(clase_id,matricula_id,criterio) do update set puntos=excluded.puntos,actualizado_por=auth.uid(),actualizado_en=now();
    v_count:=v_count+1;
  end loop;
  -- Un único trabajo de 100 puntos entra a Notas diarias de la apreciación semanal.
  -- Nunca publica una nota incompleta: deben existir las cuatro evidencias.
  for v_reg in select m.id from portal2027_matriculas m
    where m.salon_id=v_salon and (m.id=p_matricula or (v_equipo is not null and exists(
      select 1 from portal2027_ce_integrantes i where i.estudiante_id=m.estudiante_id and i.equipo_id=v_equipo)))
  loop
    select count(*),sum(puntos) into v_num,v_total from portal2027_registro_clase_puntos
      where clase_id=p_clase and matricula_id=v_reg.id;
    if v_num=4 then
      select tarea_id into v_tarea from portal2027_registro_clase_tareas where clase_id=p_clase;
      if v_tarea is null then
        -- Bloquea el registro de la clase para evitar dos tareas simultáneas.
        perform 1 from portal2027_plan_clases where id=p_clase for update;
        select tarea_id into v_tarea from portal2027_registro_clase_tareas where clase_id=p_clase;
        if v_tarea is null then
          v_tarea:=portal2027_crear_tarea_clase(c.asignacion_id,c.trimestre_id,
            left('Registro de clase · '||c.tema,120),'Nota docente de láminas, reto, cuaderno y laboratorio.',null,null,false,p_clase);
          insert into portal2027_registro_clase_tareas(clase_id,tarea_id) values(p_clase,v_tarea);
        end if;
      end if;
      perform portal2027_calificar_tarea(v_tarea,v_reg.id,greatest(1,round(v_total/20,2)),
        'Actualización del registro de evaluación de la clase');
    end if;
  end loop;
  return v_count;
end $$;

revoke all on function public.portal2027_registro_clase(uuid),public.portal2027_registro_crear_equipo(uuid,text,uuid[]),
  public.portal2027_registro_guardar(uuid,uuid,text,numeric) from public,anon;
grant execute on function public.portal2027_registro_clase(uuid),public.portal2027_registro_crear_equipo(uuid,text,uuid[]),
  public.portal2027_registro_guardar(uuid,uuid,text,numeric) to authenticated;
notify pgrst,'reload schema';
commit;
