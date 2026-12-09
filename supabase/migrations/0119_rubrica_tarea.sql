-- 0119 · Etapa 2: rúbrica opcional por tarea y plantillas de rúbrica del profesor.
-- Ejecutar en Supabase > SQL Editor. No modifica tareas, notas ni entregas existentes.
BEGIN;

-- La rúbrica de la tarea: lista de niveles [{nota, nombre, descripcion}], o NULL si no tiene.
ALTER TABLE public.portal2027_tareas ADD COLUMN IF NOT EXISTS rubrica jsonb;

-- Revisa que una rúbrica tenga forma válida (hasta 6 niveles, textos con límite de largo).
CREATE OR REPLACE FUNCTION public.portal2027_rubrica_valida(p_rubrica jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE x jsonb;
BEGIN
  IF p_rubrica IS NULL THEN RETURN true; END IF;
  IF jsonb_typeof(p_rubrica) <> 'array' OR jsonb_array_length(p_rubrica) > 6 THEN RETURN false; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(p_rubrica) LOOP
    IF jsonb_typeof(x) <> 'object'
       OR jsonb_typeof(x->'nota') IS DISTINCT FROM 'string' OR length(x->>'nota') > 12
       OR jsonb_typeof(x->'nombre') IS DISTINCT FROM 'string' OR length(trim(x->>'nombre')) NOT BETWEEN 1 AND 40
       OR jsonb_typeof(x->'descripcion') IS DISTINCT FROM 'string' OR length(trim(x->>'descripcion')) NOT BETWEEN 1 AND 400
    THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END $$;

-- Guarda (o quita, con NULL o lista vacía) la rúbrica de una tarea. No cambia la versión de la tarea.
CREATE OR REPLACE FUNCTION public.portal2027_guardar_rubrica(p_tarea uuid, p_rubrica jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; v jsonb := p_rubrica;
BEGIN
  SELECT * INTO t FROM public.portal2027_tareas WHERE id = p_tarea;
  IF NOT FOUND THEN RAISE EXCEPTION 'La tarea no existe'; END IF;
  IF NOT public.portal2027_puede_editar_asignacion(t.asignacion_id) THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;
  IF v IS NOT NULL AND jsonb_typeof(v) = 'array' AND jsonb_array_length(v) = 0 THEN v := NULL; END IF;
  IF NOT public.portal2027_rubrica_valida(v) THEN
    RAISE EXCEPTION 'La rúbrica no es válida: máximo 6 niveles, cada uno con nota, nombre y descripción';
  END IF;
  UPDATE public.portal2027_tareas SET rubrica = v, actualizado_en = now() WHERE id = p_tarea;
END $$;

-- Plantillas propias para reutilizar rúbricas en otras tareas.
CREATE TABLE IF NOT EXISTS public.portal2027_rubricas_plantilla (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  propietario uuid NOT NULL DEFAULT auth.uid() REFERENCES public.portal2027_perfiles(id) ON DELETE CASCADE,
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 80),
  niveles jsonb NOT NULL CHECK (public.portal2027_rubrica_valida(niveles) AND jsonb_array_length(niveles) > 0),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal2027_rubricas_plantilla_idx ON public.portal2027_rubricas_plantilla (propietario, creado_en);
REVOKE ALL ON public.portal2027_rubricas_plantilla FROM PUBLIC, anon, authenticated;
ALTER TABLE public.portal2027_rubricas_plantilla ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.portal2027_mis_plantillas_rubrica()
RETURNS TABLE(id uuid, nombre text, niveles jsonb) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.portal2027_tiene_rol('profesor') OR public.portal2027_tiene_rol('administrador')) THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;
  RETURN QUERY SELECT p.id, p.nombre, p.niveles FROM public.portal2027_rubricas_plantilla p
    WHERE p.propietario = auth.uid() ORDER BY p.creado_en DESC LIMIT 50;
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_guardar_plantilla_rubrica(p_nombre text, p_niveles jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT (public.portal2027_tiene_rol('profesor') OR public.portal2027_tiene_rol('administrador')) THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;
  IF (SELECT count(*) FROM public.portal2027_rubricas_plantilla WHERE propietario = auth.uid()) >= 50 THEN
    RAISE EXCEPTION 'Ya tiene 50 plantillas. Borre alguna antes de guardar otra.';
  END IF;
  IF p_niveles IS NULL OR jsonb_typeof(p_niveles) <> 'array' OR jsonb_array_length(p_niveles) = 0
     OR NOT public.portal2027_rubrica_valida(p_niveles) THEN
    RAISE EXCEPTION 'La rúbrica no es válida: máximo 6 niveles, cada uno con nota, nombre y descripción';
  END IF;
  INSERT INTO public.portal2027_rubricas_plantilla(nombre, niveles) VALUES (trim(p_nombre), p_niveles) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_borrar_plantilla_rubrica(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.portal2027_rubricas_plantilla WHERE id = p_id AND propietario = auth.uid();
END $$;

REVOKE ALL ON FUNCTION public.portal2027_rubrica_valida(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_guardar_rubrica(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_mis_plantillas_rubrica() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_guardar_plantilla_rubrica(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_borrar_plantilla_rubrica(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_rubrica_valida(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_guardar_rubrica(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_plantillas_rubrica() TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_guardar_plantilla_rubrica(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_borrar_plantilla_rubrica(uuid) TO authenticated;

COMMIT;
