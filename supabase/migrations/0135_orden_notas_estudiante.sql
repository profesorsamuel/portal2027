-- Las notas consultan las tareas publicadas de su propio salón con el orden de la lista docente.
create or replace function public.portal2027_mi_orden_tareas(p_trimestre uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v_salon uuid;
begin
  if not public.portal2027_tiene_rol('estudiante') then
    raise exception 'No tiene permiso para esta acción (row-level security)';
  end if;
  select m.salon_id into v_salon
    from public.portal2027_matriculas m
    join public.portal2027_estudiantes s on s.id=m.estudiante_id
    join public.portal2027_trimestres tr on tr.anio_id=m.anio_id
   where s.usuario_id=auth.uid() and tr.id=p_trimestre and m.estado='activo'
   limit 1;
  if v_salon is null then return jsonb_build_object('materias','[]'::jsonb); end if;
  return jsonb_build_object('materias',coalesce((
    select jsonb_agg(jsonb_build_object('asignacion_id',a.id,'tareas',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',t.id,'clase_id',t.clase_id,'clase_numero',c.numero,
        'titulo',t.titulo,'instrucciones',t.instrucciones,'ambito',t.ambito,
        'orden_presentacion',t.orden_presentacion,'creado_en',t.creado_en
      ) order by c.numero,t.orden_presentacion nulls last,t.creado_en,t.id)
      from public.portal2027_tareas t
      join public.portal2027_plan_clases c on c.id=t.clase_id
      where t.asignacion_id=a.id and t.trimestre_id=p_trimestre
        and t.publicada and t.eliminada_en is null and c.eliminada_en is null
    ),'[]'::jsonb)))
    from public.portal2027_asignaciones a
    where a.salon_id=v_salon
  ),'[]'::jsonb));
end $$;
revoke all on function public.portal2027_mi_orden_tareas(uuid) from public,anon;
grant execute on function public.portal2027_mi_orden_tareas(uuid) to authenticated;
