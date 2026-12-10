-- 0130: tareas semanales compartidas por año, grado, materia y profesor.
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
 WHERE a.id=p_asig;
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
    AND NEW.eliminada_en IS NULL AND coalesce(NEW.instrucciones,'') NOT LIKE 'DUELO2027:%' AND coalesce(NEW.instrucciones,'') NOT LIKE 'FICHA2027:%'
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
   IF NOT cambio AND NEW.version IS NOT DISTINCT FROM OLD.version THEN RETURN NEW; END IF;
 END IF;
 SELECT numero INTO STRICT num FROM portal2027_plan_clases WHERE id=NEW.clase_id;
 FOR destino IN SELECT d FROM portal2027_tarea_septimo_destinos(NEW.asignacion_id) AS f(d) ORDER BY d LOOP
   IF (auth.uid() IS NOT NULL AND NOT portal2027_puede_editar_asignacion(destino)) OR portal2027_trimestre_cerrado(destino,NEW.trimestre_id) THEN
     RAISE EXCEPTION 'No se puede sincronizar: un salón no está disponible o tiene el trimestre cerrado';
   END IF;
   IF destino=NEW.asignacion_id THEN CONTINUE; END IF;
   SELECT id INTO copia FROM portal2027_tareas WHERE tarea_compartida=NEW.tarea_compartida AND asignacion_id=destino;
   IF copia IS NULL THEN
     IF NEW.eliminada_en IS NOT NULL THEN CONTINUE; END IF;
     SELECT id INTO clase FROM portal2027_plan_clases WHERE asignacion_id=destino AND trimestre_id=NEW.trimestre_id AND numero=num AND eliminada_en IS NULL;
     IF clase IS NULL THEN RAISE EXCEPTION 'Falta la clase equivalente (semana %) en otro salón del mismo grado y materia',num; END IF;
     IF EXISTS(SELECT 1 FROM portal2027_plan_clases p JOIN portal2027_evaluaciones e ON e.id=p.evaluacion_id WHERE p.id=clase AND e.bloqueada) THEN RAISE EXCEPTION 'La apreciación del salón destino está bloqueada'; END IF;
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
       UPDATE portal2027_tareas SET clase_id=portal2027_tareas.clase_id WHERE id=copia;
     END IF;
   END IF;
   INSERT INTO portal2027_tareas_adjuntos(tarea_id,tipo,titulo,archivo_ruta,archivo_nombre,enlace,orden,creado_por,adjunto_compartido)
   SELECT copia,tipo,titulo,archivo_ruta,archivo_nombre,enlace,orden,creado_por,adjunto_compartido FROM portal2027_tareas_adjuntos WHERE tarea_id=NEW.id AND adjunto_compartido IS NOT NULL
   ON CONFLICT (adjunto_compartido,tarea_id) WHERE adjunto_compartido IS NOT NULL DO NOTHING;
 END LOOP;
 IF TG_OP='UPDATE' AND OLD.eliminada_en IS NOT NULL AND NEW.eliminada_en IS NULL THEN
   UPDATE portal2027_tareas SET clase_id=portal2027_tareas.clase_id WHERE id=NEW.id;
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

