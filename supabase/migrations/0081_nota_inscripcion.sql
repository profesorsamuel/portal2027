begin;
CREATE OR REPLACE FUNCTION public.portal2027_nota_formulario_contacto()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE x record; g uuid; n record; promedio numeric(4,2); nuevo_id uuid;
BEGIN
 IF NEW.codigo LIKE 'REG2027-%' THEN RETURN NEW; END IF;

 -- Sólo después de guardar el formulario desde la cuenta del propio estudiante.

 FOR x IN
  SELECT ev.id evaluacion_id, m.id matricula_id
  FROM public.portal2027_matriculas m
  JOIN public.portal2027_asignaciones a ON a.salon_id=m.salon_id
  JOIN public.portal2027_trimestres tr ON tr.anio_id=m.anio_id AND tr.numero=1
  JOIN public.portal2027_evaluaciones ev ON ev.asignacion_id=a.id AND ev.trimestre_id=tr.id
   AND ev.categoria='apreciacion' AND ev.semana=1 AND ev.eliminada_en IS NULL
   AND ev.bloqueada=false
  WHERE m.estudiante_id=NEW.id AND m.estado='activo'
 LOOP
  SELECT grupo INTO g FROM public.portal2027_registros_semana
  WHERE evaluacion_id=x.evaluacion_id AND tipo='Formulario' AND descripcion='Actualización de datos personales y del acudiente'
  LIMIT 1;
  IF g IS NULL THEN g:=gen_random_uuid(); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.portal2027_registros_semana
      WHERE evaluacion_id=x.evaluacion_id AND matricula_id=x.matricula_id AND grupo=g) THEN
   INSERT INTO public.portal2027_registros_semana
    (evaluacion_id,matricula_id,grupo,tipo,descripcion,valor,actualizado_por)
   VALUES (x.evaluacion_id,x.matricula_id,g,'Formulario',
           'Actualización de datos personales y del acudiente',
           round(1 + (4.0 / 6.0) * (
             (CASE WHEN nullif(btrim(coalesce(NEW.correo_estudiante,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
             (CASE WHEN nullif(btrim(coalesce(NEW.telefono_estudiante,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
             (CASE WHEN nullif(btrim(coalesce(NEW.nombre_acudiente,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
             (CASE WHEN nullif(btrim(coalesce(NEW.telefono_acudiente,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
             (CASE WHEN nullif(btrim(coalesce(NEW.direccion,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
             (CASE WHEN nullif(btrim(coalesce(NEW.foto_ruta,'')),'') IS NOT NULL THEN 1 ELSE 0 END)),1),auth.uid());
  ELSE
   UPDATE public.portal2027_registros_semana SET valor=round(1 + (4.0 / 6.0) * (
      (CASE WHEN nullif(btrim(coalesce(NEW.correo_estudiante,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN nullif(btrim(coalesce(NEW.telefono_estudiante,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN nullif(btrim(coalesce(NEW.nombre_acudiente,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN nullif(btrim(coalesce(NEW.telefono_acudiente,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN nullif(btrim(coalesce(NEW.direccion,'')),'') IS NOT NULL THEN 1 ELSE 0 END) +
             (CASE WHEN nullif(btrim(coalesce(NEW.foto_ruta,'')),'') IS NOT NULL THEN 1 ELSE 0 END)),1)
   WHERE evaluacion_id=x.evaluacion_id AND matricula_id=x.matricula_id AND grupo=g;
  END IF;
  SELECT round(avg(valor),2) INTO promedio FROM public.portal2027_registros_semana
  WHERE evaluacion_id=x.evaluacion_id AND matricula_id=x.matricula_id AND valor IS NOT NULL;
  SELECT * INTO n FROM public.portal2027_notas
  WHERE evaluacion_id=x.evaluacion_id AND matricula_id=x.matricula_id FOR UPDATE;
  IF n.id IS NULL THEN
   INSERT INTO public.portal2027_notas(evaluacion_id,matricula_id,valor,actualizado_por)
   VALUES(x.evaluacion_id,x.matricula_id,promedio,auth.uid()) RETURNING id INTO nuevo_id;
   INSERT INTO public.portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo)
   VALUES(nuevo_id,x.evaluacion_id,x.matricula_id,NULL,promedio,1,'Formulario de contacto completado');
  ELSIF NOT n.nota_manual AND n.valor IS DISTINCT FROM promedio THEN
   UPDATE public.portal2027_notas SET valor=promedio,version=version+1,
    actualizado_por=auth.uid(),actualizado_en=now() WHERE id=n.id;
   INSERT INTO public.portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo)
   VALUES(n.id,x.evaluacion_id,x.matricula_id,n.valor,promedio,n.version+1,'Formulario de contacto completado');
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_nota_formulario_contacto() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS portal2027_contacto_calificacion ON public.portal2027_estudiantes;
CREATE TRIGGER portal2027_contacto_calificacion
AFTER INSERT OR UPDATE OF correo_estudiante,telefono_estudiante,nombre_acudiente,telefono_acudiente,direccion,foto_ruta ON public.portal2027_estudiantes
FOR EACH ROW EXECUTE FUNCTION public.portal2027_nota_formulario_contacto();

-- Finalizar aprobación y registrar una sola actividad de apreciación.
create or replace function public.portal2027_inscripcion_calificar(p_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare x record; e record; n record; g uuid; v numeric; nid uuid; total int:=0;
begin
 if not public.portal2027_es_admin() then raise exception 'Sin permiso'; end if;
 perform 1 from public.portal2027_inscripciones where id=p_id for update;
 if not found then raise exception 'Solicitud no disponible'; end if;
 for x in select m.id mid,a.id aid,t.id tid from public.portal2027_estudiantes s
 join public.portal2027_matriculas m on m.estudiante_id=s.id
 join public.portal2027_anios y on y.id=m.anio_id and y.anio=2027
 join public.portal2027_asignaciones a on a.salon_id=m.salon_id
 join public.portal2027_trimestres t on t.anio_id=m.anio_id and t.numero=1
 where s.codigo='REG2027-'||p_id::text and m.estado='activo' and nullif(s.foto_ruta,'') is not null
 order by a.id loop
  perform 1 from public.portal2027_asignaciones where id=x.aid for update;
  if public.portal2027_trimestre_cerrado(x.aid,x.tid) then raise exception 'Trimestre cerrado'; end if;
  perform public.portal2027_asegurar_semanas_plan_interna(x.aid,x.tid);
  select * into e from public.portal2027_evaluaciones where asignacion_id=x.aid and trimestre_id=x.tid and categoria='apreciacion' and semana=1 and eliminada_en is null order by orden,id limit 1 for update;
  if not found then
   insert into public.portal2027_evaluaciones(asignacion_id,trimestre_id,categoria,tema,tipo,orden,semana,semana_inicio,semana_fin)
   values(x.aid,x.tid,'apreciacion','Semana 1 · Inscripción estudiantil','',coalesce((select min(orden)-1 from public.portal2027_evaluaciones where asignacion_id=x.aid and trimestre_id=x.tid),1),1,date '2027-03-01',date '2027-03-05') returning * into e;
   insert into public.portal2027_historial_evaluaciones(evaluacion_id,accion,version) values(e.id,'crear',1);
  end if;
  if e.bloqueada then raise exception 'Apreciación de semana 1 bloqueada'; end if;
  select grupo into g from public.portal2027_registros_semana where evaluacion_id=e.id and tipo='Formulario' and descripcion='Actualización de datos personales y del acudiente' order by grupo limit 1;
  if g is null then g:=gen_random_uuid(); end if;
  insert into public.portal2027_registros_semana(evaluacion_id,matricula_id,grupo,tipo,descripcion,valor,actualizado_por)
  values(e.id,x.mid,g,'Formulario','Actualización de datos personales y del acudiente',5,auth.uid())
  on conflict(evaluacion_id,grupo,matricula_id) do update set valor=5;
  select round(avg(valor),2) into v from public.portal2027_registros_semana where evaluacion_id=e.id and matricula_id=x.mid;
  select * into n from public.portal2027_notas where evaluacion_id=e.id and matricula_id=x.mid for update;
  if not found then
   insert into public.portal2027_notas(evaluacion_id,matricula_id,valor,actualizado_por) values(e.id,x.mid,v,auth.uid()) returning id into nid;
   insert into public.portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_nuevo,version,motivo) values(nid,e.id,x.mid,v,1,'Inscripción aprobada');
  elsif not n.nota_manual and n.valor is distinct from v then
   update public.portal2027_notas set valor=v,version=version+1,actualizado_por=auth.uid(),actualizado_en=now() where id=n.id;
   insert into public.portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo) values(n.id,e.id,x.mid,n.valor,v,n.version+1,'Inscripción aprobada');
  end if;
  total:=total+1;
 end loop;
 if total=0 then raise exception 'No hay matrícula activa con foto y asignaciones para calificar'; end if;
 delete from public.portal2027_inscripciones where id=p_id;
end $$;
revoke all on function public.portal2027_inscripcion_calificar(uuid) from public,anon,authenticated;
grant execute on function public.portal2027_inscripcion_calificar(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
