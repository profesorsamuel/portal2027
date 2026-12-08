-- 0111_duelo_autonomo.sql
-- Duelo Científico: circuitos individuales (práctica y evaluación) SIN profesor conectado.
-- Solo agrega columnas/funciones nuevas. No borra ni modifica notas, matrículas ni asistencias.
-- Las funciones antiguas (modo con profesor) se conservan sin cambios.
-- Se puede ejecutar más de una vez.

begin;

-- 1. Columnas nuevas ---------------------------------------------------------
alter table public.duelo_progreso
  add column if not exists modo text not null default 'practica' check (modo in ('practica','evaluado')),
  add column if not exists code text,
  add column if not exists intento_n integer not null default 1,
  add column if not exists resultados jsonb not null default '[]'::jsonb,
  add column if not exists nota numeric,
  add column if not exists detalle jsonb,
  add column if not exists guardado timestamptz,
  add column if not exists error_nota text,
  add column if not exists creado timestamptz not null default clock_timestamp();

create unique index if not exists duelo_progreso_evaluado_uq
  on public.duelo_progreso(uid, code, intento_n) where modo = 'evaluado';
create index if not exists duelo_progreso_uid_idx
  on public.duelo_progreso(uid, modo, finalizado);

alter table public.duelo_salas add column if not exists config jsonb;

-- La tabla guarda las respuestas correctas: nadie la lee directo, solo las funciones.
alter table public.duelo_progreso enable row level security;
revoke all on public.duelo_progreso from anon, authenticated;

-- 2. Funciones auxiliares (internas) ------------------------------------------
create or replace function public.duelo_auto_norm(x text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(btrim(translate(coalesce(x,''),
    'áéíóúüñàèìòùâêîôûäëïöÁÉÍÓÚÜÑ','aeiouunaeiouaeiouaeioAEIOUUN')),'\s+',' ','g'))
$$;

