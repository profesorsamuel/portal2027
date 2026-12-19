-- Espacios creativos del proyecto: video, canción o drama, y chistes.
-- El estudiante sube PDF, imagen o MP3 (hasta 15 MB) o pega un enlace (YouTube, etc.).
-- No toca tablas existentes. Ejecutar en Supabase > SQL Editor > Run. Se puede ejecutar más de una vez.
BEGIN;

create table if not exists public.portal2027_aportes_creativos(
  id uuid primary key default gen_random_uuid(),
  estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete cascade,
  tipo text not null check (tipo in ('video','cancion_drama','chiste')),
  titulo text not null default '' check (length(titulo) <= 120),
  enlace text check (enlace is null or (length(enlace) <= 2048 and enlace ~* '^https://[^[:space:]]+$')),
  archivo_ruta text,
  archivo_nombre text check (archivo_nombre is null or length(archivo_nombre) <= 200),
  creado_en timestamptz not null default now(),
  check (enlace is not null or archivo_ruta is not null));
create index if not exists portal2027_aportes_est_idx on public.portal2027_aportes_creativos(estudiante_id, tipo);
alter table public.portal2027_aportes_creativos enable row level security;
revoke all on public.portal2027_aportes_creativos from public, anon, authenticated;

grant execute on function public.portal2027_ce_yo() to authenticated;

-- Mis aportes (solo los del estudiante que entra).
create or replace function public.portal2027_aportes_mios()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare y record;
begin
  select * into y from portal2027_ce_yo();
  if y.estudiante_id is null then raise exception 'Solo los estudiantes tienen espacios creativos'; end if;
  return jsonb_build_object('estudiante_id', y.estudiante_id,
    'aportes', coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'tipo',a.tipo,'titulo',a.titulo,
        'enlace',a.enlace,'ruta',a.archivo_ruta,'nombre',a.archivo_nombre,'creado_en',a.creado_en) order by a.creado_en)
      from portal2027_aportes_creativos a where a.estudiante_id=y.estudiante_id),'[]'::jsonb));
end $$;

-- Guardar un aporte (archivo ya subido, enlace, o ambos). Máximo 8 por espacio.
create or replace function public.portal2027_aporte_guardar(p_tipo text, p_titulo text, p_enlace text, p_ruta text, p_nombre text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare y record; v_id uuid; v_enlace text := nullif(btrim(coalesce(p_enlace,'')),''); v_ruta text := nullif(btrim(coalesce(p_ruta,'')),'');
begin
  select * into y from portal2027_ce_yo();
  if y.estudiante_id is null then raise exception 'Solo los estudiantes pueden enviar'; end if;
  if p_tipo not in ('video','cancion_drama','chiste') then raise exception 'Espacio no válido'; end if;
  if v_enlace is null and v_ruta is null then raise exception 'Agrega un enlace o un archivo'; end if;
  if v_ruta is not null and v_ruta not like 'aportes/'||y.estudiante_id::text||'/%' then raise exception 'Archivo no válido'; end if;
  if (select count(*) from portal2027_aportes_creativos where estudiante_id=y.estudiante_id and tipo=p_tipo) >= 8 then
    raise exception 'Ya tienes 8 envíos en este espacio. Borra uno para agregar otro.'; end if;
  insert into portal2027_aportes_creativos(estudiante_id,tipo,titulo,enlace,archivo_ruta,archivo_nombre)
  values (y.estudiante_id,p_tipo,left(btrim(coalesce(p_titulo,'')),120),v_enlace,v_ruta,left(p_nombre,200))
  returning id into v_id;
  return jsonb_build_object('id',v_id);
end $$;

-- Borrar un aporte mío; devuelve la ruta para que el navegador borre también el archivo.
create or replace function public.portal2027_aporte_borrar(p_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare y record; r text;
begin
  select * into y from portal2027_ce_yo();
  if y.estudiante_id is null then raise exception 'Solo los estudiantes pueden borrar'; end if;
  delete from portal2027_aportes_creativos where id=p_id and estudiante_id=y.estudiante_id returning archivo_ruta into r;
  if not found then raise exception 'No se encontró el envío'; end if;
  return jsonb_build_object('ruta',r);
end $$;

-- Vista para profesores y administradores: todos los aportes con nombre y salón.
create or replace function public.portal2027_aportes_docente(p_tipo text default null)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not (portal2027_tiene_rol('profesor') or portal2027_tiene_rol('administrador')) then raise exception 'Sin permiso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'tipo',a.tipo,'titulo',a.titulo,'enlace',a.enlace,
      'ruta',a.archivo_ruta,'nombre',a.archivo_nombre,'creado_en',a.creado_en,
      'estudiante',e.apellidos||', '||e.nombres,'salon_id',m.salon_id) order by e.apellidos,e.nombres,a.creado_en)
    from portal2027_aportes_creativos a
    join portal2027_estudiantes e on e.id=a.estudiante_id
    left join portal2027_matriculas m on m.estudiante_id=e.id
    where p_tipo is null or a.tipo=p_tipo),'[]'::jsonb);
end $$;

revoke execute on function public.portal2027_aportes_mios(), public.portal2027_aporte_guardar(text,text,text,text,text),
  public.portal2027_aporte_borrar(uuid), public.portal2027_aportes_docente(text) from public, anon;
grant execute on function public.portal2027_aportes_mios(), public.portal2027_aporte_guardar(text,text,text,text,text),
  public.portal2027_aporte_borrar(uuid), public.portal2027_aportes_docente(text) to authenticated;

-- Archivos: carpeta aportes/<estudiante>/<espacio>/<archivo> dentro del bucket de entregas.
drop policy if exists portal2027_aportes_obj_ver on storage.objects;
create policy portal2027_aportes_obj_ver on storage.objects for select to authenticated
  using (bucket_id='portal2027-entregas' and (storage.foldername(name))[1]='aportes'
    and ((storage.foldername(name))[2] = (select estudiante_id::text from public.portal2027_ce_yo())
         or public.portal2027_tiene_rol('profesor') or public.portal2027_tiene_rol('administrador')));
drop policy if exists portal2027_aportes_obj_subir on storage.objects;
create policy portal2027_aportes_obj_subir on storage.objects for insert to authenticated
  with check (bucket_id='portal2027-entregas' and (storage.foldername(name))[1]='aportes'
    and (storage.foldername(name))[2] = (select estudiante_id::text from public.portal2027_ce_yo()));
drop policy if exists portal2027_aportes_obj_borrar on storage.objects;
create policy portal2027_aportes_obj_borrar on storage.objects for delete to authenticated
  using (bucket_id='portal2027-entregas' and (storage.foldername(name))[1]='aportes'
    and (storage.foldername(name))[2] = (select estudiante_id::text from public.portal2027_ce_yo()));

notify pgrst, 'reload schema';
COMMIT;
