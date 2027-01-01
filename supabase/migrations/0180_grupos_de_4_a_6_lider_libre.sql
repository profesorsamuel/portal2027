-- Grupos de clase de 4 a 6. Quien forma el grupo es el líder. Requiere 0177 y 0178.
-- No borra grupos ni calificaciones y no toca Ciencias en Escena.
begin;
create or replace function public.portal2027_clase_crear_grupo(p_clase uuid,p_nombre text)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; v_num integer; v_id uuid;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null for update;
  if y.estudiante_id is null or not found or c.numero not between 2 and 11
    or not exists(select 1 from public.portal2027_asignaciones where id=c.asignacion_id and salon_id=y.salon_id)
    then raise exception 'Clase no disponible'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  if length(btrim(coalesce(p_nombre,''))) not between 2 and 60 then raise exception 'Escribe un nombre entre 2 y 60 caracteres'; end if;
  if exists(select 1 from public.portal2027_grupos_clase_integrantes where clase_id=p_clase and estudiante_id=y.estudiante_id)
    then raise exception 'Ya tienes grupo en esta clase'; end if;
  select coalesce(max(numero),0)+1 into v_num from public.portal2027_grupos_clase where clase_id=p_clase;
  insert into public.portal2027_grupos_clase(clase_id,numero,nombre,lider_id)
    values(p_clase,v_num,btrim(p_nombre),y.estudiante_id) returning id into v_id;
  insert into public.portal2027_grupos_clase_integrantes(grupo_id,clase_id,estudiante_id)
    values(v_id,p_clase,y.estudiante_id);
  return v_id;
end $$;

-- Mínimo 4 en lo que ve el estudiante y en los grupos que arma el docente.
do $do$
declare d text;
begin
  d:=pg_get_functiondef('public.portal2027_clase_mi_grupo(uuid)'::regprocedure);
  d:=replace(d,'''minimo'',2','''minimo'',4');
  if position('''minimo'',4' in d)=0 then raise exception 'No se pudo actualizar mi_grupo'; end if;
  execute d;
  d:=pg_get_functiondef('public.portal2027_registro_crear_equipo(uuid,text,uuid[])'::regprocedure);
  d:=replace(replace(d,'not between 2 and 6 or','not between 4 and 6 or'),'de 2 a 6 estudiantes','de 4 a 6 estudiantes');
  if position('not between 4 and 6 or' in d)=0 then raise exception 'No se pudo actualizar registro_crear_equipo'; end if;
  execute d;
end $do$;

-- No se inicia la calificación grupal de un grupo incompleto.
-- Los grupos que ya tenían puntos en la clase se siguen pudiendo corregir.
create or replace function public.portal2027_exigir_grupo_completo()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_equipo uuid;
begin
  if new.criterio='cuaderno' then return new; end if;
  select i.equipo_id into v_equipo from public.portal2027_matriculas m
    join public.portal2027_grupos_clase_compat i on i.estudiante_id=m.estudiante_id and i.clase_id=new.clase_id
    where m.id=new.matricula_id;
  if v_equipo is not null
    and (select count(*) from public.portal2027_grupos_clase_compat where clase_id=new.clase_id and equipo_id=v_equipo)<4
    and not exists(select 1 from public.portal2027_registro_clase_puntos p
      join public.portal2027_matriculas m on m.id=p.matricula_id
      join public.portal2027_grupos_clase_compat i on i.estudiante_id=m.estudiante_id and i.clase_id=p.clase_id
      where p.clase_id=new.clase_id and i.equipo_id=v_equipo and p.criterio<>'cuaderno')
    then raise exception 'El grupo necesita al menos 4 integrantes antes de calificarlo'; end if;
  return new;
end $$;
revoke all on function public.portal2027_exigir_grupo_completo() from public,anon,authenticated;
drop trigger if exists portal2027_grupo_completo on public.portal2027_registro_clase_puntos;
create trigger portal2027_grupo_completo before insert on public.portal2027_registro_clase_puntos
  for each row execute function public.portal2027_exigir_grupo_completo();
notify pgrst,'reload schema';
commit;
