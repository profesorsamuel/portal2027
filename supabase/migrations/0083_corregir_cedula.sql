begin;
create or replace function public.portal2027_reservar_cedula_corregida(p_id uuid,p_cedula text) returns text language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare h text; k text; propietario uuid;
begin
 if p_cedula is null or p_cedula !~ '^[A-Z0-9]{6,30}$' then raise exception 'Cédula inválida'; end if;
 perform 1 from public.portal2027_estudiantes where id=p_id and usuario_id is not null for update;
 if not found then raise exception 'Estudiante sin cuenta vinculada'; end if;
 select llave into strict k from public.portal2027_inscripcion_control where id=1;
 h:=encode(extensions.hmac(p_cedula,k,'sha256'),'hex');
 if exists(select 1 from public.portal2027_inscripciones where huella=h) then raise exception 'Cédula en una inscripción pendiente'; end if;
 insert into public.portal2027_inscripcion_huellas(huella,estudiante_id) values(h,p_id) on conflict(huella) do nothing;
 select estudiante_id into propietario from public.portal2027_inscripcion_huellas where huella=h;
 if propietario is distinct from p_id then raise exception 'Cédula ya registrada'; end if;
 return h;
end $$;
revoke all on function public.portal2027_reservar_cedula_corregida(uuid,text) from public,anon,authenticated;
grant execute on function public.portal2027_reservar_cedula_corregida(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
