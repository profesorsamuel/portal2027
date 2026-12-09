-- Compartir tareas semanales nuevas de 7A/7B/7C, no juegos ni evaluaciones independientes.
BEGIN;
ALTER TABLE public.portal2027_tareas ADD COLUMN IF NOT EXISTS tarea_compartida uuid;
CREATE UNIQUE INDEX IF NOT EXISTS portal2027_tarea_compartida_uq
 ON public.portal2027_tareas(tarea_compartida,asignacion_id) WHERE tarea_compartida IS NOT NULL;
ALTER TABLE public.portal2027_tareas_adjuntos ADD COLUMN IF NOT EXISTS adjunto_compartido uuid;
CREATE UNIQUE INDEX IF NOT EXISTS portal2027_adjunto_compartido_uq
 ON public.portal2027_tareas_adjuntos(adjunto_compartido,tarea_id) WHERE adjunto_compartido IS NOT NULL;

CREATE OR REPLACE FUNCTION public.portal2027_tarea_septimo_destinos(p_asig uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT b.id FROM portal2027_asignaciones a JOIN portal2027_salones s ON s.id=a.salon_id
 JOIN portal2027_salones z ON z.anio_id=s.anio_id AND z.grado=s.grado
 JOIN portal2027_asignaciones b ON b.salon_id=z.id AND b.materia_id=a.materia_id AND b.profesor_id=a.profesor_id
 WHERE a.id=p_asig AND s.grado='7' AND s.seccion IN ('A','B','C') AND z.seccion IN ('A','B','C');
$$;
CREATE OR REPLACE FUNCTION public.portal2027_marcar_tarea_septimo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF pg_trigger_depth()>1 THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.tarea_compartida IS NOT NULL THEN
   IF NEW.clase_id IS DISTINCT FROM OLD.clase_id OR NEW.evaluacion_id IS DISTINCT FROM OLD.evaluacion_id THEN
     RAISE EXCEPTION 'La tarea compartida conserva su semana y tipo de evaluación. Cree otra tarea si desea cambiarlos';
   END IF;
   RETURN NEW;
 END IF;
 IF NEW.tarea_compartida IS NULL AND NEW.clase_id IS NOT NULL AND NEW.evaluacion_id IS NULL
    AND NEW.eliminada_en IS NULL AND NEW.instrucciones NOT LIKE 'DUELO2027:%' AND NEW.instrucciones NOT LIKE 'PRACTICA:%'
    AND (TG_OP='INSERT' OR OLD.clase_id IS NULL)
    AND EXISTS(SELECT 1 FROM portal2027_tarea_septimo_destinos(NEW.asignacion_id) AS f(d) WHERE d<>NEW.asignacion_id) THEN
   NEW.tarea_compartida:=gen_random_uuid();
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.portal2027_replicar_tarea_septimo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE destino uuid; clase uuid; copia uuid; num integer; cambio boolean;
BEGIN
 IF pg_trigger_depth()>1 OR NEW.tarea_compartida IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
   cambio:=ROW(NEW.titulo,NEW.instrucciones,NEW.fecha_limite,NEW.publicada,NEW.ambito,NEW.rubrica,NEW.eliminada_en,NEW.tarea_compartida)
       IS DISTINCT FROM ROW(OLD.titulo,OLD.instrucciones,OLD.fecha_limite,OLD.publicada,OLD.ambito,OLD.rubrica,OLD.eliminada_en,OLD.tarea_compartida);
   IF NOT cambio THEN RETURN NEW; END IF;
 END IF;
 SELECT numero INTO STRICT num FROM portal2027_plan_clases WHERE id=NEW.clase_id;
 FOR destino IN SELECT d FROM portal2027_tarea_septimo_destinos(NEW.asignacion_id) AS f(d) ORDER BY d LOOP
   IF NOT portal2027_puede_editar_asignacion(destino) OR portal2027_trimestre_cerrado(destino,NEW.trimestre_id) THEN
     RAISE EXCEPTION 'No se puede sincronizar: un salón no está disponible o tiene el trimestre cerrado';
   END IF;
   IF destino=NEW.asignacion_id THEN CONTINUE; END IF;
   SELECT id INTO copia FROM portal2027_tareas WHERE tarea_compartida=NEW.tarea_compartida AND asignacion_id=destino;
   IF copia IS NULL THEN
     IF NEW.eliminada_en IS NOT NULL THEN CONTINUE; END IF;
     SELECT id INTO clase FROM portal2027_plan_clases WHERE asignacion_id=destino AND trimestre_id=NEW.trimestre_id AND numero=num AND eliminada_en IS NULL;
     IF clase IS NULL THEN RAISE EXCEPTION 'Falta la clase equivalente (semana %) en otro salón de séptimo',num; END IF;
     INSERT INTO portal2027_tareas(asignacion_id,trimestre_id,clase_id,titulo,instrucciones,fecha_limite,publicada,ambito,rubrica,tarea_compartida,creado_por)
     VALUES(destino,NEW.trimestre_id,clase,NEW.titulo,NEW.instrucciones,NEW.fecha_limite,NEW.publicada,NEW.ambito,NEW.rubrica,NEW.tarea_compartida,NEW.creado_por)
     RETURNING id INTO copia;
     INSERT INTO portal2027_tareas_adjuntos(tarea_id,tipo,titulo,archivo_ruta,archivo_nombre,enlace,orden,creado_por,adjunto_compartido)
     SELECT copia,tipo,titulo,archivo_ruta,archivo_nombre,enlace,orden,creado_por,adjunto_compartido FROM portal2027_tareas_adjuntos WHERE tarea_id=NEW.id;
   ELSE
     UPDATE portal2027_tareas SET titulo=NEW.titulo,instrucciones=NEW.instrucciones,fecha_limite=NEW.fecha_limite,
       publicada=NEW.publicada,ambito=NEW.ambito,rubrica=NEW.rubrica,eliminada_en=NEW.eliminada_en,
       version=version+1,actualizado_en=now() WHERE id=copia;
     IF TG_OP='UPDATE' AND OLD.eliminada_en IS NOT NULL AND NEW.eliminada_en IS NULL THEN
       UPDATE portal2027_tareas SET clase_id=clase_id WHERE id=copia;
     END IF;
   END IF;
 END LOOP;
 IF TG_OP='UPDATE' AND OLD.eliminada_en IS NOT NULL AND NEW.eliminada_en IS NULL THEN
   UPDATE portal2027_tareas SET clase_id=clase_id WHERE id=NEW.id;
 END IF;
 -- Mantener títulos y tipo de registro en la libreta sin copiar calificaciones.
 UPDATE portal2027_registros_semana r SET descripcion=left(NEW.titulo,120),tipo=CASE WHEN NEW.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END,
   version=r.version+1,actualizado_en=now()
 FROM portal2027_tareas_desglose d JOIN portal2027_tareas t ON t.id=d.tarea_id
 WHERE t.tarea_compartida=NEW.tarea_compartida AND t.eliminada_en IS NULL AND r.evaluacion_id=d.evaluacion_id AND r.grupo=d.grupo
 AND (r.descripcion IS DISTINCT FROM left(NEW.titulo,120) OR r.tipo IS DISTINCT FROM CASE WHEN NEW.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal2027_marcar_tarea_septimo_trg ON public.portal2027_tareas;
CREATE TRIGGER portal2027_marcar_tarea_septimo_trg BEFORE INSERT OR UPDATE ON public.portal2027_tareas FOR EACH ROW EXECUTE FUNCTION public.portal2027_marcar_tarea_septimo();
DROP TRIGGER IF EXISTS zz_portal2027_replicar_tarea_septimo_trg ON public.portal2027_tareas;
CREATE TRIGGER zz_portal2027_replicar_tarea_septimo_trg AFTER INSERT OR UPDATE ON public.portal2027_tareas FOR EACH ROW EXECUTE FUNCTION public.portal2027_replicar_tarea_septimo();

CREATE OR REPLACE FUNCTION public.portal2027_marcar_adjunto_septimo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.adjunto_compartido IS NULL AND EXISTS(SELECT 1 FROM portal2027_tareas WHERE id=NEW.tarea_id AND tarea_compartida IS NOT NULL) THEN NEW.adjunto_compartido:=gen_random_uuid(); END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.portal2027_replicar_adjunto_septimo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE k uuid; t uuid;
BEGIN
 IF pg_trigger_depth()>1 THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP='DELETE' THEN
   IF OLD.adjunto_compartido IS NOT NULL THEN DELETE FROM portal2027_tareas_adjuntos WHERE adjunto_compartido=OLD.adjunto_compartido; END IF;
   RETURN OLD;
 END IF;
 IF NEW.adjunto_compartido IS NULL THEN RETURN NEW; END IF;
 SELECT tarea_compartida INTO k FROM portal2027_tareas WHERE id=NEW.tarea_id;
 FOR t IN SELECT id FROM portal2027_tareas WHERE tarea_compartida=k AND id<>NEW.tarea_id LOOP
   INSERT INTO portal2027_tareas_adjuntos(tarea_id,tipo,titulo,archivo_ruta,archivo_nombre,enlace,orden,creado_por,adjunto_compartido)
   VALUES(t,NEW.tipo,NEW.titulo,NEW.archivo_ruta,NEW.archivo_nombre,NEW.enlace,NEW.orden,NEW.creado_por,NEW.adjunto_compartido)
   ON CONFLICT (adjunto_compartido,tarea_id) WHERE adjunto_compartido IS NOT NULL DO NOTHING;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal2027_marcar_adjunto_septimo_trg ON public.portal2027_tareas_adjuntos;
CREATE TRIGGER portal2027_marcar_adjunto_septimo_trg BEFORE INSERT ON public.portal2027_tareas_adjuntos FOR EACH ROW EXECUTE FUNCTION public.portal2027_marcar_adjunto_septimo();
DROP TRIGGER IF EXISTS portal2027_replicar_adjunto_septimo_trg ON public.portal2027_tareas_adjuntos;
CREATE TRIGGER portal2027_replicar_adjunto_septimo_trg AFTER INSERT OR DELETE ON public.portal2027_tareas_adjuntos FOR EACH ROW EXECUTE FUNCTION public.portal2027_replicar_adjunto_septimo();
REVOKE ALL ON FUNCTION public.portal2027_tarea_septimo_destinos(uuid),public.portal2027_marcar_tarea_septimo(),public.portal2027_replicar_tarea_septimo(),public.portal2027_marcar_adjunto_septimo(),public.portal2027_replicar_adjunto_septimo() FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
