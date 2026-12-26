-- Un grupo por clase (dos semanas); equipo de Ciencias en Escena independiente todo el trimestre.
-- Requiere 0170, 0171, 0173 y 0176. Copia los equipos antiguos de Clase 1;
-- conserva sus integrantes y los puntos ya registrados, sin borrar el equipo del proyecto.
begin;
with equipos as (
  select c.id clase_id,q.nombre,q.lider_id,q.creado_en,
    dense_rank() over(partition by c.id order by q.creado_en,q.id)::integer numero
  from public.portal2027_plan_clases c
  join public.portal2027_asignaciones a on a.id=c.asignacion_id
  join public.portal2027_ce_equipos q on q.salon_id=a.salon_id
  where c.numero=2 and c.eliminada_en is null
)
insert into public.portal2027_grupos_clase(clase_id,numero,nombre,lider_id,creado_en)
select clase_id,numero,nombre,lider_id,creado_en from equipos
on conflict(clase_id,numero) do nothing;
insert into public.portal2027_grupos_clase_integrantes(grupo_id,clase_id,estudiante_id)
select g.id,g.clase_id,i.estudiante_id
from public.portal2027_grupos_clase g
join public.portal2027_plan_clases c on c.id=g.clase_id and c.numero=2
join public.portal2027_asignaciones a on a.id=c.asignacion_id
join public.portal2027_ce_equipos q on q.salon_id=a.salon_id and q.lider_id=g.lider_id
join public.portal2027_ce_integrantes i on i.equipo_id=q.id
on conflict(clase_id,estudiante_id) do nothing;

-- El Registro único deja de consultar los equipos del proyecto incluso en Clase 1.
create or replace view public.portal2027_grupos_clase_compat as
select g.clase_id,g.id equipo_id,i.estudiante_id,g.nombre,g.numero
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
  select g.* into q from public.portal2027_grupos_clase g
    join public.portal2027_grupos_clase_integrantes i on i.grupo_id=g.id
    where i.clase_id=p_clase and i.estudiante_id=y.estudiante_id;
  if not found then return jsonb_build_object('tiene_equipo',false,'minimo',2,'maximo',6); end if;
  v_lider:=q.lider_id=y.estudiante_id;
  select count(*) into v_total from public.portal2027_grupos_clase_integrantes where grupo_id=q.id;
  select coalesce(jsonb_agg(jsonb_build_object('estudiante_id',e.id,'nombre',e.apellidos||', '||e.nombres,
    'es_lider',e.id=q.lider_id,'nota',p.nota,'comentario',p.comentario) order by (e.id=q.lider_id) desc,e.apellidos,e.nombres),'[]'::jsonb)
    into v_int from public.portal2027_grupos_clase_integrantes i
    join public.portal2027_estudiantes e on e.id=i.estudiante_id
    left join public.portal2027_grupo_clase_participacion p on p.grupo_id=q.id and p.estudiante_id=e.id
      and (v_lider or e.id=y.estudiante_id)
    where i.grupo_id=q.id;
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
  if y.estudiante_id is null or not found or c.numero not between 2 and 11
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
  select coalesce(max(numero),0)+1 into v_num from portal2027_grupos_clase where clase_id=p_clase;
  insert into portal2027_grupos_clase(clase_id,numero,nombre,lider_id)
    values(p_clase,v_num,btrim(p_nombre),v_lider) returning id into v_id;
  insert into portal2027_grupos_clase_integrantes(grupo_id,clase_id,estudiante_id)
    select v_id,p_clase,m.estudiante_id from portal2027_matriculas m where m.id=any(p_matriculas);
  return v_id;
exception when unique_violation then raise exception 'Un estudiante ya pertenece a un grupo';
end $$;

