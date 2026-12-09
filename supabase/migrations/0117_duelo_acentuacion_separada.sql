-- 0117 · Duelo Científico · Español y acentuación: palabra y clasificación se evalúan por separado.
-- Qué hace:
--   1. La respuesta llega como JSON {"palabra": "...", "clase": "..."} (también acepta el formato antiguo "palabra - clase").
--   2. Normaliza (Unicode NFC, mayúsculas/minúsculas, espacios) y CONSERVA las tildes de la palabra.
--   3. Evalúa la palabra y la clasificación de forma independiente; la pregunta es correcta solo si ambas lo son.
--   4. Si la respuesta correcta del banco no trae clasificación, solo se evalúa la palabra.
--   5. El navegador recibe "pide_clase" (nunca la respuesta correcta) para saber si debe mostrar los botones.
--   6. En PRÁCTICA, la respuesta devuelve el detalle (palabra_ok / clase_ok) y la respuesta correcta; en EVALUACIÓN
--      no se revela nada (igual que antes). La práctica suma unos segundos de lectura al reloj de la pregunta
--      siguiente para que los 20 s se conserven completos.
-- No modifica bancos de preguntas, notas, rankings ni tablas. Es seguro ejecutarla más de una vez.
begin;

-- 1. Auxiliares ----------------------------------------------------------------
create or replace function public.duelo_auto_clase(x text) returns text
language sql immutable set search_path = public as $$
  select case regexp_replace(
           lower(translate(btrim(normalize(coalesce(x, ''), NFC)), 'ÁÉÍÓÚÜ', 'áéíóúü')),
           '[.:;,[:space:]]+$', '')
    when 'aguda' then 'aguda'
    when 'grave' then 'grave'
    when 'llana' then 'grave'
    when 'esdrújula' then 'esdrújula'
    when 'esdrujula' then 'esdrújula'
    when 'sobresdrújula' then 'sobresdrújula'
    when 'sobresdrujula' then 'sobresdrújula'
    when 'sobreesdrújula' then 'sobresdrújula'
    when 'sobreesdrujula' then 'sobresdrújula'
    else '' end
$$;

-- Palabra normalizada: NFC, sin espacios sobrantes, minúsculas. NO quita las tildes.
create or replace function public.duelo_auto_palabra(x text) returns text
language sql immutable set search_path = public as $$
  select lower(translate(
    btrim(regexp_replace(
      regexp_replace(normalize(coalesce(x, ''), NFC), '[\u200B-\u200D\uFEFF]', '', 'g'),
      '[[:space:]\u00A0]+', ' ', 'g')),
    'ÁÉÍÓÚÜÑ', 'áéíóúüñ'))
$$;

-- Evalúa palabra y clasificación por separado.
create or replace function public.duelo_auto_acento_partes(q jsonb, resp text) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  cor text := btrim(normalize(coalesce(q->>'correct', ''), NFC));
  m text[]; cpal text; ccla text := '';
  rpal text := ''; rcla text := ''; o jsonb := null;
  pide boolean; pok boolean; cok boolean;
begin
  m := regexp_match(cor, '^(.*?)[[:space:]]*[–—-][[:space:]]*([^[:space:]–—-]+)[[:space:]]*$');
  if m is not null and duelo_auto_clase(m[2]) <> '' then
    cpal := m[1]; ccla := duelo_auto_clase(m[2]);
  else
    cpal := cor;
  end if;
  pide := ccla <> '';

  if resp is not null and left(btrim(resp), 1) = '{' then
    begin o := btrim(resp)::jsonb; exception when others then o := null; end;
  end if;
  if o is not null and jsonb_typeof(o) = 'object' then
    rpal := coalesce(o->>'palabra', ''); rcla := coalesce(o->>'clase', '');
  else
    m := regexp_match(btrim(normalize(coalesce(resp, ''), NFC)),
                      '^(.*?)[[:space:]]*[–—-][[:space:]]*([^[:space:]–—-]+)[[:space:]]*$');
    if m is not null and duelo_auto_clase(m[2]) <> '' then
      rpal := m[1]; rcla := m[2];
    else
      rpal := coalesce(resp, ''); rcla := '';
    end if;
  end if;

  pok := duelo_auto_palabra(rpal) <> '' and duelo_auto_palabra(rpal) = duelo_auto_palabra(cpal);
  cok := case when pide then duelo_auto_clase(rcla) = ccla else null end;
  return jsonb_build_object('pide_clase', pide, 'palabra_ok', pok, 'clase_ok', cok,
                            'ok', pok and coalesce(cok, true));
