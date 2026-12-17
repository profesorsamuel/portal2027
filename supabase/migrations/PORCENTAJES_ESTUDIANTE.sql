-- Ejecutar en Supabase SQL Editor para que cada estudiante vea el peso y aporte de sus propias notas.
CREATE OR REPLACE FUNCTION public.portal2027_mis_partes_apreciacion(p_trimestre uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_mat uuid; v_salon uuid; v_result jsonb;
BEGIN
 IF NOT public.portal2027_tiene_rol('estudiante') THEN RAISE EXCEPTION 'Acceso reservado al estudiante'; END IF;
 SELECT m.id,m.salon_id INTO v_mat,v_salon FROM public.portal2027_matriculas m
  JOIN public.portal2027_estudiantes est ON est.id=m.estudiante_id
  JOIN public.portal2027_trimestres tr ON tr.anio_id=m.anio_id
  WHERE est.usuario_id=auth.uid() AND tr.id=p_trimestre LIMIT 1;
 IF v_mat IS NULL THEN RETURN '{}'::jsonb; END IF;
 SELECT coalesce(jsonb_object_agg(ev.id::text,
   jsonb_build_object('partes',partes.p,
     'porcentajes',CASE WHEN cfg.asignacion_id IS NULL THEN NULL ELSE
       jsonb_build_object('diarias',cfg.pct_diarias,'comportamiento',cfg.pct_comportamiento,
         'asistencia',cfg.pct_asistencia,'extra',cfg.pct_extra) END,
     'aportes', CASE WHEN cfg.asignacion_id IS NULL OR peso.total=0 THEN NULL ELSE
       jsonb_build_object(
         'diarias', CASE WHEN partes.p->>'diarias' IS NULL THEN NULL ELSE round((partes.p->>'diarias')::numeric*cfg.pct_diarias/peso.total,2) END,
         'comportamiento', CASE WHEN partes.p->>'comportamiento' IS NULL THEN NULL ELSE round((partes.p->>'comportamiento')::numeric*cfg.pct_comportamiento/peso.total,2) END,
         'asistencia', CASE WHEN partes.p->>'asistencia' IS NULL THEN NULL ELSE round((partes.p->>'asistencia')::numeric*cfg.pct_asistencia/peso.total,2) END,
         'extra', CASE WHEN partes.p->>'extra' IS NULL THEN NULL ELSE round((partes.p->>'extra')::numeric*cfg.pct_extra/peso.total,2) END) END)), '{}'::jsonb) INTO v_result
 FROM public.portal2027_evaluaciones ev
 JOIN public.portal2027_asignaciones asi ON asi.id=ev.asignacion_id AND asi.salon_id=v_salon
 LEFT JOIN public.portal2027_config_apreciacion cfg ON cfg.asignacion_id=asi.id
 CROSS JOIN LATERAL (SELECT public.portal2027_apreciacion_partes(ev.id,v_mat) p) partes
 CROSS JOIN LATERAL (SELECT
   (CASE WHEN partes.p->>'diarias' IS NOT NULL THEN coalesce(cfg.pct_diarias,0) ELSE 0 END)+
   (CASE WHEN partes.p->>'comportamiento' IS NOT NULL THEN coalesce(cfg.pct_comportamiento,0) ELSE 0 END)+
   (CASE WHEN partes.p->>'asistencia' IS NOT NULL THEN coalesce(cfg.pct_asistencia,0) ELSE 0 END)+
   (CASE WHEN partes.p->>'extra' IS NOT NULL THEN coalesce(cfg.pct_extra,0) ELSE 0 END) total) peso
 WHERE ev.trimestre_id=p_trimestre AND ev.categoria='apreciacion' AND ev.eliminada_en IS NULL;
 RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_mis_partes_apreciacion(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_partes_apreciacion(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
