-- 0152: comentario por estudiante y día en Comportamiento. Requiere 0024 (portal2027_comportamiento).
-- Idempotente. No cambia Bien/Mal ni la versión de los registros existentes.

ALTER TABLE public.portal2027_comportamiento ADD COLUMN IF NOT EXISTS comentario text;
ALTER TABLE public.portal2027_comportamiento DROP CONSTRAINT IF EXISTS portal2027_comportamiento_comentario_len;
ALTER TABLE public.portal2027_comportamiento ADD CONSTRAINT portal2027_comportamiento_comentario_len
  CHECK (comentario IS NULL OR length(comentario) <= 500);

CREATE OR REPLACE FUNCTION public.portal2027_guardar_comentario_conducta(
  p_sesion uuid, p_matricula uuid, p_comentario text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s record; v_com text := NULLIF(btrim(coalesce(p_comentario,'')),'');
BEGIN
  SELECT * INTO s FROM public.portal2027_sesiones_asistencia WHERE id=p_sesion FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La sesión no existe'; END IF;
  IF NOT public.portal2027_puede_editar_asignacion(s.asignacion_id) THEN RAISE EXCEPTION 'No tiene permiso'; END IF;
  IF public.portal2027_trimestre_cerrado(s.asignacion_id,s.trimestre_id) THEN RAISE EXCEPTION 'El trimestre está cerrado'; END IF;
  IF s.bloqueada OR s.eliminada_en IS NOT NULL THEN RAISE EXCEPTION 'La sesión está bloqueada o eliminada'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.portal2027_matriculas m
                JOIN public.portal2027_asignaciones a ON a.salon_id=m.salon_id
                WHERE m.id=p_matricula AND a.id=s.asignacion_id) THEN
    RAISE EXCEPTION 'Estudiante fuera del grupo';
  END IF;
  INSERT INTO public.portal2027_comportamiento(sesion_id,matricula_id,estado,comentario,actualizado_por)
    VALUES(p_sesion,p_matricula,NULL,v_com,auth.uid())
  ON CONFLICT (sesion_id,matricula_id) DO UPDATE
    SET comentario=EXCLUDED.comentario, actualizado_por=EXCLUDED.actualizado_por, actualizado_en=now();
  RETURN jsonb_build_object('ok',true);
END $$;

REVOKE ALL ON FUNCTION public.portal2027_guardar_comentario_conducta(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_guardar_comentario_conducta(uuid,uuid,text) TO authenticated;
