-- 0173: notas manuales con UN decimal (4.5) y recuperación de registros semanales eliminados.
-- Ejecutable varias veces. No cambia ninguna nota ya guardada ni los promedios automáticos (que pueden
-- tener más decimales internamente y se muestran siempre con uno).

-- 1) Nota semanal escrita a mano (corrección manual de la apreciación): solo un decimal.
CREATE OR REPLACE FUNCTION public.portal2027_trg_nota_manual_un_decimal()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_setting('portal2027.nota_manual_en_curso', true) = 'si'
     AND NEW.valor IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.valor IS DISTINCT FROM OLD.valor)
     AND abs(NEW.valor * 10 - round(NEW.valor * 10)) > 0.000001 THEN
    RAISE EXCEPTION 'La nota debe tener un solo decimal (por ejemplo 4.5)';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal2027_nota_manual_un_decimal ON public.portal2027_notas;
CREATE TRIGGER portal2027_nota_manual_un_decimal BEFORE INSERT OR UPDATE OF valor ON public.portal2027_notas
  FOR EACH ROW EXECUTE FUNCTION public.portal2027_trg_nota_manual_un_decimal();

-- 2) Notas agregadas a mano (preguntas, participación, donaciones...): solo un decimal.
--    Asistencia y comportamiento se calculan solos y no pasan por esta regla.
CREATE OR REPLACE FUNCTION public.portal2027_trg_registro_manual_un_decimal()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('portal2027.restaurando_registro', true), '') <> 'si'
     AND NEW.valor IS NOT NULL
     AND NEW.tipo IN ('Pregunta','Pregunta en salón','Participación en clase','Nota agregada','Donación','Tarea extra')
     AND (TG_OP = 'INSERT' OR NEW.valor IS DISTINCT FROM OLD.valor)
     AND abs(NEW.valor * 10 - round(NEW.valor * 10)) > 0.000001 THEN
    RAISE EXCEPTION 'La nota debe tener un solo decimal (por ejemplo 4.5)';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal2027_registro_manual_un_decimal ON public.portal2027_registros_semana;
CREATE TRIGGER portal2027_registro_manual_un_decimal BEFORE INSERT OR UPDATE OF valor ON public.portal2027_registros_semana
  FOR EACH ROW EXECUTE FUNCTION public.portal2027_trg_registro_manual_un_decimal();

-- 3) Recuperar un registro semanal que se eliminó por error. El respaldo ya existe: cada eliminación
--    guarda la fila completa en portal2027_historial_registros_semana (que nadie puede editar ni borrar).
CREATE OR REPLACE FUNCTION public.portal2027_restaurar_registro_semana(p_historial uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE h record; e record; r public.portal2027_registros_semana; v_ver integer;
BEGIN
  SELECT * INTO h FROM public.portal2027_historial_registros_semana WHERE id = p_historial;
  IF NOT FOUND OR h.accion <> 'eliminar' OR h.anterior IS NULL THEN RAISE EXCEPTION 'Ese respaldo no existe'; END IF;
  SELECT * INTO e FROM public.portal2027_evaluaciones WHERE id = h.evaluacion_id FOR UPDATE;
  IF NOT FOUND OR NOT public.portal2027_puede_editar_asignacion(e.asignacion_id)
     OR public.portal2027_trimestre_cerrado(e.asignacion_id, e.trimestre_id)
     OR e.bloqueada OR e.eliminada_en IS NOT NULL THEN
    RAISE EXCEPTION 'No tiene permiso, la columna está bloqueada o el trimestre está cerrado';
  END IF;
  IF EXISTS (SELECT 1 FROM public.portal2027_registros_semana WHERE id = h.registro_id) THEN
    RAISE EXCEPTION 'Este registro ya fue recuperado';
  END IF;
  r := jsonb_populate_record(NULL::public.portal2027_registros_semana, h.anterior);
  v_ver := coalesce(r.version, 1) + 1;
  r.version := v_ver; r.actualizado_por := auth.uid(); r.actualizado_en := now();
  PERFORM set_config('portal2027.restaurando_registro', 'si', true);
  PERFORM set_config('portal2027.retirada_docente', 'autorizada', true);
  INSERT INTO public.portal2027_registros_semana SELECT r.*;
  PERFORM set_config('portal2027.restaurando_registro', '', true);
  INSERT INTO public.portal2027_historial_registros_semana(registro_id, evaluacion_id, matricula_id, accion, nuevo, version)
    VALUES (r.id, r.evaluacion_id, r.matricula_id, 'restaurar', to_jsonb(r), v_ver);
  PERFORM public.portal2027_recalcular_semana(r.evaluacion_id, r.matricula_id);
  RETURN jsonb_build_object('id', r.id, 'version', v_ver);
END $$;
REVOKE ALL ON FUNCTION public.portal2027_restaurar_registro_semana(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portal2027_restaurar_registro_semana(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
