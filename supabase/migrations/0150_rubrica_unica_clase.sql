-- Ejecutar después de 0133 y 0119. Conserva las rúbricas de juegos y fichas.
BEGIN;
ALTER TABLE public.portal2027_plan_clases ADD COLUMN IF NOT EXISTS rubrica_clase jsonb;
-- Portal de prueba: retirar definitivamente las rúbricas de cada tarea.
UPDATE public.portal2027_tareas SET rubrica=NULL
WHERE rubrica IS NOT NULL
  AND COALESCE(instrucciones,'') NOT LIKE 'DUELO2027:%'
  AND COALESCE(instrucciones,'') NOT LIKE 'FICHA2027:%';
ALTER TABLE public.portal2027_plan_clases DROP CONSTRAINT IF EXISTS portal2027_plan_rubrica_clase_valida;
ALTER TABLE public.portal2027_plan_clases ADD CONSTRAINT portal2027_plan_rubrica_clase_valida CHECK (public.portal2027_rubrica_valida(rubrica_clase));

CREATE OR REPLACE FUNCTION public.portal2027_guardar_rubrica_clase(p_clase uuid, p_rubrica jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v jsonb:=p_rubrica;
BEGIN
 IF v='[]'::jsonb THEN v:=null; END IF;
 IF NOT public.portal2027_rubrica_valida(v) THEN RAISE EXCEPTION 'Rúbrica inválida: máximo 6 niveles con nota, nombre y descripción'; END IF;
 UPDATE public.portal2027_plan_clases SET rubrica_clase=v
 WHERE id IN (SELECT id FROM public.portal2027_destinos_unidad(p_clase));
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_mis_rubricas_clase(p_trimestre uuid)
RETURNS TABLE(clase_id uuid,rubrica jsonb) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_salon uuid;
BEGIN
 IF NOT public.portal2027_tiene_rol('estudiante') THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 SELECT m.salon_id INTO v_salon FROM public.portal2027_matriculas m
 JOIN public.portal2027_estudiantes e ON e.id=m.estudiante_id
 JOIN public.portal2027_trimestres t ON t.anio_id=m.anio_id
 WHERE e.usuario_id=auth.uid() AND t.id=p_trimestre LIMIT 1;
 IF v_salon IS NULL THEN RETURN; END IF;
 RETURN QUERY SELECT c.id,c.rubrica_clase FROM public.portal2027_plan_clases c
 JOIN public.portal2027_asignaciones a ON a.id=c.asignacion_id
 WHERE a.salon_id=v_salon AND c.trimestre_id=p_trimestre AND c.visible_estudiantes
 AND c.eliminada_en IS NULL AND c.rubrica_clase IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_guardar_rubrica_clase(uuid,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.portal2027_mis_rubricas_clase(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_guardar_rubrica_clase(uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_rubricas_clase(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
