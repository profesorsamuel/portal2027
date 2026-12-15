-- Permitir hasta veinte fotografías por entrega sin alterar las entregas existentes.
begin;
alter table public.portal2027_entregas drop constraint if exists portal2027_entregas_archivos_lista;
alter table public.portal2027_entregas add constraint portal2027_entregas_archivos_lista check (jsonb_typeof(archivos)='array' and (jsonb_array_length(archivos) between 1 and 2000 or (archivos='[]'::jsonb and archivo_ruta='' and archivo_nombre in ('Lectura automática','Práctica automática','Respuesta de laboratorio'))));
create or replace function public.portal2027_entregar_tarea_archivos(
  p_tarea uuid, p_archivos jsonb, p_comentario text default null, p_version integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; en record; v_mat uuid; v_existe boolean; v_archivo jsonb;
  v_lista jsonb := '[]'::jsonb; v_rutas text[] := array[]::text[];
  v_ruta text; v_nombre text; v_version integer; v_tardia boolean;
  v_comentario text := left(trim(coalesce(p_comentario, '')), 1000);
begin
  if auth.uid() is null then raise exception 'Debe iniciar sesión'; end if;
  select * into t from public.portal2027_tareas where id = p_tarea for share;
  if not found or not t.publicada or t.eliminada_en is not null then raise exception 'La tarea no está disponible'; end if;
  v_mat := public.portal2027_mi_matricula_en_asignacion(t.asignacion_id);
  if v_mat is null then raise exception 'No tiene permiso para esta entrega'; end if;
  -- Serializa también la primera entrega, cuando aún no existe una fila que bloquear.
  perform pg_advisory_xact_lock(hashtextextended(p_tarea::text || '/' || v_mat::text, 0));
  if p_archivos is null or jsonb_typeof(p_archivos) <> 'array' then raise exception 'Seleccione los archivos de su entrega'; end if;
  if jsonb_array_length(p_archivos)> (case when coalesce(t.instrucciones,'') like 'LAB2027:%' then 2000 else 20 end) or (jsonb_array_length(p_archivos)=0 and (coalesce(t.instrucciones,'') not like 'LAB2027:%' or v_comentario='')) then raise exception 'La entrega debe contener entre 1 y 20 archivos'; end if;
  for v_archivo in select value from jsonb_array_elements(p_archivos) loop
    if jsonb_typeof(v_archivo) <> 'object' or jsonb_typeof(v_archivo->'ruta') is distinct from 'string'
      or jsonb_typeof(v_archivo->'nombre') is distinct from 'string' then raise exception 'Los datos de un archivo no son válidos'; end if;
    v_ruta := v_archivo->>'ruta'; v_nombre := trim(v_archivo->>'nombre');
    if v_ruta is null or length(v_ruta) > 1024 or v_nombre = '' or length(v_nombre) > 200
      or v_ruta !~ ('^' || p_tarea::text || '/' || v_mat::text || '/[^/]+$')
      or split_part(v_ruta, '/', 3) in ('.', '..') then raise exception 'El archivo no corresponde a su entrega'; end if;
    if v_ruta = any(v_rutas) then raise exception 'La entrega contiene un archivo repetido'; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'portal2027-entregas' and o.name = v_ruta) then
      raise exception 'Un archivo no se encontró en el servidor; vuelva a subirlo'; end if;
    v_rutas := array_append(v_rutas, v_ruta);
    v_lista := v_lista || jsonb_build_array(jsonb_build_object('ruta', v_ruta, 'nombre', v_nombre));
  end loop;
  select * into en from public.portal2027_entregas where tarea_id = p_tarea and matricula_id = v_mat for update;
  v_existe := found;
  if v_existe then
    -- Un reintento de la misma solicitud ya confirmada no duplica ni cambia su fecha.
    if en.archivos = v_lista and en.comentario = v_comentario
      and en.version = coalesce(p_version, 0) + 1 then
      return jsonb_build_object('version', en.version, 'tardia', en.tardia, 'sin_cambio', true);
    end if;
    if en.estado = 'revisada' then raise exception 'La entrega ya fue revisada; no se puede reemplazar'; end if;
    if p_version is distinct from en.version then raise exception 'CONFLICTO: la entrega cambió. Recargue antes de reenviar'; end if;
  elsif p_version is not null then
    raise exception 'CONFLICTO: la entrega cambió. Recargue antes de reenviar';
  end if;
  v_tardia := t.fecha_limite is not null and now() > t.fecha_limite;
  if v_existe then
    update public.portal2027_entregas set archivos = v_lista,
      archivo_ruta = coalesce(v_lista->0->>'ruta',''), archivo_nombre = coalesce(v_lista->0->>'nombre','Respuesta de laboratorio'),
      comentario = v_comentario, entregada_en = now(), tardia = v_tardia, version = version + 1
      where id = en.id returning version into v_version;
  else
    insert into public.portal2027_entregas(tarea_id, matricula_id, archivos, archivo_ruta, archivo_nombre, comentario, tardia)
      values(p_tarea, v_mat, v_lista, coalesce(v_lista->0->>'ruta',''), coalesce(v_lista->0->>'nombre','Respuesta de laboratorio'), v_comentario, v_tardia)
      returning version into v_version;
  end if;
  return jsonb_build_object('version', v_version, 'tardia', v_tardia);
end $$;
notify pgrst, 'reload schema';
commit;