-- Reconciliar actividades existentes sin eliminar filas ni copiar notas.
DO $$
DECLARE t record; x record; destino uuid; clave uuid; cantidad integer; candidato uuid;
BEGIN
 FOR t IN SELECT a.id FROM portal2027_tareas a JOIN portal2027_plan_clases p ON p.id=a.clase_id
 WHERE a.eliminada_en IS NULL AND p.eliminada_en IS NULL AND a.evaluacion_id IS NULL
 AND coalesce(a.instrucciones,'') NOT LIKE 'DUELO2027:%' AND coalesce(a.instrucciones,'') NOT LIKE 'FICHA2027:%'
 ORDER BY a.tarea_compartida NULLS LAST,a.creado_en,a.id LOOP
 BEGIN
 SELECT a.*,p.numero INTO x FROM portal2027_tareas a JOIN portal2027_plan_clases p ON p.id=a.clase_id WHERE a.id=t.id;
 IF portal2027_trimestre_cerrado(x.asignacion_id,x.trimestre_id) OR NOT EXISTS(SELECT 1 FROM portal2027_tarea_septimo_destinos(x.asignacion_id) f(d) WHERE d<>x.asignacion_id) THEN CONTINUE; END IF;
 IF x.tarea_compartida IS NOT NULL AND NOT EXISTS(SELECT 1 FROM portal2027_tarea_septimo_destinos(x.asignacion_id) f(d) WHERE NOT EXISTS(SELECT 1 FROM portal2027_tareas a WHERE a.asignacion_id=d AND a.tarea_compartida=x.tarea_compartida AND a.eliminada_en IS NULL)) THEN CONTINUE; END IF;
 clave:=coalesce(x.tarea_compartida,gen_random_uuid());
 FOR destino IN SELECT d FROM portal2027_tarea_septimo_destinos(x.asignacion_id) f(d) LOOP
   SELECT count(*) INTO cantidad FROM portal2027_tareas a JOIN portal2027_plan_clases p ON p.id=a.clase_id
    WHERE a.asignacion_id=destino AND a.trimestre_id=x.trimestre_id AND p.numero=x.numero AND a.eliminada_en IS NULL AND lower(btrim(a.titulo))=lower(btrim(x.titulo));
   IF cantidad>1 THEN RAISE EXCEPTION 'Títulos duplicados en asignación %',destino; END IF;
   IF cantidad=1 THEN
    SELECT a.id INTO candidato FROM portal2027_tareas a JOIN portal2027_plan_clases p ON p.id=a.clase_id
     WHERE a.asignacion_id=destino AND a.trimestre_id=x.trimestre_id AND p.numero=x.numero AND a.eliminada_en IS NULL AND lower(btrim(a.titulo))=lower(btrim(x.titulo))
     AND a.evaluacion_id IS NULL AND a.instrucciones IS NOT DISTINCT FROM x.instrucciones AND a.ambito=x.ambito
     AND a.rubrica IS NOT DISTINCT FROM x.rubrica AND a.fecha_limite IS NOT DISTINCT FROM x.fecha_limite AND a.publicada=x.publicada
     AND (a.tarea_compartida IS NULL OR a.tarea_compartida=clave);
    IF candidato IS NULL THEN RAISE EXCEPTION 'Actividad con mismo título pero contenido o configuración diferente en %',destino; END IF;
    -- Evitar unir adjuntos independientes: requieren revisión humana.
    IF candidato<>x.id AND EXISTS(SELECT 1 FROM portal2027_tareas_adjuntos ad WHERE ad.tarea_id=candidato AND (ad.adjunto_compartido IS NULL OR NOT EXISTS(SELECT 1 FROM portal2027_tareas_adjuntos orig WHERE orig.tarea_id=x.id AND orig.adjunto_compartido=ad.adjunto_compartido))) THEN
      RAISE EXCEPTION 'Adjuntos independientes en %',destino;
    END IF;
   END IF;
 END LOOP;
 -- Suspender solo el disparador de réplica durante el enlace de identidades existentes.
 -- Se usa una actualización conjunta antes de invocar la réplica por cambio de clave.
 ALTER TABLE portal2027_tareas DISABLE TRIGGER zz_portal2027_replicar_tarea_septimo_trg;
 UPDATE portal2027_tareas a SET tarea_compartida=clave FROM portal2027_plan_clases p
 WHERE p.id=a.clase_id AND a.asignacion_id IN (SELECT d FROM portal2027_tarea_septimo_destinos(x.asignacion_id) f(d))
 AND a.trimestre_id=x.trimestre_id AND p.numero=x.numero AND a.eliminada_en IS NULL AND lower(btrim(a.titulo))=lower(btrim(x.titulo));
 ALTER TABLE portal2027_tareas ENABLE TRIGGER zz_portal2027_replicar_tarea_septimo_trg;
 -- Marcar adjuntos de origen históricos para que nuevas copias conserven la identidad.
 UPDATE portal2027_tareas_adjuntos SET adjunto_compartido=gen_random_uuid() WHERE tarea_id=x.id AND adjunto_compartido IS NULL;
 -- Forzar réplica mediante una función auxiliar de disparador definida abajo; no cambia datos académicos.
 UPDATE portal2027_tareas SET tarea_compartida=clave,version=version+1 WHERE id=x.id;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Revisar tarea %: %',t.id,SQLERRM;
 END;
 END LOOP;
