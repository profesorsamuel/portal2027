begin;
alter table public.portal2027_practica_sesiones add column if not exists consultas integer not null default 0;
alter table public.portal2027_practica_sesiones add column if not exists dialogo jsonb not null default '[]'::jsonb;
commit;
