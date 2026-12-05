BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_lectura_ambito() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.instrucciones ~ '^LECTURA:[0-9]+\n' THEN NEW.ambito := 'casa'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal2027_lectura_ambito ON public.portal2027_tareas;
CREATE TRIGGER portal2027_lectura_ambito BEFORE INSERT OR UPDATE ON public.portal2027_tareas FOR EACH ROW EXECUTE FUNCTION public.portal2027_lectura_ambito();
UPDATE public.portal2027_tareas SET ambito='casa' WHERE instrucciones ~ '^LECTURA:[0-9]+\n' AND ambito <> 'casa';
CREATE OR REPLACE FUNCTION public.portal2027_tareas_de_semana(p_evaluacion uuid)
RETURNS table(grupo uuid, numero bigint, titulo text)
LANGUAGE sql stable security definer set search_path=public AS $$
 SELECT td.grupo, row_number() OVER(PARTITION BY t.ambito ORDER BY (t.instrucciones ~ '^LECTURA:[0-9]+\n') DESC NULLS LAST,t.creado_en,t.id), t.titulo
 FROM public.portal2027_tareas_desglose td JOIN public.portal2027_tareas t ON t.id=td.tarea_id JOIN public.portal2027_evaluaciones e ON e.id=td.evaluacion_id
 WHERE td.evaluacion_id=p_evaluacion AND t.eliminada_en IS NULL AND e.eliminada_en IS NULL AND t.asignacion_id=e.asignacion_id AND t.trimestre_id=e.trimestre_id AND public.portal2027_puede_editar_asignacion(e.asignacion_id)
$$;
-- Mantener la fórmula de apreciación vigente (0088) al guardar lectura.
DO $$
DECLARE f text;
BEGIN
 f := pg_get_functiondef('public.portal2027_guardar_lectura(uuid,numeric,integer,integer)'::regprocedure);
 IF position('select round(avg(valor),2) into promedio from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null;' in f)>0 THEN
 f := replace(f,'select round(avg(valor),2) into promedio from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null;', 'select round(avg(nota),2) into promedio from (select greatest(1,avg(valor)) nota from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null group by case when tipo in (''Tarea'',''Tarea en salón'') then ''Tarea en salón'' else tipo end) componentes; if exists(select 1 from portal2027_evaluaciones where id=v.id and semana=1) then select round(avg(valor),2) into promedio from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null; end if;');
 execute f;
 END IF;
END $$;
-- Clasificar los registros de lectura sin cambiar su nota individual.
CREATE OR REPLACE FUNCTION public.portal2027_lectura_tipo_registro() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM portal2027_tareas_desglose d JOIN portal2027_tareas t ON t.id=d.tarea_id WHERE d.evaluacion_id=NEW.evaluacion_id AND d.grupo=NEW.grupo AND t.instrucciones ~ '^LECTURA:[0-9]+\n') THEN NEW.tipo := 'Tarea en casa'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal2027_lectura_tipo_registro ON public.portal2027_registros_semana;
CREATE TRIGGER portal2027_lectura_tipo_registro BEFORE INSERT OR UPDATE ON public.portal2027_registros_semana FOR EACH ROW EXECUTE FUNCTION public.portal2027_lectura_tipo_registro();
UPDATE public.portal2027_registros_semana r SET tipo='Tarea en casa' FROM public.portal2027_tareas_desglose d JOIN public.portal2027_tareas t ON t.id=d.tarea_id WHERE r.evaluacion_id=d.evaluacion_id AND r.grupo=d.grupo AND t.instrucciones ~ '^LECTURA:[0-9]+\n' AND r.tipo <> 'Tarea en casa';
NOTIFY pgrst,'reload schema';
COMMIT;
