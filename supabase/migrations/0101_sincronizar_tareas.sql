BEGIN;
create or replace function public.portal2027_mis_clases(p_trimestre uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_mat uuid; v_salon uuid; v_res jsonb;
begin
  if not public.portal2027_tiene_rol('estudiante') then
    raise exception 'No tiene permiso para esta acción (row-level security)';
  end if;
  select m.id, m.salon_id into v_mat, v_salon
    from public.portal2027_matriculas m
    join public.portal2027_estudiantes e on e.id = m.estudiante_id
    join public.portal2027_trimestres t on t.anio_id = m.anio_id
    where e.usuario_id = auth.uid() and t.id = p_trimestre;
  if v_mat is null then return jsonb_build_object('materias', '[]'::jsonb); end if;

  select coalesce(jsonb_agg(s.x order by s.x ->> 'materia'), '[]'::jsonb) into v_res from (
    select jsonb_build_object(
      'asignacion_id', a.id,
      'materia', mt.nombre,
      'materiales', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'titulo', m.titulo, 'descripcion', m.descripcion,
                 'clase_id', m.clase_id, 'enlace', m.enlace, 'clase_numero', (select c.numero from public.portal2027_plan_clases c where c.id=m.clase_id), 'clase_tema', (select c.tema from public.portal2027_plan_clases c where c.id=m.clase_id), 'archivo_ruta', m.archivo_ruta, 'archivo_nombre', m.archivo_nombre, 'creado_en', m.creado_en)
               order by m.creado_en desc)
        from public.portal2027_materiales m
        where m.asignacion_id = a.id and m.trimestre_id = p_trimestre and m.publicado and m.eliminado_en is null and (exists (select 1 from public.portal2027_plan_clases pc where pc.id=m.clase_id and pc.asignacion_id=m.asignacion_id and pc.trimestre_id=m.trimestre_id and pc.visible_estudiantes and pc.eliminada_en is null))), '[]'::jsonb),
      'tareas', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'titulo', t.titulo, 'instrucciones', t.instrucciones,
                 'clase_id', t.clase_id, 'clase_numero', (select c.numero from public.portal2027_plan_clases c where c.id=t.clase_id), 'clase_tema', (select c.tema from public.portal2027_plan_clases c where c.id=t.clase_id), 'ambito', t.ambito, 'fecha_limite', t.fecha_limite, 'creado_en', t.creado_en, 'vale_nota', (t.evaluacion_id is not null or exists(select 1 from public.portal2027_tareas_desglose d join public.portal2027_evaluaciones ev on ev.id=d.evaluacion_id where d.tarea_id=t.id and ev.eliminada_en is null)),
                 'adjuntos', coalesce((
                   select jsonb_agg(jsonb_build_object('id', ad.id, 'tipo', ad.tipo, 'titulo', ad.titulo,
                            'archivo_ruta', ad.archivo_ruta, 'archivo_nombre', ad.archivo_nombre, 'enlace', ad.enlace)
                          order by ad.orden, ad.creado_en)
                   from public.portal2027_tareas_adjuntos ad where ad.tarea_id = t.id), '[]'::jsonb),
                 'entrega', (select jsonb_build_object('id', en.id, 'archivos', en.archivos, 'version', en.version, 'archivo_nombre', en.archivo_nombre, 'archivo_ruta', en.archivo_ruta,
                                'comentario', en.comentario, 'entregada_en', en.entregada_en, 'tardia', en.tardia,
                                'estado', en.estado, 'comentario_profesor', en.comentario_profesor)
                             from public.portal2027_entregas en where en.tarea_id = t.id and en.matricula_id = v_mat))
               order by t.creado_en, t.id)
        from public.portal2027_tareas t
        where t.asignacion_id = a.id and t.trimestre_id = p_trimestre and t.publicada and t.eliminada_en is null and (exists (select 1 from public.portal2027_plan_clases pc where pc.id=t.clase_id and pc.asignacion_id=t.asignacion_id and pc.trimestre_id=t.trimestre_id and pc.visible_estudiantes and pc.eliminada_en is null))), '[]'::jsonb)
    ) as x
    from public.portal2027_asignaciones a
    join public.portal2027_materias mt on mt.id = a.materia_id
    where a.salon_id = v_salon
  ) s;
  return jsonb_build_object('matricula_id', v_mat, 'materias', v_res);
end $$;


revoke all on function public.portal2027_mis_clases(uuid) from public,anon;
grant execute on function public.portal2027_mis_clases(uuid) to authenticated;