-- Valoraciones del coordinador: informativas; nunca modifican el Registro único.
create table if not exists public.portal2027_grupo_clase_participacion (
  grupo_id uuid not null references public.portal2027_grupos_clase(id) on delete restrict,
  estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete restrict,
  nota numeric(3,1) check (nota is null or nota between 1 and 5),
  comentario text not null default '' check (length(comentario)<=500),
  actualizado_en timestamptz not null default now(),
  primary key(grupo_id,estudiante_id)
);
create table if not exists public.portal2027_ce_participacion_clase (
  equipo_id uuid not null references public.portal2027_ce_equipos(id) on delete restrict,
  clase_id uuid not null references public.portal2027_plan_clases(id) on delete restrict,
  estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete restrict,
  nota numeric(3,1) check (nota is null or nota between 1 and 5),
  comentario text not null default '' check (length(comentario)<=500),
  actualizado_en timestamptz not null default now(),
  primary key(equipo_id,clase_id,estudiante_id)
);
-- La valoración anterior del líder se conserva como antecedente de la Clase 1.
insert into public.portal2027_ce_participacion_clase(equipo_id,clase_id,estudiante_id,nota)
select i.equipo_id,c.id,i.estudiante_id,i.nota_lider
from public.portal2027_ce_integrantes i
join public.portal2027_ce_equipos q on q.id=i.equipo_id
join public.portal2027_asignaciones a on a.salon_id=q.salon_id
join public.portal2027_plan_clases c on c.asignacion_id=a.id and c.numero=2 and c.eliminada_en is null
where i.nota_lider is not null
on conflict(equipo_id,clase_id,estudiante_id) do nothing;
create table if not exists public.portal2027_ce_avances_grupo (
  equipo_id uuid not null references public.portal2027_ce_equipos(id) on delete restrict,
  clase_id uuid not null references public.portal2027_plan_clases(id) on delete restrict,
  fecha date not null,
  nota numeric(3,1) check (nota is null or nota between 1 and 5),
  comentario text not null default '' check (length(comentario)<=1000),
  actualizado_en timestamptz not null default now(),
  primary key(equipo_id,clase_id)
);
alter table public.portal2027_grupo_clase_participacion enable row level security;
alter table public.portal2027_ce_participacion_clase enable row level security;
alter table public.portal2027_ce_avances_grupo enable row level security;
revoke all on public.portal2027_grupo_clase_participacion,public.portal2027_ce_participacion_clase,
  public.portal2027_ce_avances_grupo from public,anon,authenticated;

create or replace function public.portal2027_clase_participacion_guardar(
  p_clase uuid,p_estudiante uuid,p_nota numeric,p_comentario text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; q record;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if y.estudiante_id is null or not found or c.numero not between 2 and 11
    or not exists(select 1 from public.portal2027_asignaciones where id=c.asignacion_id and salon_id=y.salon_id)
    then raise exception 'Clase no disponible'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select * into q from public.portal2027_grupos_clase where clase_id=p_clase and lider_id=y.estudiante_id;
  if not found then raise exception 'Solo el coordinador del grupo puede evaluar la participación'; end if;
  if p_estudiante=y.estudiante_id or not exists(select 1 from public.portal2027_grupos_clase_integrantes
    where grupo_id=q.id and estudiante_id=p_estudiante) then raise exception 'Integrante inválido'; end if;
  if p_nota is not null and (p_nota<1 or p_nota>5) then raise exception 'La valoración debe ser de 1.0 a 5.0'; end if;
  if length(coalesce(p_comentario,''))>500 then raise exception 'Comentario demasiado largo'; end if;
  insert into public.portal2027_grupo_clase_participacion(grupo_id,estudiante_id,nota,comentario)
    values(q.id,p_estudiante,round(p_nota,1),btrim(coalesce(p_comentario,'')))
  on conflict(grupo_id,estudiante_id) do update set nota=excluded.nota,comentario=excluded.comentario,actualizado_en=now();
end $$;

create or replace function public.portal2027_clase_participacion_docente(p_clase uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare c record; v_resultado jsonb;
begin
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if not found or public.portal2027_puede_editar_asignacion(c.asignacion_id) is not true
    then raise exception 'Clase no disponible'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('grupo',g.numero||' · '||g.nombre,
    'estudiante',e.apellidos||', '||e.nombres,'nota',p.nota,'comentario',p.comentario)
    order by g.numero,e.apellidos,e.nombres),'[]'::jsonb) into v_resultado
  from public.portal2027_grupo_clase_participacion p
  join public.portal2027_grupos_clase g on g.id=p.grupo_id and g.clase_id=p_clase
  join public.portal2027_estudiantes e on e.id=p.estudiante_id;
  return v_resultado;
