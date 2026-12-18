BEGIN;
CREATE TABLE IF NOT EXISTS public.portal2027_actividades_estudiante_estado (
 actividad_id uuid NOT NULL REFERENCES public.portal2027_actividades_generales(id) ON DELETE CASCADE,
 estudiante_id uuid NOT NULL REFERENCES public.portal2027_estudiantes(id) ON DELETE CASCADE,
 realizado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (actividad_id, estudiante_id)
);
ALTER TABLE public.portal2027_actividades_estudiante_estado ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.portal2027_actividades_estudiante_estado TO authenticated;
CREATE POLICY actividades_estado_select ON public.portal2027_actividades_estudiante_estado FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.portal2027_estudiantes e WHERE e.id=estudiante_id AND e.usuario_id=auth.uid()));
CREATE POLICY actividades_estado_insert ON public.portal2027_actividades_estudiante_estado FOR INSERT TO authenticated
 WITH CHECK (EXISTS (SELECT 1 FROM public.portal2027_estudiantes e JOIN public.portal2027_matriculas m ON m.estudiante_id=e.id JOIN public.portal2027_actividades_generales a ON a.salon_id=m.salon_id WHERE e.id=estudiante_id AND e.usuario_id=auth.uid() AND a.id=actividad_id AND a.visible));
CREATE POLICY actividades_estado_delete ON public.portal2027_actividades_estudiante_estado FOR DELETE TO authenticated
 USING (EXISTS (SELECT 1 FROM public.portal2027_estudiantes e WHERE e.id=estudiante_id AND e.usuario_id=auth.uid()));
NOTIFY pgrst,'reload schema';
COMMIT;
