-- Los grupos de cada clase quedan numerados 1, 2, 3… según se armaron.
-- Si un líder disuelve su grupo, los siguientes corren un número. No cambia integrantes ni notas.
begin;
create or replace function public.portal2027_renumerar_grupos()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare g record;
begin
  -- De menor a mayor, para no repetir número mientras se corren.
  for g in select id from public.portal2027_grupos_clase
    where clase_id=old.clase_id and numero>old.numero order by numero
  loop
    update public.portal2027_grupos_clase set numero=numero-1 where id=g.id;
  end loop;
  return null;
end $$;
revoke all on function public.portal2027_renumerar_grupos() from public,anon,authenticated;
drop trigger if exists portal2027_renumerar_grupos on public.portal2027_grupos_clase;
create trigger portal2027_renumerar_grupos after delete on public.portal2027_grupos_clase
  for each row execute function public.portal2027_renumerar_grupos();

-- Cerrar los huecos que ya existan.
do $do$
declare g record;
begin
  for g in select id,nuevo from (
      select id,clase_id,numero,row_number() over(partition by clase_id order by numero) nuevo
      from public.portal2027_grupos_clase) x
    where numero<>nuevo order by clase_id,numero
  loop
    update public.portal2027_grupos_clase set numero=g.nuevo where id=g.id;
  end loop;
end $do$;
commit;
