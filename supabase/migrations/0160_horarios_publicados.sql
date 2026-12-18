BEGIN;
CREATE TABLE IF NOT EXISTS public.portal2027_horarios_publicados (
 asignacion_id uuid PRIMARY KEY REFERENCES public.portal2027_asignaciones(id) ON DELETE CASCADE,
 archivo_ruta text NOT NULL, archivo_nombre text NOT NULL CHECK(length(archivo_nombre) BETWEEN 1 AND 150),
 actualizado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.portal2027_horarios_publicados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal2027_horarios_publicados FROM public, anon, authenticated;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('portal2027-horarios','portal2027-horarios',false,10485760,ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=10485760,allowed_mime_types=EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.portal2027_puede_ver_horario(p_asignacion uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.portal2027_puede_editar_asignacion(p_asignacion) OR EXISTS (
  SELECT 1 FROM public.portal2027_asignaciones a
  JOIN public.portal2027_matriculas m ON m.salon_id=a.salon_id AND m.estado='activo'
  JOIN public.portal2027_estudiantes e ON e.id=m.estudiante_id
  WHERE a.id=p_asignacion AND e.usuario_id=auth.uid()
 ) $$;
REVOKE ALL ON FUNCTION public.portal2027_puede_ver_horario(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_puede_ver_horario(uuid) TO authenticated;
DROP POLICY IF EXISTS portal2027_horarios_obj_ver ON storage.objects;
CREATE POLICY portal2027_horarios_obj_ver ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id='portal2027-horarios' AND public.portal2027_puede_ver_horario(public.portal2027_uuid_o_nulo((storage.foldername(name))[1])));
DROP POLICY IF EXISTS portal2027_horarios_obj_subir ON storage.objects;
CREATE POLICY portal2027_horarios_obj_subir ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='portal2027-horarios' AND public.portal2027_puede_editar_asignacion(public.portal2027_uuid_o_nulo((storage.foldername(name))[1])));
DROP POLICY IF EXISTS portal2027_horarios_obj_borrar ON storage.objects;
CREATE POLICY portal2027_horarios_obj_borrar ON storage.objects FOR DELETE TO authenticated
 USING(bucket_id='portal2027-horarios' AND public.portal2027_puede_editar_asignacion(public.portal2027_uuid_o_nulo((storage.foldername(name))[1])));

CREATE OR REPLACE FUNCTION public.portal2027_horarios_listar()
RETURNS TABLE(asignacion_id uuid,salon text,materia text,archivo_ruta text,archivo_nombre text,actualizado_en timestamptz,puede_editar boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT a.id,s.nombre,mat.nombre,h.archivo_ruta,h.archivo_nombre,h.actualizado_en,
        public.portal2027_puede_editar_asignacion(a.id)
 FROM public.portal2027_asignaciones a
 JOIN public.portal2027_salones s ON s.id=a.salon_id
 JOIN public.portal2027_anios an ON an.id=s.anio_id AND an.anio=2027
 JOIN public.portal2027_materias mat ON mat.id=a.materia_id
 LEFT JOIN public.portal2027_horarios_publicados h ON h.asignacion_id=a.id
 WHERE public.portal2027_puede_ver_horario(a.id)
 ORDER BY s.grado,s.seccion,mat.nombre $$;
CREATE OR REPLACE FUNCTION public.portal2027_horario_publicar(p_asignacion uuid,p_ruta text,p_nombre text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.portal2027_puede_editar_asignacion(p_asignacion)
 OR NOT EXISTS(SELECT 1 FROM public.portal2027_asignaciones a JOIN public.portal2027_salones s ON s.id=a.salon_id
 JOIN public.portal2027_anios an ON an.id=s.anio_id WHERE a.id=p_asignacion AND an.anio=2027)
 THEN RAISE EXCEPTION 'Sin permiso para publicar este horario'; END IF;
 IF p_ruta IS NULL OR p_ruta !~ ('^'||p_asignacion::text||'/[0-9a-f-]+[.](pdf|png|jpg|webp)$')
 OR p_nombre IS NULL OR length(btrim(p_nombre)) NOT BETWEEN 1 AND 150
 OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='portal2027-horarios' AND o.name=p_ruta)
 THEN RAISE EXCEPTION 'Archivo de horario inválido'; END IF;
 INSERT INTO public.portal2027_horarios_publicados(asignacion_id,archivo_ruta,archivo_nombre)
 VALUES(p_asignacion,p_ruta,btrim(p_nombre))
 ON CONFLICT(asignacion_id) DO UPDATE SET archivo_ruta=EXCLUDED.archivo_ruta,archivo_nombre=EXCLUDED.archivo_nombre,actualizado_en=now();
END $$;
CREATE OR REPLACE FUNCTION public.portal2027_horario_retirar(p_asignacion uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.portal2027_puede_editar_asignacion(p_asignacion) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 DELETE FROM public.portal2027_horarios_publicados WHERE asignacion_id=p_asignacion;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_horarios_listar(),public.portal2027_horario_publicar(uuid,text,text),public.portal2027_horario_retirar(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_horarios_listar(),public.portal2027_horario_publicar(uuid,text,text),public.portal2027_horario_retirar(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
