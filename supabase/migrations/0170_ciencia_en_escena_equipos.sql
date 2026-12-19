-- Ciencia en Escena: equipos de 4 a 6 estudiantes del mismo salón.
-- Reglas: quien arma el equipo es el líder; solo el líder agrega compañeros, reparte roles,
-- pone la nota de trabajo de cada integrante y sube las entregas del proyecto.
-- Un estudiante pertenece a un solo equipo, por eso desaparece de la lista de disponibles.
-- No toca tablas existentes: solo crea 2 tablas, funciones y un control (trigger) sobre las entregas.
-- Ejecutar en el SQL Editor de Supabase. Se puede ejecutar más de una vez.
BEGIN;

create table if not exists public.portal2027_ce_equipos(
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.portal2027_salones(id) on delete cascade,
  lider_id uuid not null references public.portal2027_estudiantes(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 2 and 60),
  grito text not null default '' check (length(grito) <= 200),
  creado_en timestamptz not null default now(),
  unique (lider_id));

create table if not exists public.portal2027_ce_integrantes(
  equipo_id uuid not null references public.portal2027_ce_equipos(id) on delete cascade,
  estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete cascade,
  rol text not null default 'Integrante' check (length(rol) between 2 and 40),
  nota_lider numeric(2,1) check (nota_lider is null or nota_lider between 1 and 5),
  agregado_en timestamptz not null default now(),
  primary key (estudiante_id));   -- un estudiante, un solo equipo
create index if not exists portal2027_ce_integrantes_equipo_idx on public.portal2027_ce_integrantes(equipo_id);

alter table public.portal2027_ce_equipos enable row level security;
alter table public.portal2027_ce_integrantes enable row level security;
revoke all on public.portal2027_ce_equipos, public.portal2027_ce_integrantes from public, anon, authenticated;

-- Quién soy yo (estudiante y salón de 2027).
create or replace function public.portal2027_ce_yo()
returns table(estudiante_id uuid, salon_id uuid)
language sql stable security definer set search_path=public as $$
  select e.id, m.salon_id
  from portal2027_estudiantes e
  join portal2027_matriculas m on m.estudiante_id=e.id
  join portal2027_anios a on a.id=m.anio_id and a.anio=2027
  where e.usuario_id=auth.uid() and portal2027_tiene_rol('estudiante')
  limit 1 $$;

-- Mi equipo: lo ven todos los integrantes. Las notas y la lista de disponibles solo las recibe el líder.
create or replace function public.portal2027_ce_mi_equipo()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare y record; q record; v_lider boolean; v_total int; v_int jsonb; v_disp jsonb := '[]'::jsonb;
begin
  select * into y from portal2027_ce_yo();
  if y.estudiante_id is null then raise exception 'Solo los estudiantes tienen equipo'; end if;
  select q2.* into q from portal2027_ce_equipos q2
    join portal2027_ce_integrantes i on i.equipo_id=q2.id where i.estudiante_id=y.estudiante_id;
  if not found then
    return jsonb_build_object('tiene_equipo',false,'es_lider',false,'puede_entregar',false,'minimo',4,'maximo',6);
  end if;
  v_lider := (q.lider_id = y.estudiante_id);
  select count(*) into v_total from portal2027_ce_integrantes where equipo_id=q.id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'estudiante_id',e.id,'nombre',e.apellidos||', '||e.nombres,'rol',i.rol,'es_lider',(e.id=q.lider_id),
      'nota',case when v_lider then i.nota_lider end)
    order by (e.id=q.lider_id) desc, e.apellidos, e.nombres),'[]'::jsonb) into v_int
  from portal2027_ce_integrantes i join portal2027_estudiantes e on e.id=i.estudiante_id
  where i.equipo_id=q.id;
  if v_lider then
    select coalesce(jsonb_agg(jsonb_build_object('estudiante_id',e.id,'nombre',e.apellidos||', '||e.nombres)
      order by e.apellidos, e.nombres),'[]'::jsonb) into v_disp
    from portal2027_matriculas m
    join portal2027_anios a on a.id=m.anio_id and a.anio=2027
    join portal2027_estudiantes e on e.id=m.estudiante_id
    where m.salon_id=q.salon_id
      and not exists(select 1 from portal2027_ce_integrantes x where x.estudiante_id=e.id);
  end if;
  return jsonb_build_object('tiene_equipo',true,'es_lider',v_lider,'minimo',4,'maximo',6,'total',v_total,
    'puede_entregar',(v_lider and v_total between 4 and 6),
    'equipo',jsonb_build_object('id',q.id,'nombre',q.nombre,'grito',q.grito),
    'integrantes',v_int,'disponibles',v_disp);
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
  insert into portal2027_ce_equipos(salon_id,lider_id,nombre,grito)
    values(y.salon_id,y.estudiante_id,btrim(p_nombre),left(btrim(coalesce(p_grito,'')),200)) returning id into v_id;
  insert into portal2027_ce_integrantes(equipo_id,estudiante_id,rol) values(v_id,y.estudiante_id,'Líder');
  return v_id;
