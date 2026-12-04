begin;
-- Una tarea real, con el mismo grupo de desglose que el formulario anterior.
create or replace function public.portal2027_sincronizar_ficha_tarea1(p_est uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare s record; x record; e record; n record; g uuid; tid uuid; v numeric; promedio numeric; nid uuid;
begin
 select * into s from public.portal2027_estudiantes where id=p_est;
 if not found then return; end if;
 v:=round(1+4.0/8*((nullif(trim(s.nombres),'') is not null and nullif(trim(s.apellidos),'') is not null)::int + coalesce(s.sexo in ('F','M'),false)::int + (s.fecha_nacimiento is not null and s.fecha_nacimiento<=current_date)::int + (nullif(trim(s.nombre_acudiente),'') is not null)::int + (nullif(trim(s.telefono_acudiente),'') is not null)::int + (nullif(trim(s.direccion),'') is not null)::int + (nullif(trim(s.foto_ruta),'') is not null)::int + (exists(select 1 from public.portal2027_cedulas_privadas where estudiante_id=p_est))::int),1);
 -- NULL sexo no debe anular el cálculo.
 if v is null then v:=1; end if;
 for x in select m.id mid,a.id aid,t.id trid,c.id cid from public.portal2027_matriculas m
 join public.portal2027_anios y on y.id=m.anio_id and y.anio=2027
 join public.portal2027_asignaciones a on a.salon_id=m.salon_id
 join public.portal2027_trimestres t on t.anio_id=m.anio_id and t.numero=1
 join public.portal2027_plan_clases c on c.asignacion_id=a.id and c.trimestre_id=t.id and c.numero=1 and c.eliminada_en is null
 where m.estudiante_id=p_est and m.estado='activo' order by a.id loop
 perform 1 from public.portal2027_asignaciones where id=x.aid for update;
 if public.portal2027_trimestre_cerrado(x.aid,x.trid) then continue; end if;
 perform public.portal2027_asegurar_semanas_plan_interna(x.aid,x.trid);
 select * into e from public.portal2027_evaluaciones where asignacion_id=x.aid and trimestre_id=x.trid and categoria='apreciacion' and semana=1 and eliminada_en is null for update;
 if not found or e.bloqueada then continue; end if;
 select id into tid from public.portal2027_tareas where asignacion_id=x.aid and trimestre_id=x.trid and titulo='Completar ficha del estudiante' and clase_id=x.cid and eliminada_en is null limit 1;
 select grupo into g from public.portal2027_registros_semana where evaluacion_id=e.id and tipo='Formulario' and descripcion='Actualización de datos personales y del acudiente' order by grupo limit 1;
 if tid is null then
   if g is null then g:=gen_random_uuid(); end if;
   -- Reservar el vínculo antes de ubicar la tarea evita crear otro desglose.
   insert into public.portal2027_tareas(asignacion_id,trimestre_id,titulo,instrucciones,publicada,ambito,creado_en)
   values(x.aid,x.trid,'Completar ficha del estudiante','FICHA2027: Completa tu información personal, fecha de nacimiento, datos del acudiente, dirección, foto y cédula registrada. El correo y teléfono personal son opcionales.',true,'salon',coalesce((select min(creado_en)-interval '1 second' from public.portal2027_tareas where clase_id=x.cid),now())) returning id into tid;
   insert into public.portal2027_tareas_desglose(tarea_id,evaluacion_id,grupo) values(tid,e.id,g);
   update public.portal2027_tareas set clase_id=x.cid where id=tid;
 else
   select grupo into strict g from public.portal2027_tareas_desglose where tarea_id=tid;
 end if;
 insert into public.portal2027_registros_semana(evaluacion_id,matricula_id,grupo,tipo,descripcion,valor)
 values(e.id,x.mid,g,'Formulario','Actualización de datos personales y del acudiente',v)
 on conflict(evaluacion_id,grupo,matricula_id) do update set valor=excluded.valor,version=portal2027_registros_semana.version+1,actualizado_en=now()
 where portal2027_registros_semana.valor is distinct from excluded.valor;
 select round(avg(valor),2) into promedio from public.portal2027_registros_semana where evaluacion_id=e.id and matricula_id=x.mid;
 select * into n from public.portal2027_notas where evaluacion_id=e.id and matricula_id=x.mid for update;
 if not found then
 insert into public.portal2027_notas(evaluacion_id,matricula_id,valor) values(e.id,x.mid,promedio) returning id into nid;
 insert into public.portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_nuevo,version,motivo) values(nid,e.id,x.mid,promedio,1,'Tarea 1: ficha del estudiante');
 elsif not n.nota_manual and n.valor is distinct from promedio then
 update public.portal2027_notas set valor=promedio,version=version+1,actualizado_en=now() where id=n.id;
 insert into public.portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo) values(n.id,e.id,x.mid,n.valor,promedio,n.version+1,'Tarea 1: ficha del estudiante');
 end if;
 end loop;
