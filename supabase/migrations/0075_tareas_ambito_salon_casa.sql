-- 0075_tareas_ambito_salon_casa.sql
-- Cada tarea indica dónde se realiza: 'salon' (en el salón) o 'casa' (en casa).
-- Ejecutar una sola vez en Supabase > SQL Editor ANTES de subir los archivos web.
-- Las tareas existentes quedan como 'salon' (valor por defecto).
begin;

alter table public.portal2027_tareas
  add column if not exists ambito text not null default 'salon';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'portal2027_tareas_ambito_chk') then
    alter table public.portal2027_tareas
      add constraint portal2027_tareas_ambito_chk check (ambito in ('salon', 'casa'));
  end if;
end $$;

-- Cambia el ámbito de una tarea. Solo quien puede editar la asignación.
create or replace function public.portal2027_definir_ambito_tarea(p_id uuid, p_ambito text)
returns boolean language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if p_ambito not in ('salon', 'casa') then raise exception 'Ámbito inválido'; end if;
  select * into r from public.portal2027_tareas where id = p_id for update;
  if not found then raise exception 'La tarea no existe'; end if;
  if not public.portal2027_puede_editar_asignacion(r.asignacion_id) then
    raise exception 'No tiene permiso para esta acción (row-level security)';
  end if;
  update public.portal2027_tareas set ambito = p_ambito where id = p_id;
  return true;
end $$;
revoke all on function public.portal2027_definir_ambito_tarea(uuid, text) from public, anon;
grant execute on function public.portal2027_definir_ambito_tarea(uuid, text) to authenticated;

-- El estudiante también debe ver el ámbito: se agrega 'ambito' al JSON de portal2027_mis_clases
-- sobre la definición vigente (así no se pisa ninguna migración anterior).
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.portal2027_mis_clases(uuid)'::regprocedure) into v_def;
  if v_def like '%''ambito'', t.ambito%' then
    return;   -- ya aplicado
  end if;
  if position('''fecha_limite'', t.fecha_limite,' in v_def) = 0 then
    raise exception 'No se encontró el punto de inserción en portal2027_mis_clases; avise antes de continuar';
  end if;
  v_def := replace(v_def, '''fecha_limite'', t.fecha_limite,', '''ambito'', t.ambito, ''fecha_limite'', t.fecha_limite,');
  execute v_def;
end $$;

notify pgrst, 'reload schema';
commit;
