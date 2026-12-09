-- 0120 · Etapa 3: el estudiante ve la rúbrica de cada tarea y, ya calificada, su nota.
-- Ejecutar en Supabase > SQL Editor DESPUÉS de 0119. Solo agrega una función de lectura:
-- no modifica tablas, tareas, notas ni entregas, y no reemplaza portal2027_mis_clases ni portal2027_mis_notas.
BEGIN;

-- Devuelve, para el estudiante que consulta y el trimestre elegido, una lista con una fila por tarea publicada
-- que tenga rúbrica o que ya tenga nota:
--   { tarea_id, titulo, evaluacion_id, rubrica, nota }
-- La nota sale de la misma fuente que la libreta: la columna de apreciación vinculada a la tarea
-- (registros_semana) o, si la tarea cuenta como ejercicio escrito, la nota de esa evaluación.
-- Solo ve lo de su propia matrícula y solo tareas publicadas de clases visibles para estudiantes.
CREATE OR REPLACE FUNCTION public.portal2027_mis_rubricas(p_trimestre uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_mat uuid; v_salon uuid; v_res jsonb;
BEGIN
  IF NOT public.portal2027_tiene_rol('estudiante') THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;
  SELECT m.id, m.salon_id INTO v_mat, v_salon
    FROM public.portal2027_matriculas m
    JOIN public.portal2027_estudiantes e ON e.id = m.estudiante_id
    JOIN public.portal2027_trimestres tr ON tr.anio_id = m.anio_id
    WHERE e.usuario_id = auth.uid() AND tr.id = p_trimestre
    LIMIT 1;
  IF v_mat IS NULL THEN RETURN '[]'::jsonb; END IF;

  SELECT COALESCE(jsonb_agg(f.x ORDER BY f.x ->> 'tarea_id'), '[]'::jsonb) INTO v_res FROM (
    SELECT jsonb_build_object(
             'tarea_id', t.id,
             'titulo', t.titulo,
             'evaluacion_id', COALESCE((SELECT d.evaluacion_id FROM public.portal2027_tareas_desglose d WHERE d.tarea_id = t.id LIMIT 1), t.evaluacion_id),
             'rubrica', t.rubrica,
             'nota', g.nota
           ) AS x
      FROM public.portal2027_tareas t
      JOIN public.portal2027_asignaciones a ON a.id = t.asignacion_id AND a.salon_id = v_salon
      CROSS JOIN LATERAL (
        SELECT COALESCE(
          (SELECT r.valor
             FROM public.portal2027_tareas_desglose d2
             JOIN public.portal2027_evaluaciones ev ON ev.id = d2.evaluacion_id AND ev.eliminada_en IS NULL
             JOIN public.portal2027_registros_semana r
               ON r.evaluacion_id = d2.evaluacion_id AND r.grupo = d2.grupo AND r.matricula_id = v_mat
            WHERE d2.tarea_id = t.id
            LIMIT 1),
          (SELECT n.valor
             FROM public.portal2027_notas n
             JOIN public.portal2027_evaluaciones ev2 ON ev2.id = n.evaluacion_id AND ev2.eliminada_en IS NULL
            WHERE n.evaluacion_id = t.evaluacion_id AND n.matricula_id = v_mat
            LIMIT 1)
        ) AS nota
      ) g
     WHERE t.trimestre_id = p_trimestre
       AND t.publicada
       AND t.eliminada_en IS NULL
       AND EXISTS (SELECT 1 FROM public.portal2027_plan_clases pc
                    WHERE pc.id = t.clase_id AND pc.asignacion_id = t.asignacion_id
                      AND pc.trimestre_id = t.trimestre_id AND pc.visible_estudiantes AND pc.eliminada_en IS NULL)
       AND (t.rubrica IS NOT NULL OR g.nota IS NOT NULL)
  ) f;
  RETURN v_res;
END $$;

REVOKE ALL ON FUNCTION public.portal2027_mis_rubricas(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_rubricas(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
