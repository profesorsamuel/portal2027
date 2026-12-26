-- Grupos propios de cada clase. La Clase 1 conserva los equipos de Ciencias en Escena.
-- Requiere 0170, 0171 y 0173. No borra equipos ni calificaciones existentes.
begin;
create table if not exists public.portal2027_grupos_clase (
  id uuid primary key default gen_random_uuid(),
  clase_id uuid not null references public.portal2027_plan_clases(id) on delete restrict,
  numero integer not null check (numero > 0),
  nombre text not null check (length(btrim(nombre)) between 2 and 60),
  lider_id uuid not null references public.portal2027_estudiantes(id) on delete restrict,
  creado_en timestamptz not null default now(),
  unique(clase_id,numero),unique(id,clase_id)
);
create table if not exists public.portal2027_grupos_clase_integrantes (
  grupo_id uuid not null,
  clase_id uuid not null,
  estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete restrict,
  primary key(clase_id,estudiante_id),
  foreign key(grupo_id,clase_id) references public.portal2027_grupos_clase(id,clase_id) on delete cascade
);
create index if not exists portal2027_grupos_clase_integrantes_grupo on public.portal2027_grupos_clase_integrantes(grupo_id);
alter table public.portal2027_grupos_clase enable row level security;
alter table public.portal2027_grupos_clase_integrantes enable row level security;
revoke all on public.portal2027_grupos_clase,public.portal2027_grupos_clase_integrantes from public,anon,authenticated;

-- Conservar los equipos que ya tenían puntuaciones grupales en clases posteriores.
with equipos_previos as (
  select c.id clase_id,q.id equipo_id,q.nombre,q.lider_id,q.creado_en,
    row_number() over(partition by c.id order by q.creado_en,q.id) numero
  from public.portal2027_plan_clases c
  join public.portal2027_asignaciones a on a.id=c.asignacion_id
  join public.portal2027_ce_equipos q on q.salon_id=a.salon_id
  where c.numero between 3 and 11 and c.eliminada_en is null
    and exists(select 1 from public.portal2027_registro_clase_puntos p where p.clase_id=c.id)
)
insert into public.portal2027_grupos_clase(clase_id,numero,nombre,lider_id,creado_en)
select clase_id,numero,nombre,lider_id,creado_en from equipos_previos
on conflict(clase_id,numero) do nothing;
insert into public.portal2027_grupos_clase_integrantes(grupo_id,clase_id,estudiante_id)
select g.id,g.clase_id,i.estudiante_id
from public.portal2027_grupos_clase g
join public.portal2027_plan_clases c on c.id=g.clase_id
join public.portal2027_asignaciones a on a.id=c.asignacion_id
join public.portal2027_ce_equipos q on q.salon_id=a.salon_id and q.nombre=g.nombre and q.lider_id=g.lider_id
join public.portal2027_ce_integrantes i on i.equipo_id=q.id
where exists(select 1 from public.portal2027_registro_clase_puntos p where p.clase_id=c.id)
on conflict(clase_id,estudiante_id) do nothing;

-- Una vista interna unifica el equipo del proyecto (Clase 1) y los grupos de las otras clases.
-- La numeración de Clase 1 se obtiene por equipo, no por integrante.
create or replace view public.portal2027_grupos_clase_compat as
select c.id clase_id,q.id equipo_id,i.estudiante_id,q.nombre,
  dense_rank() over(partition by c.id order by q.creado_en,q.id)::integer numero
from public.portal2027_plan_clases c
join public.portal2027_asignaciones a on a.id=c.asignacion_id
join public.portal2027_ce_equipos q on q.salon_id=a.salon_id
join public.portal2027_ce_integrantes i on i.equipo_id=q.id
where c.numero=2 and c.eliminada_en is null
union all
select g.clase_id,g.id,i.estudiante_id,g.nombre,g.numero
from public.portal2027_grupos_clase g
join public.portal2027_grupos_clase_integrantes i on i.grupo_id=g.id;
revoke all on public.portal2027_grupos_clase_compat from public,anon,authenticated;

