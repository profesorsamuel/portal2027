-- Detalle por fecha de asistencia y comportamiento de UNA apreciación del estudiante autenticado.
-- Ejecutar una vez en Supabase SQL Editor después de las migraciones 0152 y 0153.
CREATE OR REPLACE FUNCTION public.portal2027_mi_detalle_diario(p_evaluacion uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_mat uuid; v_e record; v_asistencia jsonb; v_comportamiento jsonb;
BEGIN
  IF NOT public.portal2027_tiene_rol('estudiante') THEN
    RAISE EXCEPTION 'No tiene permiso para consultar estas notas';
  END IF;
  SELECT e.asignacion_id, e.trimestre_id, e.semana_inicio, e.semana_fin
    INTO v_e FROM public.portal2027_evaluaciones e
   WHERE e.id = p_evaluacion AND e.categoria = 'apreciacion' AND e.eliminada_en IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Apreciación no disponible'; END IF;
  SELECT m.id INTO v_mat
    FROM public.portal2027_matriculas m
    JOIN public.portal2027_estudiantes est ON est.id = m.estudiante_id
    JOIN public.portal2027_asignaciones asi ON asi.salon_id = m.salon_id
    JOIN public.portal2027_trimestres tr ON tr.id = v_e.trimestre_id AND tr.anio_id = m.anio_id
   WHERE est.usuario_id = auth.uid() AND asi.id = v_e.asignacion_id
   LIMIT 1;
  IF v_mat IS NULL THEN RAISE EXCEPTION 'Apreciación no disponible para este estudiante'; END IF;
  IF v_e.semana_inicio IS NULL OR v_e.semana_fin IS NULL THEN
    RETURN jsonb_build_object('asistencia','[]'::jsonb,'comportamiento','[]'::jsonb);
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha',s.fecha,'bloque',s.bloque,
       'estado',a.estado,'nota',CASE WHEN a.estado IN ('A','ausente') THEN 1
         WHEN a.estado IN ('T','tardanza') THEN 4 ELSE 5 END)
       ORDER BY s.fecha, s.bloque),'[]'::jsonb) INTO v_asistencia
    FROM public.portal2027_sesiones_asistencia s
    JOIN public.portal2027_asistencia a ON a.sesion_id = s.id AND a.matricula_id = v_mat AND a.estado IS NOT NULL
   WHERE s.asignacion_id = v_e.asignacion_id AND s.trimestre_id = v_e.trimestre_id
     AND s.fecha BETWEEN v_e.semana_inicio AND v_e.semana_fin AND s.eliminada_en IS NULL;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha',s.fecha,'bloque',s.bloque,
       'estado',c.estado,'comentario',c.comentario,
       'nota',CASE WHEN c.estado = 'mal' THEN 1 ELSE 5 END)
       ORDER BY s.fecha, s.bloque),'[]'::jsonb) INTO v_comportamiento
    FROM public.portal2027_sesiones_asistencia s
    JOIN public.portal2027_comportamiento c ON c.sesion_id = s.id AND c.matricula_id = v_mat AND c.estado IS NOT NULL
   WHERE s.asignacion_id = v_e.asignacion_id AND s.trimestre_id = v_e.trimestre_id
     AND s.fecha BETWEEN v_e.semana_inicio AND v_e.semana_fin AND s.eliminada_en IS NULL;
  RETURN jsonb_build_object('asistencia',v_asistencia,'comportamiento',v_comportamiento);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_mi_detalle_diario(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mi_detalle_diario(uuid) TO authenticated;
