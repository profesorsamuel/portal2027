-- 0105: Práctica con chatbot (tarea en casa evaluada automáticamente).
-- Ejecutar DESPUÉS de 0104. SQL no probado en Supabase: revíselo antes de aplicarlo.
-- Una "práctica" es una tarea en casa cuyas instrucciones empiezan con PRACTICA:<meta>\n
-- (igual que la lectura evaluada usa LECTURA:<meta>\n). La meta es el número mínimo de
-- preguntas bien contestadas (30 por defecto). Al alcanzarla, el servidor calcula la nota de 1 a 5
-- y la guarda como "Tarea en casa" de la apreciación de la semana (misma ruta que la lectura).
-- Quien cuenta las respuestas es la Edge Function portal2027-practica-chat (service_role);
-- el navegador nunca envía la nota ni los conteos.
begin;

-- 1) Estado de cada práctica por estudiante. Solo la Edge Function lo escribe.
create table if not exists public.portal2027_practica_sesiones (
  tarea_id        uuid not null references public.portal2027_tareas(id) on delete cascade,
  matricula_id    uuid not null references public.portal2027_matriculas(id) on delete cascade,
  respondidas     integer not null default 0 check (respondidas >= 0),
  correctas       integer not null default 0 check (correctas >= 0),
  parciales       integer not null default 0 check (parciales >= 0),
  pregunta_actual jsonb,                                  -- incluye la respuesta modelo; el navegador no la recibe
  previas         jsonb not null default '[]'::jsonb,     -- enunciados ya usados, para no repetir
  completada      boolean not null default false,
  nota            numeric(3,1) check (nota is null or (nota >= 1 and nota <= 5)),
  detalle         text not null default '',
  bloqueado_hasta timestamptz,                            -- evita dos respuestas simultáneas
  ultima_en       timestamptz not null default now(),
  creado_en       timestamptz not null default now(),
  primary key (tarea_id, matricula_id),
  check (correctas + parciales <= respondidas)
);
alter table public.portal2027_practica_sesiones add column if not exists consultas integer not null default 0;
alter table public.portal2027_practica_sesiones add column if not exists dialogo jsonb not null default '[]'::jsonb;
alter table public.portal2027_practica_sesiones enable row level security;
revoke all on public.portal2027_practica_sesiones from public, anon, authenticated;
grant select, insert, update on public.portal2027_practica_sesiones to service_role;

-- 2) Toda práctica es una tarea en casa (igual que la lectura).
create or replace function public.portal2027_lectura_ambito() returns trigger language plpgsql set search_path=public as $$
begin
 if NEW.instrucciones ~ '^(LECTURA|PRACTICA):[0-9]+\n' then NEW.ambito := 'casa'; end if;
 return NEW;
end $$;
update public.portal2027_tareas set ambito='casa' where instrucciones ~ '^PRACTICA:[0-9]+\n' and ambito <> 'casa';

-- 3) La entrega automática de la práctica no lleva archivos.
alter table public.portal2027_entregas drop constraint if exists portal2027_entregas_archivos_lista;
alter table public.portal2027_entregas add constraint portal2027_entregas_archivos_lista check (
  jsonb_typeof(archivos)='array' and (
    jsonb_array_length(archivos) between 1 and 15
    or (archivos='[]'::jsonb and archivo_ruta='' and archivo_nombre in ('Lectura automática','Práctica automática'))));

-- 4) Datos que la Edge Function necesita (se ejecuta con la sesión del estudiante).
create or replace function public.portal2027_practica_contexto(p_tarea uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare t record; c record; mat uuid; materia text; meta integer;
begin
 if auth.uid() is null then raise exception 'Inicie sesión'; end if;
 select * into t from portal2027_tareas where id=p_tarea;
 if not found or not t.publicada or t.eliminada_en is not null or t.instrucciones !~ '^PRACTICA:[0-9]+\n' then raise exception 'Práctica no disponible'; end if;
 select * into c from portal2027_plan_clases where id=t.clase_id and visible_estudiantes and eliminada_en is null;
 if not found then raise exception 'Clase no disponible'; end if;
 mat := portal2027_mi_matricula_en_asignacion(t.asignacion_id);
 if mat is null then raise exception 'Sin permiso'; end if;
 select mt.nombre into materia from portal2027_asignaciones a join portal2027_materias mt on mt.id=a.materia_id where a.id=t.asignacion_id;
 meta := split_part(split_part(t.instrucciones,E'\n',1),':',2)::integer;
 return jsonb_build_object('matricula_id',mat,'asignacion_id',t.asignacion_id,'clase_id',t.clase_id,'meta',meta,
   'titulo',t.titulo,'materia',materia,'clase_numero',c.numero,'clase_tema',c.tema,
   'enfoque',trim(substr(t.instrucciones,strpos(t.instrucciones,E'\n')+1)),
   'trimestre_cerrado',portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id));
end $$;
revoke all on function public.portal2027_practica_contexto(uuid) from public, anon;
grant execute on function public.portal2027_practica_contexto(uuid) to authenticated;