exception when unique_violation then raise exception 'Ya perteneces a un equipo';
end $$;

-- Solo el líder agrega compañeros de su salón, máximo 6 en total. Se les asigna el primer rol libre.
create or replace function public.portal2027_ce_agregar(p_estudiante uuid)
returns void language plpgsql security definer set search_path=public as $$
declare y record; q record; v_n int; v_rol text;
  roles text[] := array['Investigador/a','Secretario/a','Encargado/a de materiales','Fotógrafo/a y tecnología','Vocero/a','Artista (música, baile o drama)'];
begin
  select * into y from portal2027_ce_yo();
  if y.estudiante_id is null then raise exception 'Solo los estudiantes pueden armar un equipo'; end if;
  select * into q from portal2027_ce_equipos where lider_id=y.estudiante_id for update;
  if not found then raise exception 'Solo el líder del equipo puede agregar compañeros'; end if;
  if not exists(select 1 from portal2027_matriculas m join portal2027_anios a on a.id=m.anio_id and a.anio=2027
      where m.estudiante_id=p_estudiante and m.salon_id=q.salon_id) then
    raise exception 'Ese estudiante no es de tu salón'; end if;
  select count(*) into v_n from portal2027_ce_integrantes where equipo_id=q.id;
  if v_n >= 6 then raise exception 'El equipo ya tiene 6 integrantes, que es el máximo'; end if;
  select u.r into v_rol from unnest(roles) with ordinality u(r,o)
    where not exists(select 1 from portal2027_ce_integrantes where equipo_id=q.id and rol=u.r)
    order by u.o limit 1;
  insert into portal2027_ce_integrantes(equipo_id,estudiante_id,rol) values(q.id,p_estudiante,coalesce(v_rol,'Integrante'));
exception when unique_violation then raise exception 'Ese compañero ya fue elegido por otro equipo';
end $$;

create or replace function public.portal2027_ce_quitar(p_estudiante uuid)
returns void language plpgsql security definer set search_path=public as $$
declare y record; q record;
begin
  select * into y from portal2027_ce_yo();
  select * into q from portal2027_ce_equipos where lider_id=y.estudiante_id for update;
  if not found then raise exception 'Solo el líder del equipo puede quitar integrantes'; end if;
  if p_estudiante = q.lider_id then raise exception 'El líder no puede quitarse; disuelve el equipo si quieres empezar de nuevo'; end if;
  delete from portal2027_ce_integrantes where equipo_id=q.id and estudiante_id=p_estudiante;
end $$;

create or replace function public.portal2027_ce_rol(p_estudiante uuid, p_rol text)
returns void language plpgsql security definer set search_path=public as $$
declare y record; q record;
begin
  select * into y from portal2027_ce_yo();
  select * into q from portal2027_ce_equipos where lider_id=y.estudiante_id for update;
  if not found then raise exception 'Solo el líder del equipo puede repartir los roles'; end if;
  if p_rol is null or p_rol not in ('Investigador/a','Secretario/a','Encargado/a de materiales','Fotógrafo/a y tecnología','Vocero/a','Artista (música, baile o drama)','Integrante') then
    raise exception 'Ese rol no es válido'; end if;
  if p_estudiante = q.lider_id then raise exception 'El líder siempre tiene el rol de Líder'; end if;
  update portal2027_ce_integrantes set rol=p_rol where equipo_id=q.id and estudiante_id=p_estudiante;
  if not found then raise exception 'Ese estudiante no está en tu equipo'; end if;
end $$;

-- Nota de trabajo de cada integrante (de 1 a 5). Solo la pone el líder; el líder no se califica a sí mismo.
create or replace function public.portal2027_ce_nota(p_estudiante uuid, p_nota numeric)
returns void language plpgsql security definer set search_path=public as $$
declare y record; q record;
begin
  select * into y from portal2027_ce_yo();
  select * into q from portal2027_ce_equipos where lider_id=y.estudiante_id for update;
  if not found then raise exception 'Solo el líder del equipo puede evaluar a los integrantes'; end if;
  if p_nota is not null and (p_nota < 1 or p_nota > 5) then raise exception 'La nota debe estar entre 1 y 5'; end if;
  if p_estudiante = q.lider_id then raise exception 'El líder no se evalúa a sí mismo'; end if;
  update portal2027_ce_integrantes set nota_lider=round(p_nota,1) where equipo_id=q.id and estudiante_id=p_estudiante;
  if not found then raise exception 'Ese estudiante no está en tu equipo'; end if;
