BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_entregas_desglose(p_evaluacion uuid)
RETURNS TABLE(grupo uuid, id uuid, matricula_id uuid, archivos jsonb, archivo_ruta text, archivo_nombre text, estado text, version integer, comentario_profesor text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT d.grupo, en.id, en.matricula_id, to_jsonb(en.archivos), en.archivo_ruta, en.archivo_nombre, en.estado, en.version, en.comentario_profesor
 FROM public.portal2027_tareas_desglose d
 JOIN public.portal2027_evaluaciones ev ON ev.id=d.evaluacion_id
 JOIN public.portal2027_tareas t ON t.id=d.tarea_id AND t.asignacion_id=ev.asignacion_id AND t.trimestre_id=ev.trimestre_id
 JOIN public.portal2027_entregas en ON en.tarea_id=t.id
 WHERE ev.id=p_evaluacion AND ev.eliminada_en IS NULL AND t.eliminada_en IS NULL
 AND public.portal2027_puede_editar_asignacion(ev.asignacion_id);
$$;
REVOKE ALL ON FUNCTION public.portal2027_entregas_desglose(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_entregas_desglose(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
