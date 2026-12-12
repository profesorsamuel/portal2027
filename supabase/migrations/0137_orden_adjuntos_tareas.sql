BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_ordenar_adjuntos_tarea(p_tarea uuid,p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE t public.portal2027_tareas; n integer;
BEGIN
 SELECT * INTO t FROM public.portal2027_tareas WHERE id=p_tarea FOR UPDATE;
 IF NOT FOUND OR t.eliminada_en IS NOT NULL OR public.portal2027_puede_editar_asignacion(t.asignacion_id) IS NOT TRUE THEN RAISE EXCEPTION 'Tarea no disponible'; END IF;
 SELECT count(*) INTO n FROM public.portal2027_tareas_adjuntos WHERE tarea_id=p_tarea;
 IF p_ids IS NULL OR n<>cardinality(p_ids) OR n<>(SELECT count(DISTINCT id) FROM unnest(p_ids) u(id)) OR n<>(SELECT count(*) FROM public.portal2027_tareas_adjuntos WHERE tarea_id=p_tarea AND id=ANY(p_ids)) THEN RAISE EXCEPTION 'Los adjuntos cambiaron; recargue la tarea'; END IF;
 UPDATE public.portal2027_tareas_adjuntos a SET orden=u.pos::integer FROM unnest(p_ids) WITH ORDINALITY u(id,pos) WHERE a.id=u.id AND a.tarea_id=p_tarea;
 UPDATE public.portal2027_tareas_adjuntos destino SET orden=origen.orden FROM public.portal2027_tareas_adjuntos origen, public.portal2027_tareas copia
 WHERE origen.tarea_id=p_tarea AND origen.adjunto_compartido IS NOT NULL AND destino.adjunto_compartido=origen.adjunto_compartido AND destino.tarea_id=copia.id AND copia.tarea_compartida=t.tarea_compartida AND copia.id<>p_tarea;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_ordenar_adjuntos_tarea(uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_ordenar_adjuntos_tarea(uuid,uuid[]) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
