-- Permite al docente vaciar una nota agregada conservando la columna y su historial.
CREATE OR REPLACE FUNCTION public.portal2027_quitar_nota_agregada(p_id uuid, p_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; e record; v_version integer;
BEGIN
  SELECT * INTO r FROM public.portal2027_registros_semana WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registro no encontrado'; END IF;
  SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id=r.evaluacion_id FOR UPDATE;
  IF NOT public.portal2027_puede_editar_asignacion(e.asignacion_id)
     OR public.portal2027_trimestre_cerrado(e.asignacion_id,e.trimestre_id)
     OR e.bloqueada OR e.eliminada_en IS NOT NULL THEN RAISE EXCEPTION 'Sin permiso o trimestre cerrado'; END IF;
  IF r.tipo NOT IN ('Pregunta','Pregunta en salón','Participación en clase','Nota agregada','Donación','Tarea extra')
    THEN RAISE EXCEPTION 'Esta nota no es una nota agregada'; END IF;
  IF r.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'CONFLICTO: recargue las notas'; END IF;
  IF r.valor IS NULL THEN RETURN jsonb_build_object('id',r.id,'version',r.version); END IF;
  PERFORM set_config('portal2027.retirada_docente','autorizada',true);
  UPDATE public.portal2027_registros_semana SET valor=NULL, version=version+1,
    actualizado_en=now(), actualizado_por=auth.uid() WHERE id=r.id RETURNING version INTO v_version;
  INSERT INTO public.portal2027_historial_registros_semana(registro_id,evaluacion_id,matricula_id,accion,anterior,nuevo,version)
    VALUES(r.id,r.evaluacion_id,r.matricula_id,'actualizar',
      jsonb_build_object('tipo',r.tipo,'descripcion',r.descripcion,'valor',r.valor),
      jsonb_build_object('tipo',r.tipo,'descripcion',r.descripcion,'valor',NULL),v_version);
  PERFORM public.portal2027_recalcular_semana(r.evaluacion_id,r.matricula_id);
  RETURN jsonb_build_object('id',r.id,'version',v_version);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_quitar_nota_agregada(uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_quitar_nota_agregada(uuid,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_borrar_columna_agregada(p_evaluacion uuid,p_grupo uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e record; r record; n integer:=0;
BEGIN
  SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id=p_evaluacion FOR UPDATE;
  IF NOT FOUND OR NOT public.portal2027_puede_editar_asignacion(e.asignacion_id)
    OR public.portal2027_trimestre_cerrado(e.asignacion_id,e.trimestre_id)
    OR e.bloqueada OR e.eliminada_en IS NOT NULL THEN RAISE EXCEPTION 'Sin permiso o trimestre cerrado'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.portal2027_registros_semana WHERE evaluacion_id=p_evaluacion AND grupo=p_grupo)
    THEN RAISE EXCEPTION 'Columna no encontrada'; END IF;
  IF EXISTS(SELECT 1 FROM public.portal2027_registros_semana WHERE evaluacion_id=p_evaluacion AND grupo=p_grupo
    AND tipo NOT IN ('Pregunta','Pregunta en salón','Participación en clase','Nota agregada','Donación','Tarea extra'))
    THEN RAISE EXCEPTION 'Esta columna pertenece a otra actividad'; END IF;
  IF EXISTS(SELECT 1 FROM public.portal2027_registros_semana WHERE evaluacion_id=p_evaluacion AND grupo=p_grupo AND valor IS NOT NULL)
    THEN RAISE EXCEPTION 'Borre primero las notas de esta columna'; END IF;
  PERFORM set_config('portal2027.retirada_docente','autorizada',true);
  FOR r IN SELECT * FROM public.portal2027_registros_semana WHERE evaluacion_id=p_evaluacion AND grupo=p_grupo FOR UPDATE LOOP
    INSERT INTO public.portal2027_historial_registros_semana(registro_id,evaluacion_id,matricula_id,accion,anterior,version)
      VALUES(r.id,r.evaluacion_id,r.matricula_id,'eliminar',to_jsonb(r),r.version+1);
    DELETE FROM public.portal2027_registros_semana WHERE id=r.id;
    PERFORM public.portal2027_recalcular_semana(r.evaluacion_id,r.matricula_id);
    n:=n+1;
  END LOOP;
  RETURN jsonb_build_object('eliminados',n);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_borrar_columna_agregada(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_borrar_columna_agregada(uuid,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
