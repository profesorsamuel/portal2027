BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_calificar_tarea_desglose(p_tarea uuid,p_matricula uuid,p_nota numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v record; r record;
BEGIN
 IF p_nota IS NULL OR p_nota<0 OR p_nota>5 THEN RAISE EXCEPTION 'Nota fuera de rango'; END IF;
 SELECT td.grupo,td.evaluacion_id,e.asignacion_id,e.trimestre_id,e.bloqueada
 INTO v FROM public.portal2027_tareas_desglose td
 JOIN public.portal2027_evaluaciones e ON e.id=td.evaluacion_id
 JOIN public.portal2027_tareas t ON t.id=td.tarea_id
 WHERE td.tarea_id=p_tarea AND t.eliminada_en IS NULL AND e.eliminada_en IS NULL
 AND t.asignacion_id=e.asignacion_id AND t.trimestre_id=e.trimestre_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tarea no vinculada al desglose'; END IF;
 IF NOT public.portal2027_puede_editar_asignacion(v.asignacion_id)
 OR public.portal2027_trimestre_cerrado(v.asignacion_id,v.trimestre_id) OR v.bloqueada
 THEN RAISE EXCEPTION 'Sin permiso o trimestre cerrado'; END IF;
 -- Validate membership before creating a missing cell (including late enrollments).
 IF NOT EXISTS (SELECT 1 FROM public.portal2027_asignaciones a JOIN public.portal2027_salones s ON s.id=a.salon_id JOIN public.portal2027_matriculas m ON m.salon_id=s.id AND m.anio_id=s.anio_id WHERE a.id=v.asignacion_id AND m.id=p_matricula) THEN RAISE EXCEPTION 'Estudiante no pertenece al salón'; END IF;
 INSERT INTO public.portal2027_registros_semana(evaluacion_id,matricula_id,tipo,descripcion,grupo)
 SELECT v.evaluacion_id,p_matricula,CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END,left(t.titulo,120),v.grupo FROM public.portal2027_tareas t WHERE t.id=p_tarea
 ON CONFLICT(evaluacion_id,grupo,matricula_id) DO NOTHING;
 SELECT * INTO r FROM public.portal2027_registros_semana
 WHERE evaluacion_id=v.evaluacion_id AND grupo=v.grupo AND matricula_id=p_matricula FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Estudiante sin columna de tarea'; END IF;
 UPDATE public.portal2027_registros_semana SET valor=p_nota,version=version+1,
 actualizado_en=now(),actualizado_por=auth.uid() WHERE id=r.id;
 INSERT INTO public.portal2027_historial_registros_semana(registro_id,evaluacion_id,matricula_id,accion,anterior,nuevo,version)
 VALUES(r.id,v.evaluacion_id,p_matricula,'editar',jsonb_build_object('valor',r.valor),jsonb_build_object('valor',p_nota),r.version+1);
 PERFORM public.portal2027_recalcular_semana(v.evaluacion_id,p_matricula);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_calificar_tarea_desglose(uuid,uuid,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_calificar_tarea_desglose(uuid,uuid,numeric) TO authenticated;


create or replace function public.portal2027_revisar_entrega(
  p_entrega uuid, p_version integer, p_comentario text,
  p_nota numeric default null, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  en record;
  t record;
  v_nv integer;
  v_res jsonb := null;
  v_desglose boolean := false;
  v_anterior numeric;
begin
  select * into en from public.portal2027_entregas where id = p_entrega for update;
  if not found then raise exception 'La entrega no existe'; end if;

  select * into t from public.portal2027_tareas where id = en.tarea_id;
  if not public.portal2027_puede_editar_asignacion(t.asignacion_id) then
    raise exception 'No tiene permiso para esta acción (row-level security)';
  end if;
  if en.version is distinct from p_version then
    raise exception 'CONFLICTO: el estudiante cambió su entrega. Recargue la página.';
  end if;

  select exists(select 1 from public.portal2027_tareas_desglose d where d.tarea_id=t.id) into v_desglose;
  select r.valor into v_anterior from public.portal2027_tareas_desglose d join public.portal2027_registros_semana r on r.evaluacion_id=d.evaluacion_id and r.grupo=d.grupo and r.matricula_id=en.matricula_id where d.tarea_id=t.id limit 1;
  if p_nota is not null then
    if p_nota < 0 or p_nota > 5 then raise exception 'La nota debe estar entre 0 y 5'; end if;
    if v_desglose then
      if v_anterior is not null and v_anterior is distinct from p_nota and nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Indique el motivo para cambiar la nota'; end if;
      v_res := public.portal2027_calificar_tarea(t.id,en.matricula_id,p_nota,p_motivo);
    elsif t.evaluacion_id is not null then
      select coalesce((select n.version from public.portal2027_notas n
        where n.evaluacion_id = t.evaluacion_id and n.matricula_id = en.matricula_id), 0)
        into v_nv;
      v_res := public.portal2027_guardar_nota(t.evaluacion_id, en.matricula_id, p_nota, v_nv, p_motivo);
    else
      if en.nota_profesor is not null and en.nota_profesor is distinct from p_nota
         and nullif(trim(coalesce(p_motivo, '')), '') is null then
        raise exception 'Indique el motivo para cambiar una nota ya guardada';
      end if;
    end if;
  end if;

  update public.portal2027_entregas
    set estado = 'revisada',
        comentario_profesor = left(trim(coalesce(p_comentario, '')), 2000),
        nota_profesor = case when p_nota is not null then p_nota else nota_profesor end,
        revisada_en = now(),
        revisada_por = auth.uid(),
        version = version + 1
    where id = p_entrega;

  return jsonb_build_object('version', en.version + 1, 'nota', v_res,
    'nota_tarea', coalesce(p_nota,en.nota_profesor));
end $$;


-- Repair only missing links; preserve all existing groups and grades.
INSERT INTO public.portal2027_tareas_desglose(tarea_id,evaluacion_id)
SELECT DISTINCT ON (t.id) t.id,e.id
FROM public.portal2027_tareas t
JOIN public.portal2027_plan_clases c ON c.id=t.clase_id AND c.asignacion_id=t.asignacion_id AND c.trimestre_id=t.trimestre_id
JOIN public.portal2027_evaluaciones e ON e.id=c.evaluacion_id AND e.asignacion_id=t.asignacion_id AND e.trimestre_id=t.trimestre_id
WHERE t.eliminada_en IS NULL AND t.evaluacion_id IS NULL AND c.eliminada_en IS NULL AND e.eliminada_en IS NULL AND e.categoria='apreciacion' AND NOT e.bloqueada AND NOT public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) AND coalesce(t.instrucciones,'') NOT LIKE 'DUELO2027:%' AND coalesce(t.instrucciones,'') NOT LIKE 'PRACTICA:%'
AND NOT EXISTS (SELECT 1 FROM public.portal2027_tareas_desglose d WHERE d.tarea_id=t.id)
ORDER BY t.id,e.id
ON CONFLICT DO NOTHING;
INSERT INTO public.portal2027_registros_semana(evaluacion_id,matricula_id,tipo,descripcion,grupo)
SELECT d.evaluacion_id,m.id,CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END,left(t.titulo,120),d.grupo FROM public.portal2027_tareas_desglose d JOIN public.portal2027_tareas t ON t.id=d.tarea_id JOIN public.portal2027_evaluaciones e ON e.id=d.evaluacion_id AND e.asignacion_id=t.asignacion_id AND e.trimestre_id=t.trimestre_id JOIN public.portal2027_asignaciones a ON a.id=t.asignacion_id JOIN public.portal2027_salones s ON s.id=a.salon_id JOIN public.portal2027_matriculas m ON m.salon_id=s.id AND m.anio_id=s.anio_id WHERE t.eliminada_en IS NULL AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) ON CONFLICT(evaluacion_id,grupo,matricula_id) DO NOTHING;


CREATE OR REPLACE FUNCTION public.portal2027_mis_notas_completas(p_trimestre uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE resultado jsonb; materias jsonb; materia jsonb; evaluaciones jsonb; faltantes jsonb; v_mat uuid; v_salon uuid;
BEGIN
 resultado:=public.portal2027_mis_notas(p_trimestre);
 SELECT m.id,m.salon_id INTO v_mat,v_salon FROM public.portal2027_matriculas m JOIN public.portal2027_estudiantes s ON s.id=m.estudiante_id JOIN public.portal2027_trimestres tr ON tr.anio_id=m.anio_id WHERE s.usuario_id=auth.uid() AND tr.id=p_trimestre;
 IF v_mat IS NULL THEN RETURN resultado; END IF;
 materias:='[]'::jsonb;
 FOR materia IN SELECT value FROM jsonb_array_elements(coalesce(resultado->'materias','[]'::jsonb)) LOOP
  evaluaciones:=coalesce(materia->'evaluaciones','[]'::jsonb);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'categoria',e.categoria,'tema',e.tema,'tipo',e.tipo,'semana',e.semana,'valor',n.valor,'manual',coalesce(n.nota_manual,false),'desglose','[]'::jsonb) ORDER BY e.orden,e.id),'[]'::jsonb) INTO faltantes
  FROM public.portal2027_evaluaciones e LEFT JOIN public.portal2027_notas n ON n.evaluacion_id=e.id AND n.matricula_id=v_mat
  WHERE e.asignacion_id=(materia->>'asignacion_id')::uuid AND e.trimestre_id=p_trimestre AND e.categoria='apreciacion' AND e.eliminada_en IS NULL AND NOT e.oculta
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(evaluaciones) x WHERE x->>'id'=e.id::text)
   AND EXISTS(SELECT 1 FROM public.portal2027_tareas_desglose d JOIN public.portal2027_tareas t ON t.id=d.tarea_id WHERE d.evaluacion_id=e.id AND t.publicada AND t.eliminada_en IS NULL);
  evaluaciones:=evaluaciones||faltantes;
  -- Add missing published task rows without altering existing scores or circuit details.
  SELECT coalesce(jsonb_agg(CASE WHEN x->>'categoria'='apreciacion' THEN jsonb_set(x,'{desglose}',coalesce(x->'desglose','[]'::jsonb)||coalesce((SELECT jsonb_agg(jsonb_build_object('tipo',CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END,'descripcion',t.titulo,'valor',r.valor,'semana',(SELECT c.numero FROM public.portal2027_plan_clases c WHERE c.id=t.clase_id))) FROM public.portal2027_tareas_desglose d JOIN public.portal2027_tareas t ON t.id=d.tarea_id LEFT JOIN public.portal2027_registros_semana r ON r.evaluacion_id=d.evaluacion_id AND r.grupo=d.grupo AND r.matricula_id=v_mat WHERE d.evaluacion_id=(x->>'id')::uuid AND t.publicada AND t.eliminada_en IS NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(x->'desglose','[]'::jsonb)) y WHERE y->>'descripcion'=t.titulo)), '[]'::jsonb)) ELSE x END ORDER BY ord),'[]'::jsonb) INTO evaluaciones FROM jsonb_array_elements(evaluaciones) WITH ORDINALITY AS a(x,ord);
  materias:=materias||jsonb_build_array(jsonb_set(materia,'{evaluaciones}',evaluaciones));
 END LOOP;
 RETURN jsonb_set(resultado,'{materias}',materias);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_mis_notas_completas(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_notas_completas(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_proteger_materia_con_notas()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.portal2027_asignaciones a JOIN public.portal2027_evaluaciones e ON e.asignacion_id=a.id WHERE ((TG_TABLE_NAME='portal2027_materias' AND a.materia_id=OLD.id) OR (TG_TABLE_NAME='portal2027_asignaciones' AND a.id=OLD.id)) AND (EXISTS(SELECT 1 FROM public.portal2027_notas n WHERE n.evaluacion_id=e.id AND n.valor IS NOT NULL) OR EXISTS(SELECT 1 FROM public.portal2027_registros_semana r WHERE r.evaluacion_id=e.id AND r.valor IS NOT NULL) OR EXISTS(SELECT 1 FROM public.portal2027_historial_notas h WHERE h.evaluacion_id=e.id AND (h.valor_anterior IS NOT NULL OR h.valor_nuevo IS NOT NULL)))) OR EXISTS(SELECT 1 FROM public.portal2027_asignaciones a JOIN public.portal2027_tareas t ON t.asignacion_id=a.id JOIN public.portal2027_entregas en ON en.tarea_id=t.id WHERE ((TG_TABLE_NAME='portal2027_materias' AND a.materia_id=OLD.id) OR (TG_TABLE_NAME='portal2027_asignaciones' AND a.id=OLD.id)) AND en.nota_profesor IS NOT NULL) THEN RAISE EXCEPTION 'No se puede eliminar: la materia o asignación tiene calificaciones registradas.'; END IF;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_proteger_materia_con_notas() FROM public,anon,authenticated;
DROP TRIGGER IF EXISTS aa_proteger_materia_con_notas ON public.portal2027_materias;
CREATE TRIGGER aa_proteger_materia_con_notas BEFORE DELETE ON public.portal2027_materias FOR EACH ROW EXECUTE FUNCTION public.portal2027_proteger_materia_con_notas();
DROP TRIGGER IF EXISTS aa_proteger_asignacion_con_notas ON public.portal2027_asignaciones;
CREATE TRIGGER aa_proteger_asignacion_con_notas BEFORE DELETE ON public.portal2027_asignaciones FOR EACH ROW EXECUTE FUNCTION public.portal2027_proteger_materia_con_notas();
NOTIFY pgrst,'reload schema';
COMMIT;
