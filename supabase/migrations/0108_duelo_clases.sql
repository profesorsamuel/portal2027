begin;
create table if not exists public.duelo_bancos(tarea uuid primary key references portal2027_tareas(id), preguntas jsonb not null);
alter table public.duelo_bancos enable row level security;
create table if not exists public.duelo_intentos(tarea uuid references duelo_bancos(tarea), duelo uuid, matricula uuid references portal2027_matriculas(id), nota numeric(3,1) not null, creado timestamptz default now(), primary key(tarea,duelo,matricula));
alter table public.duelo_intentos enable row level security;
alter table public.duelo_salas add column if not exists tarea uuid references duelo_bancos(tarea);
create or replace function public.duelo_crear_juego(p_clase uuid,p_titulo text,p_preguntas jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare c record; t uuid; q jsonb;
begin
 select * into c from portal2027_plan_clases where id=p_clase and eliminada_en is null;
 if not found or not portal2027_puede_editar_asignacion(c.asignacion_id) then raise exception 'Sin permiso'; end if;
 if jsonb_typeof(p_preguntas) is distinct from 'array' or jsonb_array_length(p_preguntas) not between 12 and 200 then raise exception 'Se requieren 12 a 200 preguntas'; end if;
 for q in select value from jsonb_array_elements(p_preguntas) loop
 if coalesce(length(trim(q->>'text')),0)=0 or jsonb_typeof(q->'options') is distinct from 'array' or jsonb_array_length(q->'options')<>4 or not coalesce((q->'options') ? (q->>'correct'),false) then raise exception 'Pregunta inválida'; end if;
 end loop;
 t:=portal2027_crear_tarea_clase(c.asignacion_id,c.trimestre_id,p_titulo,'DUELO2027: Juego por turnos. Se conserva la mejor nota.',null,null,true,c.id);
 perform portal2027_definir_ambito_tarea(t,'salon');
 insert into duelo_bancos values(t,p_preguntas); return t;
end $$;
create or replace function public.duelo_banco(p_tarea uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare b jsonb;
begin select preguntas into b from duelo_bancos j join portal2027_tareas t on t.id=j.tarea where j.tarea=p_tarea and t.eliminada_en is null and portal2027_puede_editar_asignacion(t.asignacion_id); if not found then raise exception 'Sin permiso'; end if; return b; end $$;
create or replace function public.duelo_guardar_intento(p_code text,p_duelo uuid,p_uid uuid,p_aciertos integer) returns numeric language plpgsql security definer set search_path=public as $$
declare t record; v record; r record; n record; mat uuid; nota numeric; mejor numeric; promedio numeric; nid uuid;
begin
 select ta.* into t from duelo_salas s join portal2027_tareas ta on ta.id=s.tarea where s.code=p_code and s.owner=auth.uid() and ta.eliminada_en is null and ta.publicada;
 if not found or not portal2027_puede_editar_asignacion(t.asignacion_id) or p_aciertos not between 0 and 6 then raise exception 'Sin permiso o resultado inválido'; end if;
 if portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
 select m.id into mat from portal2027_matriculas m join portal2027_estudiantes e on e.id=m.estudiante_id join portal2027_asignaciones a on a.salon_id=m.salon_id join portal2027_trimestres tr on tr.anio_id=m.anio_id where e.usuario_id=p_uid and a.id=t.asignacion_id and tr.id=t.trimestre_id;
 if mat is null or not exists(select 1 from duelo_jugadores where code=p_code and uid=p_uid) then raise exception 'Estudiante no pertenece al grupo'; end if;
 select e.id,d.grupo,e.bloqueada,e.eliminada_en,e.semana into v from portal2027_tareas_desglose d join portal2027_evaluaciones e on e.id=d.evaluacion_id where d.tarea_id=t.id and e.asignacion_id=t.asignacion_id and e.trimestre_id=t.trimestre_id for update of e;
 if not found or v.bloqueada or v.eliminada_en is not null then raise exception 'Desglose no disponible'; end if;
 select * into r from portal2027_registros_semana where evaluacion_id=v.id and grupo=v.grupo and matricula_id=mat for update;
 if not found then raise exception 'Registro no disponible'; end if;
 nota:=round(1+4*p_aciertos/6.0,1);
 insert into duelo_intentos(tarea,duelo,matricula,nota) values(t.id,p_duelo,mat,nota) on conflict do nothing;
 select max(i.nota) into mejor from duelo_intentos i where i.tarea=t.id and i.matricula=mat;
 mejor:=greatest(mejor,r.valor);
 if r.valor is distinct from mejor then
 update portal2027_registros_semana set valor=mejor,version=version+1,actualizado_en=now(),actualizado_por=auth.uid() where id=r.id;
 insert into portal2027_historial_registros_semana(registro_id,evaluacion_id,matricula_id,accion,anterior,nuevo,version) values(r.id,v.id,mat,'editar',jsonb_build_object('valor',r.valor),jsonb_build_object('valor',mejor),r.version+1);
 end if;
 select round(avg(componentes.nota),2) into promedio from (select greatest(1,avg(valor)) nota from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null group by case when tipo in ('Tarea','Tarea en salón') then 'Tarea en salón' else tipo end) componentes;
 if v.semana=1 then select round(avg(valor),2) into promedio from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null; end if;
 select * into n from portal2027_notas where evaluacion_id=v.id and matricula_id=mat for update;
 if not found then insert into portal2027_notas(evaluacion_id,matricula_id,valor,actualizado_por) values(v.id,mat,promedio,auth.uid()) returning id into nid; insert into portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_nuevo,version,motivo) values(nid,v.id,mat,promedio,1,'Duelo científico');
 elsif not n.nota_manual and n.valor is distinct from promedio then update portal2027_notas set valor=promedio,version=version+1,actualizado_por=auth.uid(),actualizado_en=now() where id=n.id; insert into portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo) values(n.id,v.id,mat,n.valor,promedio,n.version+1,'Duelo científico'); end if;
 return mejor;
end $$;
revoke all on function public.duelo_crear_juego(uuid,text,jsonb),public.duelo_banco(uuid),public.duelo_guardar_intento(text,uuid,uuid,integer) from public,anon;
grant execute on function public.duelo_crear_juego(uuid,text,jsonb),public.duelo_banco(uuid),public.duelo_guardar_intento(text,uuid,uuid,integer) to authenticated;
commit;
