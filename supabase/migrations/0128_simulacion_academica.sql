begin;
-- SOLO para una base independiente de simulación.
create table public.portal2027_simulacion (
 id integer primary key check(id=1),
 fecha date
);
insert into public.portal2027_simulacion values(1,null);
alter table public.portal2027_simulacion enable row level security;
revoke all on public.portal2027_simulacion from anon, authenticated;
grant select, update(fecha) on public.portal2027_simulacion to authenticated;
create policy simulacion_leer on public.portal2027_simulacion for select to authenticated using (true);
create policy simulacion_admin on public.portal2027_simulacion for update to authenticated using (public.portal2027_es_admin()) with check (public.portal2027_es_admin());
create function public.portal2027_fecha_academica() returns timestamptz language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((select (fecha + (now() at time zone 'America/Panama')::time) at time zone 'America/Panama' from public.portal2027_simulacion where id=1),now());
$$;
-- Cambiar únicamente comparaciones de vencimiento, no auditoría ni temporizadores.
do $$ declare f record; cuerpo text; nuevo text; begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('portal2027_entregar_tarea_archivos','portal2027_guardar_lectura','portal2027_guardar_practica') loop
 cuerpo:=pg_get_functiondef(f.oid);
 nuevo:=regexp_replace(cuerpo,'now\(\)(\s*>\s*t\.fecha_limite)','public.portal2027_fecha_academica()\1','g');
 if nuevo<>cuerpo then execute nuevo; end if;
 end loop;
end $$;

commit;
