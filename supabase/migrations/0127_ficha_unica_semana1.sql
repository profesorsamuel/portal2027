BEGIN;
-- Conserva la fila calificada original y su identificador de historial.
DO $$
DECLARE f record; r record; destino record;
BEGIN
 FOR f IN SELECT d.evaluacion_id,d.grupo,t.id tarea_id FROM public.portal2027_tareas_desglose d
 JOIN public.portal2027_tareas t ON t.id=d.tarea_id
 JOIN public.portal2027_evaluaciones e ON e.id=d.evaluacion_id
 JOIN public.portal2027_plan_clases c ON c.id=t.clase_id
 WHERE t.instrucciones LIKE 'FICHA2027:%' AND t.titulo='Completar ficha del estudiante'
 AND t.eliminada_en IS NULL AND c.numero=1 AND e.semana=1 AND e.categoria='apreciacion'
 AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id)
 LOOP
  FOR r IN SELECT * FROM public.portal2027_registros_semana x WHERE x.evaluacion_id=f.evaluacion_id AND x.grupo<>f.grupo
  AND x.tipo='Formulario' AND x.descripcion='Actualización de datos personales y del acudiente'
  AND NOT EXISTS(SELECT 1 FROM public.portal2027_tareas_desglose z WHERE z.evaluacion_id=x.evaluacion_id AND z.grupo=x.grupo)
  ORDER BY x.valor NULLS LAST,x.id FOR UPDATE
  LOOP
   SELECT * INTO destino FROM public.portal2027_registros_semana WHERE evaluacion_id=f.evaluacion_id AND grupo=f.grupo AND matricula_id=r.matricula_id FOR UPDATE;
   IF FOUND AND destino.valor IS NOT NULL AND r.valor IS NOT NULL THEN
    RAISE EXCEPTION 'Existen dos notas reales de ficha para matrícula %. No se modificó ninguna nota; revisar manualmente.',r.matricula_id;
   END IF;
   IF r.valor IS NULL AND destino.id IS NOT NULL THEN
    DELETE FROM public.portal2027_registros_semana WHERE id=r.id AND valor IS NULL;
   ELSE
    IF destino.id IS NOT NULL THEN DELETE FROM public.portal2027_registros_semana WHERE id=destino.id AND valor IS NULL; END IF;
    UPDATE public.portal2027_registros_semana SET grupo=f.grupo,tipo='Formulario',descripcion='Actualización de datos personales y del acudiente',version=version+1,actualizado_en=now() WHERE id=r.id;
    INSERT INTO public.portal2027_historial_registros_semana(registro_id,evaluacion_id,matricula_id,accion,anterior,nuevo,version)
    VALUES(r.id,r.evaluacion_id,r.matricula_id,'editar',jsonb_build_object('grupo',r.grupo,'valor',r.valor),jsonb_build_object('grupo',f.grupo,'valor',r.valor),r.version+1);
   END IF;
  END LOOP;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
