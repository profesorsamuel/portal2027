BEGIN;
-- Corrige lecturas que quedaron como «entregadas» tras retirar su nota antes de esta migración.
DELETE FROM public.portal2027_entregas
WHERE archivo_nombre='Lectura automática' AND archivo_ruta='' AND archivos='[]'::jsonb
  AND nota_profesor IS NULL;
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
 UPDATE public.portal2027_calificaciones_tarea SET calificada_en=NULL,comentario='' WHERE tarea_id=p_tarea AND matricula_id=p_matricula;
 PERFORM set_config('portal2027.retirada_docente','',true);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_quitar_nota_tarea(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_quitar_nota_tarea(uuid,uuid,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
