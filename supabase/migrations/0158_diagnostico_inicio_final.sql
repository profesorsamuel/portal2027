BEGIN;
ALTER TABLE public.portal2027_diagnosticos ADD COLUMN IF NOT EXISTS respuestas_iniciales jsonb;
ALTER TABLE public.portal2027_diagnosticos ADD COLUMN IF NOT EXISTS correctas_final int CHECK (correctas_final between 0 and 10);
ALTER TABLE public.portal2027_diagnosticos ADD COLUMN IF NOT EXISTS respuestas_finales jsonb;
ALTER TABLE public.portal2027_diagnosticos ADD COLUMN IF NOT EXISTS finalizado_en timestamptz;
CREATE TABLE IF NOT EXISTS public.portal2027_diagnostico_config (id boolean primary key default true check(id), final_activo boolean not null default false);
INSERT INTO public.portal2027_diagnostico_config(id) VALUES(true) ON CONFLICT DO NOTHING;
ALTER TABLE public.portal2027_diagnostico_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal2027_diagnostico_config FROM anon,authenticated;

DROP FUNCTION IF EXISTS public.portal2027_diagnostico_guardar(int);
DROP FUNCTION IF EXISTS public.portal2027_diagnostico_yo();
DROP FUNCTION IF EXISTS public.portal2027_diagnostico_lista();
-- Las respuestas se califican en la base de datos y cada fase solo permite un envío.
CREATE OR REPLACE FUNCTION public.portal2027_diagnostico_guardar_respuestas(p_fase text,p_respuestas jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_grado text; v_correctas int; v_actual public.portal2027_diagnosticos%rowtype; v_activo boolean;
BEGIN
  IF p_fase NOT IN ('inicial','final') OR jsonb_typeof(p_respuestas)<>'array' OR jsonb_array_length(p_respuestas)<>10
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_respuestas) x WHERE x.value NOT IN ('0'::jsonb,'1'::jsonb,'2'::jsonb))
  THEN RAISE EXCEPTION 'Respuestas inválidas'; END IF;
  SELECT estudiante_id,grado INTO v_id,v_grado FROM public.portal2027_diagnostico_yo();
  IF v_id IS NULL THEN RAISE EXCEPTION 'Acceso de estudiante requerido'; END IF;
  SELECT final_activo INTO v_activo FROM public.portal2027_diagnostico_config WHERE id=true;
  SELECT count(*) INTO v_correctas FROM jsonb_array_elements(p_respuestas) x WHERE x.value='0'::jsonb;
  IF p_fase='inicial' THEN
    INSERT INTO public.portal2027_diagnosticos(estudiante_id,grado,correctas,respuestas_iniciales)
    VALUES(v_id,v_grado,v_correctas,p_respuestas) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'El diagnóstico inicial ya fue entregado'; END IF;
  ELSE
    IF NOT v_activo THEN RAISE EXCEPTION 'La aplicación final todavía no está habilitada'; END IF;
    UPDATE public.portal2027_diagnosticos SET correctas_final=v_correctas,respuestas_finales=p_respuestas,finalizado_en=now()
    WHERE estudiante_id=v_id AND grado=v_grado AND correctas_final IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'La aplicación final ya fue entregada o falta la inicial'; END IF;
  END IF;
  SELECT * INTO v_actual FROM public.portal2027_diagnosticos WHERE estudiante_id=v_id AND grado=v_grado;
  RETURN jsonb_build_object('correctas',v_correctas,'respuestas_iniciales',v_actual.respuestas_iniciales);
END $$;
CREATE OR REPLACE FUNCTION public.portal2027_diagnostico_yo()
RETURNS TABLE(estudiante_id uuid,nombre text,grado text,correctas int,correctas_final int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT e.id,e.nombres||' '||e.apellidos,s.grado,d.correctas,d.correctas_final
 FROM portal2027_estudiantes e JOIN portal2027_matriculas m ON m.estudiante_id=e.id
 JOIN portal2027_anios a ON a.id=m.anio_id AND a.anio=2027
 JOIN portal2027_salones s ON s.id=m.salon_id
 LEFT JOIN portal2027_diagnosticos d ON d.estudiante_id=e.id AND d.grado=s.grado
 WHERE e.usuario_id=auth.uid() LIMIT 1 $$;
CREATE OR REPLACE FUNCTION public.portal2027_diagnostico_lista()
RETURNS TABLE(salon text,nombre text,correctas int,fecha timestamptz,correctas_final int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT s.nombre,e.apellidos||', '||e.nombres,d.correctas,d.creado_en,d.correctas_final
 FROM portal2027_diagnosticos d JOIN portal2027_estudiantes e ON e.id=d.estudiante_id
 JOIN portal2027_matriculas m ON m.estudiante_id=e.id
 JOIN portal2027_anios a ON a.id=m.anio_id AND a.anio=2027
 JOIN portal2027_salones s ON s.id=m.salon_id AND s.grado=d.grado
 WHERE portal2027_tiene_rol('administrador') OR portal2027_es_profesor_de_salon(s.id)
 ORDER BY 1,2 $$;
CREATE OR REPLACE FUNCTION public.portal2027_diagnostico_estado()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT final_activo FROM public.portal2027_diagnostico_config WHERE id=true $$;
CREATE OR REPLACE FUNCTION public.portal2027_diagnostico_activar_final(p_activo boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT (portal2027_tiene_rol('administrador') OR EXISTS (
   SELECT 1 FROM portal2027_salones s JOIN portal2027_anios a ON a.id=s.anio_id AND a.anio=2027
   WHERE portal2027_es_profesor_de_salon(s.id))) THEN RAISE EXCEPTION 'Solo docentes autorizados'; END IF;
 UPDATE public.portal2027_diagnostico_config SET final_activo=p_activo WHERE id=true;
END $$;
GRANT EXECUTE ON FUNCTION public.portal2027_diagnostico_yo(),public.portal2027_diagnostico_lista() TO authenticated;
REVOKE ALL ON FUNCTION public.portal2027_diagnostico_guardar_respuestas(text,jsonb), public.portal2027_diagnostico_estado(), public.portal2027_diagnostico_activar_final(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_diagnostico_guardar_respuestas(text,jsonb), public.portal2027_diagnostico_estado(), public.portal2027_diagnostico_activar_final(boolean) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