END $$;


-- Bancos de Duelo: la identidad compartida del juego es independiente de la tarea ordinaria.
ALTER TABLE public.portal2027_tareas ADD COLUMN IF NOT EXISTS juego_compartido uuid;
CREATE OR REPLACE FUNCTION public.juego_septimo_asignaciones(p uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.portal2027_tarea_septimo_destinos(p);
$$;
CREATE OR REPLACE FUNCTION public.juego_septimo_banco_sync() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t portal2027_tareas%ROWTYPE; destino uuid; clase_destino uuid; copia uuid; clave uuid; numero_clase integer; candidatos integer;
BEGIN
 IF pg_trigger_depth()>1 THEN RETURN NEW; END IF;
 SELECT * INTO STRICT t FROM portal2027_tareas WHERE id=NEW.tarea;
 IF t.eliminada_en IS NOT NULL THEN RETURN NEW; END IF;
 IF auth.uid() IS NOT NULL AND NOT portal2027_puede_editar_asignacion(t.asignacion_id) THEN RAISE EXCEPTION 'Sin permiso para compartir juego'; END IF;
 IF NOT EXISTS(SELECT 1 FROM juego_septimo_asignaciones(t.asignacion_id) f(d) WHERE d<>t.asignacion_id) THEN RETURN NEW; END IF;
 SELECT numero INTO STRICT numero_clase FROM portal2027_plan_clases WHERE id=t.clase_id AND eliminada_en IS NULL;
 clave:=coalesce(t.juego_compartido,gen_random_uuid());
 UPDATE portal2027_tareas SET juego_compartido=clave WHERE id=t.id AND juego_compartido IS NULL;
 FOR destino IN SELECT d FROM juego_septimo_asignaciones(t.asignacion_id) f(d) WHERE d<>t.asignacion_id ORDER BY d LOOP
  IF (auth.uid() IS NOT NULL AND NOT portal2027_puede_editar_asignacion(destino)) OR portal2027_trimestre_cerrado(destino,t.trimestre_id) THEN RAISE EXCEPTION 'No se puede compartir juego: salón sin permiso o trimestre cerrado'; END IF;
  SELECT id INTO STRICT clase_destino FROM portal2027_plan_clases WHERE asignacion_id=destino AND trimestre_id=t.trimestre_id AND numero=numero_clase AND eliminada_en IS NULL;
  SELECT count(*) INTO candidatos FROM portal2027_tareas WHERE juego_compartido=clave AND asignacion_id=destino;
  IF candidatos>1 THEN RAISE EXCEPTION 'Juego duplicado en otro salón'; END IF;
  SELECT id INTO copia FROM portal2027_tareas WHERE juego_compartido=clave AND asignacion_id=destino AND trimestre_id=t.trimestre_id;
  IF candidatos=1 AND copia IS NULL THEN RAISE EXCEPTION 'Identidad de juego en otro trimestre'; END IF;
  IF copia IS NULL THEN
   SELECT count(*) INTO candidatos FROM portal2027_tareas WHERE asignacion_id=destino AND trimestre_id=t.trimestre_id AND clase_id=clase_destino AND titulo=t.titulo AND eliminada_en IS NULL;
   IF candidatos>0 THEN
    SELECT a.id INTO copia FROM portal2027_tareas a JOIN duelo_bancos b ON b.tarea=a.id WHERE a.asignacion_id=destino AND a.trimestre_id=t.trimestre_id AND a.clase_id=clase_destino AND a.titulo=t.titulo AND a.eliminada_en IS NULL AND a.juego_compartido IS NULL AND a.instrucciones IS NOT DISTINCT FROM t.instrucciones AND b.preguntas=NEW.preguntas;
    IF candidatos<>1 OR copia IS NULL THEN RAISE EXCEPTION 'Juego del mismo título con otro banco o vínculo; revisar %',destino; END IF;
    UPDATE portal2027_tareas SET juego_compartido=clave WHERE id=copia;
   ELSE
    INSERT INTO portal2027_tareas(asignacion_id,trimestre_id,clase_id,titulo,instrucciones,fecha_limite,publicada,ambito,juego_compartido,creado_por)
    VALUES(destino,t.trimestre_id,clase_destino,t.titulo,t.instrucciones,t.fecha_limite,t.publicada,t.ambito,clave,t.creado_por) RETURNING id INTO copia;
   END IF;
  END IF;
  INSERT INTO duelo_bancos(tarea,preguntas) VALUES(copia,NEW.preguntas)
  ON CONFLICT(tarea) DO UPDATE SET preguntas=EXCLUDED.preguntas WHERE duelo_bancos.preguntas IS DISTINCT FROM EXCLUDED.preguntas;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.juego_septimo_asignaciones(uuid),public.juego_septimo_banco_sync() FROM PUBLIC,anon,authenticated;
-- Instalar un único trigger de banco aunque la migración antigua no lo hubiera instalado.
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT tgname FROM pg_trigger WHERE tgrelid='public.duelo_bancos'::regclass AND tgfoid='public.juego_septimo_banco_sync()'::regprocedure AND NOT tgisinternal LOOP
 EXECUTE format('DROP TRIGGER %I ON public.duelo_bancos',r.tgname);
 END LOOP;
END $$;
CREATE TRIGGER portal2027_banco_mismo_grado AFTER INSERT OR UPDATE OF preguntas ON public.duelo_bancos FOR EACH ROW EXECUTE FUNCTION public.juego_septimo_banco_sync();
-- Recuperar juegos antiguos con destinos faltantes. No elegir entre bancos distintos ya existentes.
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT t.id FROM portal2027_tareas t JOIN duelo_bancos b ON b.tarea=t.id WHERE t.eliminada_en IS NULL AND t.clase_id IS NOT NULL AND NOT portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id)
 AND EXISTS(SELECT 1 FROM juego_septimo_asignaciones(t.asignacion_id) f(d) WHERE d<>t.asignacion_id AND NOT EXISTS(SELECT 1 FROM portal2027_tareas z JOIN duelo_bancos bz ON bz.tarea=z.id WHERE z.asignacion_id=d AND z.juego_compartido=t.juego_compartido AND z.eliminada_en IS NULL)) ORDER BY t.creado_en,t.id LOOP
 BEGIN
 -- Evitar sobrescribir bancos de un juego compartido si ya son diferentes.
 IF EXISTS(SELECT 1 FROM portal2027_tareas t JOIN portal2027_tareas z ON z.juego_compartido=t.juego_compartido JOIN duelo_bancos b ON b.tarea=t.id JOIN duelo_bancos bz ON bz.tarea=z.id WHERE t.id=r.id AND b.preguntas IS DISTINCT FROM bz.preguntas) THEN RAISE EXCEPTION 'Bancos existentes diferentes'; END IF;
 UPDATE duelo_bancos SET preguntas=preguntas WHERE tarea=r.id;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Revisar juego %: %',r.id,SQLERRM; END;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.portal2027_tarea_tiene_notas(p_tarea uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE t record;
