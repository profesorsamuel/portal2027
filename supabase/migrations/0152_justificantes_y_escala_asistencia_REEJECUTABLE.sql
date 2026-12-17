-- Aplicar después de 0151. Justificantes privados y escala P=5, T=4, A=1, AJ=5.
BEGIN;
CREATE TABLE IF NOT EXISTS public.portal2027_justificantes_asistencia (
 sesion_id uuid NOT NULL REFERENCES public.portal2027_sesiones_asistencia(id),
 matricula_id uuid NOT NULL REFERENCES public.portal2027_matriculas(id),
 asignacion_id uuid NOT NULL REFERENCES public.portal2027_asignaciones(id),
 ruta text NOT NULL, nombre text NOT NULL,
 PRIMARY KEY(sesion_id,matricula_id), UNIQUE(ruta),
 CONSTRAINT ruta_segura CHECK (ruta LIKE sesion_id::text || '/' || matricula_id::text || '/%')
);
ALTER TABLE public.portal2027_justificantes_asistencia ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.portal2027_puede_justificante(p_sesion uuid,p_matricula uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.portal2027_sesiones_asistencia s
 JOIN public.portal2027_asignaciones asi ON asi.id=s.asignacion_id
 JOIN public.portal2027_salones sa ON sa.id=asi.salon_id
 JOIN public.portal2027_matriculas m ON m.id=p_matricula AND m.salon_id=sa.id AND m.anio_id=sa.anio_id
 WHERE s.id=p_sesion AND s.eliminada_en IS NULL
 AND public.portal2027_puede_editar_asignacion(s.asignacion_id)); $$;
