-- 0112: el resumen del profesor incluye el uid de cada estudiante,
-- necesario para autorizar una repetición (duelo_evaluado_autorizar_repeticion).
-- create or replace conserva los permisos ya otorgados en 0111.

begin;

create or replace function public.duelo_evaluado_resumen(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from duelo_salas where code = p_code and owner = auth.uid()) then
    raise exception 'Sin permiso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'uid', p.uid,
      'estudiante', trim(coalesce(e.nombres,'') || ' ' || coalesce(e.apellidos,'')),
      'intento', p.intento_n, 'aciertos', p.aciertos, 'total', jsonb_array_length(p.preguntas),
      'nota', p.nota, 'inicio', p.creado, 'finalizado', p.finalizado,
      'guardado', p.guardado, 'error_nota', p.error_nota) order by p.creado)
    from duelo_progreso p left join portal2027_estudiantes e on e.usuario_id = p.uid
    where p.code = p_code and p.modo = 'evaluado'), '[]'::jsonb);
end $$;

commit;
