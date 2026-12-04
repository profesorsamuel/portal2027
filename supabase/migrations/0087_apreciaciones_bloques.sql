BEGIN;
create or replace function public.portal2027_asegurar_semanas_plan_interna(p_asignacion uuid, p_trimestre uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare pc record; ev record; v_orden integer; v_n integer := 0;
begin
  if public.portal2027_trimestre_cerrado(p_asignacion, p_trimestre) then return 0; end if;
  -- Solo planes completos de 13 semanas numeradas 1 a 13.
  if (select count(*)=13 and min(numero)=1 and max(numero)=13 from public.portal2027_plan_clases where asignacion_id=p_asignacion and trimestre_id=p_trimestre and eliminada_en is null) then
    -- No descartar notas, tareas ni registros existentes de las columnas sobrantes.
    if exists (select 1 from public.portal2027_evaluaciones e where e.asignacion_id=p_asignacion and e.trimestre_id=p_trimestre and e.categoria='apreciacion' and e.semana in (3,5,7,9,11,12,13) and e.eliminada_en is null and (e.bloqueada or exists(select 1 from public.portal2027_notas n where n.evaluacion_id=e.id) or exists(select 1 from public.portal2027_registros_semana r where r.evaluacion_id=e.id) or exists(select 1 from public.portal2027_tareas_desglose d where d.evaluacion_id=e.id) or exists(select 1 from public.portal2027_tareas t where t.evaluacion_id=e.id))) then
      raise exception 'Hay apreciaciones sobrantes con registros: se requiere migración individual sin pérdida de notas';
    end if;
    for pc in select * from public.portal2027_plan_clases where asignacion_id=p_asignacion and trimestre_id=p_trimestre and eliminada_en is null and numero in (1,2,4,6,8,10) order by numero loop
      select * into ev from public.portal2027_evaluaciones where asignacion_id=p_asignacion and trimestre_id=p_trimestre and categoria='apreciacion' and semana=pc.numero and eliminada_en is null order by orden,id limit 1;
      if not found then
        insert into public.portal2027_evaluaciones(asignacion_id,trimestre_id,categoria,tema,tipo,orden,semana,semana_inicio,semana_fin)
        values(p_asignacion,p_trimestre,'apreciacion',pc.tema,'', (select coalesce(max(orden),0)+1 from public.portal2027_evaluaciones where asignacion_id=p_asignacion and trimestre_id=p_trimestre),pc.numero,pc.fecha_inicio,pc.fecha_fin) returning * into ev;
      end if;
      if not ev.bloqueada then
        update public.portal2027_evaluaciones set tema=case when pc.numero=1 then 'Semana 1 · Introducción y ficha' else 'Semanas '||pc.numero||' y '||(pc.numero+1) end, semana_inicio=pc.fecha_inicio, semana_fin=(select max(fecha_fin) from public.portal2027_plan_clases where asignacion_id=p_asignacion and trimestre_id=p_trimestre and eliminada_en is null and numero between pc.numero and (case when pc.numero=1 then 1 else pc.numero+1 end)) where id=ev.id;
      end if;
      update public.portal2027_plan_clases set evaluacion_id=ev.id where asignacion_id=p_asignacion and trimestre_id=p_trimestre and eliminada_en is null and numero between pc.numero and (case when pc.numero=1 then 1 else pc.numero+1 end) and evaluacion_id is distinct from ev.id;
    end loop;
    update public.portal2027_plan_clases set evaluacion_id=null where asignacion_id=p_asignacion and trimestre_id=p_trimestre and numero in (12,13) and eliminada_en is null;
    update public.portal2027_evaluaciones set eliminada_en=now(),version=version+1,actualizado_en=now() where asignacion_id=p_asignacion and trimestre_id=p_trimestre and categoria='apreciacion' and semana in (3,5,7,9,11,12,13) and eliminada_en is null;
    return 6;
  end if;
  for pc in select * from public.portal2027_plan_clases
             where asignacion_id = p_asignacion and trimestre_id = p_trimestre and eliminada_en is null order by numero
  loop
    select * into ev from public.portal2027_evaluaciones
     where asignacion_id = p_asignacion and trimestre_id = p_trimestre and categoria = 'apreciacion'
       and semana = pc.numero and eliminada_en is null order by orden, id limit 1;
    if not found then
      select * into ev from public.portal2027_evaluaciones
       where asignacion_id = p_asignacion and trimestre_id = p_trimestre and categoria = 'apreciacion'
         and semana = pc.numero and eliminada_en is not null order by eliminada_en desc limit 1;
      if found then
        update public.portal2027_evaluaciones set eliminada_en = null, version = version + 1, actualizado_en = now() where id = ev.id;
        insert into public.portal2027_historial_evaluaciones (evaluacion_id, accion, version) values (ev.id, 'restaurar', ev.version + 1);
      else
        select min(orden) - 1 into v_orden from public.portal2027_evaluaciones
         where asignacion_id = p_asignacion and trimestre_id = p_trimestre and categoria = 'apreciacion'
           and semana > pc.numero and eliminada_en is null;
        if v_orden is null then
          select coalesce(max(orden), 0) + 1 into v_orden from public.portal2027_evaluaciones
           where asignacion_id = p_asignacion and trimestre_id = p_trimestre;
        end if;
        insert into public.portal2027_evaluaciones (asignacion_id, trimestre_id, categoria, tema, tipo, orden, semana, semana_inicio, semana_fin)
          values (p_asignacion, p_trimestre, 'apreciacion', left('Semana ' || pc.numero || ' · ' || pc.tema, 120), '', v_orden, pc.numero, pc.fecha_inicio, pc.fecha_fin)
          returning * into ev;
        insert into public.portal2027_historial_evaluaciones (evaluacion_id, accion, detalle, version)
          values (ev.id, 'crear', jsonb_build_object('origen', 'planificacion', 'clase', pc.numero), 1);
      end if;
      v_n := v_n + 1;
    end if;
    if pc.evaluacion_id is distinct from ev.id then
      update public.portal2027_plan_clases set evaluacion_id = ev.id where id = pc.id;
    end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.portal2027_asegurar_semanas_plan_interna(uuid, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_vincular_tarea_desglose()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_eval uuid; v_grupo uuid; v_num integer;
BEGIN
 IF NEW.clase_id IS NULL OR NEW.eliminada_en IS NOT NULL THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM public.portal2027_tareas_desglose WHERE tarea_id=NEW.id) THEN RETURN NEW; END IF;
 SELECT numero INTO v_num FROM public.portal2027_plan_clases
 WHERE id=NEW.clase_id AND asignacion_id=NEW.asignacion_id AND trimestre_id=NEW.trimestre_id AND eliminada_en IS NULL;
 IF v_num IS NULL THEN RETURN NEW; END IF;
 PERFORM public.portal2027_asegurar_semanas_plan_interna(NEW.asignacion_id,NEW.trimestre_id);
 SELECT evaluacion_id INTO v_eval FROM public.portal2027_plan_clases WHERE id=NEW.clase_id;
 IF v_eval IS NULL THEN RETURN NEW; END IF;
 -- El trigger usa el usuario autenticado para nuevas tareas. La recuperación administrativa
 -- se ejecuta directamente al final de esta migración sin fingir una sesión de profesor.
 IF auth.uid() IS NOT NULL AND NOT public.portal2027_puede_editar_asignacion(NEW.asignacion_id)
 THEN RAISE EXCEPTION 'Sin permiso para vincular tarea'; END IF;
 INSERT INTO public.portal2027_tareas_desglose(tarea_id,evaluacion_id)
 VALUES(NEW.id,v_eval) ON CONFLICT(tarea_id) DO NOTHING RETURNING grupo INTO v_grupo;
 IF v_grupo IS NOT NULL THEN
  INSERT INTO public.portal2027_registros_semana(evaluacion_id,matricula_id,tipo,descripcion,grupo)
  SELECT v_eval,ma.id,'Tarea',left(NEW.titulo,120),v_grupo
  FROM public.portal2027_asignaciones a
  JOIN public.portal2027_salones s ON s.id=a.salon_id
  JOIN public.portal2027_matriculas ma ON ma.salon_id=a.salon_id AND ma.anio_id=s.anio_id
  WHERE a.id=NEW.asignacion_id
  ON CONFLICT(evaluacion_id,grupo,matricula_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_vincular_tarea_desglose() FROM PUBLIC,anon,authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
