-- 0114_duelo_limpieza.sql
-- Duelo Científico: limpieza final. Se puede ejecutar más de una vez.
-- 1. Elimina la función de práctica antigua (reemplazada por duelo_practica_autonoma_iniciar).
-- 2. Cierra el acceso directo a duelo_bancos (guarda respuestas correctas): solo funciones del servidor.
begin;
drop function if exists public.duelo_practica_banco_autonomo();
do $$
declare f record;
begin
  for f in select oid::regprocedure as sig from pg_proc
           where proname = 'duelo_practica_banco_autonomo' and pronamespace = 'public'::regnamespace
  loop execute 'drop function if exists ' || f.sig; end loop;
end $$;
alter table public.duelo_bancos enable row level security;
revoke all on public.duelo_bancos from anon, authenticated;
commit;
