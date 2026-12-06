begin;
CREATE OR REPLACE FUNCTION public.duelo_guardar_intento(p_code text, p_duelo uuid, p_uid uuid, p_aciertos integer)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t record; v record; r record; n record; mat uuid; nota numeric; mejor numeric; promedio numeric; nid uuid; partida jsonb; idx integer; total integer; turnos integer;
begin
 select ta.* into t from duelo_salas s join portal2027_tareas ta on ta.id=s.tarea where s.code=p_code and s.owner=auth.uid() and ta.eliminada_en is null and ta.publicada;
 if not found or not portal2027_puede_editar_asignacion(t.asignacion_id) then raise exception 'Sin permiso o resultado inválido'; end if;
 select x into partida from duelo_salas s cross join lateral jsonb_array_elements(s.state->'duels') x where s.code=p_code and s.owner=auth.uid() and x->>'id'=p_duelo::text;
 if partida is null or coalesce((partida->>'completo')::boolean,false)=false then raise exception 'Duelo no completado'; end if;
 idx:=case when partida->'peers'->>0=p_uid::text then 0 when partida->'peers'->>1=p_uid::text then 1 else null end;
 total:=coalesce((partida->>'total')::integer,12);
 turnos:=total/2+case when total%2=1 and idx=coalesce((partida->>'inicio')::integer,0) then 1 else 0 end;
 if idx is null or total not between 5 and 200 or p_aciertos is null or p_aciertos not between 0 and turnos or p_aciertos is distinct from (partida->'aciertos'->>idx)::integer then raise exception 'Resultado inválido'; end if;
 if portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
 select m.id into mat from portal2027_matriculas m join portal2027_estudiantes e on e.id=m.estudiante_id join portal2027_asignaciones a on a.salon_id=m.salon_id join portal2027_trimestres tr on tr.anio_id=m.anio_id where e.usuario_id=p_uid and a.id=t.asignacion_id and tr.id=t.trimestre_id;
 if mat is null or not exists(select 1 from duelo_jugadores where code=p_code and uid=p_uid) then raise exception 'Estudiante no pertenece al grupo'; end if;
 select e.id,d.grupo,e.bloqueada,e.eliminada_en,e.semana into v from portal2027_tareas_desglose d join portal2027_evaluaciones e on e.id=d.evaluacion_id where d.tarea_id=t.id and e.asignacion_id=t.asignacion_id and e.trimestre_id=t.trimestre_id for update of e;
 if not found or v.bloqueada or v.eliminada_en is not null then raise exception 'Desglose no disponible'; end if;
 select * into r from portal2027_registros_semana where evaluacion_id=v.id and grupo=v.grupo and matricula_id=mat for update;
 if not found then raise exception 'Registro no disponible'; end if;
 nota:=round(1+4*p_aciertos/turnos::numeric,1);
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
end $function$
;
commit;
