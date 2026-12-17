-- Porcentajes comunes a todas las asignaciones del mismo docente durante el año escolar.
BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_apreciacion_config_obtener(p_asignacion uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; v_profesor uuid; v_anio uuid;
BEGIN
  IF NOT public.portal2027_puede_editar_asignacion(p_asignacion) THEN RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)'; END IF;
  SELECT * INTO c FROM public.portal2027_config_apreciacion WHERE asignacion_id = p_asignacion;
  IF NOT FOUND THEN
    SELECT a.profesor_id,s.anio_id INTO v_profesor,v_anio FROM public.portal2027_asignaciones a JOIN public.portal2027_salones s ON s.id=a.salon_id WHERE a.id=p_asignacion;
    SELECT cfg.* INTO c FROM public.portal2027_config_apreciacion cfg
      JOIN public.portal2027_asignaciones a ON a.id=cfg.asignacion_id
      JOIN public.portal2027_salones s ON s.id=a.salon_id
      WHERE a.profesor_id=v_profesor AND s.anio_id=v_anio AND public.portal2027_puede_editar_asignacion(a.id)
      ORDER BY cfg.actualizado_en DESC LIMIT 1;
    IF NOT FOUND THEN RETURN jsonb_build_object('existe', false); END IF;
  END IF;
  RETURN jsonb_build_object('existe', true, 'diarias', c.pct_diarias, 'comportamiento', c.pct_comportamiento,
    'asistencia', c.pct_asistencia, 'extra', c.pct_extra);
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_apreciacion_config_guardar(
  p_asignacion uuid, p_diarias numeric, p_comportamiento numeric, p_asistencia numeric, p_extra numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ev record; m record; n record; destino record; v_profesor uuid; v_anio uuid; v numeric; v_existe boolean; v_cambios integer := 0; v_destinos integer := 0;
BEGIN
  IF NOT public.portal2027_puede_editar_asignacion(p_asignacion) THEN RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)'; END IF;
  IF p_diarias IS NULL OR p_comportamiento IS NULL OR p_asistencia IS NULL OR p_extra IS NULL
     OR least(p_diarias, p_comportamiento, p_asistencia, p_extra) < 0 OR greatest(p_diarias, p_comportamiento, p_asistencia, p_extra) > 100 THEN
    RAISE EXCEPTION 'Cada porcentaje debe estar entre 0 y 100';
  END IF;
  IF round(p_diarias + p_comportamiento + p_asistencia + p_extra, 2) <> 100 THEN
    RAISE EXCEPTION 'Los porcentajes deben sumar exactamente 100 (ahora suman %)', round(p_diarias + p_comportamiento + p_asistencia + p_extra, 2);
  END IF;
  SELECT a.profesor_id,s.anio_id INTO v_profesor,v_anio FROM public.portal2027_asignaciones a JOIN public.portal2027_salones s ON s.id=a.salon_id WHERE a.id=p_asignacion;
  FOR destino IN SELECT a.id FROM public.portal2027_asignaciones a JOIN public.portal2027_salones s ON s.id=a.salon_id
    WHERE a.profesor_id=v_profesor AND s.anio_id=v_anio AND public.portal2027_puede_editar_asignacion(a.id)
  LOOP
    INSERT INTO public.portal2027_config_apreciacion(asignacion_id, pct_diarias, pct_comportamiento, pct_asistencia, pct_extra)
    VALUES (destino.id, p_diarias, p_comportamiento, p_asistencia, p_extra)
    ON CONFLICT (asignacion_id) DO UPDATE SET pct_diarias = excluded.pct_diarias, pct_comportamiento = excluded.pct_comportamiento,
      pct_asistencia = excluded.pct_asistencia, pct_extra = excluded.pct_extra, actualizado_en = now(), actualizado_por = auth.uid();
    v_destinos := v_destinos + 1;
  END LOOP;

  -- Recalcula las apreciaciones abiertas (no bloqueadas, trimestre abierto, sin corrección manual). Deja historial de cada cambio.
  FOR ev IN SELECT e.* FROM public.portal2027_evaluaciones e
            WHERE e.asignacion_id IN (SELECT a.id FROM public.portal2027_asignaciones a JOIN public.portal2027_salones s ON s.id=a.salon_id WHERE a.profesor_id=v_profesor AND s.anio_id=v_anio AND public.portal2027_puede_editar_asignacion(a.id)) AND e.categoria = 'apreciacion' AND e.semana IS NOT NULL
              AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT public.portal2027_trimestre_cerrado(e.asignacion_id, e.trimestre_id)
  LOOP
    FOR m IN SELECT ma.id FROM public.portal2027_asignaciones a
             JOIN public.portal2027_salones s ON s.id = a.salon_id
             JOIN public.portal2027_matriculas ma ON ma.salon_id = s.id AND ma.anio_id = s.anio_id
             WHERE a.id = ev.asignacion_id
    LOOP
      SELECT * INTO n FROM public.portal2027_notas WHERE evaluacion_id = ev.id AND matricula_id = m.id;
      v_existe := FOUND;
      IF v_existe AND n.nota_manual THEN CONTINUE; END IF;
      v := (public.portal2027_apreciacion_partes(ev.id, m.id) ->> 'final')::numeric;
      IF (NOT v_existe AND v IS NULL) OR (v_existe AND n.valor IS NOT DISTINCT FROM v) THEN CONTINUE; END IF;
      PERFORM public.portal2027_guardar_nota(ev.id, m.id, v, CASE WHEN v_existe THEN n.version ELSE 0 END, 'Cambio de porcentajes de la apreciación');
      v_cambios := v_cambios + 1;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('guardado', true, 'notas_recalculadas', v_cambios, 'salones_actualizados', v_destinos);
END $$;

COMMIT;