end $$;

create or replace function public.duelo_auto_pide_clase(q jsonb) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(q->>'tipo' = 'escrito' and q->>'cat' = 'Español · Acentuación'
                  and (duelo_auto_acento_partes(q, '')->>'pide_clase')::boolean, false)
$$;

-- 2. Comprobación (acentuación: palabra Y clasificación) -------------------------
create or replace function public.duelo_auto_comprobar(q jsonb, resp text) returns boolean
language sql immutable set search_path = public as $$
  select case
    when resp is null then false
    when q->>'tipo' = 'matching' then replace(btrim(resp), ' ', '') = replace(q->>'correct', ' ', '')
    when q->>'tipo' = 'escrito' and q->>'cat' = 'Español · Acentuación'
      then coalesce((duelo_auto_acento_partes(q, resp)->>'ok')::boolean, false)
    when q->>'tipo' = 'escrito' then duelo_auto_norm(resp) = duelo_auto_norm(q->>'correct')
    else lower(btrim(resp)) = lower(btrim(q->>'correct'))
  end
$$;

-- 3. Lo que ve el navegador: igual que antes + "pide_clase" en preguntas de acentuación.
--    Sigue sin incluir NUNCA la respuesta correcta de la pregunta en curso.
create or replace function public.duelo_auto_vista(r public.duelo_progreso, p_ultimo jsonb default null)
returns jsonb language sql set search_path = public as $$
  select jsonb_build_object(
    'intento', r.id, 'modo', r.modo, 'posicion', r.posicion,
    'total', jsonb_array_length(r.preguntas),
    'etapas', (select count(distinct q->>'etapa') from jsonb_array_elements(r.preguntas) q),
    'aciertos', r.aciertos, 'limite', r.limite, 'servidor', clock_timestamp(),
    'finalizado', r.finalizado, 'nota', r.nota, 'detalle', r.detalle,
    'guardado', r.guardado, 'error_nota', r.error_nota, 'ultimo', p_ultimo,
    'pregunta', case when r.finalizado is null then
        ((r.preguntas->r.posicion) - 'correct')
        || case when (r.preguntas->r.posicion)->>'cat' = 'Español · Acentuación'
                then jsonb_build_object('pide_clase', duelo_auto_pide_clase(r.preguntas->r.posicion))
                else '{}'::jsonb end
      end)
$$;

