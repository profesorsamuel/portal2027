-- Ejecutar en SQL Editor después de 0142 y de 01_Retirar_archivo.sql. Conserva las entregas y notas existentes.
BEGIN;
CREATE TABLE IF NOT EXISTS public.portal2027_calificaciones_tarea (
 tarea_id uuid NOT NULL REFERENCES public.portal2027_tareas(id) ON DELETE CASCADE,
 matricula_id uuid NOT NULL REFERENCES public.portal2027_matriculas(id) ON DELETE CASCADE,
 comentario text NOT NULL DEFAULT '',
 calificada_en timestamptz,
 PRIMARY KEY(tarea_id,matricula_id),
 CONSTRAINT comentario_breve CHECK (length(comentario)<=2000)
);
ALTER TABLE public.portal2027_calificaciones_tarea ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal2027_calificaciones_tarea FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_fecha_calificacion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.valor IS NOT NULL AND (TG_OP='INSERT' OR OLD.valor IS DISTINCT FROM NEW.valor) THEN
  IF TG_TABLE_NAME='portal2027_registros_semana' THEN
   INSERT INTO public.portal2027_calificaciones_tarea(tarea_id,matricula_id,calificada_en)
    SELECT d.tarea_id,NEW.matricula_id,now() FROM public.portal2027_tareas_desglose d
    WHERE d.evaluacion_id=NEW.evaluacion_id AND d.grupo=NEW.grupo
    ON CONFLICT(tarea_id,matricula_id) DO UPDATE SET calificada_en=excluded.calificada_en;
  ELSE
   INSERT INTO public.portal2027_calificaciones_tarea(tarea_id,matricula_id,calificada_en)
    SELECT t.id,NEW.matricula_id,now() FROM public.portal2027_tareas t
    WHERE t.evaluacion_id=NEW.evaluacion_id AND NOT EXISTS
      (SELECT 1 FROM public.portal2027_tareas_desglose d WHERE d.tarea_id=t.id)
    ON CONFLICT(tarea_id,matricula_id) DO UPDATE SET calificada_en=excluded.calificada_en;
  END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS fecha_calificacion_tarea ON public.portal2027_registros_semana;
CREATE TRIGGER fecha_calificacion_tarea AFTER INSERT OR UPDATE OF valor ON public.portal2027_registros_semana
FOR EACH ROW EXECUTE FUNCTION public.portal2027_fecha_calificacion();
DROP TRIGGER IF EXISTS fecha_calificacion_tarea ON public.portal2027_notas;
CREATE TRIGGER fecha_calificacion_tarea AFTER INSERT OR UPDATE OF valor ON public.portal2027_notas
FOR EACH ROW EXECUTE FUNCTION public.portal2027_fecha_calificacion();

