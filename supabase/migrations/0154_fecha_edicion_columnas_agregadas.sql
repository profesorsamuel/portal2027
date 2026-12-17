-- Fecha estable de creación y edición segura de encabezados de columnas adicionales.
BEGIN;
ALTER TABLE public.portal2027_registros_semana ADD COLUMN IF NOT EXISTS creado_en timestamptz;
UPDATE public.portal2027_registros_semana r SET creado_en=COALESCE(
 (SELECT min(h.creado_en) FROM public.portal2027_historial_registros_semana h WHERE h.registro_id=r.id AND h.accion='crear'),
 r.actualizado_en) WHERE r.creado_en IS NULL;
ALTER TABLE public.portal2027_registros_semana ALTER COLUMN creado_en SET DEFAULT now();
ALTER TABLE public.portal2027_registros_semana ALTER COLUMN creado_en SET NOT NULL;

CREATE OR REPLACE FUNCTION public.portal2027_editar_encabezado_agregado(
 p_evaluacion uuid, p_grupo uuid, p_tipo text, p_descripcion text
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e record; v_tipo text := trim(coalesce(p_tipo,'')); v_desc text := trim(coalesce(p_descripcion,'')); v_total integer;
BEGIN
 SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id=p_evaluacion FOR UPDATE;
 IF NOT FOUND OR e.categoria<>'apreciacion' OR e.eliminada_en IS NOT NULL OR e.bloqueada THEN RAISE EXCEPTION 'Apreciación no disponible'; END IF;
 IF NOT public.portal2027_puede_editar_asignacion(e.asignacion_id) OR public.portal2027_trimestre_cerrado(e.asignacion_id,e.trimestre_id) THEN RAISE EXCEPTION 'Sin permiso o trimestre cerrado'; END IF;
 IF p_grupo IS NULL OR v_tipo NOT IN ('Pregunta en salón','Nota agregada','Donación','Tarea extra') OR length(v_desc) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Encabezado inválido'; END IF;
 -- Solo modifica columnas adicionales; nunca registros automáticos de tareas o conducta.
 IF NOT EXISTS(SELECT 1 FROM public.portal2027_registros_semana WHERE evaluacion_id=p_evaluacion AND grupo=p_grupo AND tipo IN ('Pregunta','Pregunta en salón','Participación en clase','Nota agregada','Donación','Tarea extra')) THEN RAISE EXCEPTION 'Columna no encontrada'; END IF;
 WITH anteriores AS (
  SELECT id, matricula_id, tipo, descripcion, valor, version FROM public.portal2027_registros_semana
  WHERE evaluacion_id=p_evaluacion AND grupo=p_grupo
    AND tipo IN ('Pregunta','Pregunta en salón','Participación en clase','Nota agregada','Donación','Tarea extra') FOR UPDATE
 ), cambios AS (
  UPDATE public.portal2027_registros_semana r SET tipo=v_tipo,descripcion=v_desc,version=r.version+1,actualizado_en=now(),actualizado_por=auth.uid()
  FROM anteriores a WHERE r.id=a.id AND (a.tipo IS DISTINCT FROM v_tipo OR a.descripcion IS DISTINCT FROM v_desc)
  RETURNING r.id,r.matricula_id,r.version,r.valor,a.tipo AS tipo_anterior,a.descripcion AS descripcion_anterior
 ), historial AS (
  INSERT INTO public.portal2027_historial_registros_semana(registro_id,evaluacion_id,matricula_id,accion,anterior,nuevo,version)
  SELECT id,p_evaluacion,matricula_id,'actualizar',jsonb_build_object('tipo',tipo_anterior,'descripcion',descripcion_anterior,'valor',valor),
         jsonb_build_object('tipo',v_tipo,'descripcion',v_desc,'valor',valor),version FROM cambios RETURNING 1
 ) SELECT count(*) INTO v_total FROM historial;
 RETURN v_total;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_editar_encabezado_agregado(uuid,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_editar_encabezado_agregado(uuid,uuid,text,text) TO authenticated;
COMMIT;
