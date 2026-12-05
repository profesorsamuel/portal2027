BEGIN;
DO $$
DECLARE f text;
BEGIN
 f := pg_get_functiondef('public.portal2027_guardar_lectura(uuid,numeric,integer,integer)'::regprocedure);
 IF position('avg(nota)' in f)>0 THEN
   f := replace(f,'avg(nota)','avg(componentes.nota)');
   EXECUTE f;
 ELSIF position('avg(componentes.nota)' in f)=0 THEN
   RAISE EXCEPTION 'La función de lectura no coincide con la migración 0100; revise su definición';
 END IF;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