end $$;
revoke all on function public.portal2027_sincronizar_ficha_tarea1(uuid) from public,anon,authenticated;
create or replace function public.portal2027_nota_formulario_contacto() returns trigger language plpgsql security definer set search_path=public as $$ begin perform public.portal2027_sincronizar_ficha_tarea1(new.id); return new; end $$;
drop trigger if exists portal2027_contacto_calificacion on public.portal2027_estudiantes;
create trigger portal2027_contacto_calificacion after update of nombres,apellidos,sexo,fecha_nacimiento,correo_estudiante,telefono_estudiante,nombre_acudiente,telefono_acudiente,direccion,foto_ruta on public.portal2027_estudiantes for each row execute function public.portal2027_nota_formulario_contacto();
create or replace function public.portal2027_inscripcion_calificar_interna(p_id uuid) returns void language plpgsql security definer set search_path=public as $$ begin perform public.portal2027_sincronizar_ficha_tarea1(p_id); end $$;
create or replace function public.portal2027_ficha_matricula_trigger() returns trigger language plpgsql security definer set search_path=public as $$ begin perform public.portal2027_sincronizar_ficha_tarea1(new.estudiante_id); return new; end $$;
drop trigger if exists portal2027_ficha_matricula_sync on public.portal2027_matriculas;
create trigger portal2027_ficha_matricula_sync after insert or update of salon_id,estado on public.portal2027_matriculas for each row execute function public.portal2027_ficha_matricula_trigger();
drop trigger if exists portal2027_ficha_cedula_sync on public.portal2027_cedulas_privadas;
create trigger portal2027_ficha_cedula_sync after insert or update on public.portal2027_cedulas_privadas for each row execute function public.portal2027_ficha_matricula_trigger();
revoke all on function public.portal2027_ficha_matricula_trigger() from public,anon,authenticated;
create or replace function public.portal2027_mi_fecha_nacimiento(p_fecha date) returns void language plpgsql security definer set search_path=public as $$ begin
 if not public.portal2027_tiene_rol('estudiante') or auth.uid() is null then raise exception 'Sin permiso'; end if;
 if p_fecha is not null and (p_fecha>current_date or p_fecha<date '1900-01-01') then raise exception 'Fecha inválida'; end if;
 update public.portal2027_estudiantes set fecha_nacimiento=p_fecha where usuario_id=auth.uid();
end $$;
revoke all on function public.portal2027_mi_fecha_nacimiento(date) from public,anon;
grant execute on function public.portal2027_mi_fecha_nacimiento(date) to authenticated;
create or replace function public.portal2027_mi_nota_ficha(p_tarea uuid) returns numeric language sql stable security definer set search_path=public as $$
 select r.valor from public.portal2027_tareas_desglose d join public.portal2027_tareas t on t.id=d.tarea_id join public.portal2027_registros_semana r on r.evaluacion_id=d.evaluacion_id and r.grupo=d.grupo join public.portal2027_matriculas m on m.id=r.matricula_id join public.portal2027_estudiantes s on s.id=m.estudiante_id where t.id=p_tarea and t.titulo='Completar ficha del estudiante' and t.publicada and t.eliminada_en is null and m.estado='activo' and s.usuario_id=auth.uid() limit 1;
$$;
revoke all on function public.portal2027_mi_nota_ficha(uuid) from public,anon;
grant execute on function public.portal2027_mi_nota_ficha(uuid) to authenticated;
create or replace function public.portal2027_notas_ficha_docente(p_tarea uuid) returns table(matricula_id uuid,valor numeric) language sql stable security definer set search_path=public as $$
 select r.matricula_id,r.valor from public.portal2027_tareas_desglose d join public.portal2027_tareas t on t.id=d.tarea_id join public.portal2027_registros_semana r on r.evaluacion_id=d.evaluacion_id and r.grupo=d.grupo where t.id=p_tarea and t.titulo='Completar ficha del estudiante' and public.portal2027_puede_editar_asignacion(t.asignacion_id);
$$;
revoke all on function public.portal2027_notas_ficha_docente(uuid) from public,anon;
grant execute on function public.portal2027_notas_ficha_docente(uuid) to authenticated;
create or replace function public.portal2027_inscripcion_calificar(p_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
 if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if;
 if not exists(select 1 from public.portal2027_estudiantes where id=p_id) then raise exception 'Ficha no disponible'; end if;
 perform public.portal2027_sincronizar_ficha_tarea1(p_id);
 delete from public.portal2027_inscripciones where id=p_id;
end $$;
do $$ declare r record; begin for r in select distinct m.estudiante_id from public.portal2027_matriculas m join public.portal2027_anios a on a.id=m.anio_id where a.anio=2027 and m.estado='activo' loop perform public.portal2027_sincronizar_ficha_tarea1(r.estudiante_id); end loop; end $$;
notify pgrst,'reload schema';
commit;
