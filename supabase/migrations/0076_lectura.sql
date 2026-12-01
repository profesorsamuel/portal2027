begin;
-- Lecturas identificadas por encabezado reservado en instrucciones: LECTURA:120\ntexto.
alter table public.portal2027_entregas drop constraint if exists portal2027_entregas_archivos_lista;
alter table public.portal2027_entregas add constraint portal2027_entregas_archivos_lista check (jsonb_typeof(archivos)='array' and (jsonb_array_length(archivos) between 1 and 15 or (archivos='[]'::jsonb and archivo_ruta='' and archivo_nombre='Lectura automática')));
create or replace function public.portal2027_guardar_lectura(p_tarea uuid,p_seg numeric,p_leidas integer,p_correctas integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare t record; v record; r record; n record; mat uuid; meta integer; total integer; nota numeric; promedio numeric; nid uuid; anterior numeric; detalle text;
begin
 if auth.uid() is null then raise exception 'Inicie sesión'; end if;
 select * into t from portal2027_tareas where id=p_tarea for update;
 if not found or not t.publicada or t.eliminada_en is not null or t.instrucciones !~ '^LECTURA:[0-9]+\n' then raise exception 'Lectura no disponible'; end if;
 if not exists(select 1 from portal2027_plan_clases where id=t.clase_id and visible_estudiantes and eliminada_en is null) then raise exception 'Clase no disponible'; end if;
 mat:=portal2027_mi_matricula_en_asignacion(t.asignacion_id);
 if mat is null then raise exception 'Sin permiso'; end if;
 if portal2027_trimestre_cerrado(t.asignacion_id,t.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
 select * into n from portal2027_entregas where tarea_id=t.id and matricula_id=mat;
 if found then if n.archivo_nombre='Lectura automática' then return jsonb_build_object('nota',n.nota_profesor,'detalle',n.comentario); end if; raise exception 'Ya existe una entrega'; end if;
 meta:=split_part(split_part(t.instrucciones,E'\n',1),':',2)::integer;
 total:=cardinality(regexp_split_to_array(trim(substr(t.instrucciones,strpos(t.instrucciones,E'\n')+1)), '\s+'));
 if meta not between 30 and 300 or p_seg is null or p_seg not between 2 and 3600 or p_leidas is null or p_correctas is null or p_leidas not between 1 and total or p_correctas not between 1 and p_leidas then raise exception 'Medición inválida'; end if;
 nota:=round(1+4*(0.6*least(1,p_correctas*60/p_seg/meta)+0.4*p_correctas::numeric/p_leidas),1);
 select e.id, d.grupo,e.bloqueada,e.eliminada_en into v from portal2027_tareas_desglose d join portal2027_evaluaciones e on e.id=d.evaluacion_id where d.tarea_id=t.id and e.asignacion_id=t.asignacion_id and e.trimestre_id=t.trimestre_id for update of e;
 if not found or v.bloqueada or v.eliminada_en is not null then raise exception 'Desglose no disponible'; end if;
 select * into r from portal2027_registros_semana where evaluacion_id=v.id and grupo=v.grupo and matricula_id=mat for update;
 if not found or r.valor is not null then raise exception 'Registro no disponible o ya calificado'; end if;
 update portal2027_registros_semana set valor=nota,version=version+1,actualizado_en=now(),actualizado_por=auth.uid() where id=r.id;
 insert into portal2027_historial_registros_semana(registro_id,evaluacion_id,matricula_id,accion,anterior,nuevo,version) values(r.id,v.id,mat,'editar',jsonb_build_object('valor',r.valor),jsonb_build_object('valor',nota),r.version+1);
 select round(avg(valor),2) into promedio from portal2027_registros_semana where evaluacion_id=v.id and matricula_id=mat and valor is not null;
 select * into n from portal2027_notas where evaluacion_id=v.id and matricula_id=mat for update;
 if not found then
 insert into portal2027_notas(evaluacion_id,matricula_id,valor,actualizado_por) values(v.id,mat,promedio,auth.uid()) returning id into nid;
 insert into portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_nuevo,version,motivo) values(nid,v.id,mat,promedio,1,'Lectura automática');
 elsif not n.nota_manual and n.valor is distinct from promedio then
 update portal2027_notas set valor=promedio,version=version+1,actualizado_por=auth.uid(),actualizado_en=now() where id=n.id;
 insert into portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo) values(n.id,v.id,mat,n.valor,promedio,n.version+1,'Lectura automática');
 end if;
 detalle:=format('Nota: %s / 5 · %s palabras correctas/min · %s de %s correctas · %s segundos',nota,round(p_correctas*60/p_seg),p_correctas,p_leidas,round(p_seg));
 insert into portal2027_entregas(tarea_id,matricula_id,archivo_ruta,archivo_nombre,archivos,comentario,estado,nota_profesor,revisada_en,tardia) values(t.id,mat,'','Lectura automática','[]',detalle,'revisada',nota,now(),coalesce(now()>t.fecha_limite,false));
 return jsonb_build_object('nota',nota,'detalle',detalle);
end $$;
revoke all on function public.portal2027_guardar_lectura(uuid,numeric,integer,integer) from public,anon;
grant execute on function public.portal2027_guardar_lectura(uuid,numeric,integer,integer) to authenticated;
notify pgrst,'reload schema';
commit;
