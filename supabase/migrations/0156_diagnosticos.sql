BEGIN;
-- Control del diagnóstico inicial. No toca la libreta.
create table if not exists public.portal2027_diagnosticos(
  estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete cascade,
  grado text not null,
  correctas int not null check (correctas between 0 and 8),
  creado_en timestamptz not null default now(),
  primary key (estudiante_id, grado));
alter table public.portal2027_diagnosticos enable row level security;
revoke all on public.portal2027_diagnosticos from anon, authenticated;

create or replace function public.portal2027_diagnostico_yo()
returns table(estudiante_id uuid, nombre text, grado text, correctas int)
language sql stable security definer set search_path=public as $$
  select e.id, e.nombres||' '||e.apellidos, s.grado, d.correctas
  from portal2027_estudiantes e
  join portal2027_matriculas m on m.estudiante_id=e.id
  join portal2027_anios a on a.id=m.anio_id and a.anio=2027
  join portal2027_salones s on s.id=m.salon_id
  left join portal2027_diagnosticos d on d.estudiante_id=e.id and d.grado=s.grado
  where e.usuario_id=auth.uid() limit 1 $$;

-- Solo cuenta el primer intento.
create or replace function public.portal2027_diagnostico_guardar(p_correctas int)
returns void language sql security definer set search_path=public as $$
  insert into portal2027_diagnosticos(estudiante_id,grado,correctas)
  select y.estudiante_id,y.grado,p_correctas from portal2027_diagnostico_yo() y
  on conflict do nothing $$;

create or replace function public.portal2027_diagnostico_lista()
returns table(salon text, nombre text, correctas int, fecha timestamptz)
language sql stable security definer set search_path=public as $$
  select s.nombre, e.apellidos||', '||e.nombres, d.correctas, d.creado_en
  from portal2027_diagnosticos d
  join portal2027_estudiantes e on e.id=d.estudiante_id
  join portal2027_matriculas m on m.estudiante_id=e.id
  join portal2027_anios a on a.id=m.anio_id and a.anio=2027
  join portal2027_salones s on s.id=m.salon_id and s.grado=d.grado
  where portal2027_tiene_rol('administrador') or portal2027_es_profesor_de_salon(s.id)
  order by 1,2 $$;

revoke all on function public.portal2027_diagnostico_yo(), public.portal2027_diagnostico_guardar(int), public.portal2027_diagnostico_lista() from public, anon;
grant execute on function public.portal2027_diagnostico_yo(), public.portal2027_diagnostico_guardar(int), public.portal2027_diagnostico_lista() to authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
