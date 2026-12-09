-- 0121 · Etapa 4: plantillas de tarea del profesor (título, instrucciones, ámbito, tipo de nota y rúbrica).
-- Requiere la migración 0119 (usa portal2027_rubrica_valida). Ejecutar en Supabase > SQL Editor.
-- No modifica tareas, notas ni entregas existentes: solo agrega una tabla privada y tres funciones.
BEGIN;

CREATE TABLE IF NOT EXISTS public.portal2027_tareas_plantilla (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  propietario uuid NOT NULL DEFAULT auth.uid() REFERENCES public.portal2027_perfiles(id) ON DELETE CASCADE,
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 80),
  titulo text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 120),
  instrucciones text NOT NULL DEFAULT '' CHECK (length(instrucciones) <= 4000),
  ambito text NOT NULL DEFAULT 'salon' CHECK (ambito IN ('salon', 'casa')),
  tipo_nota text NOT NULL DEFAULT 'apreciacion' CHECK (tipo_nota IN ('apreciacion', 'ejercicio_escrito', 'sin_nota')),
  rubrica jsonb CHECK (rubrica IS NULL OR public.portal2027_rubrica_valida(rubrica)),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal2027_tareas_plantilla_idx ON public.portal2027_tareas_plantilla (propietario, creado_en);
-- Sin acceso directo: solo por las funciones de abajo (cada profesor ve únicamente las suyas).
REVOKE ALL ON public.portal2027_tareas_plantilla FROM PUBLIC, anon, authenticated;
ALTER TABLE public.portal2027_tareas_plantilla ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.portal2027_mis_plantillas_tarea()
RETURNS TABLE(id uuid, nombre text, titulo text, instrucciones text, ambito text, tipo_nota text, rubrica jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.portal2027_tiene_rol('profesor') OR public.portal2027_tiene_rol('administrador')) THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;
  RETURN QUERY SELECT p.id, p.nombre, p.titulo, p.instrucciones, p.ambito, p.tipo_nota, p.rubrica
    FROM public.portal2027_tareas_plantilla p
    WHERE p.propietario = auth.uid() ORDER BY p.creado_en DESC LIMIT 50;
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_guardar_plantilla_tarea(
  p_nombre text, p_titulo text, p_instrucciones text, p_ambito text, p_tipo_nota text, p_rubrica jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_rub jsonb := p_rubrica;
BEGIN
  IF NOT (public.portal2027_tiene_rol('profesor') OR public.portal2027_tiene_rol('administrador')) THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;
  IF (SELECT count(*) FROM public.portal2027_tareas_plantilla WHERE propietario = auth.uid()) >= 50 THEN
    RAISE EXCEPTION 'Ya tiene 50 plantillas de tarea. Borre alguna antes de guardar otra.';
  END IF;
  IF v_rub IS NOT NULL AND jsonb_typeof(v_rub) = 'array' AND jsonb_array_length(v_rub) = 0 THEN v_rub := NULL; END IF;
  IF NOT public.portal2027_rubrica_valida(v_rub) THEN
    RAISE EXCEPTION 'La rúbrica no es válida: máximo 6 niveles, cada uno con nota, nombre y descripción';
  END IF;
  INSERT INTO public.portal2027_tareas_plantilla(nombre, titulo, instrucciones, ambito, tipo_nota, rubrica)
  VALUES (trim(p_nombre), trim(p_titulo), coalesce(p_instrucciones, ''), p_ambito, p_tipo_nota, v_rub)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_borrar_plantilla_tarea(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.portal2027_tareas_plantilla WHERE id = p_id AND propietario = auth.uid();
END $$;

REVOKE ALL ON FUNCTION public.portal2027_mis_plantillas_tarea() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_guardar_plantilla_tarea(text, text, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.portal2027_borrar_plantilla_tarea(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_plantillas_tarea() TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_guardar_plantilla_tarea(text, text, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.portal2027_borrar_plantilla_tarea(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
