-- El registro de 100 puntos determina la apreciación completa de su semana.
-- Instalar después de 0171 y 0172. Mantiene intactas las semanas sin registro completo.
begin;

create or replace function public.portal2027_nota_registro_completo(p_evaluacion uuid,p_matricula uuid)
returns numeric language sql stable security definer set search_path=public,pg_temp as $$
  select greatest(1,round(sum(p.puntos)/20,2))
  from public.portal2027_evaluaciones e
  join public.portal2027_plan_clases c on c.asignacion_id=e.asignacion_id
    and c.trimestre_id=e.trimestre_id and c.numero=e.semana and c.eliminada_en is null
  join public.portal2027_registro_clase_tareas rt on rt.clase_id=c.id
  join public.portal2027_tareas t on t.id=rt.tarea_id and t.eliminada_en is null
  join public.portal2027_registro_clase_puntos p on p.clase_id=c.id and p.matricula_id=p_matricula
  where e.id=p_evaluacion and e.categoria='apreciacion' and e.eliminada_en is null
  group by c.id
  having count(distinct p.criterio)=4
  limit 1
$$;
revoke all on function public.portal2027_nota_registro_completo(uuid,uuid) from public,anon,authenticated;

create or replace function public.portal2027_trg_registro_apreciacion_completa()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_nota numeric;
begin
  v_nota:=public.portal2027_nota_registro_completo(new.evaluacion_id,new.matricula_id);
  if v_nota is not null then
    new.valor:=v_nota;
    new.nota_manual:=false;
  end if;
  return new;
end $$;
revoke all on function public.portal2027_trg_registro_apreciacion_completa() from public,anon,authenticated;
drop trigger if exists portal2027_zzz_registro_apreciacion_completa on public.portal2027_notas;
create trigger portal2027_zzz_registro_apreciacion_completa
  before insert or update of valor on public.portal2027_notas
  for each row execute function public.portal2027_trg_registro_apreciacion_completa();

-- Reconcilia notas ya capturadas mediante la función de libreta, conservando historial.
create or replace function public.portal2027_registro_sincronizar_apreciacion(p_clase uuid)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare c record; e record; r record; n record; v_nota numeric; v_cambios integer:=0;
begin
  select * into c from public.portal2027_plan_clases where id=p_clase and eliminada_en is null;
  if not found or public.portal2027_puede_editar_asignacion(c.asignacion_id) is not true then
    raise exception 'Clase no disponible';
  end if;
  if public.portal2027_trimestre_cerrado(c.asignacion_id,c.trimestre_id) then raise exception 'Trimestre cerrado'; end if;
  select * into e from public.portal2027_evaluaciones
    where asignacion_id=c.asignacion_id and trimestre_id=c.trimestre_id and semana=c.numero
      and categoria='apreciacion' and eliminada_en is null limit 1;
  if not found then return 0; end if;
  if e.bloqueada then return 0; end if;
  for r in select p.matricula_id from public.portal2027_registro_clase_puntos p
    where p.clase_id=p_clase group by p.matricula_id having count(distinct p.criterio)=4
  loop
    v_nota:=public.portal2027_nota_registro_completo(e.id,r.matricula_id);
    if v_nota is null then continue; end if;
    select * into n from public.portal2027_notas
      where evaluacion_id=e.id and matricula_id=r.matricula_id;
    if found and n.valor is not distinct from v_nota and n.nota_manual is not true then continue; end if;
    perform public.portal2027_guardar_nota(e.id,r.matricula_id,v_nota,
      case when n.id is null then 0 else n.version end,
      'Sincronización del registro de evaluación de la clase');
    if n.id is not null and n.nota_manual then
      update public.portal2027_notas set nota_manual=false where id=n.id;
    end if;
    v_cambios:=v_cambios+1;
  end loop;
  return v_cambios;
end $$;
revoke all on function public.portal2027_registro_sincronizar_apreciacion(uuid) from public,anon;
grant execute on function public.portal2027_registro_sincronizar_apreciacion(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
