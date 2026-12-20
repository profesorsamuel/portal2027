-- Instalar después de 0171. Igual que 0153, pero si un estudiante no tiene marcas diarias en las fechas de la
-- apreciación, su nota guardada se CONSERVA (antes se intentaba dejar en blanco y la protección de notas
-- calificadas hacía fallar la actualización de TODOS los estudiantes).
BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_aplicar_asistencia_comportamiento(p_evaluacion uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e record; c record; st record; g_a uuid; g_c uuid; v_a numeric; v_c numeric; r integer;
  v_creados integer := 0; v_cambiados integer := 0; v_iguales integer := 0;
BEGIN
  SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id = p_evaluacion FOR UPDATE;
  IF NOT FOUND OR e.categoria <> 'apreciacion' OR e.semana_inicio IS NULL OR e.semana_fin IS NULL OR e.eliminada_en IS NOT NULL OR e.bloqueada THEN
    RAISE EXCEPTION 'La apreciación debe tener fechas válidas y estar desbloqueada';
  END IF;
  IF NOT public.portal2027_puede_editar_asignacion(e.asignacion_id) OR public.portal2027_trimestre_cerrado(e.asignacion_id, e.trimestre_id) THEN
    RAISE EXCEPTION 'Sin permiso o trimestre cerrado';
  END IF;
  SELECT * INTO c FROM public.portal2027_config_conducta_semanal WHERE asignacion_id = e.asignacion_id;
  IF NOT FOUND THEN SELECT 5::numeric base, 0.5::numeric descuento_mal, 0.5::numeric descuento_ausencia, 0.25::numeric descuento_tardanza, 0::numeric bono_bien, 1::numeric minimo INTO c; END IF;
  SELECT grupo INTO g_a FROM public.portal2027_registros_semana WHERE evaluacion_id = e.id AND tipo = 'Asistencia' ORDER BY actualizado_en, id LIMIT 1;
  IF g_a IS NULL THEN g_a := gen_random_uuid(); END IF;
  SELECT grupo INTO g_c FROM public.portal2027_registros_semana WHERE evaluacion_id = e.id AND tipo = 'Comportamiento' ORDER BY actualizado_en, id LIMIT 1;
  IF g_c IS NULL THEN g_c := gen_random_uuid(); END IF;

  FOR st IN
    SELECT m.id matricula_id,
      count(a.estado) marcas_asistencia,
      count(co.estado) marcas_comportamiento,
      count(*) FILTER (WHERE a.estado IN ('A', 'ausente')) ausencias,
      count(*) FILTER (WHERE a.estado IN ('T', 'tardanza')) tardanzas,
      count(*) FILTER (WHERE co.estado = 'mal') malos,
      count(*) FILTER (WHERE co.estado = 'bien') buenos
    FROM public.portal2027_asignaciones asi
    JOIN public.portal2027_salones sa ON sa.id = asi.salon_id
    JOIN public.portal2027_matriculas m ON m.salon_id = sa.id AND m.anio_id = sa.anio_id
    LEFT JOIN public.portal2027_sesiones_asistencia s ON s.asignacion_id = asi.id AND s.trimestre_id = e.trimestre_id
      AND s.fecha BETWEEN e.semana_inicio AND e.semana_fin AND s.eliminada_en IS NULL
    LEFT JOIN public.portal2027_asistencia a ON a.sesion_id = s.id AND a.matricula_id = m.id
    LEFT JOIN public.portal2027_comportamiento co ON co.sesion_id = s.id AND co.matricula_id = m.id
    WHERE asi.id = e.asignacion_id GROUP BY m.id
  LOOP
    -- Sin marcas: celda vacía (nunca se inventa una nota).
    v_a := CASE WHEN st.marcas_asistencia = 0 THEN NULL
      ELSE round((5 * st.marcas_asistencia - 4 * st.ausencias - st.tardanzas)::numeric / st.marcas_asistencia, 2) END;
    v_c := CASE WHEN st.marcas_comportamiento = 0 THEN NULL
      ELSE round((5 * st.marcas_comportamiento - 4 * st.malos)::numeric / st.marcas_comportamiento, 2) END;
    r := CASE WHEN v_a IS NULL THEN 0 ELSE public.portal2027_registro_auto_apreciacion(e.id, st.matricula_id, 'Asistencia', 'Asistencia de la semana', g_a, v_a) END;
    IF r = 1 THEN v_creados := v_creados + 1; ELSIF r = 2 THEN v_cambiados := v_cambiados + 1; ELSE v_iguales := v_iguales + 1; END IF;
    r := CASE WHEN v_c IS NULL THEN 0 ELSE public.portal2027_registro_auto_apreciacion(e.id, st.matricula_id, 'Comportamiento', 'Comportamiento en clase', g_c, v_c) END;
    IF r = 1 THEN v_creados := v_creados + 1; ELSIF r = 2 THEN v_cambiados := v_cambiados + 1; ELSE v_iguales := v_iguales + 1; END IF;
    PERFORM public.portal2027_recalcular_semana(e.id, st.matricula_id);
  END LOOP;
  RETURN jsonb_build_object('creados', v_creados, 'actualizados', v_cambiados, 'sin_cambio', v_iguales);
END $$;
COMMIT;