-- 4. Responder: devuelve el detalle por componente (solo en práctica) ----------------
create or replace function public.duelo_auto_responder(p_intento uuid, p_posicion integer, p_respuesta text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.duelo_progreso; q jsonb; ok boolean; ult jsonb := null; det jsonb;
        revela boolean := false; tarde boolean := false;
begin
  if auth.uid() is null then raise exception 'Inicie sesión'; end if;
  select * into r from duelo_progreso where id = p_intento and uid = auth.uid() for update;
  if not found then raise exception 'Intento no disponible'; end if;
  if r.finalizado is null and r.posicion = p_posicion then
    q := r.preguntas->r.posicion;
    tarde := clock_timestamp() >= r.limite + interval '2 seconds';
    ok := not tarde and duelo_auto_comprobar(q, p_respuesta);
    ult := jsonb_build_object('posicion', p_posicion, 'correcto', ok);
    revela := r.modo = 'practica' and not duelo_auto_eval_activa(r.tarea);
    if revela then
      ult := ult || jsonb_build_object('correcta', q->>'correct', 'tarde', tarde);
      if q->>'tipo' = 'escrito' and q->>'cat' = 'Español · Acentuación' and not tarde
         and btrim(coalesce(p_respuesta, '')) <> '' then
        det := duelo_auto_acento_partes(q, p_respuesta);
        ult := ult || jsonb_build_object('palabra_ok', det->'palabra_ok', 'clase_ok', det->'clase_ok',
                                         'pide_clase', det->'pide_clase');
      end if;
    end if;
    r := duelo_auto_aplicar(p_intento, ok);
    -- Práctica: tiempo de lectura de la retroalimentación (el reloj de la siguiente pregunta arranca al responder).
    if r.modo = 'practica' and r.finalizado is null then
      update duelo_progreso
        set limite = limite + make_interval(secs => case when revela and not ok then 4.1 else 1.6 end)
        where id = p_intento returning * into r;
    end if;
  end if;
  return duelo_auto_vista(r, ult);
end $$;

-- 5. Permisos (igual que 0111: solo responder es público para el estudiante) ----------
revoke all on function
  public.duelo_auto_clase(text), public.duelo_auto_palabra(text),
  public.duelo_auto_acento_partes(jsonb, text), public.duelo_auto_pide_clase(jsonb),
  public.duelo_auto_comprobar(jsonb, text), public.duelo_auto_vista(public.duelo_progreso, jsonb),
  public.duelo_auto_responder(uuid, integer, text)
  from public, anon, authenticated;
grant execute on function public.duelo_auto_responder(uuid, integer, text) to authenticated;

-- 6. Autoprueba: si algo no cumple, toda la migración se revierte --------------------
do $$
declare
  q jsonb := jsonb_build_object('tipo', 'escrito', 'cat', 'Español · Acentuación', 'correct', 'científico - esdrújula');
  g jsonb := jsonb_build_object('tipo', 'escrito', 'cat', 'Español · Acentuación', 'correct', 'árbol - llana');
  s jsonb := jsonb_build_object('tipo', 'escrito', 'cat', 'Español · Acentuación', 'correct', 'canción');
  p jsonb;
begin
  assert duelo_auto_comprobar(q, '{"palabra":"científico","clase":"esdrújula"}'), 'caso base';
  assert duelo_auto_comprobar(q, '{"palabra":"  CIENTÍFICO  ","clase":"Esdrújula"}'), 'mayúsculas y espacios';
  assert duelo_auto_comprobar(q, E'{"palabra":"cienti\u0301fico","clase":"esdrújula"}'), 'tilde combinada (NFD)';
  assert duelo_auto_comprobar(q, 'científico - esdrújula'), 'formato antiguo';
  assert duelo_auto_comprobar(q, 'científico – esdrujula'), 'formato antiguo con raya y sin tilde en la clase';
  assert not duelo_auto_comprobar(q, '{"palabra":"cientifico","clase":"esdrújula"}'), 'sin tilde no se acepta';
  assert not duelo_auto_comprobar(q, '{"palabra":"científico","clase":"grave"}'), 'clase equivocada';
  assert not duelo_auto_comprobar(q, '{"palabra":"científico","clase":""}'), 'sin clase';
  assert not duelo_auto_comprobar(q, ''), 'vacía';
  assert duelo_auto_comprobar(g, '{"palabra":"Árbol","clase":"grave"}'), 'llana equivale a grave';
  assert duelo_auto_comprobar(s, '{"palabra":"CANCIÓN"}'), 'sin clasificación en el banco';
  assert not duelo_auto_comprobar(s, '{"palabra":"cancion"}'), 'sin clasificación y sin tilde';
  p := duelo_auto_acento_partes(q, '{"palabra":"cientifico","clase":"esdrújula"}');
  assert (p->>'palabra_ok')::boolean = false and (p->>'clase_ok')::boolean = true, 'detalle independiente';
  p := duelo_auto_acento_partes(q, '{"palabra":"científico","clase":"aguda"}');
  assert (p->>'palabra_ok')::boolean = true and (p->>'clase_ok')::boolean = false, 'detalle independiente 2';
  assert duelo_auto_pide_clase(q) and not duelo_auto_pide_clase(s), 'pide_clase';
end $$;

commit;
