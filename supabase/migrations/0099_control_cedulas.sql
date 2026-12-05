begin;
create or replace function public.portal2027_validar_cedulas_admin(p_filas jsonb) returns void language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare f jsonb; c text; k text; otro text;
begin
 if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if;
 select llave into strict k from public.portal2027_inscripcion_control where id=1;
 for f in select * from jsonb_array_elements(p_filas) loop
 c:=upper(regexp_replace(coalesce(f->>'cedula',''),'[^a-zA-Z0-9]','','g'));
 select e.codigo into otro from public.portal2027_estudiantes e where lower(e.codigo)<>lower(f->>'codigo') and (exists(select 1 from public.portal2027_inscripcion_huellas h where h.estudiante_id=e.id and h.huella=encode(extensions.hmac(c,k,'sha256'),'hex')) or exists(select 1 from public.portal2027_cedulas_privadas p where p.estudiante_id=e.id and upper(regexp_replace(extensions.pgp_sym_decrypt(p.cedula_cifrada,k),'[^a-zA-Z0-9]','','g'))=c)) limit 1;
 if found then raise exception 'Cédula duplicada: código % ya pertenece a otro estudiante (%)', f->>'codigo',otro; end if;
 if exists(select 1 from public.portal2027_inscripciones where huella=encode(extensions.hmac(c,k,'sha256'),'hex')) then raise exception 'Cédula en inscripción pendiente'; end if;
 end loop;
end $$;
create or replace function public.portal2027_auditar_cedulas() returns setof text language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin
 if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if;
 return query select 'Cédula duplicada: '||string_agg(e.codigo||' ('||e.nombres||' '||e.apellidos||')',', ') from public.portal2027_cedulas_privadas p join public.portal2027_estudiantes e on e.id=p.estudiante_id cross join public.portal2027_inscripcion_control c where c.id=1 group by upper(regexp_replace(extensions.pgp_sym_decrypt(p.cedula_cifrada,c.llave),'[^a-zA-Z0-9]','','g')) having count(*)>1;
 return query select 'Sin cédula privada verificable: '||e.codigo||' ('||e.nombres||' '||e.apellidos||')' from public.portal2027_estudiantes e where not exists(select 1 from public.portal2027_cedulas_privadas p where p.estudiante_id=e.id);
end $$;
revoke all on function public.portal2027_validar_cedulas_admin(jsonb),public.portal2027_auditar_cedulas() from public,anon;
grant execute on function public.portal2027_validar_cedulas_admin(jsonb),public.portal2027_auditar_cedulas() to authenticated;
create or replace function public.portal2027_control_cedula_privada() returns trigger language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare k text; c text; h text; propietario uuid;
begin
 select llave into strict k from public.portal2027_inscripcion_control where id=1;
 c:=upper(regexp_replace(extensions.pgp_sym_decrypt(new.cedula_cifrada,k),'[^a-zA-Z0-9]','','g'));
 h:=encode(extensions.hmac(c,k,'sha256'),'hex');
 if exists(select 1 from public.portal2027_cedulas_privadas p where p.estudiante_id<>new.estudiante_id and upper(regexp_replace(extensions.pgp_sym_decrypt(p.cedula_cifrada,k),'[^a-zA-Z0-9]','','g'))=c) then raise exception 'Cédula duplicada'; end if;
 if exists(select 1 from public.portal2027_inscripciones i where i.huella=h and i.id<>new.estudiante_id) then raise exception 'Cédula en inscripción pendiente'; end if;
 insert into public.portal2027_inscripcion_huellas(huella,estudiante_id) values(h,new.estudiante_id) on conflict(huella) do nothing;
 select estudiante_id into propietario from public.portal2027_inscripcion_huellas where huella=h;
 if propietario is distinct from new.estudiante_id then raise exception 'Cédula ya registrada'; end if;
 return new;
end $$;
drop trigger if exists control_cedula_privada on public.portal2027_cedulas_privadas;
create trigger control_cedula_privada before insert or update on public.portal2027_cedulas_privadas for each row execute function public.portal2027_control_cedula_privada();
notify pgrst,'reload schema';
commit;
