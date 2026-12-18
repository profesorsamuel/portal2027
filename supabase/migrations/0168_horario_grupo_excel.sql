-- 0168 · El horario de cada grupo también puede ser un Excel (.xlsx), además de JPG, PNG o WebP.
-- Ejecutar en Supabase > SQL Editor después de la 0167. Se puede ejecutar varias veces.
begin;

update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp',
                                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
 where id = 'portal2027-horarios-grupo';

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
  if p_ruta is null or p_ruta !~ ('^' || p_salon::text || '/[0-9a-f-]+[.](png|jpg|webp|xlsx)$')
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

revoke all on function public.portal2027_horario_grupo_publicar(uuid, text, text) from public, anon;
grant execute on function public.portal2027_horario_grupo_publicar(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