end $$;

create or replace function public.portal2027_ce_participacion_guardar(
  p_clase uuid,p_estudiante uuid,p_nota numeric,p_comentario text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; q record;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if y.estudiante_id is null or not found or c.numero not in (2,4,6,8,10)
    or not exists(select 1 from public.portal2027_asignaciones where id=c.asignacion_id and salon_id=y.salon_id)
    then raise exception 'Clase no disponible'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select * into q from public.portal2027_ce_equipos where salon_id=y.salon_id and lider_id=y.estudiante_id;
  if not found then raise exception 'Solo el coordinador del proyecto puede evaluar la participación'; end if;
  if p_estudiante=y.estudiante_id or not exists(select 1 from public.portal2027_ce_integrantes
    where equipo_id=q.id and estudiante_id=p_estudiante) then raise exception 'Integrante inválido'; end if;
  if p_nota is not null and (p_nota<1 or p_nota>5) then raise exception 'La valoración debe ser de 1.0 a 5.0'; end if;
  if length(coalesce(p_comentario,''))>500 then raise exception 'Comentario demasiado largo'; end if;
  insert into public.portal2027_ce_participacion_clase(equipo_id,clase_id,estudiante_id,nota,comentario)
    values(q.id,p_clase,p_estudiante,round(p_nota,1),btrim(coalesce(p_comentario,'')))
  on conflict(equipo_id,clase_id,estudiante_id) do update set nota=excluded.nota,comentario=excluded.comentario,actualizado_en=now();
end $$;

create or replace function public.portal2027_ce_mi_seguimiento(p_clase uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare y record; c record; q record; v_avances jsonb; v_participacion jsonb;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if y.estudiante_id is null or not found or c.numero not in (2,4,6,8,10)
    or not exists(select 1 from public.portal2027_asignaciones where id=c.asignacion_id and salon_id=y.salon_id)
    then raise exception 'Clase no disponible'; end if;
  select q2.* into q from public.portal2027_ce_equipos q2
    join public.portal2027_ce_integrantes i on i.equipo_id=q2.id
    where i.estudiante_id=y.estudiante_id and q2.salon_id=y.salon_id;
  if not found then return jsonb_build_object('avances','[]'::jsonb,'participacion','[]'::jsonb); end if;
  select coalesce(jsonb_agg(jsonb_build_object('clase_id',v.clase_id,'semana',pc.numero,
    'fecha',v.fecha,'nota',v.nota,'comentario',v.comentario) order by pc.numero),'[]'::jsonb)
    into v_avances from public.portal2027_ce_avances_grupo v
    join public.portal2027_plan_clases pc on pc.id=v.clase_id where v.equipo_id=q.id;
  select coalesce(jsonb_agg(jsonb_build_object('estudiante_id',p.estudiante_id,'nota',p.nota,
    'comentario',p.comentario) order by p.estudiante_id),'[]'::jsonb)
    into v_participacion from public.portal2027_ce_participacion_clase p
    where p.equipo_id=q.id and p.clase_id=p_clase
      and (q.lider_id=y.estudiante_id or p.estudiante_id=y.estudiante_id);
  return jsonb_build_object('avances',v_avances,'participacion',v_participacion);
end $$;

create or replace function public.portal2027_ce_seguimiento_salon(p_clase uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare c record; v_salon uuid; v_equipos jsonb;
begin
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if not found or c.numero not in (2,4,6,8,10) or public.portal2027_puede_editar_asignacion(c.asignacion_id) is not true
    then raise exception 'Clase no disponible'; end if;
  select salon_id into v_salon from public.portal2027_asignaciones where id=c.asignacion_id;
  select coalesce(jsonb_agg(jsonb_build_object('equipo_id',q.id,'nombre',q.nombre,
    'fecha',v.fecha,'nota',v.nota,'comentario',v.comentario,
    'integrantes',(select coalesce(jsonb_agg(jsonb_build_object('estudiante_id',i.estudiante_id,
      'nombre',e.apellidos||', '||e.nombres,'participacion',p.nota,'comentario',p.comentario)
      order by e.apellidos,e.nombres),'[]'::jsonb)
      from public.portal2027_ce_integrantes i
      join public.portal2027_estudiantes e on e.id=i.estudiante_id
      left join public.portal2027_ce_participacion_clase p on p.equipo_id=q.id
        and p.clase_id=p_clase and p.estudiante_id=i.estudiante_id
      where i.equipo_id=q.id)) order by q.creado_en),'[]'::jsonb)
    into v_equipos from public.portal2027_ce_equipos q
    left join public.portal2027_ce_avances_grupo v on v.equipo_id=q.id and v.clase_id=p_clase
    where q.salon_id=v_salon;
  return v_equipos;
end $$;

create or replace function public.portal2027_ce_guardar_seguimiento(
  p_clase uuid,p_equipo uuid,p_fecha date,p_nota numeric,p_comentario text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare c record; v_salon uuid;
begin
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if not found or c.numero not in (2,4,6,8,10) or public.portal2027_puede_editar_asignacion(c.asignacion_id) is not true
    then raise exception 'Clase no disponible'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select salon_id into v_salon from public.portal2027_asignaciones where id=c.asignacion_id;
  if not exists(select 1 from public.portal2027_ce_equipos where id=p_equipo and salon_id=v_salon)
    then raise exception 'Equipo fuera del salón'; end if;
  if p_fecha is null then raise exception 'Escriba la fecha de la evaluación'; end if;
  if p_nota is not null and (p_nota<1 or p_nota>5) then raise exception 'La nota debe ser de 1.0 a 5.0'; end if;
  if length(coalesce(p_comentario,''))>1000 then raise exception 'Comentario demasiado largo'; end if;
  insert into public.portal2027_ce_avances_grupo(equipo_id,clase_id,fecha,nota,comentario)
    values(p_equipo,p_clase,p_fecha,round(p_nota,1),btrim(coalesce(p_comentario,'')))
  on conflict(equipo_id,clase_id) do update set fecha=excluded.fecha,nota=excluded.nota,
    comentario=excluded.comentario,actualizado_en=now();
end $$;

revoke all on function public.portal2027_clase_participacion_guardar(uuid,uuid,numeric,text),
 public.portal2027_ce_participacion_guardar(uuid,uuid,numeric,text),
 public.portal2027_clase_participacion_docente(uuid), public.portal2027_ce_mi_seguimiento(uuid),public.portal2027_ce_seguimiento_salon(uuid),
 public.portal2027_ce_guardar_seguimiento(uuid,uuid,date,numeric,text) from public,anon;
grant execute on function public.portal2027_clase_participacion_guardar(uuid,uuid,numeric,text),
 public.portal2027_ce_participacion_guardar(uuid,uuid,numeric,text),
 public.portal2027_clase_participacion_docente(uuid), public.portal2027_ce_mi_seguimiento(uuid),public.portal2027_ce_seguimiento_salon(uuid),
 public.portal2027_ce_guardar_seguimiento(uuid,uuid,date,numeric,text) to authenticated;
notify pgrst,'reload schema';
commit;