REVOKE ALL ON FUNCTION public.portal2027_puede_justificante(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_puede_justificante(uuid,uuid) TO authenticated;
DROP POLICY IF EXISTS justificante_ver ON public.portal2027_justificantes_asistencia;
CREATE POLICY justificante_ver ON public.portal2027_justificantes_asistencia FOR SELECT TO authenticated
 USING(public.portal2027_puede_justificante(sesion_id,matricula_id));
DROP POLICY IF EXISTS justificante_insertar ON public.portal2027_justificantes_asistencia;
CREATE POLICY justificante_insertar ON public.portal2027_justificantes_asistencia FOR INSERT TO authenticated
 WITH CHECK(public.portal2027_puede_justificante(sesion_id,matricula_id) AND EXISTS(SELECT 1 FROM public.portal2027_sesiones_asistencia s WHERE s.id=sesion_id AND s.asignacion_id=asignacion_id AND NOT s.bloqueada));
DROP POLICY IF EXISTS justificante_actualizar ON public.portal2027_justificantes_asistencia;
CREATE POLICY justificante_actualizar ON public.portal2027_justificantes_asistencia FOR UPDATE TO authenticated
 USING(public.portal2027_puede_justificante(sesion_id,matricula_id))
 WITH CHECK(public.portal2027_puede_justificante(sesion_id,matricula_id) AND EXISTS(SELECT 1 FROM public.portal2027_sesiones_asistencia s WHERE s.id=sesion_id AND s.asignacion_id=asignacion_id AND NOT s.bloqueada));
GRANT SELECT,INSERT,UPDATE ON public.portal2027_justificantes_asistencia TO authenticated;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES
 ('portal2027-justificantes','portal2027-justificantes',false,10485760,ARRAY['image/jpeg','image/png','image/webp','application/pdf']) ON CONFLICT(id) DO NOTHING;
DROP POLICY IF EXISTS justificantes_storage_ver ON storage.objects;
CREATE POLICY justificantes_storage_ver ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id='portal2027-justificantes' AND public.portal2027_puede_justificante(split_part(name,'/',1)::uuid,split_part(name,'/',2)::uuid));
DROP POLICY IF EXISTS justificantes_storage_subir ON storage.objects;
CREATE POLICY justificantes_storage_subir ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='portal2027-justificantes' AND public.portal2027_puede_justificante(split_part(name,'/',1)::uuid,split_part(name,'/',2)::uuid));
CREATE OR REPLACE FUNCTION public.portal2027_aplicar_asistencia_comportamiento(p_evaluacion uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e record; c record; st record; g_a uuid; g_c uuid; v_a numeric; v_c numeric; r integer;
  v_creados integer := 0; v_cambiados integer := 0; v_iguales integer := 0;
BEGIN
  SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id = p_evaluacion FOR UPDATE;
  IF NOT FOUND OR e.categoria <> 'apreciacion' OR e.semana_inicio IS NULL OR e.semana_fin IS NULL OR e.eliminada_en IS NOT NULL OR e.bloqueada THEN
    RAISE EXCEPTION 'La apreciación debe tener fechas válidas y estar desbloqueada';
  END IF;
  IF NOT public.portal2027_puede_editar_asignacion(e.asignacion_id) OR public.portal2027_trimestre_cerrado(e.asignacion_id, e.trimestre_id) THEN
    RAISE EXCEPTION 'Sin permiso o trimestre cerrado';
  END IF;
  SELECT * INTO c FROM public.portal2027_config_conducta_semanal WHERE asignacion_id = e.asignacion_id;
  IF NOT FOUND THEN SELECT 5::numeric base, 0.5::numeric descuento_mal, 0.5::numeric descuento_ausencia, 0.25::numeric descuento_tardanza, 0::numeric bono_bien, 1::numeric minimo INTO c; END IF;
  SELECT grupo INTO g_a FROM public.portal2027_registros_semana WHERE evaluacion_id = e.id AND tipo = 'Asistencia' ORDER BY actualizado_en, id LIMIT 1;
  IF g_a IS NULL THEN g_a := gen_random_uuid(); END IF;
  SELECT grupo INTO g_c FROM public.portal2027_registros_semana WHERE evaluacion_id = e.id AND tipo = 'Comportamiento' ORDER BY actualizado_en, id LIMIT 1;
  IF g_c IS NULL THEN g_c := gen_random_uuid(); END IF;

  FOR st IN
    SELECT m.id matricula_id,
      count(a.estado) marcas_asistencia,
      count(co.estado) marcas_comportamiento,
      count(*) FILTER (WHERE a.estado IN ('A', 'ausente')) ausencias,
      count(*) FILTER (WHERE a.estado IN ('T', 'tardanza')) tardanzas,
      count(*) FILTER (WHERE co.estado = 'mal') malos,
      count(*) FILTER (WHERE co.estado = 'bien') buenos
    FROM public.portal2027_asignaciones asi
    JOIN public.portal2027_salones sa ON sa.id = asi.salon_id
    JOIN public.portal2027_matriculas m ON m.salon_id = sa.id AND m.anio_id = sa.anio_id
    LEFT JOIN public.portal2027_sesiones_asistencia s ON s.asignacion_id = asi.id AND s.trimestre_id = e.trimestre_id
      AND s.fecha BETWEEN e.semana_inicio AND e.semana_fin AND s.eliminada_en IS NULL
    LEFT JOIN public.portal2027_asistencia a ON a.sesion_id = s.id AND a.matricula_id = m.id
    LEFT JOIN public.portal2027_comportamiento co ON co.sesion_id = s.id AND co.matricula_id = m.id
    WHERE asi.id = e.asignacion_id GROUP BY m.id
  LOOP
    -- Sin marcas: celda vacía (nunca se inventa una nota).
    v_a := CASE WHEN st.marcas_asistencia = 0 THEN NULL
      ELSE round((5 * st.marcas_asistencia - 4 * st.ausencias - st.tardanzas)::numeric / st.marcas_asistencia, 2) END;
    v_c := CASE WHEN st.marcas_comportamiento = 0 THEN NULL
      ELSE round(least(5::numeric, c.base, greatest(c.minimo, c.base - st.malos * c.descuento_mal + st.buenos * c.bono_bien)), 2) END;
    r := public.portal2027_registro_auto_apreciacion(e.id, st.matricula_id, 'Asistencia', 'Asistencia de la semana', g_a, v_a);
    IF r = 1 THEN v_creados := v_creados + 1; ELSIF r = 2 THEN v_cambiados := v_cambiados + 1; ELSE v_iguales := v_iguales + 1; END IF;
    r := public.portal2027_registro_auto_apreciacion(e.id, st.matricula_id, 'Comportamiento', 'Comportamiento en clase', g_c, v_c);
    IF r = 1 THEN v_creados := v_creados + 1; ELSIF r = 2 THEN v_cambiados := v_cambiados + 1; ELSE v_iguales := v_iguales + 1; END IF;
    PERFORM public.portal2027_recalcular_semana(e.id, st.matricula_id);
  END LOOP;
  RETURN jsonb_build_object('creados', v_creados, 'actualizados', v_cambiados, 'sin_cambio', v_iguales);
END $$;
COMMIT;
