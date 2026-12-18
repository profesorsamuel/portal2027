BEGIN;
ALTER TABLE public.portal2027_evaluaciones ADD COLUMN IF NOT EXISTS fecha_limite date;
CREATE OR REPLACE FUNCTION public.portal2027_fecha_ejercicio_escrito(p_evaluacion uuid,p_fecha date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_asignacion uuid;
BEGIN
 SELECT asignacion_id INTO v_asignacion FROM public.portal2027_evaluaciones
 WHERE id=p_evaluacion AND categoria='ejercicio_escrito' AND eliminada_en IS NULL;
 IF v_asignacion IS NULL OR NOT public.portal2027_puede_editar_asignacion(v_asignacion) THEN RAISE EXCEPTION 'Sin permiso para modificar este ejercicio'; END IF;
 UPDATE public.portal2027_evaluaciones SET fecha_limite=p_fecha,actualizado_en=now(),version=version+1 WHERE id=p_evaluacion;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_fecha_ejercicio_escrito(uuid,date) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_fecha_ejercicio_escrito(uuid,date) TO authenticated;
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
 AND (coalesce(p.publicada,false) OR n.valor IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.portal2027_tareas t WHERE t.evaluacion_id=e.id AND t.publicada AND t.eliminada_en IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.portal2027_tareas_desglose d JOIN public.portal2027_tareas t ON t.id=d.tarea_id WHERE d.evaluacion_id=e.id AND t.publicada AND t.eliminada_en IS NULL)
 ORDER BY ma.nombre,e.orden,e.id;
$$;
REVOKE ALL ON FUNCTION public.portal2027_mis_ejercicios_escritos(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_ejercicios_escritos(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