create or replace function public.duelo_auto_acento(x text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(
    regexp_replace(lower(btrim(normalize(coalesce(x,''), NFC))),'\s*[-–—]\s*',' - ','g'),
    ' - llana$',' - grave')
$$;

create or replace function public.duelo_auto_comprobar(q jsonb, resp text) returns boolean
language sql immutable set search_path = public as $$
  select case
    when resp is null then false
    when q->>'tipo' = 'matching' then replace(btrim(resp),' ','') = replace(q->>'correct',' ','')
    when q->>'tipo' = 'escrito' and q->>'cat' = 'Español · Acentuación'
      then duelo_auto_acento(resp) = duelo_auto_acento(q->>'correct')
    when q->>'tipo' = 'escrito' then duelo_auto_norm(resp) = duelo_auto_norm(q->>'correct')
    else lower(btrim(resp)) = lower(btrim(q->>'correct'))
  end
$$;

-- Elige p_n preguntas al azar de un banco y mezcla las opciones.
create or replace function public.duelo_auto_armar(p_bank jsonb, p_n integer, p_etapa integer, p_titulo text)
returns jsonb language plpgsql set search_path = public as $$
declare x jsonb; pares jsonb; opciones jsonb; correcta text; res jsonb := '[]'::jsonb; q jsonb;
begin
  for x in select v from jsonb_array_elements(p_bank) v order by random() loop
    exit when jsonb_array_length(res) >= p_n;
    if x->>'cat' = 'Emparejamiento' or x->>'text' ilike 'Relaciona:%' then
      select jsonb_build_array(x) || coalesce(jsonb_agg(z.v), '[]'::jsonb) into pares from (
        select a.v from (
          select distinct on (w->>'correct') w as v from jsonb_array_elements(p_bank) w
          where w <> x and coalesce(w->>'correct','') <> '' and w->>'correct' <> x->>'correct'
            and w->>'text' <> x->>'text'
            and (w->>'cat' = 'Emparejamiento' or w->>'text' ilike 'Relaciona:%')
          order by w->>'correct', random()) a
        order by random() limit 2) z;
      if jsonb_array_length(pares) < 2 then continue; end if;
      select jsonb_agg(v->>'correct' order by random()) into opciones from jsonb_array_elements(pares) v;
      select string_agg((o.n-1)::text, ',' order by p.n) into correcta
        from jsonb_array_elements(pares) with ordinality p(v,n)
        join jsonb_array_elements_text(opciones) with ordinality o(val,n) on o.val = p.v->>'correct';
      q := jsonb_build_object('tipo','matching','cat','Emparejamiento',
        'text','Relaciona cada concepto con su definición',
        'conceptos',(select jsonb_agg(regexp_replace(v->>'text','^Relaciona: *','','i') order by n)
                       from jsonb_array_elements(pares) with ordinality p(v,n)),
        'options',opciones,'correct',correcta,'etapa',p_etapa,'titulo',p_titulo,'tiempo',30);
    elsif x->>'tipo' = 'escrito' then
      q := jsonb_build_object('tipo','escrito','cat',x->>'cat','text',x->>'text','options','[]'::jsonb,
        'correct',x->>'correct','etapa',p_etapa,'titulo',p_titulo,'tiempo',20);
    else
      select coalesce(jsonb_agg(v order by random()),'[]'::jsonb) into opciones
        from jsonb_array_elements(coalesce(x->'options','[]'::jsonb)) v;
      if jsonb_array_length(opciones) < 2 then continue; end if;
      q := jsonb_build_object('tipo','opciones','cat',x->>'cat','text',x->>'text','options',opciones,
        'correct',x->>'correct','etapa',p_etapa,'titulo',p_titulo,'tiempo',20);
    end if;
    res := res || jsonb_build_array(q);
  end loop;
  return res;
end $$;

-- Lo que ve el navegador: NUNCA incluye la respuesta correcta de la pregunta en curso.
create or replace function public.duelo_auto_vista(r public.duelo_progreso, p_ultimo jsonb default null)
returns jsonb language sql set search_path = public as $$
  select jsonb_build_object(
    'intento', r.id, 'modo', r.modo, 'posicion', r.posicion,
    'total', jsonb_array_length(r.preguntas),
    'etapas', (select count(distinct q->>'etapa') from jsonb_array_elements(r.preguntas) q),
    'aciertos', r.aciertos, 'limite', r.limite, 'servidor', clock_timestamp(),
    'finalizado', r.finalizado, 'nota', r.nota, 'detalle', r.detalle,
    'guardado', r.guardado, 'error_nota', r.error_nota, 'ultimo', p_ultimo,
    'pregunta', case when r.finalizado is null then (r.preguntas->r.posicion) - 'correct' end)
$$;

-- ¿Hay una evaluación individual abierta que use este juego?
create or replace function public.duelo_auto_eval_activa(p_tarea uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from duelo_salas s join duelo_sesion_tareas x on x.code = s.code
    where (x.destino = p_tarea or x.origen = p_tarea)
      and s.config->>'autonomo' = 'true'
      and (s.abre_en is null or clock_timestamp() >= s.abre_en)
      and (s.cierra_en is null or clock_timestamp() < s.cierra_en))
$$;

-- 3. Guardar la nota en la libreta (misma lógica de duelo_guardar_circuito_final) --
create or replace function public.duelo_auto_escribir_nota(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.duelo_progreso; s public.duelo_salas; t public.portal2027_tareas;
  dest uuid; mat uuid; v record; rg record; n record; mejor numeric; promedio numeric; nid uuid;
begin
  select * into r from duelo_progreso where id = p_id for update;
  if not found or r.modo <> 'evaluado' or r.finalizado is null or r.nota is null then
    raise exception 'Intento no evaluable'; end if;
  if r.guardado is not null then return; end if;
  select * into s from duelo_salas where code = r.code;
  select x.destino, m.id into dest, mat
    from duelo_sesion_tareas x
    join portal2027_tareas tt on tt.id = x.destino
    join portal2027_trimestres tr on tr.id = tt.trimestre_id
    join portal2027_matriculas m on m.salon_id = x.salon and m.anio_id = tr.anio_id
    join portal2027_estudiantes e on e.id = m.estudiante_id
    where x.code = r.code and x.origen = s.tarea and e.usuario_id = r.uid
      and tt.publicada and tt.eliminada_en is null
    limit 1;
  if dest is null then raise exception 'Estudiante no pertenece al grupo'; end if;
  select * into t from portal2027_tareas where id = dest;
  if portal2027_trimestre_cerrado(t.asignacion_id, t.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select e.id, d.grupo, e.bloqueada, e.eliminada_en, e.semana into v
    from portal2027_tareas_desglose d join portal2027_evaluaciones e on e.id = d.evaluacion_id
    where d.tarea_id = t.id and e.asignacion_id = t.asignacion_id and e.trimestre_id = t.trimestre_id
    for update of e;
  if not found or v.bloqueada or v.eliminada_en is not null then raise exception 'Desglose no disponible'; end if;
  select * into rg from portal2027_registros_semana
    where evaluacion_id = v.id and grupo = v.grupo and matricula_id = mat for update;
  if not found then raise exception 'Registro no disponible'; end if;

  insert into duelo_circuitos_finales(registro_id, duelo, nota, etapas, creado)
    values (rg.id, p_id, r.nota, r.detalle, clock_timestamp()) on conflict do nothing;
  select max(c.nota) into mejor from duelo_circuitos_finales c where c.registro_id = rg.id;
  if rg.valor is distinct from mejor then
    update portal2027_registros_semana
      set valor = mejor, version = version + 1, actualizado_en = now(), actualizado_por = s.owner
      where id = rg.id;
    insert into portal2027_historial_registros_semana(registro_id, evaluacion_id, matricula_id, accion, anterior, nuevo, version)
      values (rg.id, v.id, mat, 'editar', jsonb_build_object('valor', rg.valor), jsonb_build_object('valor', mejor), rg.version + 1);
  end if;
  select round(avg(componentes.nota), 2) into promedio from (
    select greatest(1, avg(valor)) nota from portal2027_registros_semana
    where evaluacion_id = v.id and matricula_id = mat and valor is not null
    group by case when tipo in ('Tarea','Tarea en salón') then 'Tarea en salón' else tipo end) componentes;
  if v.semana = 1 then
    select round(avg(valor), 2) into promedio from portal2027_registros_semana
      where evaluacion_id = v.id and matricula_id = mat and valor is not null;
  end if;
  select * into n from portal2027_notas where evaluacion_id = v.id and matricula_id = mat for update;
  if not found then
    insert into portal2027_notas(evaluacion_id, matricula_id, valor, actualizado_por)
      values (v.id, mat, promedio, s.owner) returning id into nid;
    insert into portal2027_historial_notas(nota_id, evaluacion_id, matricula_id, valor_nuevo, version, motivo)
      values (nid, v.id, mat, promedio, 1, 'Duelo científico');
  elsif not n.nota_manual and n.valor is distinct from promedio then
    update portal2027_notas set valor = promedio, version = version + 1, actualizado_por = s.owner, actualizado_en = now()
      where id = n.id;
    insert into portal2027_historial_notas(nota_id, evaluacion_id, matricula_id, valor_anterior, valor_nuevo, version, motivo)
      values (n.id, v.id, mat, n.valor, promedio, n.version + 1, 'Duelo científico');
  end if;
end $$;

-- Intenta guardar; si falla (p. ej. trimestre cerrado) no pierde el resultado y se reintenta después.
create or replace function public.duelo_auto_guardar_seguro(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform duelo_auto_escribir_nota(p_id);
    update duelo_progreso set guardado = clock_timestamp(), error_nota = null where id = p_id and guardado is null;
  exception when others then
    update duelo_progreso set error_nota = left(sqlerrm, 300) where id = p_id;
  end;
end $$;

-- Calcula la nota (servidor) al terminar: nota por etapa = 1 + 4 × aciertos / total; circuito = promedio de etapas.
create or replace function public.duelo_auto_cerrar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.duelo_progreso; det jsonb; fin numeric;
begin
  select * into r from duelo_progreso where id = p_id for update;
  with tot as (
    select (q->>'etapa')::int etapa, min(q->>'titulo') titulo, count(*) total
    from jsonb_array_elements(r.preguntas) q group by 1),
  hit as (
    select (x->>'etapa')::int etapa, count(*) filter (where (x->>'ok')::boolean) hits
    from jsonb_array_elements(r.resultados) x group by 1),
  e as (
    select tot.etapa, tot.titulo, tot.total, coalesce(hit.hits, 0) hits,
           round(1 + 4 * coalesce(hit.hits, 0)::numeric / tot.total, 1) nota
    from tot left join hit using (etapa))
  select jsonb_agg(jsonb_build_object('etapa', etapa, 'titulo', titulo, 'aciertos', hits, 'total', total, 'nota', nota) order by etapa),
         round(avg(nota), 1)
    into det, fin from e;
  update duelo_progreso set nota = fin, detalle = det where id = p_id;
  perform duelo_auto_guardar_seguro(p_id);
end $$;

-- Registra una respuesta (o un tiempo agotado) y avanza.
create or replace function public.duelo_auto_aplicar(p_id uuid, p_ok boolean)
returns public.duelo_progreso language plpgsql security definer set search_path = public as $$
declare r public.duelo_progreso; fin boolean;
begin
  select * into r from duelo_progreso where id = p_id for update;
  fin := r.posicion + 1 >= jsonb_array_length(r.preguntas);
  update duelo_progreso set
    aciertos = aciertos + case when p_ok then 1 else 0 end,
    resultados = resultados || jsonb_build_array(jsonb_build_object('p', posicion, 'etapa', (preguntas->posicion)->'etapa', 'ok', p_ok)),
    posicion = posicion + 1,
    limite = clock_timestamp() + make_interval(secs => coalesce(((preguntas->(posicion+1))->>'tiempo')::int, 20)),
    finalizado = case when fin then clock_timestamp() end
  where id = p_id returning * into r;
  if fin and r.modo = 'evaluado' then
    perform duelo_auto_cerrar(p_id);
    select * into r from duelo_progreso where id = p_id;
  end if;
  return r;
end $$;

-- 4. Funciones públicas para el estudiante ------------------------------------
-- Estado actual (también sirve para reconectar). Reintenta guardar la nota si quedó pendiente.
create or replace function public.duelo_auto_estado(p_intento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.duelo_progreso; cierre timestamptz;
begin
  if auth.uid() is null then raise exception 'Inicie sesión'; end if;
  select * into r from duelo_progreso where id = p_intento and uid = auth.uid() for update;
  if not found then raise exception 'Intento no disponible'; end if;
  if r.finalizado is null and r.modo = 'evaluado' then
    select cierra_en into cierre from duelo_salas where code = r.code;
    if cierre is not null and clock_timestamp() >= cierre + interval '2 minutes' then
      while r.finalizado is null loop r := duelo_auto_aplicar(p_intento, false); end loop;
    end if;
  end if;
  if r.finalizado is null and clock_timestamp() >= r.limite + interval '2 seconds' then
    r := duelo_auto_aplicar(p_intento, false);
  end if;
  if r.modo = 'evaluado' and r.finalizado is not null and r.guardado is null and r.nota is not null then
    perform duelo_auto_guardar_seguro(p_intento);
    select * into r from duelo_progreso where id = p_intento;
  end if;
  return duelo_auto_vista(r);
end $$;

create or replace function public.duelo_auto_responder(p_intento uuid, p_posicion integer, p_respuesta text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.duelo_progreso; q jsonb; ok boolean; ult jsonb := null;
begin
  if auth.uid() is null then raise exception 'Inicie sesión'; end if;
  select * into r from duelo_progreso where id = p_intento and uid = auth.uid() for update;
  if not found then raise exception 'Intento no disponible'; end if;
  if r.finalizado is null and r.posicion = p_posicion then
    q := r.preguntas->r.posicion;
    ok := clock_timestamp() < r.limite + interval '2 seconds' and duelo_auto_comprobar(q, p_respuesta);
    ult := jsonb_build_object('posicion', p_posicion, 'correcto', ok);
    if r.modo = 'practica' and not duelo_auto_eval_activa(r.tarea) then
      ult := ult || jsonb_build_object('correcta', q->>'correct');
    end if;
    r := duelo_auto_aplicar(p_intento, ok);
  end if;
  return duelo_auto_vista(r, ult);
end $$;

-- PRÁCTICA: sin código, sin profesor, sin nota, intentos ilimitados, 24 horas.
create or replace function public.duelo_practica_autonoma_iniciar(p_tarea uuid, p_por_etapa integer default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t public.portal2027_tareas; pref text; e record; qs jsonb := '[]'::jsonb; sub jsonb; r public.duelo_progreso;
  k integer := greatest(1, least(coalesce(p_por_etapa, 1), 5));
begin
  if auth.uid() is null then raise exception 'Inicie sesión'; end if;
  select * into t from portal2027_tareas where id = p_tarea and publicada and eliminada_en is null;
  if not found then raise exception 'Circuito no publicado o eliminado'; end if;
  if not exists(select 1 from portal2027_asignaciones a
      join portal2027_trimestres tr on tr.id = t.trimestre_id
      join portal2027_matriculas m on m.salon_id = a.salon_id and m.anio_id = tr.anio_id
      join portal2027_estudiantes es on es.id = m.estudiante_id
      where a.id = t.asignacion_id and es.usuario_id = auth.uid()) then
    raise exception 'No pertenece al salón del circuito'; end if;
  pref := substring(t.titulo from '^(.*) · [0-9]+\. .+$');
  -- cierra prácticas abiertas anteriores del mismo estudiante (evita conflictos al repetir)
  update duelo_progreso set finalizado = clock_timestamp()
    where uid = auth.uid() and modo = 'practica' and tarea = p_tarea and finalizado is null;
  for e in
    select q.id, q.titulo, q.preguntas, row_number() over (order by q.etapa, q.id) ord from (
      select distinct on (etapa) x.id, x.titulo, b.preguntas,
             coalesce(substring(x.titulo from ' · ([0-9]+)\. ')::integer, 1) etapa
      from portal2027_tareas x join duelo_bancos b on b.tarea = x.id
      where x.asignacion_id = t.asignacion_id and x.trimestre_id = t.trimestre_id
        and x.publicada and x.eliminada_en is null
        and (x.id = t.id or (pref is not null and substring(x.titulo from '^(.*) · [0-9]+\. .+$') = pref))
      order by etapa, (x.id = t.id) desc, x.id) q
    order by ord
  loop
    sub := duelo_auto_armar(e.preguntas, k, e.ord::int, e.titulo);
    qs := qs || sub;
  end loop;
  if jsonb_array_length(qs) = 0 then raise exception 'No hay preguntas publicadas'; end if;
  insert into duelo_progreso(uid, tarea, preguntas, limite, modo)
    values (auth.uid(), p_tarea, qs, clock_timestamp() + make_interval(secs => (qs->0->>'tiempo')::int), 'practica')
    returning * into r;
  return duelo_auto_vista(r);
end $$;

-- EVALUACIÓN: el estudiante escribe el código y empieza solo.
create or replace function public.duelo_evaluado_iniciar(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.duelo_salas; ult public.duelo_progreso; r public.duelo_progreso; e record;
  qs jsonb := '[]'::jsonb; sub jsonb; cant integer; n integer := 1; c text;
begin
  if auth.uid() is null then raise exception 'Inicie sesión'; end if;
  select * into s from duelo_salas where code = p_code;
  if not found then raise exception 'Código de circuito inexistente'; end if;
  if coalesce(s.config->>'autonomo', 'false') <> 'true' then
    raise exception 'Este código aún no está habilitado para jugar sin el profesor. Avise al profesor.'; end if;
  if not exists(select 1 from duelo_sesion_tareas x
      join portal2027_tareas t on t.id = x.destino
      join portal2027_trimestres tr on tr.id = t.trimestre_id
      join portal2027_matriculas m on m.salon_id = x.salon and m.anio_id = tr.anio_id
      join portal2027_estudiantes es on es.id = m.estudiante_id
      where x.code = p_code and es.usuario_id = auth.uid() and t.publicada and t.eliminada_en is null) then
    raise exception 'Tu salón no está autorizado para este código. Consulta al profesor.'; end if;

  -- ¿ya tiene un intento? Se continúa (reconexión) y no se duplica.
  select * into ult from duelo_progreso where uid = auth.uid() and code = p_code and modo = 'evaluado'
    order by intento_n desc limit 1;
  if found then
    if ult.finalizado is null
       or not exists(select 1 from duelo_repeticiones where code = p_code and uid = auth.uid() and intento = 'auto:' || ult.id::text)
    then return duelo_auto_estado(ult.id); end if;
    n := ult.intento_n + 1;
  end if;

  if s.abre_en is not null and clock_timestamp() < s.abre_en then raise exception 'El circuito todavía no está abierto'; end if;
  if s.cierra_en is not null and clock_timestamp() >= s.cierra_en then raise exception 'El horario del circuito ha terminado'; end if;
  if not duelo_abierto(s.tarea) then raise exception 'Ejercicio fuera del horario'; end if;

  if n = 1 then
    insert into duelo_control_evaluado(tarea, uid, code) values (s.tarea, auth.uid(), p_code) on conflict do nothing;
    select code into c from duelo_control_evaluado where tarea = s.tarea and uid = auth.uid();
    if c is distinct from p_code then raise exception 'Ya realizaste esta evaluación con otro código'; end if;
  end if;

  for e in
    select d.*, row_number() over (order by d.num, d.titulo) ord from (
      select distinct on (x.destino) x.origen, x.destino, t.titulo, b.preguntas, b.inicio, b.fin,
             coalesce(substring(t.titulo from ' · ([0-9]+)\. ')::integer, 1) num
      from duelo_sesion_tareas x
      join portal2027_tareas t on t.id = x.destino
      join duelo_bancos b on b.tarea = x.destino
      join portal2027_trimestres tr on tr.id = t.trimestre_id
      join portal2027_matriculas m on m.salon_id = x.salon and m.anio_id = tr.anio_id
      join portal2027_estudiantes es on es.id = m.estudiante_id
      where x.code = p_code and es.usuario_id = auth.uid() and t.publicada and t.eliminada_en is null
      order by x.destino) d
    order by ord
  loop
    if (e.inicio is not null and clock_timestamp() < e.inicio) or (e.fin is not null and clock_timestamp() >= e.fin) then
      raise exception 'Etapa fuera de horario: %', e.titulo; end if;
    cant := coalesce((s.config->'cantidades'->>(e.origen::text))::integer, 1);
    sub := duelo_auto_armar(e.preguntas, cant, e.ord::int, e.titulo);
    if jsonb_array_length(sub) = 0 then raise exception 'Etapa sin preguntas: %', e.titulo; end if;
    qs := qs || sub;
  end loop;
  if jsonb_array_length(qs) = 0 then raise exception 'No hay preguntas disponibles'; end if;

  begin
    insert into duelo_progreso(uid, tarea, preguntas, limite, modo, code, intento_n)
      values (auth.uid(), s.tarea, qs, clock_timestamp() + make_interval(secs => (qs->0->>'tiempo')::int), 'evaluado', p_code, n)
      returning * into r;
  exception when unique_violation then
    select * into r from duelo_progreso where uid = auth.uid() and code = p_code and modo = 'evaluado' and intento_n = n;
  end;
  return duelo_auto_vista(r);
end $$;

-- 5. Funciones para el profesor (solo configurar y consultar; no necesita estar conectado después) --
-- p_cantidades: {"<id de la etapa origen>": cantidad, ...}  (una entrada por etapa)
create or replace function public.duelo_evaluado_configurar(p_code text, p_cantidades jsonb,
  p_abre timestamptz default null, p_cierra timestamptz default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare s public.duelo_salas; o record; cant integer; tam integer;
begin
  select * into s from duelo_salas where code = p_code and owner = auth.uid();
  if not found then raise exception 'Sin permiso'; end if;
  if jsonb_typeof(p_cantidades) is distinct from 'object' then raise exception 'Cantidades inválidas'; end if;
  if p_abre is not null and p_cierra is not null and p_abre >= p_cierra then
    raise exception 'La apertura debe ser anterior al cierre'; end if;
  for o in select distinct x.origen from duelo_sesion_tareas x where x.code = p_code loop
    cant := (p_cantidades->>(o.origen::text))::integer;
    select jsonb_array_length(preguntas) into tam from duelo_bancos where tarea = o.origen;
    if cant is null or cant < 1 or tam is null or cant > tam then
      raise exception 'Cantidad inválida para una etapa (máximo %)', coalesce(tam, 0); end if;
  end loop;
  update duelo_salas set config = jsonb_build_object('autonomo', true, 'cantidades', p_cantidades),
    abre_en = p_abre, cierra_en = p_cierra where code = p_code;
  return true;
end $$;

create or replace function public.duelo_evaluado_resumen(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from duelo_salas where code = p_code and owner = auth.uid()) then
    raise exception 'Sin permiso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'estudiante', trim(coalesce(e.nombres,'') || ' ' || coalesce(e.apellidos,'')),
      'intento', p.intento_n, 'aciertos', p.aciertos, 'total', jsonb_array_length(p.preguntas),
      'nota', p.nota, 'inicio', p.creado, 'finalizado', p.finalizado,
      'guardado', p.guardado, 'error_nota', p.error_nota) order by p.creado)
    from duelo_progreso p left join portal2027_estudiantes e on e.usuario_id = p.uid
    where p.code = p_code and p.modo = 'evaluado'), '[]'::jsonb);
end $$;

create or replace function public.duelo_evaluado_autorizar_repeticion(p_code text, p_uid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare ult public.duelo_progreso;
begin
  if not exists(select 1 from duelo_salas where code = p_code and owner = auth.uid()) then
    raise exception 'Sin permiso'; end if;
  select * into ult from duelo_progreso where uid = p_uid and code = p_code and modo = 'evaluado'
    order by intento_n desc limit 1;
  if not found or ult.finalizado is null then raise exception 'El estudiante no tiene un intento terminado'; end if;
  if not exists(select 1 from duelo_repeticiones where code = p_code and uid = p_uid and intento = 'auto:' || ult.id::text) then
    insert into duelo_repeticiones(code, uid, intento) values (p_code, p_uid, 'auto:' || ult.id::text);
  end if;
  return true;
end $$;

-- 6. Permisos ------------------------------------------------------------------
revoke all on function
  public.duelo_auto_norm(text), public.duelo_auto_acento(text), public.duelo_auto_comprobar(jsonb, text),
  public.duelo_auto_armar(jsonb, integer, integer, text), public.duelo_auto_vista(public.duelo_progreso, jsonb),
  public.duelo_auto_eval_activa(uuid), public.duelo_auto_escribir_nota(uuid), public.duelo_auto_guardar_seguro(uuid),
  public.duelo_auto_cerrar(uuid), public.duelo_auto_aplicar(uuid, boolean),
  public.duelo_auto_estado(uuid), public.duelo_auto_responder(uuid, integer, text),
  public.duelo_practica_autonoma_iniciar(uuid, integer), public.duelo_evaluado_iniciar(text),
  public.duelo_evaluado_configurar(text, jsonb, timestamptz, timestamptz), public.duelo_evaluado_resumen(text),
  public.duelo_evaluado_autorizar_repeticion(text, uuid)
  from public, anon, authenticated;

grant execute on function
  public.duelo_auto_estado(uuid), public.duelo_auto_responder(uuid, integer, text),
  public.duelo_practica_autonoma_iniciar(uuid, integer), public.duelo_evaluado_iniciar(text),
  public.duelo_evaluado_configurar(text, jsonb, timestamptz, timestamptz), public.duelo_evaluado_resumen(text),
  public.duelo_evaluado_autorizar_repeticion(text, uuid)
  to authenticated;

commit;
