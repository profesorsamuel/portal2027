-- 0151_apreciacion_ponderada.sql
-- La nota de cada Apreciación semanal = suma ponderada de 4 partes, con porcentajes que el profesor
-- escribe a mano (por asignación = materia + grupo) y que deben sumar 100:
--   1) Notas diarias (plataforma: tareas, laboratorios, ejercicios, lecturas, etc.)
--   2) Comportamiento   (registro tipo «Comportamiento»)
--   3) Asistencia       (registro tipo «Asistencia»)
--   4) Preguntas y notas agregadas (tipos «Pregunta», «Participación en clase», «Pregunta en salón»,
--      «Nota agregada», «Donación», «Tarea extra»)
-- Regla de parte vacía: una parte sin nota NO cuenta como cero; su peso se reparte entre las partes que sí tienen nota.
--
-- SEGURIDAD DE INSTALACIÓN
--  * Solo actúa en asignaciones que tengan porcentajes guardados (tabla portal2027_config_apreciacion).
--    Mientras no guarde porcentajes, todo sigue calculándose como hasta ahora.
--  * No borra ni modifica registros ni notas existentes al instalarse.
--  * Para volver atrás: ejecutar REVERTIR_0151_apreciacion_ponderada.sql.
--  * Probar primero en la copia de simulación (no en producción).
-- Requiere las migraciones 0022, 0025, 0064 y 0127 ya instaladas.
BEGIN;

/* ---------- 1. Porcentajes por asignación ---------- */
CREATE TABLE IF NOT EXISTS public.portal2027_config_apreciacion (
  asignacion_id uuid PRIMARY KEY REFERENCES public.portal2027_asignaciones(id) ON DELETE CASCADE,
  pct_diarias numeric(5,2) NOT NULL CHECK (pct_diarias BETWEEN 0 AND 100),
  pct_comportamiento numeric(5,2) NOT NULL CHECK (pct_comportamiento BETWEEN 0 AND 100),
  pct_asistencia numeric(5,2) NOT NULL CHECK (pct_asistencia BETWEEN 0 AND 100),
  pct_extra numeric(5,2) NOT NULL CHECK (pct_extra BETWEEN 0 AND 100),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_por uuid DEFAULT auth.uid(),
  CONSTRAINT portal2027_config_apreciacion_suma_100 CHECK (round(pct_diarias + pct_comportamiento + pct_asistencia + pct_extra, 2) = 100)
);
ALTER TABLE public.portal2027_config_apreciacion ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS config_apreciacion_docente_lectura ON public.portal2027_config_apreciacion;
CREATE POLICY config_apreciacion_docente_lectura ON public.portal2027_config_apreciacion
  FOR SELECT TO authenticated USING (public.portal2027_puede_editar_asignacion(asignacion_id));
REVOKE ALL ON public.portal2027_config_apreciacion FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.portal2027_config_apreciacion TO authenticated;

