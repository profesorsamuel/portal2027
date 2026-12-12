BEGIN;
create or replace function public.portal2027_agregar_adjunto_tarea(
  p_tarea uuid, p_tipo text, p_titulo text, p_ruta text default null, p_nombre text default null, p_enlace text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t record; v_id uuid; v_orden integer; v_titulo text := left(trim(coalesce(p_titulo, '')), 120);
begin
  select * into t from public.portal2027_tareas where id = p_tarea for update;
  if not found then raise exception 'La tarea no existe'; end if;
  if not public.portal2027_puede_editar_asignacion(t.asignacion_id) then
    raise exception 'No tiene permiso para esta acción (row-level security)';
  end if;
  if t.eliminada_en is not null then raise exception 'La tarea está en la papelera'; end if;
  if v_titulo = '' then raise exception 'Escriba un título para el adjunto'; end if;
  if (select count(*) from public.portal2027_tareas_adjuntos where tarea_id = p_tarea) >= 50 then
    raise exception 'Una tarea admite hasta 50 adjuntos';
  end if;

  if p_tipo = 'enlace' then
    if nullif(trim(coalesce(p_enlace, '')), '') is null or trim(p_enlace) !~* '^https?://[^[:space:]]+$' then
      raise exception 'Enlace inválido';
    end if;
    p_ruta := null; p_nombre := null;
  elsif p_tipo in ('pdf', 'imagen') then
    if p_ruta is null or p_ruta !~ ('^' || t.asignacion_id::text || '/tareas/' || p_tarea::text || '/[^/]+$') then
      raise exception 'El archivo no corresponde a esta tarea';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'portal2027-materiales' and o.name = p_ruta) then
      raise exception 'Un archivo no se encontró en el servidor; vuelva a subirlo';
    end if;
    p_enlace := null;
  else
    raise exception 'Tipo de adjunto inválido';
  end if;

  select coalesce(max(orden), 0) + 1 into v_orden from public.portal2027_tareas_adjuntos where tarea_id = p_tarea;
  insert into public.portal2027_tareas_adjuntos (tarea_id, tipo, titulo, archivo_ruta, archivo_nombre, enlace, orden)
    values (p_tarea, p_tipo, v_titulo, p_ruta, p_nombre, nullif(trim(coalesce(p_enlace, '')), ''), v_orden)
    returning id into v_id;
  return v_id;
end $$;
create or replace function public.portal2027_nueva_actividad_visible(p_clase uuid,p_titulo text,p_instrucciones text,p_fecha_limite timestamptz,p_escrito boolean,p_publicada boolean)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare c portal2027_plan_clases; ev uuid; tarea uuid;
begin
 select * into strict c from portal2027_plan_clases where id=p_clase and eliminada_en is null;
 if portal2027_puede_editar_asignacion(c.asignacion_id) is not true or portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Clase no disponible'; end if;
 if c.numero in(12,13) or p_escrito then
   ev:=portal2027_columna_unidad(c.asignacion_id,c.trimestre_id,c.numero,case when c.numero=13 then 'examen' else 'ejercicio_escrito' end,p_titulo);
 end if;
 tarea:=portal2027_crear_tarea_clase(c.asignacion_id,c.trimestre_id,p_titulo,p_instrucciones,p_fecha_limite,ev,coalesce(p_publicada,false),c.id);
 perform portal2027_definir_ambito_tarea(tarea,'casa');
 return tarea;
end $$;
revoke all on function public.portal2027_nueva_actividad_visible(uuid,text,text,timestamptz,boolean,boolean) from public,anon;
grant execute on function public.portal2027_nueva_actividad_visible(uuid,text,text,timestamptz,boolean,boolean) to authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
