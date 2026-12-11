BEGIN;
ALTER TABLE public.portal2027_materiales ADD COLUMN IF NOT EXISTS orden_presentacion integer;
-- Conservar la implementación vigente de sincronización, añadiendo solo el campo de orden.
DO $$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('public.portal2027_material_replicar_0131()'::regprocedure);
 IF position('orden_presentacion' in d)=0 THEN
  n:=replace(d,'enlace,material_compartido)','enlace,material_compartido,orden_presentacion)');
  n:=replace(n,'NEW.enlace,NEW.material_compartido)','NEW.enlace,NEW.material_compartido,NEW.orden_presentacion)');
  n:=replace(n,'enlace=EXCLUDED.enlace;','enlace=EXCLUDED.enlace,orden_presentacion=EXCLUDED.orden_presentacion;');
  IF position('NEW.orden_presentacion' in n)=0 OR position('orden_presentacion=EXCLUDED.orden_presentacion' in n)=0 OR position('material_compartido,orden_presentacion)' in n)=0 THEN
   RAISE EXCEPTION 'La función de sincronización no coincide con la migración 0131; no se aplicaron cambios';
  END IF;
  EXECUTE n;
 END IF;
END $$;
-- Añadir el orden a la respuesta existente, sin reemplazar la lógica de tareas o notas.
DO $$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('public.portal2027_mis_clases(uuid)'::regprocedure);
 IF position('''orden_presentacion''' in d)=0 THEN
  n:=replace(d,'''creado_en'', m.creado_en)', '''creado_en'', m.creado_en, ''orden_presentacion'', m.orden_presentacion, ''material_compartido'', m.material_compartido)');
  IF n=d THEN RAISE EXCEPTION 'No se encontró la estructura de materiales en mis_clases; no se aplicaron cambios'; END IF;
  EXECUTE n;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.portal2027_ordenar_materiales(p_asignacion uuid,p_trimestre uuid,p_clase uuid,p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cantidad integer;
BEGIN
 IF NOT coalesce(public.portal2027_puede_editar_asignacion(p_asignacion),false) THEN RAISE EXCEPTION 'Sin permiso para ordenar materiales'; END IF;
 IF public.portal2027_trimestre_cerrado(p_asignacion,p_trimestre) THEN RAISE EXCEPTION 'Trimestre cerrado'; END IF;
 IF p_clase IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.portal2027_plan_clases WHERE id=p_clase AND asignacion_id=p_asignacion AND trimestre_id=p_trimestre AND eliminada_en IS NULL) THEN RAISE EXCEPTION 'Clase inválida'; END IF;
 IF p_ids IS NULL OR cardinality(p_ids)=0 THEN RAISE EXCEPTION 'Lista vacía'; END IF;
 -- Bloqueo por clase para evitar guardados simultáneos en el mismo grupo.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_asignacion::text||p_trimestre::text||coalesce(p_clase::text,''),0));
 SELECT count(*) INTO cantidad FROM public.portal2027_materiales m WHERE m.asignacion_id=p_asignacion AND m.trimestre_id=p_trimestre AND m.clase_id IS NOT DISTINCT FROM p_clase AND m.eliminado_en IS NULL AND m.archivo_ruta IS NOT NULL AND m.archivo_nombre ~* '\.(jpe?g|png)$';
 IF cantidad<>cardinality(p_ids) OR cantidad<>(SELECT count(DISTINCT x) FROM unnest(p_ids) u(x)) OR cantidad<>(SELECT count(*) FROM public.portal2027_materiales m WHERE m.id=ANY(p_ids) AND m.asignacion_id=p_asignacion AND m.trimestre_id=p_trimestre AND m.clase_id IS NOT DISTINCT FROM p_clase AND m.eliminado_en IS NULL AND m.archivo_ruta IS NOT NULL AND m.archivo_nombre ~* '\.(jpe?g|png)$') THEN
  RAISE EXCEPTION 'Los materiales cambiaron; recargue la clase antes de ordenar';
 END IF;
 UPDATE public.portal2027_materiales m SET orden_presentacion=u.pos::integer
 FROM unnest(p_ids) WITH ORDINALITY u(id,pos) WHERE m.id=u.id AND m.orden_presentacion IS DISTINCT FROM u.pos::integer;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_ordenar_materiales(uuid,uuid,uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_ordenar_materiales(uuid,uuid,uuid,uuid[]) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
