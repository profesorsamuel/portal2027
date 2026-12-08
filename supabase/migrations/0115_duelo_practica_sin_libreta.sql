-- 0115_duelo_practica_sin_libreta.sql
-- Duelo Científico: los circuitos de PRÁCTICA no entran a la libreta ni llevan nota.
-- Marca: instrucciones que empiezan con 'DUELO2027: PRACTICA'. Se puede ejecutar más de una vez.
begin;

-- 1. El disparador de la libreta ignora las tareas de práctica.
create or replace function public.portal2027_vincular_tarea_desglose()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_eval uuid; v_grupo uuid; v_num integer;
begin
 if new.clase_id is null or new.eliminada_en is not null then return new; end if;
 if coalesce(new.instrucciones, '') like 'DUELO2027: PRACTICA%' then return new; end if;
 if exists (select 1 from public.portal2027_tareas_desglose where tarea_id = new.id) then return new; end if;
 select numero into v_num from public.portal2027_plan_clases
  where id = new.clase_id and asignacion_id = new.asignacion_id and trimestre_id = new.trimestre_id and eliminada_en is null;
 if v_num is null then return new; end if;
 perform public.portal2027_asegurar_semanas_plan_interna(new.asignacion_id, new.trimestre_id);
 select evaluacion_id into v_eval from public.portal2027_plan_clases where id = new.clase_id;
 if v_eval is null then return new; end if;
 if auth.uid() is not null and not public.portal2027_puede_editar_asignacion(new.asignacion_id)
 then raise exception 'Sin permiso para vincular tarea'; end if;
 insert into public.portal2027_tareas_desglose(tarea_id, evaluacion_id)
  values (new.id, v_eval) on conflict (tarea_id) do nothing returning grupo into v_grupo;
 if v_grupo is not null then
  insert into public.portal2027_registros_semana(evaluacion_id, matricula_id, tipo, descripcion, grupo)
  select v_eval, ma.id, 'Tarea', left(new.titulo, 120), v_grupo
  from public.portal2027_asignaciones a
  join public.portal2027_salones s on s.id = a.salon_id
  join public.portal2027_matriculas ma on ma.salon_id = a.salon_id and ma.anio_id = s.anio_id
  where a.id = new.asignacion_id
  on conflict (evaluacion_id, grupo, matricula_id) do nothing;
 end if;
 return new;
end $$;

-- 2. El importador acepta p_practica (por defecto evaluado, como antes).
drop function if exists public.duelo_importar_circuito(uuid, text, jsonb, timestamptz, timestamptz);
create or replace function public.duelo_importar_circuito(p_clase uuid, p_titulo text, p_etapas jsonb,
  p_inicio timestamptz, p_fin timestamptz, p_practica boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare c record; g jsonb; q jsonb; t uuid; primero uuid; n integer := 0; instr text;
begin
  select * into c from portal2027_plan_clases where id = p_clase and eliminada_en is null;
  if not found or not portal2027_puede_editar_asignacion(c.asignacion_id) then raise exception 'Sin permiso'; end if;
  if jsonb_typeof(p_etapas) is distinct from 'array' or jsonb_array_length(p_etapas) not between 1 and 8 or coalesce(trim(p_titulo),'') = '' then raise exception 'Circuito inválido'; end if;
  if p_inicio is not null or p_fin is not null then raise exception 'Para importar circuitos deje las fechas vacías; configure disponibilidad después'; end if;
  instr := case when coalesce(p_practica, false) then 'DUELO2027: PRACTICA. Circuito de práctica sin nota.'
                else 'DUELO2027: Etapa del circuito. Se conserva la mejor nota.' end;
  for g in select value from jsonb_array_elements(p_etapas) loop
    if jsonb_typeof(g->'bank') is distinct from 'array' or jsonb_array_length(g->'bank') not between 1 and 200 then raise exception 'Banco inválido'; end if;
    for q in select value from jsonb_array_elements(g->'bank') loop
      if coalesce(trim(q->>'text'),'') = '' or coalesce(trim(q->>'correct'),'') = '' or jsonb_typeof(q->'options') is distinct from 'array' or not coalesce((q->'options') ? (q->>'correct'), false) or jsonb_array_length(q->'options') not in (1,2,4) then raise exception 'Pregunta inválida'; end if;
    end loop;
    n := n + 1;
    t := portal2027_crear_tarea_clase(c.asignacion_id, c.trimestre_id, p_titulo || ' · ' || n || '. ' || (g->>'title'), instr, null, null, true, c.id);
    perform portal2027_definir_ambito_tarea(t, 'salon');
    insert into duelo_bancos(tarea, preguntas) values (t, g->'bank');
    primero := coalesce(primero, t);
  end loop;
  return primero;
end $$;
revoke all on function public.duelo_importar_circuito(uuid, text, jsonb, timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.duelo_importar_circuito(uuid, text, jsonb, timestamptz, timestamptz, boolean) to authenticated;

-- 3. Convierte un circuito YA creado en práctica y lo saca de la libreta (solo si no tiene notas).
create or replace function public.duelo_marcar_practica(p_tarea uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare t public.portal2027_tareas; pref text; x record; n integer := 0;
begin
  select * into t from portal2027_tareas where id = p_tarea and eliminada_en is null;
  if not found or not portal2027_puede_editar_asignacion(t.asignacion_id) then raise exception 'Sin permiso'; end if;
  pref := substring(t.titulo from '^(.*) · [0-9]+\. .+$');
  for x in select y.id, d.grupo, d.evaluacion_id from portal2027_tareas y
           left join portal2027_tareas_desglose d on d.tarea_id = y.id
           where y.asignacion_id = t.asignacion_id and y.trimestre_id = t.trimestre_id and y.eliminada_en is null
             and y.instrucciones like 'DUELO2027:%'
             and (y.id = t.id or (pref is not null and substring(y.titulo from '^(.*) · [0-9]+\. .+$') = pref))
  loop
    if x.grupo is not null then
      if exists (select 1 from portal2027_registros_semana r where r.evaluacion_id = x.evaluacion_id and r.grupo = x.grupo and r.valor is not null)
         or exists (select 1 from portal2027_registros_semana r join portal2027_historial_registros_semana h on h.registro_id = r.id
                    where r.evaluacion_id = x.evaluacion_id and r.grupo = x.grupo) then
        raise exception 'Este circuito ya tiene notas en la libreta; no se puede convertir en práctica';
      end if;
      delete from portal2027_registros_semana where evaluacion_id = x.evaluacion_id and grupo = x.grupo;
      delete from portal2027_tareas_desglose where tarea_id = x.id;
    end if;
    update portal2027_tareas set instrucciones = 'DUELO2027: PRACTICA. Circuito de práctica sin nota.' where id = x.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.duelo_marcar_practica(uuid) from public, anon;
grant execute on function public.duelo_marcar_practica(uuid) to authenticated;

commit;
