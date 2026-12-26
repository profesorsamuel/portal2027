-- La pantalla de evaluaciones muestra únicamente notas completas del Registro único.
-- Requiere 0173; no borra el historial anterior.
begin;
create or replace function public.portal2027_notas_registro_visible(p_trimestre uuid,p_asignacion uuid default null)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v_result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('evaluacion_id',e.id,'matricula_id',m.id,
    'nota',public.portal2027_nota_registro_completo(e.id,m.id))),'[]'::jsonb)
  into v_result
  from public.portal2027_evaluaciones e
  join public.portal2027_asignaciones a on a.id=e.asignacion_id
  join public.portal2027_matriculas m on m.salon_id=a.salon_id
  join public.portal2027_estudiantes s on s.id=m.estudiante_id
  where e.trimestre_id=p_trimestre and (p_asignacion is null or e.asignacion_id=p_asignacion)
    and e.categoria='apreciacion' and e.eliminada_en is null
    and (public.portal2027_puede_editar_asignacion(e.asignacion_id) is true
      or (s.usuario_id=auth.uid() and public.portal2027_tiene_rol('estudiante')));
  return v_result;
end $$;
revoke all on function public.portal2027_notas_registro_visible(uuid,uuid) from public,anon;
grant execute on function public.portal2027_notas_registro_visible(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
