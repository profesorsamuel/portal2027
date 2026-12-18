BEGIN;
-- Una evidencia fotográfica por ejercicio escrito, calificada en la apreciación de la clase.
CREATE OR REPLACE FUNCTION public.portal2027_asegurar_foto_ejercicio(p_evaluacion uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e record; c record; v_num integer; v_tarea uuid;
BEGIN
 SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id=p_evaluacion AND categoria='ejercicio_escrito' AND eliminada_en IS NULL;
 IF NOT FOUND OR (auth.uid() IS NOT NULL AND NOT public.portal2027_puede_editar_asignacion(e.asignacion_id)) THEN RAISE EXCEPTION 'Sin permiso para modificar este ejercicio'; END IF;
 IF e.fecha_limite IS NULL THEN RETURN; END IF;
 v_num:=substring(e.tema FROM '^Ejercicio ([1-5])')::integer;
 IF v_num IS NULL THEN RETURN; END IF;
 SELECT * INTO c FROM public.portal2027_plan_clases
 WHERE asignacion_id=e.asignacion_id AND trimestre_id=e.trimestre_id AND numero=2*v_num AND eliminada_en IS NULL LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(c.id::text||':foto-escrito',0));
 SELECT id INTO v_tarea FROM public.portal2027_tareas
 WHERE clase_id=c.id AND instrucciones='FOTO_EJERCICIO_ESCRITO: Fotografía del ejercicio resuelto en el cuaderno.' AND eliminada_en IS NULL LIMIT 1;
 IF v_tarea IS NULL THEN
  INSERT INTO public.portal2027_tareas(asignacion_id,trimestre_id,clase_id,titulo,instrucciones,fecha_limite,publicada,ambito,orden_presentacion)
  VALUES(e.asignacion_id,e.trimestre_id,c.id,'Foto del ejercicio escrito',
    'FOTO_EJERCICIO_ESCRITO: Fotografía del ejercicio resuelto en el cuaderno.',
    (e.fecha_limite::timestamp + interval '1 day' - interval '1 second') AT TIME ZONE 'America/Panama',true,'casa',900)
  RETURNING id INTO v_tarea;
 ELSE
  UPDATE public.portal2027_tareas SET fecha_limite=(e.fecha_limite::timestamp + interval '1 day' - interval '1 second') AT TIME ZONE 'America/Panama', publicada=true,
    actualizado_en=now(),version=version+1 WHERE id=v_tarea;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_asegurar_foto_ejercicio(uuid) FROM public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_fecha_ejercicio_escrito(p_evaluacion uuid,p_fecha date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_asignacion uuid;
BEGIN
 SELECT asignacion_id INTO v_asignacion FROM public.portal2027_evaluaciones
 WHERE id=p_evaluacion AND categoria='ejercicio_escrito' AND eliminada_en IS NULL;
 IF v_asignacion IS NULL OR NOT public.portal2027_puede_editar_asignacion(v_asignacion) THEN RAISE EXCEPTION 'Sin permiso para modificar este ejercicio'; END IF;
 UPDATE public.portal2027_evaluaciones SET fecha_limite=p_fecha,actualizado_en=now(),version=version+1 WHERE id=p_evaluacion;
 IF p_fecha IS NOT NULL THEN PERFORM public.portal2027_asegurar_foto_ejercicio(p_evaluacion); END IF;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_fecha_ejercicio_escrito(uuid,date) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_fecha_ejercicio_escrito(uuid,date) TO authenticated;

-- Las fechas guardadas antes de esta migración también crean la tarea.
DO $$ DECLARE e record; BEGIN
 FOR e IN SELECT id FROM public.portal2027_evaluaciones WHERE categoria='ejercicio_escrito' AND fecha_limite IS NOT NULL AND eliminada_en IS NULL LOOP
  PERFORM public.portal2027_asegurar_foto_ejercicio(e.id);
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
