begin;
alter table public.portal2027_estudiantes add column if not exists fecha_nacimiento date;
create or replace function public.portal2027_cedula_9b_autorizada(ruta text) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select public.portal2027_es_admin() and exists (
 select 1 from public.portal2027_matriculas m join public.portal2027_salones s on s.id=m.salon_id join public.portal2027_anios a on a.id=m.anio_id
 where a.anio=2027 and upper(trim(s.nombre))='9B' and m.estado='activo' and ruta in (m.estudiante_id::text||'/delante',m.estudiante_id::text||'/detras'));
$$;
revoke all on function public.portal2027_cedula_9b_autorizada(text) from public,anon;
grant execute on function public.portal2027_cedula_9b_autorizada(text) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('portal2027-cedulas-9b','portal2027-cedulas-9b',false,10485760,array['image/jpeg','image/png','image/webp']) on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy cedula9b_ver on storage.objects for select to authenticated using (bucket_id='portal2027-cedulas-9b' and public.portal2027_cedula_9b_autorizada(name));
create policy cedula9b_subir on storage.objects for insert to authenticated with check (bucket_id='portal2027-cedulas-9b' and public.portal2027_cedula_9b_autorizada(name));
create policy cedula9b_cambiar on storage.objects for update to authenticated using (bucket_id='portal2027-cedulas-9b' and public.portal2027_cedula_9b_autorizada(name)) with check (bucket_id='portal2027-cedulas-9b' and public.portal2027_cedula_9b_autorizada(name));
notify pgrst,'reload schema';
commit;