end $$;

create or replace function public.portal2027_ce_disolver()
returns void language plpgsql security definer set search_path=public as $$
declare y record;
begin
  select * into y from portal2027_ce_yo();
  delete from portal2027_ce_equipos where lider_id=y.estudiante_id;
  if not found then raise exception 'Solo el líder puede disolver el equipo'; end if;
end $$;

-- Vista del profesor: equipos del salón con roles y notas del líder, y los estudiantes sin equipo.
create or replace function public.portal2027_ce_equipos_salon(p_salon uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_eq jsonb; v_sin jsonb;
begin
  if not (portal2027_tiene_rol('administrador') or portal2027_es_profesor_de_salon(p_salon)) then
    raise exception 'No tiene permiso para ver los equipos de este salón'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('nombre',q.nombre,'grito',q.grito,
      'total',(select count(*) from portal2027_ce_integrantes where equipo_id=q.id),
      'integrantes',(select coalesce(jsonb_agg(jsonb_build_object('nombre',e.apellidos||', '||e.nombres,'rol',i.rol,
          'es_lider',(e.id=q.lider_id),'nota',i.nota_lider) order by (e.id=q.lider_id) desc, e.apellidos, e.nombres),'[]'::jsonb)
        from portal2027_ce_integrantes i join portal2027_estudiantes e on e.id=i.estudiante_id where i.equipo_id=q.id))
    order by q.creado_en),'[]'::jsonb) into v_eq
  from portal2027_ce_equipos q where q.salon_id=p_salon;
  select coalesce(jsonb_agg(e.apellidos||', '||e.nombres order by e.apellidos, e.nombres),'[]'::jsonb) into v_sin
  from portal2027_matriculas m
  join portal2027_anios a on a.id=m.anio_id and a.anio=2027
  join portal2027_estudiantes e on e.id=m.estudiante_id
  where m.salon_id=p_salon and not exists(select 1 from portal2027_ce_integrantes x where x.estudiante_id=e.id);
  return jsonb_build_object('equipos',v_eq,'sin_equipo',v_sin);
end $$;

-- Control en el servidor: en las partes del proyecto, el estudiante solo puede entregar si es el líder
-- de un equipo de 4 a 6 integrantes. El profesor y el administrador no se ven afectados.
create or replace function public.portal2027_ce_guardia_entrega()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_titulo text; v_est uuid;
begin
  select t.titulo into v_titulo from portal2027_tareas t where t.id=new.tarea_id;
  if v_titulo is null or (v_titulo not like '🎬 Ciencia en Escena · %' and v_titulo not like 'Proyecto final · %') then
    return new; end if;
  select e.id into v_est from portal2027_matriculas m join portal2027_estudiantes e on e.id=m.estudiante_id
    where m.id=new.matricula_id and e.usuario_id=auth.uid();
  if v_est is null then return new; end if;   -- no es el estudiante dueño de la entrega (profesor, administrador)
  if not exists(select 1 from portal2027_ce_equipos q
      where q.lider_id=v_est
        and (select count(*) from portal2027_ce_integrantes i where i.equipo_id=q.id) between 4 and 6) then
    raise exception 'Solo el líder de un equipo de 4 a 6 integrantes puede entregar las partes de Ciencia en Escena';
  end if;
  return new;
end $$;

drop trigger if exists portal2027_ce_guardia_entrega on public.portal2027_entregas;
create trigger portal2027_ce_guardia_entrega before insert or update on public.portal2027_entregas
  for each row execute function public.portal2027_ce_guardia_entrega();

revoke all on function public.portal2027_ce_yo(), public.portal2027_ce_mi_equipo(),
  public.portal2027_ce_crear_equipo(text,text), public.portal2027_ce_agregar(uuid), public.portal2027_ce_quitar(uuid),
  public.portal2027_ce_rol(uuid,text), public.portal2027_ce_nota(uuid,numeric), public.portal2027_ce_disolver(),
  public.portal2027_ce_equipos_salon(uuid), public.portal2027_ce_guardia_entrega() from public, anon;
grant execute on function public.portal2027_ce_mi_equipo(), public.portal2027_ce_crear_equipo(text,text),
  public.portal2027_ce_agregar(uuid), public.portal2027_ce_quitar(uuid), public.portal2027_ce_rol(uuid,text),
  public.portal2027_ce_nota(uuid,numeric), public.portal2027_ce_disolver(), public.portal2027_ce_equipos_salon(uuid)
  to authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
