-- La actualización 0148 volvió a definir mis_clases sin el orden de los materiales.
DO $$
DECLARE anterior text; corregida text;
BEGIN
 anterior := pg_get_functiondef('public.portal2027_mis_clases(uuid)'::regprocedure);
 IF position('''orden_presentacion'', m.orden_presentacion' in anterior)=0 THEN
  corregida := replace(anterior, '''creado_en'', m.creado_en)',
    '''creado_en'', m.creado_en, ''orden_presentacion'', m.orden_presentacion)');
  IF corregida=anterior THEN RAISE EXCEPTION 'No se encontró el bloque de materiales de portal2027_mis_clases'; END IF;
  EXECUTE corregida;
 END IF;
END $$;
NOTIFY pgrst, 'reload schema';