-- 5) Cierra la práctica: calcula la nota de 1 a 5 y la guarda en la apreciación de la semana.
-- Se ejecuta con la sesión del estudiante, pero solo procede si el servidor ya registró
-- al menos "meta" respuestas correctas. Mismo recorrido que portal2027_guardar_lectura.
create or replace function public.portal2027_guardar_practica(p_tarea uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare t record; v record; r record; n record; s record; mat uuid; meta integer; v_nota numeric; promedio numeric; nid uuid; v_detalle text;
begin
 if auth.uid() is null then raise exception 'Inicie sesión'; end if;
 select * into t from portal2027_tareas where id=p_tarea for update;
 if not found or not t.publicada or t.eliminada_en is not null or t.instrucciones !~ '^PRACTICA:[0-9]+\n' then raise exception 'Práctica no disponible'; end if;
 if not exists(select 1 from portal2027_plan_clases where id=t.clase_id and visible_estudiantes and eliminada_en is null) then raise exception 'Clase no disponible'; end if;
 mat := portal2027_mi_matricula_en_asignacion(t.asignacion_id);
 if mat is null then raise exception 'Sin permiso'; end if;
 if portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
 select * into s from portal2027_practica_sesiones where tarea_id=t.id and matricula_id=mat for update;
 if not found then raise exception 'No hay práctica iniciada'; end if;
 if s.completada then return jsonb_build_object('nota',s.nota,'detalle',s.detalle); end if;
 meta := split_part(split_part(t.instrucciones,E'\n',1),':',2)::integer;
 if s.correctas < meta or s.respondidas < s.correctas then raise exception 'Aún no alcanza la meta de la práctica'; end if;
 if exists(select 1 from portal2027_entregas where tarea_id=t.id and matricula_id=mat) then raise exception 'Ya existe una entrega'; end if;
 -- Nota: precisión sobre todo lo respondido (una respuesta parcial vale medio punto).
 v_nota := least(5, greatest(1, round(1 + 4 * (s.correctas + 0.5*s.parciales) / s.respondidas, 1)));
 select e.id, d.grupo, e.bloqueada, e.eliminada_en into v from portal2027_tareas_desglose d join portal2027_evaluaciones e on e.id=d.evaluacion_id where d.tarea_id=t.id and e.asignacion_id=t.asignacion_id and e.trimestre_id=t.trimestre_id for update of e;
 if not found or v.bloqueada or v.eliminada_en is not null then raise exception 'Desglose no disponible'; end if;
 select * into r from portal2027_registros_semana where evaluacion_id=v.id and grupo=v.grupo and matricula_id=mat for update;
 if not found or r.valor is not null then raise exception 'Registro no disponible o ya calificado'; end if;
 update portal2027_registros_semana set valor=v_nota,version=version+1,actualizado_en=now(),actualizado_por=auth.uid() where id=r.id;
 insert into portal2027_historial_registros_semana(registro_id,evaluacion_id,matricula_id,accion,anterior,nuevo,version) values(r.id,v.id,mat,'editar',jsonb_build_object('valor',r.valor),jsonb_build_object('valor',v_nota),r.version+1);
 -- Misma fórmula de apreciación vigente (0088/0100): promedio de componentes; la semana 1 promedia todo.
 select round(avg(componentes.nota),2) into promedio from (select greatest(1,avg(valor)) nota from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null group by case when tipo in ('Tarea','Tarea en salón') then 'Tarea en salón' else tipo end) componentes;
 if exists(select 1 from portal2027_evaluaciones where id=v.id and semana=1) then select round(avg(valor),2) into promedio from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null; end if;
 select * into n from portal2027_notas where evaluacion_id=v.id and matricula_id=mat for update;
 if not found then
  insert into portal2027_notas(evaluacion_id,matricula_id,valor,actualizado_por) values(v.id,mat,promedio,auth.uid()) returning id into nid;
  insert into portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_nuevo,version,motivo) values(nid,v.id,mat,promedio,1,'Práctica con chatbot');
 elsif not n.nota_manual and n.valor is distinct from promedio then
  update portal2027_notas set valor=promedio,version=version+1,actualizado_por=auth.uid(),actualizado_en=now() where id=n.id;
  insert into portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo) values(n.id,v.id,mat,n.valor,promedio,n.version+1,'Práctica con chatbot');
 end if;
 v_detalle := format('Nota: %s / 5 · %s correctas de %s respondidas%s',v_nota,s.correctas,s.respondidas,case when s.parciales>0 then format(' (%s parciales)',s.parciales) else '' end);
 insert into portal2027_entregas(tarea_id,matricula_id,archivo_ruta,archivo_nombre,archivos,comentario,estado,nota_profesor,revisada_en,tardia) values(t.id,mat,'','Práctica automática','[]',v_detalle,'revisada',v_nota,now(),coalesce(now()>t.fecha_limite,false));
 update portal2027_practica_sesiones set completada=true,nota=v_nota,detalle=v_detalle where tarea_id=t.id and matricula_id=mat;
 return jsonb_build_object('nota',v_nota,'detalle',v_detalle);
end $$;
revoke all on function public.portal2027_guardar_practica(uuid) from public, anon;
grant execute on function public.portal2027_guardar_practica(uuid) to authenticated;

notify pgrst,'reload schema';
commit;
