-- Horario Jiral 2027: ejecutar una vez en SQL Editor del proyecto meduca2027.
-- Cada cuenta autenticada solo ve y modifica su propio horario.
create table if not exists public.horario_jiral_2027 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  datos jsonb not null,
  revision bigint not null default 1,
  actualizado_en timestamptz not null default now(),
  constraint horario_jiral_2027_datos_objeto check (jsonb_typeof(datos) = 'object')
);

alter table public.horario_jiral_2027 enable row level security;
revoke all on public.horario_jiral_2027 from anon;
revoke all on public.horario_jiral_2027 from authenticated;
grant select on public.horario_jiral_2027 to authenticated;

drop policy if exists horario_jiral_leer_propio on public.horario_jiral_2027;
create policy horario_jiral_leer_propio on public.horario_jiral_2027
for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists horario_jiral_crear_propio on public.horario_jiral_2027;
create policy horario_jiral_crear_propio on public.horario_jiral_2027
for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists horario_jiral_editar_propio on public.horario_jiral_2027;
create policy horario_jiral_editar_propio on public.horario_jiral_2027
for update to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- Evita que una computadora sobrescriba silenciosamente una edición más reciente.
create or replace function public.horario_jiral_guardar(
  p_revision bigint,
  p_datos jsonb
) returns table (nueva_revision bigint, guardado_en timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'SESION_REQUERIDA' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_datos) is distinct from 'object'
     or pg_column_size(p_datos) > 2000000 then
    raise exception 'DATOS_INVALIDOS' using errcode = 'P0001';
  end if;

  insert into public.horario_jiral_2027 as h (user_id, datos, revision, actualizado_en)
  values (auth.uid(), p_datos, 1, now())
  on conflict (user_id) do update
    set datos = excluded.datos,
        revision = h.revision + 1,
        actualizado_en = now()
    where h.revision = p_revision
  returning h.revision, h.actualizado_en
  into nueva_revision, guardado_en;

  if not found then
    raise exception 'HORARIO_VERSION_CONFLICTO' using errcode = 'P0001';
  end if;
  return next;
end;
$$;

revoke all on function public.horario_jiral_guardar(bigint, jsonb) from public, anon;
grant execute on function public.horario_jiral_guardar(bigint, jsonb) to authenticated;
