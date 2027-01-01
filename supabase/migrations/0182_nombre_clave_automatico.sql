-- Nombre clave automático para cada integrante, según el tema de la clase.
-- Requiere 0181. El líder puede cambiarlo; si lo borra, se vuelve a asignar.
-- No cambia notas ni integrantes. Se puede ejecutar más de una vez.
begin;
create or replace function public.portal2027_poner_nombre_clave()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_tema text; v_lista text[];
begin
  if btrim(coalesce(new.nombre_clase,''))<>'' then return new; end if;
  select coalesce(tema,'') into v_tema from public.portal2027_plan_clases where id=new.clase_id;
  v_lista:=case
    when v_tema ~* '(\mADN\M|\mARN\M|material gen)' then array['ADN','ARN','Gen','Cromosoma','Nucleótido','Histona']
    when v_tema ~* '(ciclo celular|reproducc)' then array['Mitosis','Meiosis','Cigoto','Gameto','Centrómero','Citocinesis']
    when v_tema ~* '(mendel|punnett)' then array['Alelo','Genotipo','Fenotipo','Dominante','Recesivo','Homocigoto']
    when v_tema ~* '(enfermedad|hereditari|sangu)' then array['Mutación','Antígeno','Hemoglobina','Plasma','Eritrocito','Anticuerpo']
    when v_tema ~* '(investigaci|informe cient)' then array['Hipótesis','Variable','Método','Dato','Teoría','Muestra']
    else array['Átomo','Célula','Energía','Materia','Enzima','Neurona']
  end;
  -- El primer nombre de la lista que nadie del grupo tenga.
  select x.nombre into new.nombre_clase
  from unnest(v_lista) with ordinality as x(nombre,orden)
  where not exists(select 1 from public.portal2027_grupos_clase_integrantes i
    where i.grupo_id=new.grupo_id and i.estudiante_id<>new.estudiante_id and i.nombre_clase=x.nombre)
  order by x.orden limit 1;
  new.nombre_clase:=coalesce(new.nombre_clase,'');
  return new;
end $$;
revoke all on function public.portal2027_poner_nombre_clave() from public,anon,authenticated;

drop trigger if exists portal2027_nombre_clave on public.portal2027_grupos_clase_integrantes;
create trigger portal2027_nombre_clave
  before insert or update of nombre_clase on public.portal2027_grupos_clase_integrantes
  for each row execute function public.portal2027_poner_nombre_clave();

-- Grupos que ya existen.
update public.portal2027_grupos_clase_integrantes set nombre_clase='' where btrim(nombre_clase)='';
commit;
