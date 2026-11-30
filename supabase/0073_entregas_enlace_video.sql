-- Entrega de video por ENLACE (Google Drive o YouTube). No usa almacenamiento de Supabase.
-- Ejecutar una sola vez en Supabase > SQL Editor, después de 0045. No toca entregas, notas ni archivos existentes.
-- La entrega queda como archivos = [{"enlace": "<url>", "nombre": "Video (enlace)"}].
begin;
create or replace function public.portal2027_entregar_enlace_video(
  p_tarea uuid, p_enlace text, p_comentario text default null, p_version integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; en record; v_mat uuid; v_existe boolean; v_enlace text := trim(coalesce(p_enlace, ''));
  v_lista jsonb; v_version integer; v_tardia boolean;
  v_comentario text := left(trim(coalesce(p_comentario, '')), 1000);
begin
  if auth.uid() is null then raise exception 'Debe iniciar sesión'; end if;
  select * into t from public.portal2027_tareas where id = p_tarea for share;
  if not found or not t.publicada or t.eliminada_en is not null then raise exception 'La tarea no está disponible'; end if;
  v_mat := public.portal2027_mi_matricula_en_asignacion(t.asignacion_id);
  if v_mat is null then raise exception 'No tiene permiso para esta entrega'; end if;
  if length(v_enlace) > 500 or v_enlace !~* '^https://(drive\.google\.com/|docs\.google\.com/|www\.youtube\.com/|youtube\.com/|m\.youtube\.com/|youtu\.be/)[^[:space:]]+$' then
    raise exception 'El enlace debe ser de Google Drive o YouTube (empieza con https://)';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_tarea::text || '/' || v_mat::text, 0));
  v_lista := jsonb_build_array(jsonb_build_object('enlace', v_enlace, 'nombre', 'Video (enlace)'));
  select * into en from public.portal2027_entregas where tarea_id = p_tarea and matricula_id = v_mat for update;
  v_existe := found;
  if v_existe then
    if en.archivos = v_lista and en.comentario = v_comentario and en.version = coalesce(p_version, 0) + 1 then
      return jsonb_build_object('version', en.version, 'tardia', en.tardia, 'sin_cambio', true);
    end if;
    if en.estado = 'revisada' then raise exception 'La entrega ya fue revisada; no se puede reemplazar'; end if;
    if p_version is distinct from en.version then raise exception 'CONFLICTO: la entrega cambió. Recargue antes de reenviar'; end if;
  elsif p_version is not null then
    raise exception 'CONFLICTO: la entrega cambió. Recargue antes de reenviar';
  end if;
  v_tardia := t.fecha_limite is not null and now() > t.fecha_limite;
  if v_existe then
    update public.portal2027_entregas set archivos = v_lista, archivo_ruta = '', archivo_nombre = 'Video (enlace)',
      comentario = v_comentario, entregada_en = now(), tardia = v_tardia, version = version + 1
      where id = en.id returning version into v_version;
  else
    insert into public.portal2027_entregas(tarea_id, matricula_id, archivos, archivo_ruta, archivo_nombre, comentario, tardia)
      values(p_tarea, v_mat, v_lista, '', 'Video (enlace)', v_comentario, v_tardia) returning version into v_version;
  end if;
  return jsonb_build_object('version', v_version, 'tardia', v_tardia);
end $$;
revoke all on function public.portal2027_entregar_enlace_video(uuid, text, text, integer) from public, anon;
grant execute on function public.portal2027_entregar_enlace_video(uuid, text, text, integer) to authenticated;
notify pgrst, 'reload schema';
commit;
