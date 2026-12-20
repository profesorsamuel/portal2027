-- Ejecutar después de 0165. La revisión se ejecuta al abrir la clase del profesor.
CREATE OR REPLACE FUNCTION public.portal2027_revisar_plazos(p_asignacion uuid, p_trimestre uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE x record; v_avisos jsonb := '[]'::jsonb; v_creadas integer := 0; v_nota numeric;
BEGIN
 IF NOT public.portal2027_puede_editar_asignacion(p_asignacion) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 FOR x IN
  SELECT t.id tarea, t.titulo, t.evaluacion_id, d.evaluacion_id evaluacion_desglose, d.grupo,
         m.id matricula, concat_ws(' ', es.nombres, es.apellidos) estudiante,
         en.id entrega, en.nota_profesor, r.valor nota_desglose, n.valor nota_directa,
         t.fecha_limite, t.publicada, t.eliminada_en
  FROM public.portal2027_tareas t
  JOIN public.portal2027_asignaciones a ON a.id=t.asignacion_id
  JOIN public.portal2027_matriculas m ON m.salon_id=a.salon_id
  JOIN public.portal2027_estudiantes es ON es.id=m.estudiante_id
  LEFT JOIN public.portal2027_tareas_desglose d ON d.tarea_id=t.id
  LEFT JOIN public.portal2027_registros_semana r ON r.evaluacion_id=d.evaluacion_id AND r.grupo=d.grupo AND r.matricula_id=m.id
  LEFT JOIN public.portal2027_notas n ON n.evaluacion_id=t.evaluacion_id AND n.matricula_id=m.id
  LEFT JOIN public.portal2027_entregas en ON en.tarea_id=t.id AND en.matricula_id=m.id
  WHERE t.asignacion_id=p_asignacion AND t.trimestre_id=p_trimestre
    AND m.anio_id=(SELECT s.anio_id FROM public.portal2027_salones s WHERE s.id=a.salon_id)
    AND t.eliminada_en IS NULL AND t.publicada AND t.fecha_limite < now()
    AND (d.tarea_id IS NOT NULL OR t.evaluacion_id IS NOT NULL)
 LOOP
  IF x.entrega IS NULL AND x.nota_desglose IS NULL AND x.nota_directa IS NULL
     AND NOT public.portal2027_trimestre_cerrado(p_asignacion,p_trimestre) THEN
   IF x.grupo IS NOT NULL THEN
    INSERT INTO public.portal2027_registros_semana(evaluacion_id,matricula_id,tipo,descripcion,grupo,valor)
    VALUES(x.evaluacion_desglose,x.matricula,'Tarea',left(x.titulo,120),x.grupo,1)
    ON CONFLICT(evaluacion_id,grupo,matricula_id) DO UPDATE SET valor=1,version=portal2027_registros_semana.version+1,actualizado_en=now()
      WHERE portal2027_registros_semana.valor IS NULL;
    IF FOUND THEN PERFORM public.portal2027_recalcular_semana(x.evaluacion_desglose,x.matricula); END IF;
   ELSE
    PERFORM public.portal2027_guardar_nota(x.evaluacion_id,x.matricula,1,
      coalesce((SELECT version FROM public.portal2027_notas WHERE evaluacion_id=x.evaluacion_id AND matricula_id=x.matricula),0),NULL);
   END IF;
   INSERT INTO public.portal2027_calificaciones_tarea(tarea_id,matricula_id,comentario,calificada_en)
   VALUES(x.tarea,x.matricula,'No entregó en el tiempo acordado.',now())
   ON CONFLICT(tarea_id,matricula_id) DO UPDATE SET comentario=excluded.comentario,calificada_en=excluded.calificada_en;
   v_creadas:=v_creadas+1;
  ELSIF x.entrega IS NOT NULL AND x.nota_profesor IS NOT NULL AND
       ((x.grupo IS NOT NULL AND x.nota_desglose IS DISTINCT FROM x.nota_profesor) OR
        (x.grupo IS NULL AND x.nota_directa IS DISTINCT FROM x.nota_profesor)) THEN
   v_avisos:=v_avisos || jsonb_build_array(jsonb_build_object('estudiante',x.estudiante,'tarea',x.titulo,'problema','La nota de la entrega difiere de la libreta.'));
  ELSIF x.entrega IS NOT NULL AND coalesce(x.nota_desglose,x.nota_directa)=1 AND
       EXISTS(SELECT 1 FROM public.portal2027_calificaciones_tarea c WHERE c.tarea_id=x.tarea AND c.matricula_id=x.matricula AND c.comentario='No entregó en el tiempo acordado.') THEN
   v_avisos:=v_avisos || jsonb_build_array(jsonb_build_object('estudiante',x.estudiante,'tarea',x.titulo,'problema','Hay una entrega posterior a la calificación automática; revise la nota.'));
  END IF;
 END LOOP;
 RETURN jsonb_build_object('calificadas',v_creadas,'avisos',v_avisos);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_revisar_plazos(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_revisar_plazos(uuid,uuid) TO authenticated;
