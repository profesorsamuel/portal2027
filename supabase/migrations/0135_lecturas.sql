-- Lecturas evaluadas de hasta 20 000 caracteres, aparte del encabezado.
begin;
alter table public.portal2027_tareas
 drop constraint if exists portal2027_tareas_instrucciones_check;
alter table public.portal2027_tareas
 add constraint portal2027_tareas_instrucciones_check check (
 char_length(instrucciones)<=4000 or
 (instrucciones ~ '^LECTURA:[0-9]{2,3}\n'
  and char_length(instrucciones)-strpos(instrucciones,chr(10))<=20000)
);

-- Conservar firmas, permisos y validaciones de las funciones instaladas.
do $ajuste$
declare
 firma regprocedure;
 fuente text;
 anterior text;
 nuevo text;
begin
 foreach firma in array array[
 'public.portal2027_crear_tarea(uuid,uuid,text,text,timestamptz,uuid,boolean)'::regprocedure,
 'public.portal2027_actualizar_tarea(uuid,integer,text,text,timestamptz,boolean,uuid,boolean,boolean,boolean)'::regprocedure
 ] loop
  fuente:=pg_get_functiondef(firma);
  if position('lectura_0135' in fuente)>0 then continue; end if;
  anterior:=case when position('portal2027_crear_tarea(' in fuente)>0
   then 'left(trim(coalesce(p_instrucciones, '''')), 4000)'
   else 'left(trim(p_instrucciones), 4000)' end;
  if position(anterior in fuente)=0 then
   raise exception 'La definición instalada de % es diferente. Se cancela la actualización.',firma;
  end if;
  nuevo:=$expr$(case /* lectura_0135 */ when p_instrucciones ~ '^LECTURA:[0-9]{2,3}\n'
    then p_instrucciones else $expr$ || anterior || ' end)';
  execute replace(fuente,anterior,nuevo);
 end loop;
end $ajuste$;
notify pgrst,'reload schema';
commit;
