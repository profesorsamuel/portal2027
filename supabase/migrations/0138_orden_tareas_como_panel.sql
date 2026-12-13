-- La libreta usa exactamente la prioridad del panel del profesor:
-- lectura primero, orden arrastrado y, en ausencia de orden, creación.
BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_tareas_de_semana(p_evaluacion uuid)
RETURNS table(grupo uuid, numero bigint, titulo text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT td.grupo,
        row_number() OVER (
          ORDER BY (t.instrucciones ~ '^LECTURA:[0-9]+\n') DESC,
                   t.orden_presentacion ASC NULLS LAST,
                   t.creado_en ASC, t.titulo ASC, t.id ASC
        ) AS numero,
        t.titulo
 FROM public.portal2027_tareas_desglose td
 JOIN public.portal2027_tareas t ON t.id=td.tarea_id
 JOIN public.portal2027_evaluaciones e ON e.id=td.evaluacion_id
 WHERE td.evaluacion_id=p_evaluacion
   AND t.eliminada_en IS NULL AND e.eliminada_en IS NULL
   AND t.asignacion_id=e.asignacion_id AND t.trimestre_id=e.trimestre_id
   AND public.portal2027_puede_editar_asignacion(e.asignacion_id)
$$;
REVOKE ALL ON FUNCTION public.portal2027_tareas_de_semana(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_tareas_de_semana(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
