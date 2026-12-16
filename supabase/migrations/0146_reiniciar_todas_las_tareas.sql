BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_quitar_nota_tarea(p_tarea uuid,p_matricula uuid,p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t record; d record; promedio numeric; en record; archivo jsonb; titular uuid;
BEGIN
 SELECT * INTO t FROM public.portal2027_tareas WHERE id=p_tarea AND eliminada_en IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT public.portal2027_puede_editar_asignacion(t.asignacion_id) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.portal2027_asignaciones a JOIN public.portal2027_matriculas m ON m.salon_id=a.salon_id WHERE a.id=t.asignacion_id AND m.id=p_matricula) THEN RAISE EXCEPTION 'Estudiante fuera del salón'; END IF;
 IF length(trim(coalesce(p_motivo,'')))<5 THEN RAISE EXCEPTION 'Explique por qué retira la nota (mínimo 5 caracteres)'; END IF;
 IF public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) THEN RAISE EXCEPTION 'Trimestre cerrado'; END IF;
 SELECT * INTO d FROM public.portal2027_tareas_desglose WHERE tarea_id=p_tarea;
 PERFORM set_config('portal2027.retirada_docente','autorizada',true);
 IF d.tarea_id IS NOT NULL THEN
  UPDATE public.portal2027_registros_semana SET valor=NULL,version=version+1,actualizado_en=now(),actualizado_por=auth.uid()
   WHERE evaluacion_id=d.evaluacion_id AND grupo=d.grupo AND matricula_id=p_matricula;
 ELSIF t.evaluacion_id IS NOT NULL THEN
  UPDATE public.portal2027_notas SET valor=NULL,version=version+1,actualizado_en=now(),actualizado_por=auth.uid()
   WHERE evaluacion_id=t.evaluacion_id AND matricula_id=p_matricula;
 END IF;
 -- Retirar la entrega completa para que el siguiente intento comience desde cero.
 SELECT e.usuario_id INTO titular FROM public.portal2027_matriculas m
 JOIN public.portal2027_estudiantes e ON e.id=m.estudiante_id WHERE m.id=p_matricula;
 FOR en IN SELECT * FROM public.portal2027_entregas WHERE tarea_id=p_tarea AND matricula_id=p_matricula FOR UPDATE LOOP
  FOR archivo IN SELECT value FROM jsonb_array_elements(coalesce(en.archivos,'[]'::jsonb)) LOOP
   IF archivo->>'ruta' IS NOT NULL AND titular IS NOT NULL THEN
    INSERT INTO public.portal2027_retiros_adjuntos(ruta,objeto,usuario,entrega)
    SELECT archivo->>'ruta',o.id,titular,en.id FROM storage.objects o
    WHERE o.bucket_id='portal2027-entregas' AND o.name=archivo->>'ruta'
    ON CONFLICT (ruta) DO NOTHING;
   END IF;
  END LOOP;
  DELETE FROM public.portal2027_entregas WHERE id=en.id;
 END LOOP;
 IF d.tarea_id IS NOT NULL THEN
  SELECT round(avg(valor),2) INTO promedio FROM public.portal2027_registros_semana
   WHERE evaluacion_id=d.evaluacion_id AND matricula_id=p_matricula AND valor IS NOT NULL;
  UPDATE public.portal2027_notas SET valor=promedio,version=version+1,actualizado_en=now(),actualizado_por=auth.uid()
   WHERE evaluacion_id=d.evaluacion_id AND matricula_id=p_matricula AND NOT nota_manual
    AND valor IS DISTINCT FROM promedio;
 END IF;
 DELETE FROM public.portal2027_practica_sesiones WHERE tarea_id=p_tarea AND matricula_id=p_matricula;
 DELETE FROM public.duelo_intentos WHERE tarea=p_tarea AND matricula=p_matricula;
 DELETE FROM public.duelo_progreso WHERE tarea=p_tarea AND uid=titular AND modo='evaluado';
 UPDATE public.portal2027_calificaciones_tarea SET calificada_en=NULL,comentario='' WHERE tarea_id=p_tarea AND matricula_id=p_matricula;
 PERFORM set_config('portal2027.retirada_docente','',true);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_quitar_nota_tarea(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_quitar_nota_tarea(uuid,uuid,text) TO authenticated;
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
             'nota', g.nota,
             'calificada_en', coalesce((select h.calificada_en from public.portal2027_calificaciones_tarea h where h.tarea_id=t.id and h.matricula_id=v_mat and g.nota is not null), (select en.revisada_en from public.portal2027_entregas en where en.tarea_id=t.id and en.matricula_id=v_mat and g.nota is not null)),
             'comentario_nota', (select h.comentario from public.portal2027_calificaciones_tarea h where h.tarea_id=t.id and h.matricula_id=v_mat and g.nota is not null)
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
              AND NOT EXISTS (SELECT 1 FROM public.portal2027_tareas_desglose d3 WHERE d3.tarea_id=t.id)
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

REVOKE ALL ON FUNCTION public.portal2027_mis_rubricas(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_rubricas(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
