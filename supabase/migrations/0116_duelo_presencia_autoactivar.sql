-- 0116_duelo_presencia_autoactivar.sql
-- Duelo Científico:
--  1) Todos los circuitos individuales funcionan SIN profesor conectado (la sesión se activa sola al crearla).
--  2) Si el profesor entra, ve quiénes están en línea en ese momento (latido de los estudiantes).
-- Solo agrega una tabla y funciones nuevas. No toca notas, matrículas, asistencias ni funciones existentes.
-- Se puede ejecutar más de una vez.

begin;

-- 1. Presencia ---------------------------------------------------------------
create table if not exists public.duelo_presencia(
  tarea  uuid not null,
  uid    uuid not null,
  nombre text not null default '' check (length(nombre) <= 120),
  modo   text not null default 'practica' check (modo in ('practica','evaluado')),
  visto  timestamptz not null default clock_timestamp(),
  primary key (tarea, uid)
);
create index if not exists duelo_presencia_visto_idx on public.duelo_presencia(visto);

alter table public.duelo_presencia enable row level security;
revoke all on public.duelo_presencia from anon, authenticated;

-- 2. Tareas del mismo circuito (etapas hermanas + las de otros salones autorizados) ----
create or replace function public.duelo_presencia_tareas(p_tarea uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  with base as (
    select t.id, t.asignacion_id, t.trimestre_id,
           substring(t.titulo from '^(.*) · [0-9]+\. .+$') pref
    from portal2027_tareas t where t.id = p_tarea),
  sib as (
    select x.id from portal2027_tareas x, base b
    where x.id = b.id
       or (b.pref is not null and x.asignacion_id = b.asignacion_id and x.trimestre_id = b.trimestre_id
           and x.eliminada_en is null
           and substring(x.titulo from '^(.*) · [0-9]+\. .+$') = b.pref)),
  dest as (
    select s.destino as id from duelo_sesion_tareas s where s.origen in (select id from sib))
  select id from sib union select id from dest
$$;

-- 3. Latido del estudiante (cada ~15 s mientras juega) --------------------------
create or replace function public.duelo_presencia_latido(p_tarea uuid default null, p_code text default null,
  p_modo text default 'practica') returns boolean
language plpgsql security definer set search_path = public as $$
declare t uuid := p_tarea; nom text;
begin
  if auth.uid() is null then raise exception 'Inicie sesión'; end if;
  if t is null and p_code is not null then
    select tarea into t from duelo_salas where code = p_code;
  end if;
  if t is null then return false; end if;
  if not exists(select 1 from portal2027_estudiantes e where e.usuario_id = auth.uid()) then return false; end if;
  select trim(coalesce(e.nombres,'') || ' ' || coalesce(e.apellidos,'')) into nom
    from portal2027_estudiantes e where e.usuario_id = auth.uid() limit 1;
  insert into duelo_presencia(tarea, uid, nombre, modo, visto)
    values (t, auth.uid(), left(coalesce(nom,''),120),
            case when p_modo = 'evaluado' then 'evaluado' else 'practica' end, clock_timestamp())
    on conflict (tarea, uid) do update
      set nombre = excluded.nombre, modo = excluded.modo, visto = excluded.visto;
  return true;
end $$;

-- 4. Lista para el profesor: quién está en línea ahora (visto en los últimos 45 s) ---
create or replace function public.duelo_presencia_en_linea(p_tarea uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare asig uuid;
begin
  if auth.uid() is null then raise exception 'Inicie sesión'; end if;
  select asignacion_id into asig from portal2027_tareas where id = p_tarea;
  if asig is null or not portal2027_puede_editar_asignacion(asig) then raise exception 'Sin permiso'; end if;
  return jsonb_build_object('servidor', clock_timestamp(), 'estudiantes', coalesce((
    select jsonb_agg(jsonb_build_object('uid', p.uid, 'nombre', p.nombre, 'modo', p.modo,
             'visto', p.visto, 'segundos', round(extract(epoch from clock_timestamp() - p.visto))::int)
           order by p.nombre)
    from (select distinct on (uid) * from duelo_presencia
          where tarea in (select duelo_presencia_tareas(p_tarea))
            and visto > clock_timestamp() - interval '45 seconds'
          order by uid, visto desc) p), '[]'::jsonb));
end $$;

-- 5. Activación automática: configura la sesión sin profesor con las cantidades indicadas ---
-- (misma lógica de duelo_evaluado_configurar, pero si ya está activada no cambia nada)
create or replace function public.duelo_evaluado_autoactivar(p_code text, p_cantidades jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare s public.duelo_salas;
begin
  select * into s from duelo_salas where code = p_code and owner = auth.uid();
  if not found then raise exception 'Sin permiso'; end if;
  if coalesce(s.config->>'autonomo','false') = 'true' then return false; end if;
  return duelo_evaluado_configurar(p_code, p_cantidades, null, null);
end $$;

-- 6. Permisos ---------------------------------------------------------------------
revoke all on function
  public.duelo_presencia_tareas(uuid), public.duelo_presencia_latido(uuid, text, text),
  public.duelo_presencia_en_linea(uuid), public.duelo_evaluado_autoactivar(text, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.duelo_presencia_latido(uuid, text, text), public.duelo_presencia_en_linea(uuid),
  public.duelo_evaluado_autoactivar(text, jsonb)
  to authenticated;

commit;
