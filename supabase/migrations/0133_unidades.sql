-- Requiere las migraciones de Portal 2027 hasta 0132.
begin;
alter table public.portal2027_plan_clases add column if not exists inicio_unidad date, add column if not exists fin_unidad date;
alter table public.portal2027_tareas add column if not exists orden_presentacion integer;
update storage.buckets set allowed_mime_types=array(select distinct unnest(allowed_mime_types||array['audio/mpeg','video/mp4','video/quicktime','video/webm','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation']))
where id='portal2027-materiales' and allowed_mime_types is not null;

create or replace function public.portal2027_base_unidad(n integer) returns integer language sql immutable strict as $$
 select case when n between 2 and 11 then n-n%2 else n end
$$;

-- El calendario semanal de asistencia queda intacto.
create or replace function public.portal2027_destinos_unidad(p_clase uuid)
returns setof public.portal2027_plan_clases language plpgsql security definer set search_path=public,pg_temp as $$
declare origen portal2027_plan_clases; destino uuid;
begin
 select * into strict origen from portal2027_plan_clases where id=p_clase and eliminada_en is null;
 if portal2027_puede_editar_asignacion(origen.asignacion_id) is not true then raise exception 'Sin permiso'; end if;
 for destino in select origen.asignacion_id union select portal2027_tarea_septimo_destinos(origen.asignacion_id) loop
   if portal2027_puede_editar_asignacion(destino) is not true or portal2027_trimestre_cerrado(destino,origen.trimestre_id) then raise exception 'Grupo cerrado o sin permiso'; end if;
   return query select c.* from portal2027_plan_clases c where c.asignacion_id=destino and c.trimestre_id=origen.trimestre_id
    and portal2027_base_unidad(c.numero)=portal2027_base_unidad(origen.numero) and c.eliminada_en is null;
   if not found then raise exception 'Falta la clase en un salón relacionado'; end if;
 end loop;
end $$;
revoke all on function public.portal2027_destinos_unidad(uuid) from public,anon,authenticated;

create or replace function public.portal2027_editar_unidad(p_clase uuid,p_tema text,p_inicio date,p_fin date)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if coalesce(length(trim(p_tema)),0) not between 1 and 120 or p_inicio is null or p_fin is null or p_fin<p_inicio then raise exception 'Tema o fechas inválidos'; end if;
 update portal2027_plan_clases set tema=trim(p_tema),inicio_unidad=p_inicio,fin_unidad=p_fin,version=version+1,actualizado_en=now()
 where id in(select id from portal2027_destinos_unidad(p_clase));
end $$;
create or replace function public.portal2027_visibilidad_clase(p_clase uuid,p_visible boolean)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if p_visible is null then raise exception 'Falta visibilidad'; end if;
 update portal2027_plan_clases set visible_estudiantes=p_visible,version=version+1,actualizado_en=now()
 where id in(select id from portal2027_destinos_unidad(p_clase));
end $$;

