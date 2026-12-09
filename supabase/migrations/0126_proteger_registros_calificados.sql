BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_impedir_borrado_calificado()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE protegido boolean:=false;
BEGIN
 IF TG_TABLE_NAME='portal2027_registros_semana' OR TG_TABLE_NAME='portal2027_notas' THEN
  IF TG_OP='DELETE' THEN protegido:=OLD.valor IS NOT NULL;
  ELSE protegido:=OLD.valor IS NOT NULL AND NEW.valor IS NULL; END IF;
 ELSIF TG_TABLE_NAME='portal2027_entregas' THEN
  IF TG_OP='DELETE' THEN protegido:=OLD.nota_profesor IS NOT NULL;
  ELSE protegido:=OLD.nota_profesor IS NOT NULL AND NEW.nota_profesor IS NULL; END IF;
 ELSIF TG_TABLE_NAME='portal2027_evaluaciones' OR TG_TABLE_NAME='portal2027_plan_clases' THEN
  IF TG_OP='UPDATE' THEN IF NEW.eliminada_en IS NULL OR OLD.eliminada_en IS NOT NULL THEN RETURN NEW; END IF; END IF;
  IF TG_TABLE_NAME='portal2027_evaluaciones' THEN
   SELECT EXISTS(SELECT 1 FROM portal2027_notas WHERE evaluacion_id=OLD.id AND valor IS NOT NULL) OR EXISTS(SELECT 1 FROM portal2027_registros_semana WHERE evaluacion_id=OLD.id AND valor IS NOT NULL) OR EXISTS(SELECT 1 FROM portal2027_tareas_desglose d JOIN portal2027_entregas en ON en.tarea_id=d.tarea_id WHERE d.evaluacion_id=OLD.id AND en.nota_profesor IS NOT NULL) INTO protegido;
  ELSE
   SELECT EXISTS(SELECT 1 FROM portal2027_notas WHERE evaluacion_id=OLD.evaluacion_id AND valor IS NOT NULL) OR EXISTS(SELECT 1 FROM portal2027_registros_semana WHERE evaluacion_id=OLD.evaluacion_id AND valor IS NOT NULL) OR EXISTS(SELECT 1 FROM portal2027_tareas t WHERE t.clase_id=OLD.id AND portal2027_tarea_tiene_notas(t.id)) INTO protegido;
  END IF;
 END IF;
 IF protegido THEN RAISE EXCEPTION 'No se puede borrar: existen calificaciones registradas. Puede corregir la nota sin eliminarla.'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_impedir_borrado_calificado() FROM public,anon,authenticated;
DO $$ DECLARE t text; c text; BEGIN
 FOREACH t IN ARRAY ARRAY['portal2027_registros_semana','portal2027_notas','portal2027_entregas','portal2027_evaluaciones','portal2027_plan_clases'] LOOP
 c:=CASE WHEN t='portal2027_entregas' THEN 'nota_profesor' WHEN t IN ('portal2027_evaluaciones','portal2027_plan_clases') THEN 'eliminada_en' ELSE 'valor' END;
 EXECUTE format('DROP TRIGGER IF EXISTS aa_impedir_borrado_calificado ON public.%I',t);
 EXECUTE format('CREATE TRIGGER aa_impedir_borrado_calificado BEFORE DELETE OR UPDATE OF %I ON public.%I FOR EACH ROW EXECUTE FUNCTION public.portal2027_impedir_borrado_calificado()',c,t);
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
