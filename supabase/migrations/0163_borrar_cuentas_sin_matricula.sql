-- =====================================================================
-- 0163 · Botón «Borrar definitivamente» en Personas > Sin matrícula 2027 (solo administradores)
--
-- Función: portal2027_borrar_cuentas_sin_matricula(p_ejecutar boolean)
--   p_ejecutar = false → solo LISTA las cuentas que borraría (no borra nada).
--   p_ejecutar = true  → BORRA esas cuentas y todo lo ligado a ellas.
--
-- Cuentas afectadas: correo @estudiantes.portal2027.app, activas, SIN matrícula 2027,
-- que no son administrador/profesor/consejero ni la cuenta de quien ejecuta.
-- Los estudiantes con matrícula 2027 (incluidos los de prueba) NO se tocan.
-- ESTA ACCIÓN NO SE PUEDE DESHACER: haga un respaldo antes.
-- =====================================================================

create or replace function public.portal2027_borrar_cuentas_sin_matricula(p_ejecutar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  r record;
  n bigint;
  total bigint;
  vuelta int := 0;
  v_est uuid[];
  v_usr uuid[];
  v_mat uuid[];
  v_cant int;
  v_lista jsonb;
  v_vacios text;
  v_cond text;
  v_tablas text[] := array['portal2027_estudiantes', 'portal2027_matriculas', 'portal2027_perfiles'];
begin
  if not public.portal2027_es_admin() then
    raise exception 'Sin permiso';
  end if;

  -- El límite por defecto de Supabase (~8 s) puede cortar el borrado; damos hasta 3 minutos.
  set local statement_timeout = '180s';

  -- Cuentas objetivo: estudiantes activos, sin matrícula 2027, que no son personal.
  select coalesce(array_agg(pf.id), '{}'::uuid[])
    into v_usr
    from public.portal2027_perfiles pf
   where pf.correo ilike '%@estudiantes.portal2027.app'
     and coalesce(pf.activo, true)
     and pf.id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
     and not exists (select 1 from public.portal2027_roles_usuario ru
                      where ru.usuario_id = pf.id and ru.rol in ('administrador','profesor','consejero'))
     and not exists (select 1 from public.portal2027_asignaciones asg where asg.profesor_id = pf.id)
     and not exists (select 1 from public.portal2027_consejeros_salon cs where cs.consejero_id = pf.id)
     and not exists (select 1
                       from public.portal2027_matriculas mt
                       join public.portal2027_anios an on an.id = mt.anio_id
                       join public.portal2027_estudiantes es2 on es2.id = mt.estudiante_id
                      where es2.usuario_id = pf.id and an.anio = 2027);

  select coalesce(array_agg(es.id), '{}'::uuid[])
    into v_est
    from public.portal2027_estudiantes es
   where es.usuario_id = any(v_usr);

  select coalesce(jsonb_agg(jsonb_build_object('correo', pf.correo,
           'nombre', trim(coalesce(pf.nombres,'') || ' ' || coalesce(pf.apellidos,''))) order by pf.correo), '[]'::jsonb)
    into v_lista
    from public.portal2027_perfiles pf
   where pf.id = any(v_usr);

  v_cant := cardinality(v_usr);

  -- Solo vista previa
  if not coalesce(p_ejecutar, false) then
    return jsonb_build_object('ejecutado', false, 'cuentas', v_lista);
  end if;

  if v_cant = 0 then
    return jsonb_build_object('ejecutado', true, 'cuentas', '[]'::jsonb);
  end if;
  if v_cant > 200 then
    raise exception 'Hay % cuentas sin matrícula 2027: demasiadas, revise. No se borró nada.', v_cant;
  end if;

  select coalesce(array_agg(m.id), '{}') into v_mat
    from public.portal2027_matriculas m
   where m.estudiante_id = any(v_est);

  -- Salta protecciones de historial inmutable (solo durante esta operación)
  set local session_replication_role = replica;

  -- 1) Todo lo ligado a la matrícula
  for r in
    select c.table_name, c.column_name
      from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
     where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
       and c.column_name in ('matricula_id', 'matricula') and c.data_type = 'uuid'
  loop
    execute format('DELETE FROM public.%I WHERE %I = ANY($1)', r.table_name, r.column_name) using v_mat;
    get diagnostics n = row_count;
    if n > 0 then v_tablas := array_append(v_tablas, r.table_name::text); end if;
  end loop;

  -- 2) Todo lo ligado a la ficha del estudiante
  for r in
    select c.table_name, c.column_name
      from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
     where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
       and c.column_name = 'estudiante_id' and c.data_type = 'uuid'
  loop
    execute format('DELETE FROM public.%I WHERE %I = ANY($1)', r.table_name, r.column_name) using v_est;
    get diagnostics n = row_count;
    if n > 0 then v_tablas := array_append(v_tablas, r.table_name::text); end if;
  end loop;

  -- 3) La ficha y el perfil de acceso
  delete from public.portal2027_estudiantes where id = any(v_est);
  delete from public.portal2027_perfiles where id = any(v_usr);

  -- 4) Lo que colgaba de lo borrado (repite hasta que no quede nada suelto)
  loop
    total := 0;
    vuelta := vuelta + 1;
    for r in
      select con.conrelid::regclass as hija, con.confrelid::regclass as madre, con.confdeltype,
             array(select a.attname from unnest(con.conkey) with ordinality k(n, i)
                     join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.n
                    order by k.i) as cols,
             array(select a.attname from unnest(con.confkey) with ordinality k(n, i)
                     join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.n
                    order by k.i) as refs
        from pg_constraint con
        join pg_class ch on ch.oid = con.conrelid join pg_namespace nh on nh.oid = ch.relnamespace
        join pg_class pa on pa.oid = con.confrelid join pg_namespace np on np.oid = pa.relnamespace
       where con.contype = 'f' and nh.nspname = 'public' and np.nspname = 'public'
         and pa.relname = any(v_tablas)
    loop
      select string_agg(format('x.%I IS NOT NULL', c), ' AND ') into v_vacios from unnest(r.cols) c;
      select string_agg(format('p.%I = x.%I', r.refs[i], r.cols[i]), ' AND ') into v_cond
        from generate_subscripts(r.cols, 1) i;
      if r.confdeltype = 'n' then
        execute format('UPDATE %s x SET %s WHERE %s AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s)',
          r.hija, (select string_agg(format('%I = NULL', c), ', ') from unnest(r.cols) c),
          v_vacios, r.madre, v_cond);
      else
        execute format('DELETE FROM %s x WHERE %s AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s)',
          r.hija, v_vacios, r.madre, v_cond);
      end if;
      get diagnostics n = row_count;
      if n > 0 then
        total := total + n;
        v_tablas := array_append(v_tablas, r.hija::text);
      end if;
    end loop;
    exit when total = 0;
    if vuelta > 20 then
      raise exception 'Demasiadas vueltas; no se borró nada.';
    end if;
  end loop;

  -- 5) Usuarios de acceso, con las protecciones normales otra vez activas
  set local session_replication_role = origin;
  delete from auth.users where id = any(v_usr);

  return jsonb_build_object('ejecutado', true, 'cuentas', v_lista);
end $$;

revoke execute on function public.portal2027_borrar_cuentas_sin_matricula(boolean) from public, anon;
grant execute on function public.portal2027_borrar_cuentas_sin_matricula(boolean) to authenticated;
