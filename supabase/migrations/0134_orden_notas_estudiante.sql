-- Entregar a Mis notas los mismos datos de orden que usa la lista del profesor.
create or replace function public.portal2027_mis_unidades(p_trimestre uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare datos jsonb:=portal2027_mis_clases(p_trimestre); salida jsonb;
begin
 select coalesce(jsonb_agg(m || jsonb_build_object(
 'plan',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'numero',c.numero,'tema',c.tema,'fecha_inicio',c.fecha_inicio,'fecha_fin',c.fecha_fin,'inicio_unidad',c.inicio_unidad,'fin_unidad',c.fin_unidad) order by c.numero)
 from portal2027_plan_clases c where c.asignacion_id=(m->>'asignacion_id')::uuid and c.trimestre_id=p_trimestre and c.visible_estudiantes and c.eliminada_en is null),'[]'::jsonb),
 'tareas',coalesce((select jsonb_agg(x||jsonb_build_object('orden_presentacion',t.orden_presentacion,'creado_en',t.creado_en)) from jsonb_array_elements(m->'tareas') v(x) join portal2027_tareas t on t.id=(x->>'id')::uuid),'[]'::jsonb)
 ) order by pos),'[]'::jsonb) into salida from jsonb_array_elements(datos->'materias') with ordinality s(m,pos);
 return jsonb_set(datos,'{materias}',salida);
end $$;

