-- 0164 · Elimina la función del botón «Borrar definitivamente las cuentas sin matrícula 2027».
-- Ejecutar en Supabase > SQL Editor. No borra datos de estudiantes; solo quita la función.
-- No afecta a portal2027_borrar_estudiantes_prueba (el borrado de estudiantes de prueba).
drop function if exists public.portal2027_borrar_cuentas_sin_matricula(boolean);