-- La retirada de una nota solo se admite dentro de esta función docente.
CREATE OR REPLACE FUNCTION public.portal2027_impedir_borrado_calificado()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE protegido boolean:=false;
BEGIN
 IF current_setting('portal2027.retirada_docente',true)='autorizada' THEN
   IF TG_OP='DELETE' THEN RETURN OLD; END IF;
   RETURN NEW;
 END IF;
 IF TG_TABLE_NAME='portal2027_registros_semana' OR TG_TABLE_NAME='portal2027_notas' THEN
  IF TG_OP='DELETE' THEN protegido:=OLD.valor IS NOT NULL;
  ELSE protegido:=OLD.valor IS NOT NULL AND NEW.valor IS NULL; END IF;
 ELSIF TG_TABLE_NAME='portal2027_entregas' THEN
  IF TG_OP='DELETE' THEN protegido:=OLD.nota_profesor IS NOT NULL;
  ELSE protegido:=OLD.nota_profesor IS NOT NULL AND NEW.nota_profesor IS NULL; END IF;
 ELSIF TG_TABLE_NAME='portal2027_evaluaciones' OR TG_TABLE_NAME='portal2027_plan_clases' THEN
  IF TG_OP='UPDATE' THEN IF NEW.eliminada_en IS NULL OR OLD.eliminada_en IS NOT NULL THEN RETURN NEW; END IF; END IF;
  IF TG_TABLE_NAME='portal2027_evaluaciones' THEN
   SELECT EXISTS(SELECT 1 FROM portal2027_notas WHERE evaluacion_id=OLD.id AND valor IS NOT NULL) OR EXISTS(SELECT 1 FROM portal2027_registros_semana WHERE evaluacion_id=OLD.id AND valor IS NOT NULL) OR EXISTS(SELECT 1 FROM portal2027_tareas_desglose d JOIN portal2027_entregas en ON en.tarea_id=d.tarea_id WHERE d.evaluacion_id=OLD.id AND en.nota_profesor IS NOT NULL) INTO protegido;
  ELSE
   SELECT EXISTS(SELECT 1 FROM portal2027_notas WHERE evaluacion_id=OLD.evaluacion_id AND valor IS NOT NULL) OR EXISTS(SELECT 1 FROM portal2027_registros_semana WHERE evaluacion_id=OLD.evaluacion_id AND valor IS NOT NULL) OR EXISTS(SELECT 1 FROM portal2027_tareas t WHERE t.clase_id=OLD.id AND portal2027_tarea_tiene_notas(t.id)) INTO protegido;
  END IF;
 END IF;
 IF protegido THEN RAISE EXCEPTION 'No se puede borrar: existen calificaciones registradas. Puede corregir la nota sin eliminarla.'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.portal2027_quitar_nota_tarea(p_tarea uuid,p_matricula uuid,p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t record; d record;
BEGIN
 SELECT * INTO t FROM public.portal2027_tareas WHERE id=p_tarea AND eliminada_en IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT public.portal2027_puede_editar_asignacion(t.asignacion_id) THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.portal2027_asignaciones a JOIN public.portal2027_matriculas m ON m.salon_id=a.salon_id WHERE a.id=t.asignacion_id AND m.id=p_matricula) THEN RAISE EXCEPTION 'Estudiante fuera del salón'; END IF;
 IF length(trim(coalesce(p_motivo,'')))<5 THEN RAISE EXCEPTION 'Explique por qué retira la nota (mínimo 5 caracteres)'; END IF;
 IF public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) THEN RAISE EXCEPTION 'Trimestre cerrado'; END IF;
 SELECT * INTO d FROM public.portal2027_tareas_desglose WHERE tarea_id=p_tarea;
 PERFORM set_config('portal2027.retirada_docente','autorizada',true);
 IF d.tarea_id IS NOT NULL THEN
  UPDATE public.portal2027_registros_semana SET valor=NULL,version=version+1,actualizado_en=now(),actualizado_por=auth.uid()
   WHERE evaluacion_id=d.evaluacion_id AND grupo=d.grupo AND matricula_id=p_matricula;
 ELSIF t.evaluacion_id IS NOT NULL THEN
  UPDATE public.portal2027_notas SET valor=NULL,version=version+1,actualizado_en=now(),actualizado_por=auth.uid()
   WHERE evaluacion_id=t.evaluacion_id AND matricula_id=p_matricula;
 END IF;
 UPDATE public.portal2027_entregas SET nota_profesor=NULL,estado='entregada',revisada_en=NULL,revisada_por=NULL,version=version+1
 WHERE tarea_id=p_tarea AND matricula_id=p_matricula;
 UPDATE public.portal2027_calificaciones_tarea SET calificada_en=NULL,comentario='' WHERE tarea_id=p_tarea AND matricula_id=p_matricula;
 PERFORM set_config('portal2027.retirada_docente','',true);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_quitar_nota_tarea(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_quitar_nota_tarea(uuid,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_comentario_nota_tarea(p_tarea uuid,p_matricula uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_asignacion uuid;
BEGIN
 SELECT asignacion_id INTO v_asignacion FROM public.portal2027_tareas WHERE id=p_tarea;
 IF NOT EXISTS (SELECT 1 FROM public.portal2027_asignaciones a JOIN public.portal2027_matriculas m ON m.salon_id=a.salon_id WHERE a.id=v_asignacion AND m.id=p_matricula) THEN RAISE EXCEPTION 'Estudiante fuera del salón'; END IF;
 IF v_asignacion IS NULL OR NOT public.portal2027_puede_editar_asignacion(v_asignacion)
 THEN RAISE EXCEPTION 'Sin permiso'; END IF;
 RETURN (SELECT comentario FROM public.portal2027_calificaciones_tarea WHERE tarea_id=p_tarea AND matricula_id=p_matricula);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_comentario_nota_tarea(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_comentario_nota_tarea(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_comentar_nota_tarea(p_tarea uuid,p_matricula uuid,p_comentario text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_asignacion uuid;
BEGIN
 SELECT asignacion_id INTO v_asignacion FROM public.portal2027_tareas WHERE id=p_tarea AND eliminada_en IS NULL;
 IF NOT EXISTS (SELECT 1 FROM public.portal2027_asignaciones a JOIN public.portal2027_matriculas m ON m.salon_id=a.salon_id WHERE a.id=v_asignacion AND m.id=p_matricula) THEN RAISE EXCEPTION 'Estudiante fuera del salón'; END IF;
 IF v_asignacion IS NULL OR NOT public.portal2027_puede_editar_asignacion(v_asignacion)
 THEN RAISE EXCEPTION 'No tiene permiso para comentar esta nota'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.portal2027_tareas_desglose d JOIN public.portal2027_registros_semana r ON r.evaluacion_id=d.evaluacion_id AND r.grupo=d.grupo WHERE d.tarea_id=p_tarea AND r.matricula_id=p_matricula AND r.valor IS NOT NULL)
 AND NOT EXISTS (SELECT 1 FROM public.portal2027_tareas t JOIN public.portal2027_notas n ON n.evaluacion_id=t.evaluacion_id WHERE t.id=p_tarea AND n.matricula_id=p_matricula AND n.valor IS NOT NULL)
 THEN RAISE EXCEPTION 'Califique primero esta tarea'; END IF;
 INSERT INTO public.portal2027_calificaciones_tarea(tarea_id,matricula_id,comentario,calificada_en)
 VALUES(p_tarea,p_matricula,left(trim(coalesce(p_comentario,'')),2000),now())
 ON CONFLICT(tarea_id,matricula_id) DO UPDATE SET comentario=excluded.comentario;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_comentar_nota_tarea(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_comentar_nota_tarea(uuid,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_mis_rubricas(p_trimestre uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_mat uuid; v_salon uuid; v_res jsonb;
BEGIN
  IF NOT public.portal2027_tiene_rol('estudiante') THEN
    RAISE EXCEPTION 'No tiene permiso para esta acción (row-level security)';
  END IF;
  SELECT m.id, m.salon_id INTO v_mat, v_salon
    FROM public.portal2027_matriculas m
    JOIN public.portal2027_estudiantes e ON e.id = m.estudiante_id
    JOIN public.portal2027_trimestres tr ON tr.anio_id = m.anio_id
    WHERE e.usuario_id = auth.uid() AND tr.id = p_trimestre
    LIMIT 1;
  IF v_mat IS NULL THEN RETURN '[]'::jsonb; END IF;

  SELECT COALESCE(jsonb_agg(f.x ORDER BY f.x ->> 'tarea_id'), '[]'::jsonb) INTO v_res FROM (
    SELECT jsonb_build_object(
             'tarea_id', t.id,
             'titulo', t.titulo,
             'evaluacion_id', COALESCE((SELECT d.evaluacion_id FROM public.portal2027_tareas_desglose d WHERE d.tarea_id = t.id LIMIT 1), t.evaluacion_id),
             'rubrica', t.rubrica,
             'nota', g.nota,
             'calificada_en', coalesce((select h.calificada_en from public.portal2027_calificaciones_tarea h where h.tarea_id=t.id and h.matricula_id=v_mat and g.nota is not null), (select en.revisada_en from public.portal2027_entregas en where en.tarea_id=t.id and en.matricula_id=v_mat and g.nota is not null)),
             'comentario_nota', (select h.comentario from public.portal2027_calificaciones_tarea h where h.tarea_id=t.id and h.matricula_id=v_mat and g.nota is not null)
           ) AS x
      FROM public.portal2027_tareas t
      JOIN public.portal2027_asignaciones a ON a.id = t.asignacion_id AND a.salon_id = v_salon
      CROSS JOIN LATERAL (
        SELECT COALESCE(
          (SELECT r.valor
             FROM public.portal2027_tareas_desglose d2
             JOIN public.portal2027_evaluaciones ev ON ev.id = d2.evaluacion_id AND ev.eliminada_en IS NULL
             JOIN public.portal2027_registros_semana r
               ON r.evaluacion_id = d2.evaluacion_id AND r.grupo = d2.grupo AND r.matricula_id = v_mat
            WHERE d2.tarea_id = t.id
            LIMIT 1),
          (SELECT n.valor
             FROM public.portal2027_notas n
             JOIN public.portal2027_evaluaciones ev2 ON ev2.id = n.evaluacion_id AND ev2.eliminada_en IS NULL
            WHERE n.evaluacion_id = t.evaluacion_id AND n.matricula_id = v_mat
            LIMIT 1)
        ) AS nota
      ) g
     WHERE t.trimestre_id = p_trimestre
       AND t.publicada
       AND t.eliminada_en IS NULL
       AND EXISTS (SELECT 1 FROM public.portal2027_plan_clases pc
                    WHERE pc.id = t.clase_id AND pc.asignacion_id = t.asignacion_id
                      AND pc.trimestre_id = t.trimestre_id AND pc.visible_estudiantes AND pc.eliminada_en IS NULL)
       AND (t.rubrica IS NOT NULL OR g.nota IS NOT NULL)
  ) f;
  RETURN v_res;
END $$;

REVOKE ALL ON FUNCTION public.portal2027_mis_rubricas(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_mis_rubricas(uuid) TO authenticated;

create or replace function public.portal2027_retirar_mi_archivo(
 p_tarea uuid,p_entrega uuid,p_version integer,p_ruta text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare t record; en record; mat uuid; restantes jsonb; obj uuid; u uuid:=auth.uid();
begin
 if u is null then raise exception 'Sin sesión'; end if;
 select * into t from public.portal2027_tareas where id=p_tarea for share;
 if not found or t.publicada is not true or t.eliminada_en is not null then raise exception 'Tarea no disponible'; end if;
 mat:=public.portal2027_mi_matricula_en_asignacion(t.asignacion_id);
 if mat is null or p_ruta is null or p_ruta !~ ('^'||p_tarea::text||'/'||mat::text||'/[^/]+$')
 or split_part(p_ruta,'/',3) in ('.','..') then raise exception 'Archivo ajeno'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tarea::text||'/'||mat::text,0));
 select * into en from public.portal2027_entregas
 where tarea_id=p_tarea and matricula_id=mat and id=p_entrega for update;
 if not found or en.version is distinct from p_version then raise exception 'CONFLICTO de versión'; end if;
 if en.nota_profesor is not null
 or public.portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id)
 or exists(select 1 from public.portal2027_tareas_desglose d
   join public.portal2027_registros_semana r on r.evaluacion_id=d.evaluacion_id and r.grupo=d.grupo
   where d.tarea_id=t.id and r.matricula_id=mat and r.valor is not null)
 or exists(select 1 from public.portal2027_notas where evaluacion_id=t.evaluacion_id and matricula_id=mat and valor is not null and not exists(select 1 from public.portal2027_tareas_desglose d where d.tarea_id=t.id))

 then raise exception 'PROTEGIDA'; end if;
 if not exists(select 1 from jsonb_array_elements(en.archivos) a where a->>'ruta'=p_ruta)
 then raise exception 'Archivo no encontrado'; end if;
 select coalesce(jsonb_agg(a order by pos),'[]'::jsonb) into restantes
 from jsonb_array_elements(en.archivos) with ordinality as lista(a,pos)
 where a->>'ruta' is distinct from p_ruta;
 select id into obj from storage.objects where bucket_id='portal2027-entregas' and name=p_ruta;
 insert into public.portal2027_retiros_adjuntos(ruta,objeto,usuario,entrega) values(p_ruta,obj,u,en.id);
 if jsonb_array_length(restantes)=0 then
   delete from public.portal2027_entregas where id=en.id;
 else
   update public.portal2027_entregas set archivos=restantes,archivo_ruta=restantes->0->>'ruta',
     archivo_nombre=restantes->0->>'nombre',version=version+1 where id=en.id;
 end if;
 return jsonb_build_object('restantes',jsonb_array_length(restantes),'en_storage',obj is not null);
end $$;
REVOKE ALL ON FUNCTION public.portal2027_retirar_mi_archivo(uuid,uuid,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_retirar_mi_archivo(uuid,uuid,integer,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
