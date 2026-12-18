BEGIN;
-- La base de pruebas usa la fecha académica simulada al validar la ficha.
CREATE OR REPLACE FUNCTION public.portal2027_mi_fecha_nacimiento(p_fecha date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_fecha date;
BEGIN
 IF auth.uid() IS NULL OR NOT public.portal2027_tiene_rol('estudiante') THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 SELECT fecha INTO v_fecha FROM public.portal2027_simulacion WHERE id=1;
 v_fecha:=coalesce(v_fecha,(now() AT TIME ZONE 'America/Panama')::date);
 IF p_fecha IS NOT NULL AND (p_fecha>v_fecha OR p_fecha<date '1900-01-01') THEN
   RAISE EXCEPTION 'Fecha inválida: debe ser anterior o igual al %',v_fecha;
 END IF;
 UPDATE public.portal2027_estudiantes SET fecha_nacimiento=p_fecha WHERE usuario_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró la ficha del estudiante'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_mi_fecha_nacimiento(date) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mi_fecha_nacimiento(date) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
