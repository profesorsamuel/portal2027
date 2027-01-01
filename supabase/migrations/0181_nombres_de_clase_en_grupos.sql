-- Nombre de clase por integrante (ej. «Nucleótido»). Lo llena el líder junto con el nombre del grupo.
-- Requiere 0180. No cambia notas ni integrantes.
begin;
alter table public.portal2027_grupos_clase_integrantes
  add column if not exists nombre_clase text not null default '' check (length(nombre_clase)<=30);

create or replace function public.portal2027_clase_nombres_guardar(p_clase uuid,p_grupo text,p_nombres jsonb)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare y record; c record; q record;
begin
  select * into y from public.portal2027_ce_yo();
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if y.estudiante_id is null or not found then raise exception 'Clase no disponible'; end if;
  select * into q from public.portal2027_grupos_clase where clase_id=p_clase and lider_id=y.estudiante_id for update;
  if not found then raise exception 'Solo el líder puede cambiar los nombres'; end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  if length(btrim(coalesce(p_grupo,''))) not between 2 and 60 then raise exception 'El nombre del grupo debe tener entre 2 y 60 caracteres'; end if;
  if exists(select 1 from jsonb_each_text(coalesce(p_nombres,'{}'::jsonb)) x where length(btrim(x.value))>30)
    then raise exception 'Cada nombre de clase admite hasta 30 caracteres'; end if;
  update public.portal2027_grupos_clase set nombre=btrim(p_grupo) where id=q.id;
  update public.portal2027_grupos_clase_integrantes i set nombre_clase=btrim(x.value)
    from jsonb_each_text(coalesce(p_nombres,'{}'::jsonb)) x
    where i.grupo_id=q.id and i.estudiante_id::text=x.key;
end $$;

-- El docente recibe los de toda la clase; el estudiante, solo los de su grupo.
create or replace function public.portal2027_clase_nombres(p_clase uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare y record; c record; v_docente boolean; v jsonb;
begin
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if not found then raise exception 'Clase no disponible'; end if;
  v_docente:=public.portal2027_puede_editar_asignacion(c.asignacion_id) is true;
  select * into y from public.portal2027_ce_yo();
  select coalesce(jsonb_agg(jsonb_build_object('estudiante_id',i.estudiante_id,'matricula_id',m.id,'nombre_clase',i.nombre_clase)),'[]'::jsonb)
    into v
  from public.portal2027_grupos_clase_integrantes i
  join public.portal2027_asignaciones a on a.id=c.asignacion_id
  join public.portal2027_matriculas m on m.estudiante_id=i.estudiante_id and m.salon_id=a.salon_id
    and m.anio_id=(select anio_id from public.portal2027_trimestres where id=c.trimestre_id)
  where i.clase_id=p_clase and (v_docente or i.grupo_id in (
    select grupo_id from public.portal2027_grupos_clase_integrantes where clase_id=p_clase and estudiante_id=y.estudiante_id));
  return v;
end $$;

revoke all on function public.portal2027_clase_nombres_guardar(uuid,text,jsonb),public.portal2027_clase_nombres(uuid) from public,anon;
grant execute on function public.portal2027_clase_nombres_guardar(uuid,text,jsonb),public.portal2027_clase_nombres(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
