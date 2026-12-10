-- =====================================================================
-- Portal 2027 · BORRAR ESTUDIANTES DE PRUEBA (lista falsa)
-- Ejecutar en Supabase > SQL Editor.
--
-- Borra SOLO a los estudiantes cuyo código es de prueba:
--   PRB-7A-01, PRB-9B-06 ...  (y también P8A01, P9C06 ... de la lista anterior)
-- y TODO lo que esté ligado a ellos: matrícula, notas, asistencia,
-- comportamiento, apreciaciones, entregas de tareas, intentos de
-- ejercicios virtuales y del duelo, historiales, cierres, cédulas,
-- actividad y su usuario de acceso.
--
-- NO borra: clases, tareas (en casa / en el salón), ejercicios virtuales,
-- columnas de la libreta, grupos, materias, profesores ni estudiantes reales.
--
-- Cómo usarlo:
--   1) Ejecute solo el PASO 1 y revise la lista.
--   2) Ejecute el PASO 2 completo. Si quiere probar sin borrar, cambie la
--      última línea COMMIT; por ROLLBACK; (hace todo y lo deshace).
-- =====================================================================


-- ---------- PASO 1: VER a quién se va a borrar (no borra nada) ----------
SELECT e.codigo,
       e.apellidos || ', ' || e.nombres AS estudiante,
       string_agg(s.nombre, ', ')       AS grupo
FROM public.portal2027_estudiantes e
LEFT JOIN public.portal2027_matriculas m ON m.estudiante_id = e.id
LEFT JOIN public.portal2027_salones    s ON s.id = m.salon_id
WHERE e.codigo ~ '^(PRB-[0-9]{1,2}[A-Z]-[0-9]{2}|P[0-9]{1,2}[A-Z][0-9]{2})$'
GROUP BY e.codigo, e.apellidos, e.nombres
ORDER BY e.codigo;


-- ---------- PASO 2: BORRAR ----------
BEGIN;

-- Salta por un momento las protecciones (historial inmutable, "no borrar
-- notas registradas"); por eso el script borra a mano cada tabla ligada.
SET LOCAL session_replication_role = replica;

CREATE TEMP TABLE _prueba_est ON COMMIT DROP AS
  SELECT id, usuario_id FROM public.portal2027_estudiantes
  WHERE codigo ~ '^(PRB-[0-9]{1,2}[A-Z]-[0-9]{2}|P[0-9]{1,2}[A-Z][0-9]{2})$';

CREATE TEMP TABLE _prueba_mat ON COMMIT DROP AS
  SELECT id FROM public.portal2027_matriculas
  WHERE estudiante_id IN (SELECT id FROM _prueba_est);

DO $$
DECLARE
  r record; n bigint; total bigint; vuelta int := 0; cant int; cond text; vacios text;
BEGIN
  SELECT count(*) INTO cant FROM _prueba_est;
  IF cant = 0 THEN RAISE EXCEPTION 'No hay estudiantes de prueba. No se borró nada.'; END IF;
  IF cant > 200 THEN RAISE EXCEPTION 'Hay % estudiantes con código de prueba: demasiados, revise. No se borró nada.', cant; END IF;
  RAISE NOTICE 'Estudiantes de prueba: %', cant;

  -- 1) Todo lo que va ligado a la matrícula (notas, asistencia, entregas, intentos...)
  FOR r IN
    SELECT c.table_name, c.column_name
    FROM information_schema.columns c
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND c.column_name IN ('matricula_id', 'matricula') AND c.data_type = 'uuid'
  LOOP
    EXECUTE format('DELETE FROM public.%I WHERE %I IN (SELECT id FROM _prueba_mat)', r.table_name, r.column_name);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE '%: % filas', r.table_name, n; END IF;
  END LOOP;

  -- 2) Todo lo que va ligado a la ficha (matrícula, cédula, actividad, documentos...)
  FOR r IN
    SELECT c.table_name, c.column_name
    FROM information_schema.columns c
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND c.column_name = 'estudiante_id' AND c.data_type = 'uuid'
  LOOP
    EXECUTE format('DELETE FROM public.%I WHERE %I IN (SELECT id FROM _prueba_est)', r.table_name, r.column_name);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE '%: % filas', r.table_name, n; END IF;
  END LOOP;

  -- 3) La ficha y el perfil de acceso
  DELETE FROM public.portal2027_estudiantes WHERE id IN (SELECT id FROM _prueba_est);
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'portal2027_estudiantes: % filas', n;
  DELETE FROM public.portal2027_perfiles WHERE id IN (SELECT usuario_id FROM _prueba_est WHERE usuario_id IS NOT NULL);
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'portal2027_perfiles: % filas', n;

  -- 4) Lo que colgaba de lo borrado (detalle de entregas, roles, historiales...).
  --    Repite hasta que no quede nada suelto.
  LOOP
    total := 0; vuelta := vuelta + 1;
    FOR r IN
      SELECT con.conrelid::regclass AS hija, con.confrelid::regclass AS madre, con.confdeltype,
             ARRAY(SELECT a.attname FROM unnest(con.conkey)  WITH ORDINALITY k(n,i) JOIN pg_attribute a ON a.attrelid=con.conrelid  AND a.attnum=k.n ORDER BY k.i) AS cols,
             ARRAY(SELECT a.attname FROM unnest(con.confkey) WITH ORDINALITY k(n,i) JOIN pg_attribute a ON a.attrelid=con.confrelid AND a.attnum=k.n ORDER BY k.i) AS refs
      FROM pg_constraint con
      JOIN pg_class ch ON ch.oid = con.conrelid  JOIN pg_namespace nh ON nh.oid = ch.relnamespace
      JOIN pg_class pa ON pa.oid = con.confrelid JOIN pg_namespace np ON np.oid = pa.relnamespace
      WHERE con.contype = 'f' AND nh.nspname = 'public' AND np.nspname = 'public'
    LOOP
      SELECT string_agg(format('x.%I IS NOT NULL', c), ' AND ') INTO vacios FROM unnest(r.cols) c;
      SELECT string_agg(format('p.%I = x.%I', r.refs[i], r.cols[i]), ' AND ') INTO cond
        FROM generate_subscripts(r.cols, 1) i;
      IF r.confdeltype = 'n' THEN
        EXECUTE format('UPDATE %s x SET %s WHERE %s AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s)',
          r.hija, (SELECT string_agg(format('%I = NULL', c), ', ') FROM unnest(r.cols) c), vacios, r.madre, cond);
      ELSE
        EXECUTE format('DELETE FROM %s x WHERE %s AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s)',
          r.hija, vacios, r.madre, cond);
      END IF;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n > 0 THEN RAISE NOTICE '% (sin %): % filas', r.hija, r.madre, n; total := total + n; END IF;
    END LOOP;
    EXIT WHEN total = 0;
    IF vuelta > 20 THEN RAISE EXCEPTION 'Demasiadas vueltas; no se borró nada.'; END IF;
  END LOOP;
END $$;

-- 5) Usuarios de acceso (ya con las protecciones normales activas)
SET LOCAL session_replication_role = origin;
DELETE FROM auth.users WHERE id IN (SELECT usuario_id FROM _prueba_est WHERE usuario_id IS NOT NULL);

COMMIT;
