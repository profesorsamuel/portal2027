BEGIN;
ALTER TABLE public.portal2027_materiales ADD COLUMN IF NOT EXISTS material_compartido uuid;
CREATE UNIQUE INDEX IF NOT EXISTS portal2027_material_compartido_grupo_uq
ON public.portal2027_materiales(material_compartido, asignacion_id) WHERE material_compartido IS NOT NULL;

CREATE OR REPLACE FUNCTION public.portal2027_validar_material()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF NOT EXISTS (
 SELECT 1 FROM public.portal2027_asignaciones a
 JOIN public.portal2027_salones s ON s.id=a.salon_id
 JOIN public.portal2027_trimestres t ON t.anio_id=s.anio_id
 WHERE a.id=NEW.asignacion_id AND t.id=NEW.trimestre_id
 ) THEN RAISE EXCEPTION 'El trimestre no corresponde al año del grupo'; END IF;
 IF NEW.archivo_ruta IS NOT NULL AND split_part(NEW.archivo_ruta,'/',1) <> NEW.asignacion_id::text THEN
 IF NEW.material_compartido IS NULL OR NEW.clase_id IS NULL OR NOT EXISTS (
 SELECT 1 FROM public.portal2027_asignaciones a
 JOIN public.portal2027_salones s ON s.id=a.salon_id
 JOIN public.portal2027_asignaciones b ON b.materia_id=a.materia_id AND b.profesor_id IS NOT DISTINCT FROM a.profesor_id
 JOIN public.portal2027_salones z ON z.id=b.salon_id AND z.grado=s.grado AND z.anio_id=s.anio_id
 JOIN public.portal2027_materiales m ON m.asignacion_id=b.id
 WHERE a.id=NEW.asignacion_id AND b.id::text=split_part(NEW.archivo_ruta,'/',1)
 AND m.material_compartido=NEW.material_compartido AND m.archivo_ruta=NEW.archivo_ruta
 AND m.trimestre_id=NEW.trimestre_id
 ) THEN RAISE EXCEPTION 'El archivo no pertenece a un material compartido autorizado'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_material_clave_0131()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
 IF NEW.clase_id IS NOT NULL AND NEW.material_compartido IS NULL THEN
 NEW.material_compartido:=NEW.id;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a_portal2027_material_clave_0131 ON public.portal2027_materiales;
CREATE TRIGGER a_portal2027_material_clave_0131 BEFORE INSERT OR UPDATE ON public.portal2027_materiales
FOR EACH ROW EXECUTE FUNCTION public.portal2027_material_clave_0131();

CREATE OR REPLACE FUNCTION public.portal2027_material_replicar_0131()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE destino record;
BEGIN
 IF pg_trigger_depth()>1 OR NEW.clase_id IS NULL OR NEW.material_compartido IS NULL THEN RETURN NEW; END IF;
 FOR destino IN
 SELECT b.id AS asignacion, c.id AS clase
 FROM public.portal2027_asignaciones a
 JOIN public.portal2027_salones s ON s.id=a.salon_id
 JOIN public.portal2027_asignaciones b ON b.materia_id=a.materia_id AND b.profesor_id IS NOT DISTINCT FROM a.profesor_id AND b.id<>a.id
 JOIN public.portal2027_salones z ON z.id=b.salon_id AND z.grado=s.grado AND z.anio_id=s.anio_id
 JOIN public.portal2027_plan_clases p ON p.id=NEW.clase_id AND p.asignacion_id=a.id
 JOIN public.portal2027_plan_clases c ON c.asignacion_id=b.id AND c.trimestre_id=p.trimestre_id AND c.fecha_inicio=p.fecha_inicio AND c.eliminada_en IS NULL
 WHERE a.id=NEW.asignacion_id
 LOOP
 IF public.portal2027_trimestre_cerrado(destino.asignacion,NEW.trimestre_id) THEN
 RAISE EXCEPTION 'Un grupo relacionado tiene el trimestre cerrado';
 END IF;
 IF auth.uid() IS NOT NULL AND NOT public.portal2027_puede_editar_asignacion(destino.asignacion) THEN
 RAISE EXCEPTION 'Sin permiso en un grupo relacionado';
 END IF;
 INSERT INTO public.portal2027_materiales
 (asignacion_id,trimestre_id,clase_id,titulo,descripcion,archivo_ruta,archivo_nombre,publicado,eliminado_en,creado_por,creado_en,enlace,material_compartido)
 VALUES (destino.asignacion,NEW.trimestre_id,destino.clase,NEW.titulo,NEW.descripcion,NEW.archivo_ruta,NEW.archivo_nombre,NEW.publicado,NEW.eliminado_en,NEW.creado_por,NEW.creado_en,NEW.enlace,NEW.material_compartido)
 ON CONFLICT (material_compartido,asignacion_id) WHERE material_compartido IS NOT NULL
 DO UPDATE SET titulo=EXCLUDED.titulo,descripcion=EXCLUDED.descripcion,publicado=EXCLUDED.publicado,eliminado_en=EXCLUDED.eliminado_en,enlace=EXCLUDED.enlace;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal2027_material_replicar_0131 ON public.portal2027_materiales;