create or replace function public.portal2027_editar_recurso(p_id uuid,p_titulo text,p_descripcion text,p_enlace text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare m portal2027_materiales;
begin
 select * into strict m from portal2027_materiales where id=p_id and eliminado_en is null for update;
 if portal2027_puede_editar_asignacion(m.asignacion_id) is not true or portal2027_trimestre_cerrado(m.asignacion_id,m.trimestre_id) then raise exception 'Sin permiso'; end if;
 if coalesce(length(trim(p_titulo)),0) not between 1 and 120 or length(p_descripcion)>2000 or (p_enlace is not null and p_enlace !~* '^https?://[^[:space:]]+$') or (m.enlace is not null and p_enlace is null) then raise exception 'Revise el material'; end if;
 update portal2027_materiales set titulo=trim(p_titulo),descripcion=nullif(trim(p_descripcion),''),enlace=p_enlace where id=p_id;
end $$;

create or replace function public.portal2027_orden_unidad(p_clase uuid,p_tipo text,p_ids uuid[])
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare origen uuid; locales uuid[]; destinos uuid[]; cantidad int;
begin
 select asignacion_id into strict origen from portal2027_plan_clases where id=p_clase;
 select array_agg(id),array_agg(id) filter(where asignacion_id=origen) into destinos,locales from portal2027_destinos_unidad(p_clase);
 if coalesce(cardinality(p_ids),0)=0 or cardinality(p_ids)<>(select count(distinct x) from unnest(p_ids) u(x)) then raise exception 'Lista inválida'; end if;
 if p_tipo='material' then
   select count(*) into cantidad from portal2027_materiales where clase_id=any(locales) and eliminado_en is null;
   update portal2027_materiales m set orden_presentacion=u.pos::integer from unnest(p_ids) with ordinality u(id,pos)
   where m.id=u.id and m.clase_id=any(locales) and m.eliminado_en is null;
 elsif p_tipo='tarea' then
   select count(*) into cantidad from portal2027_tareas where clase_id=any(locales) and eliminada_en is null;
   update portal2027_tareas t set orden_presentacion=u.pos::integer from unnest(p_ids) with ordinality u(id,pos)
   where t.id=u.id and t.clase_id=any(locales) and t.eliminada_en is null;
 else raise exception 'Tipo inválido'; end if;
 if cantidad<>cardinality(p_ids) or cantidad<>(case when p_tipo='tarea' then
 (select count(*) from portal2027_tareas where id=any(p_ids) and clase_id=any(locales) and eliminada_en is null)
 else (select count(*) from portal2027_materiales where id=any(p_ids) and clase_id=any(locales) and eliminado_en is null) end)
 then raise exception 'Recargue la clase antes de ordenar'; end if;
 if p_tipo='tarea' then
   update portal2027_tareas b set orden_presentacion=a.orden_presentacion from portal2027_tareas a
    where a.id=any(p_ids) and b.clase_id=any(destinos) and b.asignacion_id<>origen and b.eliminada_en is null
    and (a.tarea_compartida=b.tarea_compartida or a.juego_compartido=b.juego_compartido or
     (a.instrucciones like 'FICHA2027:%' and b.instrucciones like 'FICHA2027:%'));
 end if;
end $$;

-- Usar la matrícula y los filtros de publicación vigentes.
create or replace function public.portal2027_mis_unidades(p_trimestre uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare datos jsonb:=portal2027_mis_clases(p_trimestre); salida jsonb;
begin
 select coalesce(jsonb_agg(m || jsonb_build_object(
 'plan',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'numero',c.numero,'tema',c.tema,'fecha_inicio',c.fecha_inicio,'fecha_fin',c.fecha_fin,'inicio_unidad',c.inicio_unidad,'fin_unidad',c.fin_unidad) order by c.numero)
 from portal2027_plan_clases c where c.asignacion_id=(m->>'asignacion_id')::uuid and c.trimestre_id=p_trimestre and c.visible_estudiantes and c.eliminada_en is null),'[]'::jsonb),
 'tareas',coalesce((select jsonb_agg(x||jsonb_build_object('orden_presentacion',t.orden_presentacion)) from jsonb_array_elements(m->'tareas') v(x) join portal2027_tareas t on t.id=(x->>'id')::uuid),'[]'::jsonb)
 ) order by pos),'[]'::jsonb) into salida from jsonb_array_elements(datos->'materias') with ordinality s(m,pos);
 return jsonb_set(datos,'{materias}',salida);
end $$;

-- Acceso docente para generar preguntas a partir de cualquier PDF de la unidad.
create or replace function public.portal2027_pdf_unidad(p_clase uuid) returns setof public.portal2027_materiales
language sql stable security definer set search_path=public,pg_temp as $$
 select m.* from portal2027_plan_clases p join portal2027_plan_clases c on c.asignacion_id=p.asignacion_id and c.trimestre_id=p.trimestre_id and portal2027_base_unidad(c.numero)=portal2027_base_unidad(p.numero)
 join portal2027_materiales m on m.clase_id=c.id and m.asignacion_id=c.asignacion_id and m.trimestre_id=c.trimestre_id
 where p.id=p_clase and portal2027_puede_editar_asignacion(p.asignacion_id) and p.eliminada_en is null and c.eliminada_en is null and m.eliminado_en is null and m.archivo_nombre ~* '\.pdf$' order by m.orden_presentacion,m.creado_en
