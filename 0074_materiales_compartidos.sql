begin;
-- Recursos originales compartidos por profesor, materia, grado y año.
create or replace function public.portal2027_materiales_compartidos(p_asignacion uuid,p_trimestre uuid)
returns setof jsonb language sql stable security definer set search_path=public as $$
 select to_jsonb(m) || jsonb_build_object('clase_id', local.id, 'clase_numero', local.numero, 'clase_tema', local.tema, 'clase_original_id', m.clase_id)
 from portal2027_asignaciones a
 join portal2027_salones s on s.id=a.salon_id
 join portal2027_asignaciones b on b.profesor_id=a.profesor_id and b.materia_id=a.materia_id
 join portal2027_salones sb on sb.id=b.salon_id and sb.grado=s.grado and sb.anio_id=s.anio_id
 join portal2027_materiales m on m.asignacion_id=b.id and m.trimestre_id=p_trimestre
 left join portal2027_plan_clases origen on origen.id=m.clase_id
 left join portal2027_plan_clases local on local.asignacion_id=a.id and local.trimestre_id=p_trimestre and local.numero=origen.numero and local.eliminada_en is null
 where a.id=p_asignacion and (m.clase_id is null or (local.id is not null and origen.eliminada_en is null))
 and (public.portal2027_puede_editar_asignacion(a.id) and public.portal2027_puede_editar_asignacion(b.id)
 or (public.portal2027_mi_matricula_en_asignacion(a.id) is not null and m.publicado and m.eliminado_en is null and (m.clase_id is null or (local.visible_estudiantes and origen.visible_estudiantes))))
$$;
revoke all on function public.portal2027_materiales_compartidos(uuid,uuid) from public,anon;
grant execute on function public.portal2027_materiales_compartidos(uuid,uuid) to authenticated;
create or replace function public.portal2027_puede_leer_material(p_ruta text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.portal2027_materiales m
    where m.archivo_ruta = p_ruta and m.eliminado_en is null
      and (public.portal2027_puede_editar_asignacion(m.asignacion_id)
           or (m.publicado and public.portal2027_mi_matricula_en_asignacion(m.asignacion_id) is not null))
  )
  or exists (
    select 1 from portal2027_asignaciones a cross join lateral public.portal2027_materiales_compartidos(a.id, (select m.trimestre_id from portal2027_materiales m where m.archivo_ruta=p_ruta limit 1)) x
    where x->>'archivo_ruta'=p_ruta and x->>'eliminado_en' is null
  )
  or exists (
    select 1 from public.portal2027_tareas_adjuntos a
    join public.portal2027_tareas t on t.id = a.tarea_id
    where a.archivo_ruta = p_ruta and t.eliminada_en is null
      and (public.portal2027_puede_editar_asignacion(t.asignacion_id)
           or (t.publicada and public.portal2027_mi_matricula_en_asignacion(t.asignacion_id) is not null))
  );
$$;

create or replace function public.portal2027_mis_clases(p_trimestre uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_mat uuid; v_salon uuid; v_res jsonb;
begin
  if not public.portal2027_tiene_rol('estudiante') then
    raise exception 'No tiene permiso para esta acción (row-level security)';
  end if;
  select m.id, m.salon_id into v_mat, v_salon
    from public.portal2027_matriculas m
    join public.portal2027_estudiantes e on e.id = m.estudiante_id
    join public.portal2027_trimestres t on t.anio_id = m.anio_id
    where e.usuario_id = auth.uid() and t.id = p_trimestre;
  if v_mat is null then return jsonb_build_object('materias', '[]'::jsonb); end if;

  select coalesce(jsonb_agg(s.x order by s.x ->> 'materia'), '[]'::jsonb) into v_res from (
    select jsonb_build_object(
      'asignacion_id', a.id,
      'materia', mt.nombre,
      'materiales', coalesce((
        select jsonb_agg(x order by x->>'creado_en' desc) from public.portal2027_materiales_compartidos(a.id,p_trimestre) x where (x->>'publicado')::boolean and x->>'eliminado_en' is null), '[]'::jsonb),
      'tareas', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'titulo', t.titulo, 'instrucciones', t.instrucciones,
                 'clase_id', t.clase_id, 'clase_numero', (select c.numero from public.portal2027_plan_clases c where c.id=t.clase_id), 'clase_tema', (select c.tema from public.portal2027_plan_clases c where c.id=t.clase_id), 'fecha_limite', t.fecha_limite, 'creado_en', t.creado_en, 'vale_nota', t.evaluacion_id is not null,
                 'adjuntos', coalesce((
                   select jsonb_agg(jsonb_build_object('id', ad.id, 'tipo', ad.tipo, 'titulo', ad.titulo,
                            'archivo_ruta', ad.archivo_ruta, 'archivo_nombre', ad.archivo_nombre, 'enlace', ad.enlace)
                          order by ad.orden, ad.creado_en)
                   from public.portal2027_tareas_adjuntos ad where ad.tarea_id = t.id), '[]'::jsonb),
                 'entrega', (select jsonb_build_object('id', en.id, 'archivos', en.archivos, 'version', en.version, 'archivo_nombre', en.archivo_nombre, 'archivo_ruta', en.archivo_ruta,
                                'comentario', en.comentario, 'entregada_en', en.entregada_en, 'tardia', en.tardia,
                                'estado', en.estado, 'comentario_profesor', en.comentario_profesor)
                             from public.portal2027_entregas en where en.tarea_id = t.id and en.matricula_id = v_mat))
               order by t.creado_en, t.id)
        from public.portal2027_tareas t
        where t.asignacion_id = a.id and t.trimestre_id = p_trimestre and t.publicada and t.eliminada_en is null and (t.clase_id is null or exists (select 1 from public.portal2027_plan_clases pc where pc.id=t.clase_id and pc.visible_estudiantes and pc.eliminada_en is null))), '[]'::jsonb)
    ) as x
    from public.portal2027_asignaciones a
    join public.portal2027_materias mt on mt.id = a.materia_id
    where a.salon_id = v_salon
  ) s;
  return jsonb_build_object('matricula_id', v_mat, 'materias', v_res);
end $$;


revoke all on function public.portal2027_mis_clases(uuid) from public,anon;
grant execute on function public.portal2027_mis_clases(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
