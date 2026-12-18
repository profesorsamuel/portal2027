BEGIN;
create or replace function public.portal2027_mis_notas(p_trimestre uuid)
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
      'publicada', coalesce(p.publicada, false),
      'evaluaciones', coalesce((
          select jsonb_agg(jsonb_build_object('id', e.id, 'categoria', e.categoria, 'tema', e.tema, 'tipo', e.tipo, 'valor', n.valor, 'semana', e.semana, 'fecha_limite', e.fecha_limite, 'manual', coalesce(n.nota_manual,false), 'desglose', case when e.categoria='apreciacion' then coalesce((
            select jsonb_agg(jsonb_build_object('tipo', r.tipo, 'descripcion', coalesce(t.titulo,r.descripcion), 'valor', r.valor) order by r.tipo,r.descripcion,r.id)
            from public.portal2027_registros_semana r
            left join public.portal2027_tareas_desglose d on d.evaluacion_id=r.evaluacion_id and d.grupo=r.grupo
            left join public.portal2027_tareas t on t.id=d.tarea_id
            where r.evaluacion_id=e.id and r.matricula_id=v_mat
          ), '[]'::jsonb) else '[]'::jsonb end) order by e.orden, e.id)
          from public.portal2027_evaluaciones e
          left join public.portal2027_notas n on n.evaluacion_id = e.id and n.matricula_id = v_mat
          where e.asignacion_id = a.id and e.trimestre_id = p_trimestre and e.eliminada_en is null and (coalesce(p.publicada,false) or n.valor is not null or (e.categoria='ejercicio_escrito' and e.fecha_limite is not null))
        ), '[]'::jsonb)
    ) as x
    from public.portal2027_asignaciones a
    join public.portal2027_materias mt on mt.id = a.materia_id
    left join public.portal2027_publicaciones p on p.asignacion_id = a.id and p.trimestre_id = p_trimestre
    where a.salon_id = v_salon
  ) s;
  return jsonb_build_object('materias', v_res);
end $$;

REVOKE ALL ON FUNCTION public.portal2027_mis_notas(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_notas(uuid) TO authenticated;


CREATE OR REPLACE FUNCTION public.portal2027_mis_ejercicios_escritos(p_trimestre uuid)
RETURNS TABLE(id uuid,titulo text,materia text,fecha_limite date,valor numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT e.id, 'Ejercicio escrito '||row_number() OVER(PARTITION BY e.asignacion_id ORDER BY e.orden,e.id)||
   CASE WHEN btrim(e.tema)<>'' THEN ' · '||e.tema ELSE '' END,
   ma.nombre,e.fecha_limite,n.valor
 FROM public.portal2027_evaluaciones e
 JOIN public.portal2027_asignaciones a ON a.id=e.asignacion_id
 JOIN public.portal2027_materias ma ON ma.id=a.materia_id
 JOIN public.portal2027_matriculas m ON m.salon_id=a.salon_id AND m.estado='activo'
 JOIN public.portal2027_estudiantes st ON st.id=m.estudiante_id AND st.usuario_id=auth.uid()
 LEFT JOIN public.portal2027_publicaciones p ON p.asignacion_id=a.id AND p.trimestre_id=e.trimestre_id
 LEFT JOIN public.portal2027_notas n ON n.evaluacion_id=e.id AND n.matricula_id=m.id
 WHERE e.trimestre_id=p_trimestre AND e.categoria='ejercicio_escrito' AND e.eliminada_en IS NULL
 AND (coalesce(p.publicada,false) OR n.valor IS NOT NULL OR e.fecha_limite IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.portal2027_tareas t WHERE t.evaluacion_id=e.id AND t.publicada AND t.eliminada_en IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.portal2027_tareas_desglose d JOIN public.portal2027_tareas t ON t.id=d.tarea_id WHERE d.evaluacion_id=e.id AND t.publicada AND t.eliminada_en IS NULL)
 ORDER BY ma.nombre,e.orden,e.id;
$$;
REVOKE ALL ON FUNCTION public.portal2027_mis_ejercicios_escritos(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_ejercicios_escritos(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