$$;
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
 JOIN public.portal2027_plan_clases c ON c.asignacion_id=b.id AND c.trimestre_id=p.trimestre_id AND c.numero=p.numero AND c.eliminada_en IS NULL
 WHERE a.id=NEW.asignacion_id
 LOOP
 IF public.portal2027_trimestre_cerrado(destino.asignacion,NEW.trimestre_id) THEN
 RAISE EXCEPTION 'Un grupo relacionado tiene el trimestre cerrado';
 END IF;
 IF auth.uid() IS NOT NULL AND NOT public.portal2027_puede_editar_asignacion(destino.asignacion) THEN
 RAISE EXCEPTION 'Sin permiso en un grupo relacionado';
 END IF;
 INSERT INTO public.portal2027_materiales
 (asignacion_id,trimestre_id,clase_id,titulo,descripcion,archivo_ruta,archivo_nombre,publicado,eliminado_en,creado_por,creado_en,enlace,material_compartido,orden_presentacion)
 VALUES (destino.asignacion,NEW.trimestre_id,destino.clase,NEW.titulo,NEW.descripcion,NEW.archivo_ruta,NEW.archivo_nombre,NEW.publicado,NEW.eliminado_en,NEW.creado_por,NEW.creado_en,NEW.enlace,NEW.material_compartido,NEW.orden_presentacion)
 ON CONFLICT (material_compartido,asignacion_id) WHERE material_compartido IS NOT NULL
 DO UPDATE SET titulo=EXCLUDED.titulo,descripcion=EXCLUDED.descripcion,publicado=EXCLUDED.publicado,eliminado_en=EXCLUDED.eliminado_en,clase_id=EXCLUDED.clase_id,enlace=EXCLUDED.enlace,orden_presentacion=EXCLUDED.orden_presentacion;
 END LOOP;
 RETURN NEW;
END $$;

-- Reutilizar la columna preparada en planificación antes de crear otra.
create or replace function public.portal2027_columna_unidad(p_asig uuid,p_trim uuid,p_num int,p_cat text,p_titulo text)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare ev uuid;
begin
 if portal2027_puede_editar_asignacion(p_asig) is not true or portal2027_trimestre_cerrado(p_asig,p_trim) or p_cat not in ('ejercicio_escrito','examen') then raise exception 'Evaluación no disponible'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_asig::text||p_trim::text||p_cat,0));
 select e.id into ev from portal2027_evaluaciones e where e.asignacion_id=p_asig and e.trimestre_id=p_trim and e.categoria=p_cat and e.eliminada_en is null and not e.bloqueada
 and (p_cat='examen' or e.tema='Ejercicio '||least(5,p_num/2) or e.tema like 'Ejercicio '||least(5,p_num/2)||' · %')
 and not exists(select 1 from portal2027_tareas where evaluacion_id=e.id)
 and not exists(select 1 from portal2027_notas where evaluacion_id=e.id and valor is not null)
 order by e.orden limit 1;
 if ev is null then
   if p_cat='examen' and exists(select 1 from portal2027_evaluaciones where asignacion_id=p_asig and trimestre_id=p_trim and categoria='examen' and eliminada_en is null) then raise exception 'El examen ya está ocupado o bloqueado'; end if;
   ev:=portal2027_crear_evaluacion(p_asig,p_trim,p_cat,left(p_titulo,120),'');
 end if;
 return ev;
end $$;
revoke all on function public.portal2027_columna_unidad(uuid,uuid,int,text,text) from public,anon,authenticated;

