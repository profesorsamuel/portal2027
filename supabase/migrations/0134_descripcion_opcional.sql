create or replace function public.portal2027_editar_recurso(p_id uuid,p_titulo text,p_descripcion text,p_enlace text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare m portal2027_materiales;
begin
 select * into strict m from portal2027_materiales where id=p_id and eliminado_en is null for update;
 if portal2027_puede_editar_asignacion(m.asignacion_id) is not true or portal2027_trimestre_cerrado(m.asignacion_id,m.trimestre_id) then raise exception 'Sin permiso'; end if;
 if coalesce(length(trim(p_titulo)),0) not between 1 and 120 or length(p_descripcion)>2000 or (p_enlace is not null and p_enlace !~* '^https?://[^[:space:]]+$') or (m.enlace is not null and p_enlace is null) then raise exception 'Revise el material'; end if;
 update portal2027_materiales set titulo=trim(p_titulo),descripcion=coalesce(trim(p_descripcion),''),enlace=p_enlace where id=p_id;
end $$;
