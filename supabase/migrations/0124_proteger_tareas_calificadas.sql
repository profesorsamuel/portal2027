BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_tarea_tiene_notas(p_tarea uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE t record;
BEGIN
 SELECT * INTO t FROM portal2027_tareas WHERE id=p_tarea;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tarea inexistente'; END IF;
 IF auth.uid() IS NOT NULL AND NOT portal2027_puede_editar_asignacion(t.asignacion_id) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 RETURN EXISTS(SELECT 1 FROM portal2027_tareas x WHERE (x.id=t.id OR (t.tarea_compartida IS NOT NULL AND x.tarea_compartida=t.tarea_compartida)) AND (
 EXISTS(SELECT 1 FROM portal2027_entregas en WHERE en.tarea_id=x.id AND en.nota_profesor IS NOT NULL)
 OR EXISTS(SELECT 1 FROM portal2027_tareas_desglose d JOIN portal2027_registros_semana r ON r.evaluacion_id=d.evaluacion_id AND r.grupo=d.grupo WHERE d.tarea_id=x.id AND r.valor IS NOT NULL)
 OR EXISTS(SELECT 1 FROM portal2027_notas n WHERE n.evaluacion_id=x.evaluacion_id AND n.valor IS NOT NULL)));
END $$;
REVOKE ALL ON FUNCTION public.portal2027_tarea_tiene_notas(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_tarea_tiene_notas(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.portal2027_proteger_tarea_calificada()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF portal2027_tarea_tiene_notas(OLD.id) THEN RAISE EXCEPTION 'No se puede eliminar: la tarea ya tiene calificaciones en este u otro salón.'; END IF;
  RETURN OLD;
 END IF;
 IF OLD.eliminada_en IS NULL AND NEW.eliminada_en IS NOT NULL AND portal2027_tarea_tiene_notas(OLD.id) THEN
  RAISE EXCEPTION 'No se puede eliminar: la tarea ya tiene calificaciones en este u otro salón.';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS aa_portal2027_proteger_tarea ON public.portal2027_tareas;
CREATE TRIGGER aa_portal2027_proteger_tarea BEFORE UPDATE OF eliminada_en OR DELETE ON public.portal2027_tareas FOR EACH ROW EXECUTE FUNCTION public.portal2027_proteger_tarea_calificada();
REVOKE ALL ON FUNCTION public.portal2027_proteger_tarea_calificada() FROM PUBLIC,anon,authenticated;
-- Reparar únicamente tareas normales con clase vigente y trimestre abierto.
DO $$ DECLARE t record; r record; BEGIN
 FOR t IN SELECT x.id FROM portal2027_tareas x JOIN portal2027_plan_clases c ON c.id=x.clase_id JOIN portal2027_evaluaciones e ON e.id=c.evaluacion_id AND e.asignacion_id=x.asignacion_id AND e.trimestre_id=x.trimestre_id
 WHERE x.eliminada_en IS NULL AND x.evaluacion_id IS NULL AND c.eliminada_en IS NULL AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT portal2027_trimestre_cerrado(x.asignacion_id,x.trimestre_id) AND coalesce(x.instrucciones,'') NOT LIKE 'DUELO2027:%' AND coalesce(x.instrucciones,'') NOT LIKE 'PRACTICA:%' AND NOT EXISTS(SELECT 1 FROM portal2027_tareas_desglose d WHERE d.tarea_id=x.id)
 LOOP UPDATE portal2027_tareas SET clase_id=clase_id WHERE id=t.id; END LOOP;
 INSERT INTO portal2027_registros_semana(evaluacion_id,matricula_id,tipo,descripcion,grupo)
 SELECT d.evaluacion_id,m.id,CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END,left(t.titulo,120),d.grupo
 FROM portal2027_tareas_desglose d JOIN portal2027_tareas t ON t.id=d.tarea_id JOIN portal2027_plan_clases c ON c.id=t.clase_id AND c.evaluacion_id=d.evaluacion_id JOIN portal2027_evaluaciones e ON e.id=d.evaluacion_id JOIN portal2027_asignaciones a ON a.id=t.asignacion_id JOIN portal2027_salones s ON s.id=a.salon_id JOIN portal2027_matriculas m ON m.salon_id=s.id AND m.anio_id=s.anio_id
 WHERE t.eliminada_en IS NULL AND c.eliminada_en IS NULL AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) AND coalesce(t.instrucciones,'') NOT LIKE 'DUELO2027:%' AND coalesce(t.instrucciones,'') NOT LIKE 'PRACTICA:%'
 ON CONFLICT(evaluacion_id,grupo,matricula_id) DO NOTHING;
 FOR r IN UPDATE portal2027_registros_semana rs SET valor=en.nota_profesor,version=rs.version+1,actualizado_en=now()
 FROM portal2027_entregas en JOIN portal2027_tareas t ON t.id=en.tarea_id JOIN portal2027_tareas_desglose d ON d.tarea_id=t.id JOIN portal2027_plan_clases c ON c.id=t.clase_id AND c.evaluacion_id=d.evaluacion_id JOIN portal2027_evaluaciones e ON e.id=d.evaluacion_id
 WHERE rs.evaluacion_id=d.evaluacion_id AND rs.grupo=d.grupo AND rs.matricula_id=en.matricula_id AND rs.valor IS NULL AND en.nota_profesor IS NOT NULL AND en.estado='revisada' AND t.eliminada_en IS NULL AND c.eliminada_en IS NULL AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id)
 RETURNING rs.evaluacion_id,rs.matricula_id LOOP PERFORM portal2027_recalcular_semana(r.evaluacion_id,r.matricula_id); END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
