-- 0167 · Horario de cada grupo en imagen (JPG, PNG o WebP; también foto tomada con el celular)
-- Ejecutar en Supabase > SQL Editor. Se puede ejecutar varias veces sin dañar nada.
-- Quién sube/quita: solo administradores.
-- Quién ve: administradores, profesores con asignación en ese grupo, consejeros del grupo
--           y estudiantes con matrícula activa en ese grupo.
begin;

create table if not exists public.portal2027_horarios_grupo (
  salon_id       uuid primary key references public.portal2027_salones (id) on delete cascade,
  archivo_ruta   text not null,
  archivo_nombre text not null check (length(archivo_nombre) between 1 and 150),
  actualizado_en timestamptz not null default now()
);
alter table public.portal2027_horarios_grupo enable row level security;
revoke all on public.portal2027_horarios_grupo from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portal2027-horarios-grupo', 'portal2027-horarios-grupo', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.portal2027_puede_ver_horario_grupo(p_salon uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_salon is not null and (
    public.portal2027_es_admin()
    or exists (select 1 from public.portal2027_asignaciones a
                where a.salon_id = p_salon and a.profesor_id = auth.uid())
    or exists (select 1 from public.portal2027_consejeros_salon c
                where c.salon_id = p_salon and c.consejero_id = auth.uid())
    or exists (select 1 from public.portal2027_matriculas m
                join public.portal2027_estudiantes e on e.id = m.estudiante_id
               where m.salon_id = p_salon and m.estado = 'activo' and e.usuario_id = auth.uid())
  )
$$;
revoke execute on function public.portal2027_puede_ver_horario_grupo(uuid) from public, anon;
grant execute on function public.portal2027_puede_ver_horario_grupo(uuid) to authenticated;

-- Archivos: la primera carpeta de la ruta es el id del grupo.
drop policy if exists portal2027_horgrupo_obj_ver on storage.objects;
create policy portal2027_horgrupo_obj_ver on storage.objects for select to authenticated
  using (bucket_id = 'portal2027-horarios-grupo'
         and public.portal2027_puede_ver_horario_grupo(public.portal2027_uuid_o_nulo((storage.foldername(name))[1])));
drop policy if exists portal2027_horgrupo_obj_subir on storage.objects;
create policy portal2027_horgrupo_obj_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'portal2027-horarios-grupo' and public.portal2027_es_admin());
drop policy if exists portal2027_horgrupo_obj_borrar on storage.objects;
create policy portal2027_horgrupo_obj_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'portal2027-horarios-grupo' and public.portal2027_es_admin());

-- Lista los horarios que la persona puede ver.
create or replace function public.portal2027_horarios_grupo_listar()
returns table (salon_id uuid, archivo_ruta text, archivo_nombre text, actualizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select h.salon_id, h.archivo_ruta, h.archivo_nombre, h.actualizado_en
    from public.portal2027_horarios_grupo h
   where public.portal2027_puede_ver_horario_grupo(h.salon_id)
$$;

-- Publica (o reemplaza) el horario de un grupo. Devuelve la ruta anterior para que la página borre ese archivo.
create or replace function public.portal2027_horario_grupo_publicar(p_salon uuid, p_ruta text, p_nombre text)
returns text language plpgsql security definer set search_path = public as $$
declare v_anterior text;
begin
  if not public.portal2027_es_admin() then
    raise exception 'Sin permiso para publicar este horario';
  end if;
  if not exists (select 1 from public.portal2027_salones where id = p_salon) then
    raise exception 'El grupo no existe';
  end if;
  if p_ruta is null or p_ruta !~ ('^' || p_salon::text || '/[0-9a-f-]+[.](png|jpg|webp)$')
     or p_nombre is null or length(btrim(p_nombre)) not between 1 and 150
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'portal2027-horarios-grupo' and o.name = p_ruta) then
    raise exception 'Archivo de horario inválido';
  end if;
  select archivo_ruta into v_anterior from public.portal2027_horarios_grupo where salon_id = p_salon;
  insert into public.portal2027_horarios_grupo (salon_id, archivo_ruta, archivo_nombre)
  values (p_salon, p_ruta, btrim(p_nombre))
  on conflict (salon_id) do update
    set archivo_ruta = excluded.archivo_ruta, archivo_nombre = excluded.archivo_nombre, actualizado_en = now();
  return case when v_anterior is distinct from p_ruta then v_anterior end;
end $$;

-- Quita el horario de un grupo. Devuelve la ruta del archivo para que la página lo borre.
create or replace function public.portal2027_horario_grupo_retirar(p_salon uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_ruta text;
begin
  if not public.portal2027_es_admin() then
    raise exception 'Sin permiso';
  end if;
  delete from public.portal2027_horarios_grupo where salon_id = p_salon returning archivo_ruta into v_ruta;
  return v_ruta;
end $$;

revoke all on function public.portal2027_horarios_grupo_listar(),
  public.portal2027_horario_grupo_publicar(uuid, text, text),
  public.portal2027_horario_grupo_retirar(uuid) from public, anon;
grant execute on function public.portal2027_horarios_grupo_listar(),
  public.portal2027_horario_grupo_publicar(uuid, text, text),
  public.portal2027_horario_grupo_retirar(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
