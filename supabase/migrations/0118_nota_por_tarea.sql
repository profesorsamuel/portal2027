-- 0118_nota_por_tarea.sql
-- Reconstruido desde la base de producción (pg_get_functiondef) el 2026-12-09.
-- Ya estaba aplicado en Supabase: NO volver a ejecutar en producción.
-- Sirve para que el repositorio tenga la definición de las funciones usadas por «Poner notas».

BEGIN;

CREATE OR REPLACE FUNCTION public.portal2027_calificar_tarea(p_tarea uuid, p_matricula uuid, p_nota numeric, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record; d record; v_prev numeric; v_ver integer;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
BEGIN
  SELECT * INTO t FROM public.portal2027_tareas WHERE id = p_tarea AND eliminada_en IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'La tarea no existe o está en la papelera'; END IF;
  IF NOT public.portal2027_puede_editar_asignacion(t.asignacion_id) THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;
  IF p_nota IS NULL OR p_nota < 0 OR p_nota > 5 THEN
    RAISE EXCEPTION 'La nota debe estar entre 0 y 5';
  END IF;

  SELECT * INTO d FROM public.portal2027_tareas_desglose WHERE tarea_id = p_tarea;
  IF FOUND THEN
    SELECT r.valor INTO v_prev FROM public.portal2027_registros_semana r
      WHERE r.evaluacion_id = d.evaluacion_id AND r.grupo = d.grupo AND r.matricula_id = p_matricula;
    IF v_prev IS NOT DISTINCT FROM p_nota THEN
      RETURN jsonb_build_object('sin_cambio', true, 'valor', p_nota);
    END IF;
    IF v_prev IS NOT NULL AND v_motivo IS NULL THEN
      RAISE EXCEPTION 'Escriba el motivo del cambio';
    END IF;
    PERFORM public.portal2027_calificar_tarea_desglose(p_tarea, p_matricula, p_nota);
    RETURN jsonb_build_object('sin_cambio', false, 'valor', p_nota);
  ELSIF t.evaluacion_id IS NOT NULL THEN
    SELECT coalesce((SELECT n.version FROM public.portal2027_notas n
      WHERE n.evaluacion_id = t.evaluacion_id AND n.matricula_id = p_matricula), 0) INTO v_ver;
    RETURN public.portal2027_guardar_nota(t.evaluacion_id, p_matricula, p_nota, v_ver, v_motivo);
  END IF;
  RAISE EXCEPTION 'Esta tarea no tiene nota. Edítela y elija Apreciación o Ejercicio escrito.';
END $function$;

CREATE OR REPLACE FUNCTION public.portal2027_notas_de_tarea(p_tarea uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t record; d record; v_notas jsonb;
BEGIN
  SELECT * INTO t FROM public.portal2027_tareas WHERE id = p_tarea;
  IF NOT FOUND THEN RAISE EXCEPTION 'La tarea no existe'; END IF;
  IF NOT public.portal2027_puede_editar_asignacion(t.asignacion_id) THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;

  SELECT * INTO d FROM public.portal2027_tareas_desglose WHERE tarea_id = p_tarea;
  IF FOUND THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('matricula_id', r.matricula_id, 'valor', r.valor)), '[]'::jsonb)
      INTO v_notas
      FROM public.portal2027_registros_semana r
      WHERE r.evaluacion_id = d.evaluacion_id AND r.grupo = d.grupo;
    RETURN jsonb_build_object('modo', 'desglose', 'notas', v_notas);
  ELSIF t.evaluacion_id IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('matricula_id', n.matricula_id, 'valor', n.valor)), '[]'::jsonb)
      INTO v_notas
      FROM public.portal2027_notas n
      WHERE n.evaluacion_id = t.evaluacion_id;
    RETURN jsonb_build_object('modo', 'nota', 'notas', v_notas);
  END IF;
  RETURN jsonb_build_object('modo', 'sin_nota', 'notas', '[]'::jsonb);
END $function$;


GRANT EXECUTE ON FUNCTION public.portal2027_notas_de_tarea(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_calificar_tarea(uuid, uuid, numeric, text) TO authenticated;

COMMIT;
