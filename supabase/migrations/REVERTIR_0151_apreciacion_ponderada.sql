-- REVERTIR_0151: deja la base como antes de la 0151 (cálculo de apreciación sin porcentajes).
-- No borra registros ni notas. Las notas ya calculadas con porcentajes se quedan como están
-- hasta que se vuelvan a calcular de la forma anterior (al guardar un registro de la semana).
-- Los porcentajes guardados se borran junto con la tabla portal2027_config_apreciacion.
BEGIN;
DROP TRIGGER IF EXISTS portal2027_zz_nota_apreciacion_ponderada ON public.portal2027_notas;
DROP FUNCTION IF EXISTS public.portal2027_trg_nota_apreciacion_ponderada();
DROP FUNCTION IF EXISTS public.portal2027_aplicar_asistencia_comportamiento(uuid);
DROP FUNCTION IF EXISTS public.portal2027_registro_auto_apreciacion(uuid, uuid, text, text, uuid, numeric);
DROP FUNCTION IF EXISTS public.portal2027_apreciacion_resumen(uuid);
DROP FUNCTION IF EXISTS public.portal2027_apreciacion_config_guardar(uuid, numeric, numeric, numeric, numeric);
DROP FUNCTION IF EXISTS public.portal2027_apreciacion_config_obtener(uuid);
DROP FUNCTION IF EXISTS public.portal2027_apreciacion_partes(uuid, uuid);
DROP FUNCTION IF EXISTS public.portal2027_parte_apreciacion(text);
DROP TABLE IF EXISTS public.portal2027_config_apreciacion;

-- Corrección manual: versión original de la 0025.
CREATE OR REPLACE FUNCTION public.portal2027_guardar_nota_semanal_manual(
 p_evaluacion uuid,p_matricula uuid,p_valor numeric,p_version integer,p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e record; v_result jsonb;
BEGIN
 SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id=p_evaluacion FOR UPDATE;
 IF NOT FOUND OR e.categoria<>'apreciacion' OR e.semana IS NULL THEN RAISE EXCEPTION 'No es apreciación semanal'; END IF;
 IF public.portal2027_trimestre_cerrado(e.asignacion_id,e.trimestre_id) THEN RAISE EXCEPTION 'Trimestre cerrado'; END IF;
 IF nullif(trim(coalesce(p_motivo,'')),'') IS NULL THEN RAISE EXCEPTION 'Indique motivo de la corrección'; END IF;
 v_result:=public.portal2027_guardar_nota(p_evaluacion,p_matricula,p_valor,p_version,p_motivo);
 UPDATE public.portal2027_notas SET nota_manual=true WHERE evaluacion_id=p_evaluacion AND matricula_id=p_matricula;
 RETURN v_result;
END $$;
REVOKE EXECUTE ON FUNCTION public.portal2027_guardar_nota_semanal_manual(uuid,uuid,numeric,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_guardar_nota_semanal_manual(uuid,uuid,numeric,integer,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
