-- Revisión de solo lectura, disponible para cada salón y trimestre del profesor.
CREATE OR REPLACE FUNCTION public.portal2027_auditar_salon(p_asignacion uuid,p_trimestre uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_avisos jsonb := '[]'::jsonb; x record; v_esperado numeric;
BEGIN
 IF NOT public.portal2027_puede_editar_asignacion(p_asignacion) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 FOR x IN
  SELECT e.id,e.tema,e.semana,e.semana_inicio,e.semana_fin,e.asignacion_id,
    m.id matricula,concat_ws(' ',es.nombres,es.apellidos) estudiante,n.valor,n.nota_manual,
    (SELECT r.valor FROM public.portal2027_registros_semana r WHERE r.evaluacion_id=e.id AND r.matricula_id=m.id AND r.tipo='Asistencia' LIMIT 1) asistencia_guardada,
    (SELECT round(avg(CASE WHEN aa.estado IN ('A','ausente') THEN 1 WHEN aa.estado IN ('T','tardanza') THEN 4 ELSE 5 END),2)
     FROM public.portal2027_sesiones_asistencia ss JOIN public.portal2027_asistencia aa ON aa.sesion_id=ss.id AND aa.matricula_id=m.id
     WHERE ss.asignacion_id=p_asignacion AND ss.trimestre_id=p_trimestre AND ss.eliminada_en IS NULL
       AND ss.fecha BETWEEN e.semana_inicio AND e.semana_fin AND aa.estado IS NOT NULL) asistencia_calculada
  FROM public.portal2027_evaluaciones e
  JOIN public.portal2027_asignaciones a ON a.id=e.asignacion_id
  JOIN public.portal2027_salones s ON s.id=a.salon_id
  JOIN public.portal2027_matriculas m ON m.salon_id=s.id AND m.anio_id=s.anio_id
  JOIN public.portal2027_estudiantes es ON es.id=m.estudiante_id
  LEFT JOIN public.portal2027_notas n ON n.evaluacion_id=e.id AND n.matricula_id=m.id
  WHERE e.asignacion_id=p_asignacion AND e.trimestre_id=p_trimestre AND e.categoria='apreciacion'
    AND e.eliminada_en IS NULL AND e.semana IS NOT NULL
 LOOP
  IF x.asistencia_guardada IS DISTINCT FROM x.asistencia_calculada THEN
   v_avisos:=v_avisos || jsonb_build_array(jsonb_build_object('estudiante',x.estudiante,'semana',x.semana,'tipo','Asistencia','detalle',
    'Registro: '||coalesce(x.asistencia_guardada::text,'pendiente')||' · promedio de marcas: '||coalesce(x.asistencia_calculada::text,'pendiente')));
  END IF;
  IF NOT coalesce(x.nota_manual,false) THEN
   v_esperado:=(public.portal2027_apreciacion_partes(x.id,x.matricula)->>'final')::numeric;
   IF v_esperado IS NOT NULL AND x.valor IS DISTINCT FROM v_esperado THEN
    v_avisos:=v_avisos || jsonb_build_array(jsonb_build_object('estudiante',x.estudiante,'semana',x.semana,'tipo','Nota semanal','detalle',
      'Libreta: '||coalesce(x.valor::text,'pendiente')||' · cálculo ponderado: '||v_esperado::text));
   END IF;
  END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM public.portal2027_config_apreciacion WHERE asignacion_id=p_asignacion) THEN
  v_avisos:=v_avisos || jsonb_build_array(jsonb_build_object('tipo','Ponderación','detalle','Configure 65 % notas diarias, 25 % preguntas y notas agregadas, 5 % comportamiento y 5 % asistencia.'));
 ELSE
  SELECT * INTO x FROM public.portal2027_config_apreciacion WHERE asignacion_id=p_asignacion;
  IF (x.pct_diarias,x.pct_extra,x.pct_comportamiento,x.pct_asistencia) IS DISTINCT FROM (65::numeric,25::numeric,5::numeric,5::numeric) THEN
   v_avisos:=v_avisos || jsonb_build_array(jsonb_build_object('tipo','Ponderación','detalle',format('Configuración: diarias %s %%, preguntas %s %%, comportamiento %s %%, asistencia %s %%. Regla: 65/25/5/5.',x.pct_diarias,x.pct_extra,x.pct_comportamiento,x.pct_asistencia)));
  END IF;
 END IF;
 RETURN jsonb_build_object('avisos',v_avisos);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_auditar_salon(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_auditar_salon(uuid,uuid) TO authenticated;