BEGIN
 SELECT * INTO t FROM portal2027_tareas WHERE id=p_tarea;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tarea inexistente'; END IF;
 IF auth.uid() IS NOT NULL AND NOT portal2027_puede_editar_asignacion(t.asignacion_id) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 RETURN EXISTS(SELECT 1 FROM portal2027_tareas x WHERE (x.id=t.id OR (t.tarea_compartida IS NOT NULL AND x.tarea_compartida=t.tarea_compartida) OR (t.juego_compartido IS NOT NULL AND x.juego_compartido=t.juego_compartido)) AND (
 EXISTS(SELECT 1 FROM portal2027_entregas en WHERE en.tarea_id=x.id AND en.nota_profesor IS NOT NULL)
 OR EXISTS(SELECT 1 FROM portal2027_tareas_desglose d JOIN portal2027_registros_semana r ON r.evaluacion_id=d.evaluacion_id AND r.grupo=d.grupo WHERE d.tarea_id=x.id AND r.valor IS NOT NULL)
 OR EXISTS(SELECT 1 FROM portal2027_notas n WHERE n.evaluacion_id=x.evaluacion_id AND n.valor IS NOT NULL)));
END $$;
REVOKE ALL ON FUNCTION public.portal2027_tarea_tiene_notas(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_tarea_tiene_notas(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_replicar_metadatos_juego()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;
BEGIN
 IF pg_trigger_depth()>1 OR NEW.juego_compartido IS NULL THEN RETURN NEW; END IF;
 IF (coalesce(NEW.instrucciones,'') LIKE 'DUELO2027: PRACTICA%') IS DISTINCT FROM (coalesce(OLD.instrucciones,'') LIKE 'DUELO2027: PRACTICA%') THEN RAISE EXCEPTION 'Cree un circuito nuevo para cambiar entre práctica y evaluación en juegos compartidos'; END IF;
 IF NEW.clase_id IS DISTINCT FROM OLD.clase_id OR NEW.evaluacion_id IS DISTINCT FROM OLD.evaluacion_id THEN RAISE EXCEPTION 'El juego compartido conserva la clase y evaluación'; END IF;
 IF ROW(NEW.titulo,NEW.instrucciones,NEW.fecha_limite,NEW.publicada,NEW.ambito,NEW.eliminada_en) IS NOT DISTINCT FROM ROW(OLD.titulo,OLD.instrucciones,OLD.fecha_limite,OLD.publicada,OLD.ambito,OLD.eliminada_en) THEN RETURN NEW; END IF;
 FOR r IN SELECT id,asignacion_id,trimestre_id FROM portal2027_tareas WHERE juego_compartido=NEW.juego_compartido AND id<>NEW.id ORDER BY id LOOP
 IF r.asignacion_id NOT IN (SELECT public.juego_septimo_asignaciones(NEW.asignacion_id)) OR r.trimestre_id<>NEW.trimestre_id OR (auth.uid() IS NOT NULL AND NOT portal2027_puede_editar_asignacion(r.asignacion_id)) OR portal2027_trimestre_cerrado(r.asignacion_id,r.trimestre_id) THEN RAISE EXCEPTION 'No se puede sincronizar juego con ese salón'; END IF;
 UPDATE portal2027_tareas SET titulo=NEW.titulo,instrucciones=NEW.instrucciones,fecha_limite=NEW.fecha_limite,publicada=NEW.publicada,ambito=NEW.ambito,eliminada_en=NEW.eliminada_en,version=version+1,actualizado_en=now() WHERE id=r.id;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal2027_replicar_metadatos_juego_trg ON portal2027_tareas;
CREATE TRIGGER portal2027_replicar_metadatos_juego_trg AFTER UPDATE ON portal2027_tareas FOR EACH ROW EXECUTE FUNCTION public.portal2027_replicar_metadatos_juego();
REVOKE ALL ON FUNCTION public.portal2027_replicar_metadatos_juego() FROM PUBLIC,anon,authenticated;

-- Completar vínculos semanales faltantes y filas vacías, sin modificar valores existentes.
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT t.id FROM portal2027_tareas t JOIN portal2027_plan_clases c ON c.id=t.clase_id JOIN portal2027_evaluaciones e ON e.id=c.evaluacion_id WHERE t.eliminada_en IS NULL AND c.eliminada_en IS NULL AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) AND coalesce(t.instrucciones,'') NOT LIKE 'DUELO2027: PRACTICA%' AND t.evaluacion_id IS NULL AND NOT EXISTS(SELECT 1 FROM portal2027_tareas_desglose d WHERE d.tarea_id=t.id) LOOP
 BEGIN UPDATE portal2027_tareas SET clase_id=portal2027_tareas.clase_id WHERE id=r.id; EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Revisar apreciación de %: %',r.id,SQLERRM; END;
 END LOOP;
END $$;
INSERT INTO portal2027_registros_semana(evaluacion_id,matricula_id,tipo,descripcion,grupo)
SELECT d.evaluacion_id,m.id,CASE WHEN t.ambito='casa' THEN 'Tarea en casa' ELSE 'Tarea en salón' END,left(t.titulo,120),d.grupo
FROM portal2027_tareas_desglose d JOIN portal2027_tareas t ON t.id=d.tarea_id JOIN portal2027_plan_clases c ON c.id=t.clase_id AND c.evaluacion_id=d.evaluacion_id JOIN portal2027_evaluaciones e ON e.id=d.evaluacion_id JOIN portal2027_asignaciones a ON a.id=t.asignacion_id JOIN portal2027_salones s ON s.id=a.salon_id JOIN portal2027_matriculas m ON m.salon_id=s.id AND m.anio_id=s.anio_id
WHERE t.eliminada_en IS NULL AND c.eliminada_en IS NULL AND e.eliminada_en IS NULL AND NOT e.bloqueada AND NOT portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) AND coalesce(t.instrucciones,'') NOT LIKE 'DUELO2027: PRACTICA%'
ON CONFLICT(evaluacion_id,grupo,matricula_id) DO NOTHING;