CREATE TRIGGER portal2027_material_replicar_0131 AFTER INSERT OR UPDATE ON public.portal2027_materiales
FOR EACH ROW EXECUTE FUNCTION public.portal2027_material_replicar_0131();

CREATE OR REPLACE FUNCTION public.portal2027_visibilidad_clase(p_clase uuid,p_visible boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE origen record; destino record;
BEGIN
 SELECT p.*,a.materia_id,a.profesor_id,s.grado,s.anio_id INTO origen
 FROM public.portal2027_plan_clases p JOIN public.portal2027_asignaciones a ON a.id=p.asignacion_id
 JOIN public.portal2027_salones s ON s.id=a.salon_id WHERE p.id=p_clase AND p.eliminada_en IS NULL;
 IF NOT FOUND OR NOT public.portal2027_puede_editar_asignacion(origen.asignacion_id) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 IF p_visible IS NULL THEN RAISE EXCEPTION 'Visibilidad inválida'; END IF;
 FOR destino IN SELECT p.id,p.asignacion_id FROM public.portal2027_plan_clases p
 JOIN public.portal2027_asignaciones a ON a.id=p.asignacion_id JOIN public.portal2027_salones s ON s.id=a.salon_id
 WHERE a.materia_id=origen.materia_id AND a.profesor_id IS NOT DISTINCT FROM origen.profesor_id
 AND s.grado=origen.grado AND s.anio_id=origen.anio_id AND p.trimestre_id=origen.trimestre_id
 AND p.fecha_inicio=origen.fecha_inicio AND p.eliminada_en IS NULL
 LOOP
 IF NOT public.portal2027_puede_editar_asignacion(destino.asignacion_id) OR public.portal2027_trimestre_cerrado(destino.asignacion_id,origen.trimestre_id) THEN RAISE EXCEPTION 'Grupo relacionado cerrado o sin permiso'; END IF;
 UPDATE public.portal2027_plan_clases SET visible_estudiantes=p_visible,actualizado_en=now() WHERE id=destino.id;
 END LOOP;
END $$;

-- Evita purgar físicamente un archivo que otros salones todavía referencian.
CREATE OR REPLACE FUNCTION public.portal2027_material_proteger_borrado_0131()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF OLD.material_compartido IS NOT NULL AND EXISTS (
 SELECT 1 FROM public.portal2027_materiales m WHERE m.material_compartido=OLD.material_compartido AND m.id<>OLD.id
 ) THEN RAISE EXCEPTION 'Material compartido: utilice la papelera, no el borrado definitivo'; END IF;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS portal2027_material_proteger_borrado_0131 ON public.portal2027_materiales;
CREATE TRIGGER portal2027_material_proteger_borrado_0131 BEFORE DELETE ON public.portal2027_materiales
FOR EACH ROW EXECUTE FUNCTION public.portal2027_material_proteger_borrado_0131();

-- Recuperación limitada a los materiales comprobados de 7A.
UPDATE public.portal2027_materiales m SET material_compartido=m.id
FROM public.portal2027_asignaciones a JOIN public.portal2027_salones s ON s.id=a.salon_id
JOIN public.portal2027_materias mt ON mt.id=a.materia_id
WHERE m.asignacion_id=a.id AND s.grado='7' AND s.seccion='A'
AND mt.nombre='Ciencias Naturales' AND m.clase_id IS NOT NULL AND m.eliminado_en IS NULL AND m.material_compartido IS NULL
AND EXISTS (SELECT 1 FROM public.portal2027_plan_clases p WHERE p.id=m.clase_id AND p.numero IN (2,3));
REVOKE ALL ON FUNCTION public.portal2027_material_clave_0131(), public.portal2027_material_replicar_0131(), public.portal2027_material_proteger_borrado_0131() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;

SELECT s.seccion AS salon,p.numero AS clase,count(m.id) AS materiales,
count(m.id) FILTER (WHERE m.publicado) AS publicados
FROM public.portal2027_plan_clases p
JOIN public.portal2027_asignaciones a ON a.id=p.asignacion_id
JOIN public.portal2027_salones s ON s.id=a.salon_id
JOIN public.portal2027_materias mt ON mt.id=a.materia_id
LEFT JOIN public.portal2027_materiales m ON m.clase_id=p.id AND m.eliminado_en IS NULL
WHERE s.grado='7' AND mt.nombre='Ciencias Naturales' AND p.numero IN (2,3)
AND p.eliminada_en IS NULL GROUP BY s.seccion,p.numero ORDER BY p.numero,s.seccion;
