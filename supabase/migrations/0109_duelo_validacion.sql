begin;
create or replace function public.duelo_validar_creacion(p_tarea uuid) returns boolean language plpgsql security definer set search_path=public as $$
begin
 if not exists(select 1 from portal2027_tareas t join portal2027_asignaciones a on a.id=t.asignacion_id join portal2027_trimestres tr on tr.id=t.trimestre_id join portal2027_matriculas m on m.salon_id=a.salon_id and m.anio_id=tr.anio_id where t.id=p_tarea and t.eliminada_en is null and t.publicada and portal2027_puede_editar_asignacion(t.asignacion_id)) then raise exception 'Juego sin estudiantes matriculados o sin permiso. Abra el juego del salón correcto.'; end if;
 return true;
end $$;
create or replace function public.duelo_unirse_validado(p_code text,p_tarea uuid,p_nombre text) returns boolean language plpgsql security definer set search_path=public as $$
declare sala record;
begin
 if auth.uid() is null then raise exception 'Inicie sesión'; end if;
 select * into sala from duelo_salas where code=p_code;
 if not found then raise exception 'Código de partida inexistente'; end if;
 if sala.tarea is distinct from p_tarea then raise exception 'Este código pertenece a otro juego. Abra el juego de su salón.'; end if;
 if sala.tarea is not null and not exists(select 1 from portal2027_tareas t join portal2027_asignaciones a on a.id=t.asignacion_id join portal2027_trimestres tr on tr.id=t.trimestre_id join portal2027_matriculas m on m.salon_id=a.salon_id and m.anio_id=tr.anio_id join portal2027_estudiantes e on e.id=m.estudiante_id where t.id=sala.tarea and t.publicada and t.eliminada_en is null and e.usuario_id=auth.uid()) then raise exception 'No pertenece al salón de este juego'; end if;
 insert into duelo_jugadores(code,uid,nombre,seen) values(p_code,auth.uid(),p_nombre,now()) on conflict(code,uid) do update set nombre=excluded.nombre,seen=excluded.seen;
 return true;
end $$;
revoke all on function public.duelo_validar_creacion(uuid),public.duelo_unirse_validado(text,uuid,text) from public,anon;
grant execute on function public.duelo_validar_creacion(uuid),public.duelo_unirse_validado(text,uuid,text) to authenticated;
commit;
