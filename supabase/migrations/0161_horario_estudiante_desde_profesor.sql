BEGIN;
-- Cada estudiante solo puede consultar las franjas de sus asignaciones activas de 2027.
-- Se incluyen los recreos del profesor que imparte una asignatura en su grupo.
CREATE OR REPLACE FUNCTION public.portal2027_mi_horario_semanal()
RETURNS TABLE(dia smallint,hora_inicio time,hora_fin time,tipo text,materia text,salon text,etiqueta text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH propias AS (
   SELECT a.id,a.profesor_id,a.salon_id,ma.nombre AS materia,s.nombre AS salon
   FROM public.portal2027_asignaciones a
   JOIN public.portal2027_salones s ON s.id=a.salon_id
   JOIN public.portal2027_materias ma ON ma.id=a.materia_id
   JOIN public.portal2027_anios an ON an.id=s.anio_id AND an.anio=2027
   JOIN public.portal2027_matriculas m ON m.salon_id=s.id AND m.anio_id=an.id AND m.estado='activo'
   JOIN public.portal2027_estudiantes e ON e.id=m.estudiante_id AND e.usuario_id=auth.uid()
 ), franjas AS (
   SELECT h.dia,h.hora_inicio,h.hora_fin,h.tipo,p.materia,p.salon,h.etiqueta
   FROM public.portal2027_horario h JOIN propias p ON p.id=h.asignacion_id AND p.profesor_id=h.profesor_id
   WHERE h.tipo='clase'
   UNION
   SELECT h.dia,h.hora_inicio,h.hora_fin,h.tipo,''::text,''::text,h.etiqueta
   FROM public.portal2027_horario h
   WHERE h.tipo='recreo' AND EXISTS(SELECT 1 FROM propias p WHERE p.profesor_id=h.profesor_id)
     AND EXISTS(SELECT 1 FROM public.portal2027_anios an WHERE an.id=h.anio_id AND an.anio=2027)
 ) SELECT f.dia,f.hora_inicio,f.hora_fin,f.tipo,f.materia,f.salon,f.etiqueta
 FROM franjas f ORDER BY f.hora_inicio,f.hora_fin,f.dia,f.materia $$;
REVOKE ALL ON FUNCTION public.portal2027_mi_horario_semanal() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mi_horario_semanal() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
