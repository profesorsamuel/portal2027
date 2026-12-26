-- Informe docente de grupos de trabajo por clase, con todas las valoraciones informativas.
-- Requiere 0177 y 0178. No altera las notas del Registro único.
begin;
create or replace function public.portal2027_informe_grupos_clase(p_asignacion uuid,p_trimestre uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v_resultado jsonb;
begin
  if public.portal2027_puede_editar_asignacion(p_asignacion) is not true
    or not exists(select 1 from public.portal2027_plan_clases c
      where c.asignacion_id=p_asignacion and c.trimestre_id=p_trimestre and c.eliminada_en is null)
    then raise exception 'Asignación o trimestre no disponible'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'clase_id',c.id,'numero',c.numero,'tema',c.tema,'inicio',c.fecha_inicio,'fin',c.fecha_fin,
    'grupos',(select coalesce(jsonb_agg(jsonb_build_object(
      'numero',g.numero,'nombre',g.nombre,'coordinador_id',g.lider_id,
      'integrantes',(select coalesce(jsonb_agg(jsonb_build_object(
        'estudiante_id',e.id,'nombre',e.apellidos||', '||e.nombres,
        'es_coordinador',e.id=g.lider_id,'nota',p.nota,'comentario',p.comentario)
        order by (e.id=g.lider_id) desc,e.apellidos,e.nombres),'[]'::jsonb)
        from public.portal2027_grupos_clase_integrantes i
        join public.portal2027_estudiantes e on e.id=i.estudiante_id
        left join public.portal2027_grupo_clase_participacion p
          on p.grupo_id=g.id and p.estudiante_id=e.id
        where i.grupo_id=g.id)) order by g.numero),'[]'::jsonb)
      from public.portal2027_grupos_clase g where g.clase_id=c.id))
    order by c.numero),'[]'::jsonb) into v_resultado
  from public.portal2027_plan_clases c
  where c.asignacion_id=p_asignacion and c.trimestre_id=p_trimestre
    and c.numero between 2 and 11 and c.numero%2=0 and c.eliminada_en is null;
  return v_resultado;
end $$;
revoke all on function public.portal2027_informe_grupos_clase(uuid,uuid) from public,anon;
grant execute on function public.portal2027_informe_grupos_clase(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
