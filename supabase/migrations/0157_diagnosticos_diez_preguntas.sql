BEGIN;
-- El diagnóstico pasa de 8 a 10 preguntas por grado: se amplía el límite de aciertos.
alter table public.portal2027_diagnosticos
  drop constraint if exists portal2027_diagnosticos_correctas_check;
alter table public.portal2027_diagnosticos
  add constraint portal2027_diagnosticos_correctas_check check (correctas between 0 and 10);
NOTIFY pgrst,'reload schema';
COMMIT;