create or replace function public.portal2027_nueva_actividad(p_clase uuid,p_titulo text,p_instrucciones text,p_fecha_limite timestamptz,p_escrito boolean)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare c portal2027_plan_clases; ev uuid; tarea uuid;
begin
 select * into strict c from portal2027_plan_clases where id=p_clase and eliminada_en is null;
 if portal2027_puede_editar_asignacion(c.asignacion_id) is not true or portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Clase no disponible'; end if;
 if c.numero in(12,13) or p_escrito then
   ev:=portal2027_columna_unidad(c.asignacion_id,c.trimestre_id,c.numero,case when c.numero=13 then 'examen' else 'ejercicio_escrito' end,p_titulo);
 end if;
 tarea:=portal2027_crear_tarea_clase(c.asignacion_id,c.trimestre_id,p_titulo,p_instrucciones,p_fecha_limite,ev,true,c.id);
 perform portal2027_definir_ambito_tarea(tarea,'casa');
 return tarea;
end $$;
revoke all on function public.portal2027_nueva_actividad(uuid,text,text,timestamptz,boolean) from public,anon;
grant execute on function public.portal2027_nueva_actividad(uuid,text,text,timestamptz,boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.portal2027_marcar_tarea_septimo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF pg_trigger_depth()>1 THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.tarea_compartida IS NOT NULL THEN
   IF NEW.clase_id IS DISTINCT FROM OLD.clase_id OR NEW.evaluacion_id IS DISTINCT FROM OLD.evaluacion_id THEN
     RAISE EXCEPTION 'La tarea compartida conserva su clase y tipo de evaluación. Cree otra tarea si desea cambiarlos';
   END IF;
   RETURN NEW;
 END IF;
 IF NEW.tarea_compartida IS NULL AND NEW.clase_id IS NOT NULL AND (NEW.evaluacion_id IS NULL OR EXISTS(SELECT 1 FROM portal2027_evaluaciones WHERE id=NEW.evaluacion_id AND categoria in ('ejercicio_escrito','examen') AND asignacion_id=NEW.asignacion_id))
    AND NEW.eliminada_en IS NULL AND coalesce(NEW.instrucciones,'') NOT LIKE 'DUELO2027:%' AND coalesce(NEW.instrucciones,'') NOT LIKE 'FICHA2027:%'
    AND (TG_OP='INSERT' OR OLD.clase_id IS NULL)
    AND EXISTS(SELECT 1 FROM portal2027_tarea_septimo_destinos(NEW.asignacion_id) AS f(d) WHERE d<>NEW.asignacion_id) THEN
   NEW.tarea_compartida:=gen_random_uuid();
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.portal2027_replicar_tarea_septimo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE propia uuid; destino uuid; clase uuid; copia uuid; num integer; cambio boolean;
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
     propia:=null;
     IF NEW.evaluacion_id IS NOT NULL THEN
       propia:=portal2027_columna_unidad(destino,NEW.trimestre_id,num,(select categoria::text from portal2027_evaluaciones where id=NEW.evaluacion_id),NEW.titulo);
     END IF;
     INSERT INTO portal2027_tareas(evaluacion_id,asignacion_id,trimestre_id,clase_id,titulo,instrucciones,fecha_limite,publicada,ambito,rubrica,tarea_compartida,creado_por)
     VALUES(propia,destino,NEW.trimestre_id,clase,NEW.titulo,NEW.instrucciones,NEW.fecha_limite,NEW.publicada,NEW.ambito,NEW.rubrica,NEW.tarea_compartida,NEW.creado_por)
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

-- Una columna por tarea evaluable, incluso si llega de otro salón.
create or replace function public.portal2027_vincular_tarea_desglose()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare ev uuid; g uuid; previo uuid; tipo_reg text;
begin
 if new.clase_id is null and tg_op='INSERT' then return new; end if;
 select evaluacion_id,grupo into previo,g from portal2027_tareas_desglose where tarea_id=new.id;
 if new.eliminada_en is null and new.clase_id is not null and new.evaluacion_id is null and coalesce(new.instrucciones,'') not like 'DUELO2027: PRACTICA%' then
   select c.evaluacion_id into ev from portal2027_plan_clases c where c.id=new.clase_id and c.asignacion_id=new.asignacion_id and c.trimestre_id=new.trimestre_id and c.eliminada_en is null;
   if ev is null and exists(select 1 from portal2027_plan_clases where id=new.clase_id and numero between 1 and 11) then
     perform portal2027_asegurar_semanas_plan_interna(new.asignacion_id,new.trimestre_id);
     select evaluacion_id into ev from portal2027_plan_clases where id=new.clase_id;
     if ev is null then raise exception 'Falta la apreciación de la clase'; end if;
   end if;
 end if;
 if previo is null and ev is null then return new; end if;
 if auth.uid() is not null and portal2027_puede_editar_asignacion(new.asignacion_id) is not true then raise exception 'Sin permiso para vincular'; end if;
 if portal2027_trimestre_cerrado(new.asignacion_id,new.trimestre_id) or exists(select 1 from portal2027_evaluaciones where id in(previo,ev) and bloqueada) then raise exception 'Evaluación bloqueada'; end if;
 if previo is not null and previo is distinct from ev then
   if exists(select 1 from portal2027_registros_semana where evaluacion_id=previo and grupo=g and valor is not null) then raise exception 'Hay notas registradas'; end if;
   delete from portal2027_registros_semana where evaluacion_id=previo and grupo=g and valor is null;
   delete from portal2027_tareas_desglose where tarea_id=new.id;
 end if;
 if ev is null then return new; end if;
 if not exists(select 1 from portal2027_evaluaciones where id=ev and asignacion_id=new.asignacion_id and trimestre_id=new.trimestre_id and categoria='apreciacion' and eliminada_en is null) then raise exception 'Apreciación inválida'; end if;
 insert into portal2027_tareas_desglose(tarea_id,evaluacion_id) values(new.id,ev) on conflict(tarea_id) do nothing;
 select grupo into strict g from portal2027_tareas_desglose where tarea_id=new.id and evaluacion_id=ev;
 tipo_reg:=case when new.ambito='casa' then 'Tarea en casa' else 'Tarea en salón' end;
 insert into portal2027_registros_semana(evaluacion_id,matricula_id,tipo,descripcion,grupo)
 select ev,ma.id,tipo_reg,left(new.titulo,120),g from portal2027_asignaciones a join portal2027_salones s on s.id=a.salon_id join portal2027_matriculas ma on ma.salon_id=s.id and ma.anio_id=s.anio_id where a.id=new.asignacion_id
 on conflict(evaluacion_id,grupo,matricula_id) do nothing;
 update portal2027_registros_semana set tipo=tipo_reg,descripcion=left(new.titulo,120),version=version+1,actualizado_en=now()
 where evaluacion_id=ev and grupo=g and (tipo is distinct from tipo_reg or descripcion is distinct from left(new.titulo,120));
 return new;
end $$;
drop trigger if exists portal2027_tarea_desglose_automatico on public.portal2027_tareas;
create trigger portal2027_tarea_desglose_automatico after insert or update of titulo,ambito,clase_id,evaluacion_id,eliminada_en,instrucciones on public.portal2027_tareas for each row execute function public.portal2027_vincular_tarea_desglose();
revoke all on function public.portal2027_vincular_tarea_desglose(), public.portal2027_marcar_tarea_septimo(),public.portal2027_replicar_tarea_septimo(),public.portal2027_material_replicar_0131() from public,anon,authenticated;
revoke all on function public.portal2027_editar_unidad(uuid,text,date,date) from public,anon;
grant execute on function public.portal2027_editar_unidad(uuid,text,date,date) to authenticated;
revoke all on function public.portal2027_visibilidad_clase(uuid,boolean) from public,anon;
grant execute on function public.portal2027_visibilidad_clase(uuid,boolean) to authenticated;
revoke all on function public.portal2027_editar_recurso(uuid,text,text,text) from public,anon;
grant execute on function public.portal2027_editar_recurso(uuid,text,text,text) to authenticated;
revoke all on function public.portal2027_orden_unidad(uuid,text,uuid[]) from public,anon;
grant execute on function public.portal2027_orden_unidad(uuid,text,uuid[]) to authenticated;
revoke all on function public.portal2027_mis_unidades(uuid) from public,anon;
grant execute on function public.portal2027_mis_unidades(uuid) to authenticated;
revoke all on function public.portal2027_pdf_unidad(uuid) from public,anon;
grant execute on function public.portal2027_pdf_unidad(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
