-- Requiere las migraciones de Portal 2027 hasta 0168.
-- Planificación detallada de cada clase: objetivo, inicio, desarrollo, cierre, recursos y observaciones privadas.
-- Las observaciones solo las ve el docente: la tabla plan_clases solo se puede leer con permiso de edición
-- y el portal del estudiante usa portal2027_mis_unidades, que no incluye estas columnas.
begin;

alter table public.portal2027_plan_clases
  add column if not exists objetivo text,
  add column if not exists inicio_actividad text,
  add column if not exists desarrollo_actividad text,
  add column if not exists cierre_actividad text,
  add column if not exists recursos text,
  add column if not exists observaciones text;

create or replace function public.portal2027_editar_detalle_unidad(
  p_clase uuid, p_objetivo text, p_inicio text, p_desarrollo text, p_cierre text, p_recursos text, p_observaciones text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if coalesce(length(p_objetivo),0)>600 or coalesce(length(p_inicio),0)>2000 or coalesce(length(p_desarrollo),0)>2000
     or coalesce(length(p_cierre),0)>2000 or coalesce(length(p_recursos),0)>1000 or coalesce(length(p_observaciones),0)>2000 then
    raise exception 'Alguno de los textos es demasiado largo';
  end if;
  update portal2027_plan_clases set
    objetivo=nullif(trim(p_objetivo),''), inicio_actividad=nullif(trim(p_inicio),''),
    desarrollo_actividad=nullif(trim(p_desarrollo),''), cierre_actividad=nullif(trim(p_cierre),''),
    recursos=nullif(trim(p_recursos),''), observaciones=nullif(trim(p_observaciones),''),
    version=version+1, actualizado_en=now()
  where id in (select id from portal2027_destinos_unidad(p_clase));
end $$;

revoke all on function public.portal2027_editar_detalle_unidad(uuid,text,text,text,text,text,text) from public,anon;
grant execute on function public.portal2027_editar_detalle_unidad(uuid,text,text,text,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
