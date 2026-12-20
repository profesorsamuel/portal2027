-- Reportes integrales: lectura de un solo salón para un profesor asignado o administrador.
-- Ejecutar en SQL Editor después de las migraciones anteriores. No altera notas ni matrículas.
create or replace function public.portal2027_reporte_salon(p_salon uuid)
returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare v_anio uuid; v_result jsonb;
begin
  select s.anio_id into v_anio from public.portal2027_salones s where s.id = p_salon;
  if v_anio is null or not (public.portal2027_es_admin() or public.portal2027_es_profesor_de_salon(p_salon)) then
    raise exception 'No tiene acceso a este salón';
  end if;
  select jsonb_build_object(
    'salon', (select jsonb_build_object('nombre',s.nombre,'anio',y.anio) from public.portal2027_salones s join public.portal2027_anios y on y.id=s.anio_id where s.id=p_salon),
    'trimestres', coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'numero',t.numero) order by t.numero) from public.portal2027_trimestres t where t.anio_id=v_anio),'[]'::jsonb),
    'estudiantes', coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'nombre',trim(e.apellidos||', '||e.nombres),'estado',m.estado,'acudiente',e.nombre_acudiente,'telefono',e.telefono_acudiente) order by e.apellidos,e.nombres) from public.portal2027_matriculas m join public.portal2027_estudiantes e on e.id=m.estudiante_id where m.salon_id=p_salon and m.anio_id=v_anio),'[]'::jsonb),
    'materias', coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'nombre',mat.nombre,'profesor',trim(p.nombres||' '||p.apellidos)) order by mat.nombre) from public.portal2027_asignaciones a join public.portal2027_materias mat on mat.id=a.materia_id join public.portal2027_perfiles p on p.id=a.profesor_id where a.salon_id=p_salon),'[]'::jsonb),
    'evaluaciones', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'asignacion_id',e.asignacion_id,'trimestre_id',e.trimestre_id,'categoria',e.categoria)) from public.portal2027_evaluaciones e join public.portal2027_asignaciones a on a.id=e.asignacion_id where a.salon_id=p_salon and e.eliminada_en is null),'[]'::jsonb),
    'notas', coalesce((select jsonb_agg(jsonb_build_object('evaluacion_id',n.evaluacion_id,'matricula_id',n.matricula_id,'valor',n.valor)) from public.portal2027_notas n join public.portal2027_evaluaciones e on e.id=n.evaluacion_id join public.portal2027_asignaciones a on a.id=e.asignacion_id where a.salon_id=p_salon and e.eliminada_en is null and n.valor is not null),'[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;
revoke execute on function public.portal2027_reporte_salon(uuid) from public, anon;
grant execute on function public.portal2027_reporte_salon(uuid) to authenticated;