-- Clasificar todas las tareas por su ámbito, no solamente las lecturas.
CREATE OR REPLACE FUNCTION public.portal2027_lectura_tipo_registro() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v text;
BEGIN
 SELECT CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END INTO v
 FROM portal2027_tareas_desglose d JOIN portal2027_tareas t ON t.id=d.tarea_id
 WHERE d.evaluacion_id=NEW.evaluacion_id AND d.grupo=NEW.grupo;
 IF FOUND THEN NEW.tipo:=v; END IF;
 RETURN NEW;
END $$;
-- Recuperar vínculos faltantes de clases vigentes, sin mover notas existentes a ciegas.
DO $$ DECLARE x record; BEGIN
 FOR x IN SELECT t.id FROM public.portal2027_tareas t JOIN public.portal2027_plan_clases c ON c.id=t.clase_id
 WHERE t.eliminada_en IS NULL AND c.eliminada_en IS NULL AND c.asignacion_id=t.asignacion_id AND c.trimestre_id=t.trimestre_id
 AND NOT public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id)
 AND NOT EXISTS(SELECT 1 FROM public.portal2027_tareas_desglose d WHERE d.tarea_id=t.id)
 LOOP UPDATE public.portal2027_tareas SET clase_id=clase_id WHERE id=x.id; END LOOP;
END $$;
INSERT INTO public.portal2027_registros_semana(evaluacion_id,matricula_id,tipo,descripcion,grupo)
SELECT d.evaluacion_id,m.id,CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END,left(t.titulo,120),d.grupo
FROM public.portal2027_tareas_desglose d JOIN public.portal2027_tareas t ON t.id=d.tarea_id
JOIN public.portal2027_plan_clases c ON c.id=t.clase_id AND c.asignacion_id=t.asignacion_id AND c.trimestre_id=t.trimestre_id
JOIN public.portal2027_evaluaciones e ON e.id=d.evaluacion_id AND e.semana=c.numero AND e.asignacion_id=t.asignacion_id AND e.trimestre_id=t.trimestre_id
JOIN public.portal2027_asignaciones a ON a.id=t.asignacion_id JOIN public.portal2027_salones s ON s.id=a.salon_id
JOIN public.portal2027_matriculas m ON m.salon_id=a.salon_id AND m.anio_id=s.anio_id
WHERE t.eliminada_en IS NULL AND c.eliminada_en IS NULL AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id)
ON CONFLICT(evaluacion_id,grupo,matricula_id) DO NOTHING;
UPDATE public.portal2027_registros_semana r SET tipo=CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END,version=r.version+1,actualizado_en=now()
FROM public.portal2027_tareas_desglose d JOIN public.portal2027_tareas t ON t.id=d.tarea_id JOIN public.portal2027_evaluaciones e ON e.id=d.evaluacion_id
WHERE r.evaluacion_id=d.evaluacion_id AND r.grupo=d.grupo AND t.eliminada_en IS NULL AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT public.portal2027_trimestre_cerrado(e.asignacion_id,e.trimestre_id)
AND r.tipo IS DISTINCT FROM CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END;
NOTIFY pgrst,'reload schema';
COMMIT;
-- Auditoría: no modifica datos. Revisar cualquier fila devuelta.
SELECT t.id,t.titulo,t.ambito,c.numero AS semana_clase,e.semana AS semana_libreta,
CASE WHEN t.clase_id IS NULL THEN 'Sin clase: ocultada al estudiante' WHEN c.eliminada_en IS NOT NULL THEN 'Clase eliminada' WHEN d.tarea_id IS NULL THEN 'Sin vínculo' ELSE 'Vínculo incorrecto o evaluación eliminada' END AS incidencia
FROM public.portal2027_tareas t LEFT JOIN public.portal2027_plan_clases c ON c.id=t.clase_id
LEFT JOIN public.portal2027_tareas_desglose d ON d.tarea_id=t.id LEFT JOIN public.portal2027_evaluaciones e ON e.id=d.evaluacion_id
WHERE t.eliminada_en IS NULL AND (t.clase_id IS NULL OR c.eliminada_en IS NOT NULL OR d.tarea_id IS NULL OR e.semana IS DISTINCT FROM c.numero OR e.eliminada_en IS NOT NULL OR e.asignacion_id IS DISTINCT FROM t.asignacion_id OR e.trimestre_id IS DISTINCT FROM t.trimestre_id);