/* ---------- 2. A qué parte pertenece cada tipo de registro ---------- */
CREATE OR REPLACE FUNCTION public.portal2027_parte_apreciacion(p_tipo text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_tipo = 'Comportamiento' THEN 'comportamiento'
    WHEN p_tipo = 'Asistencia' THEN 'asistencia'
    WHEN p_tipo IN ('Pregunta','Pregunta en salón','Participación en clase','Nota agregada','Donación','Tarea extra') THEN 'extra'
    WHEN p_tipo = 'Conducta' THEN 'legado'   -- registro antiguo (asistencia + comportamiento juntos): no se cuenta aquí
    ELSE 'diarias'
  END
$$;

/* ---------- 3. Las 4 partes y la nota final de un estudiante en una semana ---------- */
-- Devuelve {diarias, comportamiento, asistencia, extra, final, activa}. «final» solo existe si hay porcentajes guardados.
CREATE OR REPLACE FUNCTION public.portal2027_apreciacion_partes(p_evaluacion uuid, p_matricula uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE e record; c record; d numeric; cp numeric; a numeric; x numeric; num numeric := 0; den numeric := 0; f numeric := NULL; v_activa boolean;
BEGIN
  SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id = p_evaluacion;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.portal2027_config_apreciacion WHERE asignacion_id = e.asignacion_id;
  v_activa := FOUND;

  IF e.semana = 1 THEN
    SELECT round(avg(valor), 2) INTO d FROM public.portal2027_registros_semana
      WHERE evaluacion_id = p_evaluacion AND matricula_id = p_matricula AND valor IS NOT NULL
        AND public.portal2027_parte_apreciacion(tipo) = 'diarias';
  ELSE
    -- Igual que el cálculo actual: cada tipo promedia sus registros (mínimo 1) y se promedian los tipos.
    SELECT round(avg(nota), 2) INTO d FROM (
      SELECT greatest(1, avg(valor)) nota FROM public.portal2027_registros_semana
      WHERE evaluacion_id = p_evaluacion AND matricula_id = p_matricula AND valor IS NOT NULL
        AND public.portal2027_parte_apreciacion(tipo) = 'diarias'
      GROUP BY CASE WHEN tipo IN ('Tarea','Tarea en salón') THEN 'Tarea en salón' ELSE tipo END
    ) t;
  END IF;
  SELECT round(avg(valor), 2) INTO cp FROM public.portal2027_registros_semana
    WHERE evaluacion_id = p_evaluacion AND matricula_id = p_matricula AND valor IS NOT NULL AND public.portal2027_parte_apreciacion(tipo) = 'comportamiento';
  SELECT round(avg(valor), 2) INTO a FROM public.portal2027_registros_semana
    WHERE evaluacion_id = p_evaluacion AND matricula_id = p_matricula AND valor IS NOT NULL AND public.portal2027_parte_apreciacion(tipo) = 'asistencia';
  SELECT round(avg(valor), 2) INTO x FROM public.portal2027_registros_semana
    WHERE evaluacion_id = p_evaluacion AND matricula_id = p_matricula AND valor IS NOT NULL AND public.portal2027_parte_apreciacion(tipo) = 'extra';

  IF v_activa THEN
    IF d  IS NOT NULL THEN num := num + c.pct_diarias        * d;  den := den + c.pct_diarias;        END IF;
    IF cp IS NOT NULL THEN num := num + c.pct_comportamiento * cp; den := den + c.pct_comportamiento; END IF;
    IF a  IS NOT NULL THEN num := num + c.pct_asistencia     * a;  den := den + c.pct_asistencia;     END IF;
    IF x  IS NOT NULL THEN num := num + c.pct_extra          * x;  den := den + c.pct_extra;          END IF;
    IF den > 0 THEN f := round(num / den, 2); END IF;
  END IF;
  RETURN jsonb_build_object('diarias', d, 'comportamiento', cp, 'asistencia', a, 'extra', x, 'final', f, 'activa', v_activa);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_apreciacion_partes(uuid, uuid) FROM PUBLIC, anon, authenticated;

/* ---------- 4. Punto único de cálculo: toda nota semanal pasa por aquí ---------- */
-- Muchas funciones de la base (duelo, lecturas, práctica, tareas, desglose…) escriben la nota semanal con su propio
-- promedio simple. Este disparador corrige el valor justo antes de guardarlo, solo si la asignación tiene porcentajes
-- y la nota no es una corrección manual.
CREATE OR REPLACE FUNCTION public.portal2027_trg_nota_apreciacion_ponderada()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e record; r jsonb;
BEGIN
  IF NEW.nota_manual OR coalesce(current_setting('portal2027.nota_manual_en_curso', true), '') = 'si' THEN RETURN NEW; END IF;
  SELECT asignacion_id, categoria, semana INTO e FROM public.portal2027_evaluaciones WHERE id = NEW.evaluacion_id;
  IF NOT FOUND OR e.categoria <> 'apreciacion' OR e.semana IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.portal2027_config_apreciacion WHERE asignacion_id = e.asignacion_id) THEN RETURN NEW; END IF;
  r := public.portal2027_apreciacion_partes(NEW.evaluacion_id, NEW.matricula_id);
  NEW.valor := (r ->> 'final')::numeric;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_trg_nota_apreciacion_ponderada() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS portal2027_zz_nota_apreciacion_ponderada ON public.portal2027_notas;
CREATE TRIGGER portal2027_zz_nota_apreciacion_ponderada
  BEFORE INSERT OR UPDATE OF valor ON public.portal2027_notas
  FOR EACH ROW EXECUTE FUNCTION public.portal2027_trg_nota_apreciacion_ponderada();

-- La corrección manual (0025) debe poder fijar su valor sin que el disparador lo reemplace.
CREATE OR REPLACE FUNCTION public.portal2027_guardar_nota_semanal_manual(
  p_evaluacion uuid, p_matricula uuid, p_valor numeric, p_version integer, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e record; v_result jsonb;
BEGIN
  SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id = p_evaluacion FOR UPDATE;
  IF NOT FOUND OR e.categoria <> 'apreciacion' OR e.semana IS NULL THEN RAISE EXCEPTION 'No es apreciación semanal'; END IF;
  IF public.portal2027_trimestre_cerrado(e.asignacion_id, e.trimestre_id) THEN RAISE EXCEPTION 'Trimestre cerrado'; END IF;
  IF nullif(trim(coalesce(p_motivo, '')), '') IS NULL THEN RAISE EXCEPTION 'Indique motivo de la corrección'; END IF;
  PERFORM set_config('portal2027.nota_manual_en_curso', 'si', true);
  v_result := public.portal2027_guardar_nota(p_evaluacion, p_matricula, p_valor, p_version, p_motivo);
  UPDATE public.portal2027_notas SET nota_manual = true WHERE evaluacion_id = p_evaluacion AND matricula_id = p_matricula;
  PERFORM set_config('portal2027.nota_manual_en_curso', '', true);
  RETURN v_result;
END $$;
REVOKE EXECUTE ON FUNCTION public.portal2027_guardar_nota_semanal_manual(uuid, uuid, numeric, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_guardar_nota_semanal_manual(uuid, uuid, numeric, integer, text) TO authenticated;

/* ---------- 5. Funciones que usa la página ---------- */
CREATE OR REPLACE FUNCTION public.portal2027_apreciacion_config_obtener(p_asignacion uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c record;
BEGIN
  IF NOT public.portal2027_puede_editar_asignacion(p_asignacion) THEN RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)'; END IF;
  SELECT * INTO c FROM public.portal2027_config_apreciacion WHERE asignacion_id = p_asignacion;
  IF NOT FOUND THEN RETURN jsonb_build_object('existe', false); END IF;
  RETURN jsonb_build_object('existe', true, 'diarias', c.pct_diarias, 'comportamiento', c.pct_comportamiento,
    'asistencia', c.pct_asistencia, 'extra', c.pct_extra);
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_apreciacion_config_guardar(
  p_asignacion uuid, p_diarias numeric, p_comportamiento numeric, p_asistencia numeric, p_extra numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ev record; m record; n record; v numeric; v_existe boolean; v_cambios integer := 0;
BEGIN
  IF NOT public.portal2027_puede_editar_asignacion(p_asignacion) THEN RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)'; END IF;
  IF p_diarias IS NULL OR p_comportamiento IS NULL OR p_asistencia IS NULL OR p_extra IS NULL
     OR least(p_diarias, p_comportamiento, p_asistencia, p_extra) < 0 OR greatest(p_diarias, p_comportamiento, p_asistencia, p_extra) > 100 THEN
    RAISE EXCEPTION 'Cada porcentaje debe estar entre 0 y 100';
  END IF;
  IF round(p_diarias + p_comportamiento + p_asistencia + p_extra, 2) <> 100 THEN
    RAISE EXCEPTION 'Los porcentajes deben sumar exactamente 100 (ahora suman %)', round(p_diarias + p_comportamiento + p_asistencia + p_extra, 2);
  END IF;
  INSERT INTO public.portal2027_config_apreciacion(asignacion_id, pct_diarias, pct_comportamiento, pct_asistencia, pct_extra)
  VALUES (p_asignacion, p_diarias, p_comportamiento, p_asistencia, p_extra)
  ON CONFLICT (asignacion_id) DO UPDATE SET pct_diarias = excluded.pct_diarias, pct_comportamiento = excluded.pct_comportamiento,
    pct_asistencia = excluded.pct_asistencia, pct_extra = excluded.pct_extra, actualizado_en = now(), actualizado_por = auth.uid();

  -- Recalcula las apreciaciones abiertas (no bloqueadas, trimestre abierto, sin corrección manual). Deja historial de cada cambio.
  FOR ev IN SELECT e.* FROM public.portal2027_evaluaciones e
            WHERE e.asignacion_id = p_asignacion AND e.categoria = 'apreciacion' AND e.semana IS NOT NULL
              AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT public.portal2027_trimestre_cerrado(e.asignacion_id, e.trimestre_id)
  LOOP
    FOR m IN SELECT ma.id FROM public.portal2027_asignaciones a
             JOIN public.portal2027_salones s ON s.id = a.salon_id
             JOIN public.portal2027_matriculas ma ON ma.salon_id = s.id AND ma.anio_id = s.anio_id
             WHERE a.id = p_asignacion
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
  RETURN jsonb_build_object('guardado', true, 'notas_recalculadas', v_cambios);
END $$;

-- Resumen de una apreciación: porcentajes + las 4 partes y la nota de cada estudiante.
CREATE OR REPLACE FUNCTION public.portal2027_apreciacion_resumen(p_evaluacion uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE e record; filas jsonb;
BEGIN
  SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id = p_evaluacion AND categoria = 'apreciacion' AND semana IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'No es una apreciación semanal'; END IF;
  IF NOT public.portal2027_puede_editar_asignacion(e.asignacion_id) THEN RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('matricula_id', ma.id, 'partes', public.portal2027_apreciacion_partes(p_evaluacion, ma.id),
           'nota', n.valor, 'manual', coalesce(n.nota_manual, false)) ORDER BY ma.id), '[]'::jsonb) INTO filas
  FROM public.portal2027_asignaciones a
  JOIN public.portal2027_salones s ON s.id = a.salon_id
  JOIN public.portal2027_matriculas ma ON ma.salon_id = s.id AND ma.anio_id = s.anio_id
  LEFT JOIN public.portal2027_notas n ON n.evaluacion_id = p_evaluacion AND n.matricula_id = ma.id
  WHERE a.id = e.asignacion_id;
  RETURN jsonb_build_object('config', public.portal2027_apreciacion_config_obtener(e.asignacion_id), 'filas', filas);
END $$;

/* ---------- 6. Asistencia y comportamiento por separado ---------- */
-- Crea o actualiza el registro automático de una parte. Devuelve 1 = creado, 2 = cambiado, 0 = sin cambio.
CREATE OR REPLACE FUNCTION public.portal2027_registro_auto_apreciacion(
  p_evaluacion uuid, p_matricula uuid, p_tipo text, p_descripcion text, p_grupo uuid, p_valor numeric)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_ant numeric;
BEGIN
  SELECT id, valor INTO v_id, v_ant FROM public.portal2027_registros_semana
    WHERE evaluacion_id = p_evaluacion AND matricula_id = p_matricula AND grupo = p_grupo FOR UPDATE;
  IF v_id IS NULL THEN
    IF p_valor IS NULL THEN RETURN 0; END IF;
    INSERT INTO public.portal2027_registros_semana(evaluacion_id, matricula_id, grupo, tipo, descripcion, valor, actualizado_por)
      VALUES (p_evaluacion, p_matricula, p_grupo, p_tipo, p_descripcion, p_valor, auth.uid()) RETURNING id INTO v_id;
    INSERT INTO public.portal2027_historial_registros_semana(registro_id, evaluacion_id, matricula_id, accion, nuevo, version)
      VALUES (v_id, p_evaluacion, p_matricula, 'crear', jsonb_build_object('tipo', p_tipo, 'valor', p_valor), 1);
    RETURN 1;
  ELSIF v_ant IS DISTINCT FROM p_valor THEN
    UPDATE public.portal2027_registros_semana SET valor = p_valor, version = version + 1, actualizado_por = auth.uid(), actualizado_en = now() WHERE id = v_id;
    INSERT INTO public.portal2027_historial_registros_semana(registro_id, evaluacion_id, matricula_id, accion, anterior, nuevo, version)
      SELECT id, evaluacion_id, matricula_id, 'actualizar', jsonb_build_object('valor', v_ant), jsonb_build_object('valor', p_valor), version
      FROM public.portal2027_registros_semana WHERE id = v_id;
    RETURN 2;
  END IF;
  RETURN 0;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_registro_auto_apreciacion(uuid, uuid, text, text, uuid, numeric) FROM PUBLIC, anon, authenticated;

-- Trae la asistencia y el comportamiento de las fechas de la semana y los guarda como dos registros separados.
-- Usa los mismos descuentos que el botón de conducta (portal2027_config_conducta_semanal).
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
      ELSE round(least(5::numeric, c.base, greatest(c.minimo, c.base - st.ausencias * c.descuento_ausencia - st.tardanzas * c.descuento_tardanza)), 2) END;
    v_c := CASE WHEN st.marcas_comportamiento = 0 THEN NULL
      ELSE round(least(5::numeric, c.base, greatest(c.minimo, c.base - st.malos * c.descuento_mal + st.buenos * c.bono_bien)), 2) END;
    r := public.portal2027_registro_auto_apreciacion(e.id, st.matricula_id, 'Asistencia', 'Asistencia de la semana', g_a, v_a);
    IF r = 1 THEN v_creados := v_creados + 1; ELSIF r = 2 THEN v_cambiados := v_cambiados + 1; ELSE v_iguales := v_iguales + 1; END IF;
    r := public.portal2027_registro_auto_apreciacion(e.id, st.matricula_id, 'Comportamiento', 'Comportamiento en clase', g_c, v_c);
    IF r = 1 THEN v_creados := v_creados + 1; ELSIF r = 2 THEN v_cambiados := v_cambiados + 1; ELSE v_iguales := v_iguales + 1; END IF;
    PERFORM public.portal2027_recalcular_semana(e.id, st.matricula_id);
  END LOOP;
  RETURN jsonb_build_object('creados', v_creados, 'actualizados', v_cambiados, 'sin_cambio', v_iguales);
END $$;

REVOKE ALL ON FUNCTION public.portal2027_apreciacion_config_obtener(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_apreciacion_config_guardar(uuid, numeric, numeric, numeric, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_apreciacion_resumen(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_aplicar_asistencia_comportamiento(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_apreciacion_config_obtener(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_apreciacion_config_guardar(uuid, numeric, numeric, numeric, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_apreciacion_resumen(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_aplicar_asistencia_comportamiento(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