create or replace function public.portal2027_clase_mi_grupo(p_clase uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare y record; c record; q record; v_int jsonb; v_disp jsonb:='[]'::jsonb; v_total integer; v_lider boolean;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if y.estudiante_id is null or not found or c.numero not between 2 and 11
    or not exists(select 1 from public.portal2027_asignaciones where id=c.asignacion_id and salon_id=y.salon_id)
    then raise exception 'Clase no disponible para este estudiante'; end if;
  if c.numero=2 then
    select distinct numero into v_total from public.portal2027_grupos_clase_compat
      where clase_id=p_clase and estudiante_id=y.estudiante_id;
    if v_total is null then return public.portal2027_ce_mi_equipo(); end if;
    return jsonb_set(public.portal2027_ce_mi_equipo(),'{equipo,numero}',to_jsonb(v_total),true);
  end if;
  select g.* into q from public.portal2027_grupos_clase g
    join public.portal2027_grupos_clase_integrantes i on i.grupo_id=g.id
    where i.clase_id=p_clase and i.estudiante_id=y.estudiante_id;
  if not found then return jsonb_build_object('tiene_equipo',false,'minimo',2,'maximo',6); end if;
  v_lider:=q.lider_id=y.estudiante_id;
  select count(*) into v_total from public.portal2027_grupos_clase_integrantes where grupo_id=q.id;
  select coalesce(jsonb_agg(jsonb_build_object('estudiante_id',e.id,'nombre',e.apellidos||', '||e.nombres,
    'es_lider',e.id=q.lider_id) order by (e.id=q.lider_id) desc,e.apellidos,e.nombres),'[]'::jsonb)
    into v_int from public.portal2027_grupos_clase_integrantes i
    join public.portal2027_estudiantes e on e.id=i.estudiante_id where i.grupo_id=q.id;
  if v_lider then
    select coalesce(jsonb_agg(jsonb_build_object('estudiante_id',e.id,'nombre',e.apellidos||', '||e.nombres)
      order by e.apellidos,e.nombres),'[]'::jsonb) into v_disp
    from public.portal2027_matriculas m join public.portal2027_estudiantes e on e.id=m.estudiante_id
    where m.salon_id=y.salon_id and m.anio_id=(select anio_id from public.portal2027_trimestres where id=c.trimestre_id)
      and not exists(select 1 from public.portal2027_grupos_clase_integrantes i where i.clase_id=p_clase and i.estudiante_id=e.id);
  end if;
  return jsonb_build_object('tiene_equipo',true,'es_lider',v_lider,'total',v_total,'minimo',2,'maximo',6,
    'equipo',jsonb_build_object('id',q.id,'numero',q.numero,'nombre',q.nombre),
    'integrantes',v_int,'disponibles',v_disp);
end $$;

create or replace function public.portal2027_clase_crear_grupo(p_clase uuid,p_nombre text)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; v_num integer; v_id uuid;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null for update;
  if y.estudiante_id is null or not found or c.numero not between 3 and 11
    or not exists(select 1 from public.portal2027_asignaciones where id=c.asignacion_id and salon_id=y.salon_id)
    then raise exception 'Clase no disponible'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  if length(btrim(coalesce(p_nombre,''))) not between 2 and 60 then raise exception 'Escribe un nombre entre 2 y 60 caracteres'; end if;
  if exists(select 1 from public.portal2027_grupos_clase_integrantes where clase_id=p_clase and estudiante_id=y.estudiante_id) then raise exception 'Ya tienes grupo en esta clase'; end if;
  select coalesce(max(numero),0)+1 into v_num from public.portal2027_grupos_clase where clase_id=p_clase;
  insert into public.portal2027_grupos_clase(clase_id,numero,nombre,lider_id)
    values(p_clase,v_num,btrim(p_nombre),y.estudiante_id) returning id into v_id;
  insert into public.portal2027_grupos_clase_integrantes(grupo_id,clase_id,estudiante_id)
    values(v_id,p_clase,y.estudiante_id);
  return v_id;
end $$;

create or replace function public.portal2027_clase_agregar_grupo(p_clase uuid,p_estudiante uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; q record; v_n integer;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if y.estudiante_id is null or not found then raise exception 'Clase no disponible'; end if;
  select * into q from public.portal2027_grupos_clase where clase_id=p_clase and lider_id=y.estudiante_id for update;
  if not found then raise exception 'Solo el líder puede agregar compañeros'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select count(*) into v_n from public.portal2027_grupos_clase_integrantes where grupo_id=q.id;
  if v_n>=6 then raise exception 'El grupo ya tiene seis integrantes'; end if;
  if not exists(select 1 from public.portal2027_matriculas m join public.portal2027_asignaciones a on a.salon_id=m.salon_id
    where a.id=c.asignacion_id and m.estudiante_id=p_estudiante and m.anio_id=(select anio_id from public.portal2027_trimestres where id=c.trimestre_id))
    then raise exception 'El compañero no pertenece al salón'; end if;
  if exists(select 1 from public.portal2027_registro_clase_puntos p join public.portal2027_matriculas m on m.id=p.matricula_id join public.portal2027_grupos_clase_integrantes i on i.estudiante_id=m.estudiante_id and i.grupo_id=q.id where p.clase_id=p_clase and p.criterio<>'cuaderno')
    then raise exception 'El grupo ya tiene calificaciones grupales; consulte al profesor para cambiar integrantes'; end if;
  insert into public.portal2027_grupos_clase_integrantes(grupo_id,clase_id,estudiante_id) values(q.id,p_clase,p_estudiante);
exception when unique_violation then raise exception 'Este compañero ya pertenece a un grupo de la clase';
end $$;

create or replace function public.portal2027_clase_quitar_grupo(p_clase uuid,p_estudiante uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; q record;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if y.estudiante_id is null or not found then raise exception 'Clase no disponible'; end if;
  select * into q from public.portal2027_grupos_clase where clase_id=p_clase and lider_id=y.estudiante_id for update;
  if not found or p_estudiante=y.estudiante_id then raise exception 'Solo el líder puede quitar a otro integrante'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  if exists(select 1 from public.portal2027_registro_clase_puntos p join public.portal2027_matriculas m on m.id=p.matricula_id join public.portal2027_grupos_clase_integrantes i on i.estudiante_id=m.estudiante_id and i.grupo_id=q.id where p.clase_id=p_clase and p.criterio<>'cuaderno')
    then raise exception 'El grupo ya tiene calificaciones grupales; consulte al profesor'; end if;
  delete from public.portal2027_grupos_clase_integrantes where grupo_id=q.id and estudiante_id=p_estudiante;
end $$;

create or replace function public.portal2027_clase_disolver_grupo(p_clase uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; q record;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if y.estudiante_id is null or not found then raise exception 'Clase no disponible'; end if;
  select * into q from public.portal2027_grupos_clase where clase_id=p_clase and lider_id=y.estudiante_id for update;
  if not found then raise exception 'Solo el líder puede disolver el grupo'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  if exists(select 1 from public.portal2027_registro_clase_puntos p join public.portal2027_matriculas m on m.id=p.matricula_id join public.portal2027_grupos_clase_integrantes i on i.estudiante_id=m.estudiante_id and i.grupo_id=q.id where p.clase_id=p_clase and p.criterio<>'cuaderno')
    then raise exception 'El grupo ya tiene calificaciones grupales; consulte al profesor'; end if;
  delete from public.portal2027_grupos_clase where id=q.id;
end $$;

create or replace function public.portal2027_registro_clase(p_clase uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare c record; v_filas jsonb; v_grupos jsonb;
begin
  select * into c from portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if not found or c.numero not between 2 and 11 or portal2027_puede_editar_asignacion(c.asignacion_id) is not true then raise exception 'Clase no disponible'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('matricula_id',m.id,'equipo_id',q.equipo_id,'equipo',case when q.equipo_id is not null then 'Grupo '||q.numero||' · '||q.nombre end,
    'equipo_total',(select count(*) from portal2027_grupos_clase_compat x where x.clase_id=p_clase and x.equipo_id=q.equipo_id),
    'laminas',(select puntos from portal2027_registro_clase_puntos where clase_id=p_clase and matricula_id=m.id and criterio='laminas'),
    'reto',(select puntos from portal2027_registro_clase_puntos where clase_id=p_clase and matricula_id=m.id and criterio='reto'),
    'cuaderno',(select puntos from portal2027_registro_clase_puntos where clase_id=p_clase and matricula_id=m.id and criterio='cuaderno'),
    'laboratorio',(select puntos from portal2027_registro_clase_puntos where clase_id=p_clase and matricula_id=m.id and criterio='laboratorio')) order by e.apellidos,e.nombres),'[]'::jsonb)
    into v_filas
  from portal2027_matriculas m join portal2027_estudiantes e on e.id=m.estudiante_id
  left join portal2027_grupos_clase_compat q on q.estudiante_id=e.id and q.clase_id=p_clase
  where m.salon_id=(select salon_id from portal2027_asignaciones where id=c.asignacion_id);
  select coalesce(jsonb_agg(jsonb_build_object('id',x.equipo_id,'numero',x.numero,'nombre',x.nombre) order by x.numero),'[]'::jsonb)
    into v_grupos from (select distinct equipo_id,numero,nombre from portal2027_grupos_clase_compat where clase_id=p_clase) x;
  return jsonb_build_object('filas',v_filas,'equipos',v_grupos);
end $$;

create or replace function public.portal2027_registro_crear_equipo(p_clase uuid,p_nombre text,p_matriculas uuid[])
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare c record; v_salon uuid; v_id uuid; v_lider uuid; v_total integer; v_num integer;
begin
  select * into c from portal2027_plan_clases where id=p_clase and eliminada_en is null for update;
  if not found or c.numero not between 2 and 11 or portal2027_puede_editar_asignacion(c.asignacion_id) is not true then raise exception 'Clase no disponible'; end if;
  if portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select salon_id into v_salon from portal2027_asignaciones where id=c.asignacion_id;
  if length(btrim(coalesce(p_nombre,''))) not between 2 and 60 then raise exception 'Nombre de equipo: entre 2 y 60 caracteres'; end if;
  select count(distinct u.id) into v_total from unnest(p_matriculas) u(id);
  if v_total not between 2 and 6 or v_total<>coalesce(cardinality(p_matriculas),0) then raise exception 'Elija de 2 a 6 estudiantes distintos'; end if;
  if (select count(*) from portal2027_matriculas m where m.id=any(p_matriculas) and m.salon_id=v_salon)<>v_total then raise exception 'Los estudiantes deben pertenecer al salón'; end if;
  if exists(select 1 from portal2027_matriculas m join portal2027_grupos_clase_compat i
    on i.estudiante_id=m.estudiante_id and i.clase_id=p_clase where m.id=any(p_matriculas)) then
    raise exception 'Un estudiante ya pertenece a un grupo de esta clase'; end if;
  select estudiante_id into v_lider from portal2027_matriculas where id=p_matriculas[1];
  if c.numero=2 then
    insert into portal2027_ce_equipos(salon_id,lider_id,nombre) values(v_salon,v_lider,btrim(p_nombre)) returning id into v_id;
    insert into portal2027_ce_integrantes(equipo_id,estudiante_id,rol)
      select v_id,m.estudiante_id,case when m.estudiante_id=v_lider then 'Líder' else 'Integrante' end
      from portal2027_matriculas m where m.id=any(p_matriculas);
  else
    select coalesce(max(numero),0)+1 into v_num from portal2027_grupos_clase where clase_id=p_clase;
    insert into portal2027_grupos_clase(clase_id,numero,nombre,lider_id)
      values(p_clase,v_num,btrim(p_nombre),v_lider) returning id into v_id;
    insert into portal2027_grupos_clase_integrantes(grupo_id,clase_id,estudiante_id)
      select v_id,p_clase,m.estudiante_id from portal2027_matriculas m where m.id=any(p_matriculas);
  end if;
  return v_id;
exception when unique_violation then raise exception 'Un estudiante ya pertenece a un grupo';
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
      join portal2027_grupos_clase_compat i on i.estudiante_id=m.estudiante_id and i.clase_id=p_clase
      where m.id=p_matricula;
    if v_equipo is null then raise exception 'Arme un equipo antes de calificar el trabajo grupal'; end if;
    if (select count(*) from portal2027_grupos_clase_compat where clase_id=p_clase and equipo_id=v_equipo)<2
      then raise exception 'Agregue al menos dos integrantes antes de calificar el grupo'; end if;
  end if;
  for v_reg in select m.id from portal2027_matriculas m
    where m.salon_id=v_salon and (m.id=p_matricula or (v_equipo is not null and exists(
      select 1 from portal2027_grupos_clase_compat i where i.estudiante_id=m.estudiante_id and i.equipo_id=v_equipo and i.clase_id=p_clase)))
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
      select 1 from portal2027_grupos_clase_compat i where i.estudiante_id=m.estudiante_id and i.equipo_id=v_equipo and i.clase_id=p_clase)))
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


revoke all on function public.portal2027_clase_mi_grupo(uuid),
 public.portal2027_clase_crear_grupo(uuid,text),public.portal2027_clase_agregar_grupo(uuid,uuid),
 public.portal2027_clase_quitar_grupo(uuid,uuid),public.portal2027_clase_disolver_grupo(uuid)
 from public,anon;
grant execute on function public.portal2027_clase_mi_grupo(uuid),
 public.portal2027_clase_crear_grupo(uuid,text),public.portal2027_clase_agregar_grupo(uuid,uuid),
 public.portal2027_clase_quitar_grupo(uuid,uuid),public.portal2027_clase_disolver_grupo(uuid)
 to authenticated;
notify pgrst,'reload schema';
commit;
