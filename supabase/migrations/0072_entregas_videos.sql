-- Videos en las entregas de tareas (MP4, MOV de iPhone y WEBM), hasta 50 MB por video.
-- Ejecutar una sola vez en Supabase > SQL Editor. No toca notas, entregas ni archivos existentes.
-- El navegador sigue limitando fotos y documentos a 15 MB; solo los videos pueden llegar a 50 MB.
-- IMPORTANTE: el plan gratuito de Supabase permite como máximo 50 MB por archivo y 1 GB en total.
begin;
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array(
      select distinct x from unnest(
        coalesce(allowed_mime_types, array[]::text[]) || array['video/mp4', 'video/quicktime', 'video/webm']
      ) as x)
where id = 'portal2027-entregas';
do $$
begin
  if not exists (select 1 from storage.buckets where id = 'portal2027-entregas' and file_size_limit = 52428800) then
    raise exception 'No se encontró el bucket portal2027-entregas. Instale primero las migraciones 0011 a 0046';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
