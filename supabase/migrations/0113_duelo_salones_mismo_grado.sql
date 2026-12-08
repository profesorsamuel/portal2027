-- 0113_duelo_salones_mismo_grado.sql
-- Duelo Científico: los juegos se comparten entre salones del MISMO grado, año, materia y profesor
-- (antes solo 7A, 7B y 7C de 2027). Se puede ejecutar más de una vez.
-- Séptimo conserva su comportamiento: si falta la clase equivalente, se rechaza.
-- En los demás grados, si falta la clase equivalente, ese salón se omite sin bloquear el guardado.
begin;

create or replace function public.juego_septimo_asignaciones(p uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select b.id
  from portal2027_asignaciones a
  join portal2027_salones s on s.id = a.salon_id
  join portal2027_salones z on z.anio_id = s.anio_id and z.grado = s.grado
  join portal2027_asignaciones b on b.salon_id = z.id and b.materia_id = a.materia_id and b.profesor_id = a.profesor_id
  where a.id = p
$$;

create or replace function public.juego_septimo_banco_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare t portal2027_tareas%rowtype; a uuid; c uuid; n uuid; k uuid; g text;
begin
  if pg_trigger_depth() > 1 then return new; end if;
  select * into t from portal2027_tareas where id = new.tarea;
  if not exists(select 1 from juego_septimo_asignaciones(t.asignacion_id) f(x) where x <> t.asignacion_id) then return new; end if;
  select s.grado into g from portal2027_asignaciones x join portal2027_salones s on s.id = x.salon_id where x.id = t.asignacion_id;
  k := coalesce(t.juego_compartido, gen_random_uuid());
  update portal2027_tareas set juego_compartido = k where id = t.id and juego_compartido is null;
  for a in select x from juego_septimo_asignaciones(t.asignacion_id) f(x) where x <> t.asignacion_id loop
    select id into n from portal2027_tareas where juego_compartido = k and asignacion_id = a;
    if n is null then
      select p.id into c from portal2027_plan_clases p join portal2027_plan_clases o on o.id = t.clase_id
        where p.asignacion_id = a and p.trimestre_id = t.trimestre_id and p.numero = o.numero and p.eliminada_en is null;
      if c is null then
        if g = '7' then raise exception 'Falta la clase equivalente en otro salón de séptimo'; end if;
        continue;
      end if;
      insert into portal2027_tareas(asignacion_id,trimestre_id,titulo,instrucciones,fecha_limite,publicada,clase_id,ambito,juego_compartido,creado_por)
        values(a,t.trimestre_id,t.titulo,t.instrucciones,t.fecha_limite,t.publicada,c,t.ambito,k,t.creado_por) returning id into n;
      insert into duelo_bancos select (jsonb_populate_record(null::duelo_bancos, to_jsonb(new) || jsonb_build_object('tarea', n))).*;
    else
      update duelo_bancos set preguntas = new.preguntas where tarea = n;
    end if;
  end loop;
  return new;
end $$;

commit;
