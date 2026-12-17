-- Ejecutar en Supabase SQL Editor. Actualiza notas semanales y expone al alumno solo sus propios porcentajes.
BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_recalcular_semana(p_evaluacion uuid,p_matricula uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e record; n record; v_val numeric; v_result jsonb;
BEGIN
 SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id=p_evaluacion FOR UPDATE;
 IF NOT FOUND OR e.categoria<>'apreciacion' OR e.semana IS NULL THEN RAISE EXCEPTION 'No es una apreciación semanal'; END IF;
 IF NOT public.portal2027_puede_editar_asignacion(e.asignacion_id)
    OR public.portal2027_trimestre_cerrado(e.asignacion_id,e.trimestre_id) THEN RAISE EXCEPTION 'Sin permiso o trimestre cerrado'; END IF;
 IF e.bloqueada OR e.eliminada_en IS NOT NULL THEN RAISE EXCEPTION 'Columna bloqueada o eliminada'; END IF;
 SELECT * INTO n FROM public.portal2027_notas WHERE evaluacion_id=p_evaluacion AND matricula_id=p_matricula FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.portal2027_config_apreciacion WHERE asignacion_id=e.asignacion_id) THEN
   v_val := (public.portal2027_apreciacion_partes(p_evaluacion,p_matricula)->>'final')::numeric;
 ELSIF e.semana=1 THEN
   SELECT round(avg(valor),2) INTO v_val FROM public.portal2027_registros_semana
    WHERE evaluacion_id=p_evaluacion AND matricula_id=p_matricula AND valor IS NOT NULL;
 ELSE
   SELECT round(avg(nota),2) INTO v_val FROM (
     SELECT greatest(1,avg(valor)) nota FROM public.portal2027_registros_semana
     WHERE evaluacion_id=p_evaluacion AND matricula_id=p_matricula AND valor IS NOT NULL
     GROUP BY CASE WHEN tipo IN ('Tarea','Tarea en salón') THEN 'Tarea en salón' ELSE tipo END
   ) componentes;
 END IF;
 IF n.id IS NOT NULL AND n.valor IS NOT DISTINCT FROM v_val THEN
   IF n.nota_manual THEN UPDATE public.portal2027_notas SET nota_manual=false WHERE id=n.id; END IF;
   RETURN jsonb_build_object('valor',v_val,'version',n.version,'automatico',true);
 END IF;
 -- Si había una corrección manual, el cambio de una actividad vuelve a activar el cálculo automático.
 IF n.id IS NOT NULL AND n.nota_manual THEN
   UPDATE public.portal2027_notas SET nota_manual=false WHERE id=n.id;
 END IF;
 v_result:=public.portal2027_guardar_nota(p_evaluacion,p_matricula,v_val,
   CASE WHEN n.id IS NULL THEN 0 ELSE n.version END,
   CASE WHEN n.id IS NULL THEN NULL ELSE 'Recálculo automático de apreciación semanal' END);
 RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_recalcular_semana(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_recalcular_semana(uuid,uuid) TO authenticated;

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
-- Repara notas ya guardadas que no se actualizaron al editar actividades.
-- Conserva el historial y respeta correcciones manuales, cierres y columnas bloqueadas.
DO $$
DECLARE fila record; v_nuevo numeric;
BEGIN
 FOR fila IN SELECT n.id,n.evaluacion_id,n.matricula_id,n.valor,n.version
   FROM public.portal2027_notas n
   JOIN public.portal2027_evaluaciones ev ON ev.id=n.evaluacion_id
   JOIN public.portal2027_config_apreciacion cfg ON cfg.asignacion_id=ev.asignacion_id
   WHERE ev.categoria='apreciacion' AND ev.semana IS NOT NULL
     AND ev.eliminada_en IS NULL AND NOT ev.bloqueada AND NOT n.nota_manual
     AND NOT public.portal2027_trimestre_cerrado(ev.asignacion_id,ev.trimestre_id)
 LOOP
   v_nuevo:=(public.portal2027_apreciacion_partes(fila.evaluacion_id,fila.matricula_id)->>'final')::numeric;
   IF fila.valor IS DISTINCT FROM v_nuevo THEN
     UPDATE public.portal2027_notas SET valor=v_nuevo,version=fila.version+1,
       actualizado_en=now() WHERE id=fila.id AND version=fila.version;
     IF FOUND THEN
       INSERT INTO public.portal2027_historial_notas
         (nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo)
       VALUES(fila.id,fila.evaluacion_id,fila.matricula_id,fila.valor,v_nuevo,fila.version+1,
         'Sincronización de apreciación ponderada con actividades');
     END IF;
   END IF;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