NOTIFY pgrst,'reload schema';
COMMIT;

-- Auditoría de pendientes: resultado vacío = sin faltantes en las actividades semanales revisadas.
SELECT t.id,t.titulo,s.grado,s.seccion AS salon_origen,z.seccion AS salon_faltante,p.numero AS semana,
CASE WHEN t.evaluacion_id IS NOT NULL THEN 'Evaluación independiente: revisar vínculo manualmente'
WHEN coalesce(t.instrucciones,'') LIKE 'DUELO2027:%' THEN 'Juego pendiente de sincronizar'
ELSE 'Tarea pendiente de sincronizar' END AS incidencia
FROM portal2027_tareas t JOIN portal2027_plan_clases p ON p.id=t.clase_id
JOIN portal2027_asignaciones a ON a.id=t.asignacion_id JOIN portal2027_salones s ON s.id=a.salon_id
CROSS JOIN LATERAL portal2027_tarea_septimo_destinos(a.id) f(destino)
JOIN portal2027_asignaciones b ON b.id=f.destino JOIN portal2027_salones z ON z.id=b.salon_id
WHERE t.eliminada_en IS NULL AND p.eliminada_en IS NULL AND a.id<>b.id
AND coalesce(t.instrucciones,'') NOT LIKE 'FICHA2027:%'
AND NOT EXISTS(SELECT 1 FROM portal2027_tareas u WHERE u.asignacion_id=b.id AND u.trimestre_id=t.trimestre_id AND u.eliminada_en IS NULL AND ((t.tarea_compartida IS NOT NULL AND u.tarea_compartida=t.tarea_compartida) OR (t.juego_compartido IS NOT NULL AND u.juego_compartido=t.juego_compartido AND EXISTS(SELECT 1 FROM duelo_bancos db WHERE db.tarea=u.id))))
ORDER BY s.grado,s.seccion,t.titulo;
