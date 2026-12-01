begin;
create table if not exists public.portal2027_inscripcion_huellas(huella text primary key, estudiante_id uuid not null references public.portal2027_estudiantes(id) on delete cascade);
alter table public.portal2027_inscripcion_huellas enable row level security;
revoke all on public.portal2027_inscripcion_huellas from public,anon,authenticated;
create or replace function public.portal2027_inscripcion_reservar(p_datos jsonb,p_cedula text,p_foto text) returns uuid language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare c public.portal2027_inscripcion_control%rowtype; d jsonb; ced text; nuevo uuid; begin
select * into c from public.portal2027_inscripcion_control where id=1;
if c.codigo is null then raise exception 'Inscripciones cerradas'; end if;
ced:=upper(regexp_replace(coalesce(p_cedula,''),'[^a-zA-Z0-9]','','g'));
if length(ced) not between 6 and 30 or length(p_datos::text)>3000 or p_datos is null then raise exception 'Datos inválidos'; end if;
if coalesce(trim(p_datos->>'nombres'),'')='' or coalesce(trim(p_datos->>'apellidos'),'')='' or coalesce(p_datos->>'sexo','') not in ('F','M') or coalesce(trim(p_datos->>'nombre_acudiente'),'')='' or coalesce(trim(p_datos->>'telefono_acudiente'),'')='' then raise exception 'Complete los datos obligatorios'; end if;
if not exists(select 1 from public.portal2027_salones s join public.portal2027_anios a on a.id=s.anio_id where a.anio=2027 and s.grado=p_datos->>'grado' and s.seccion=p_datos->>'seccion') then raise exception 'Salón no disponible'; end if;
if p_foto is null or length(p_foto)>700000 or p_foto !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$' then raise exception 'Foto JPEG inválida'; end if;
d:=jsonb_build_object('nombres',trim(p_datos->>'nombres'),'apellidos',trim(p_datos->>'apellidos'),'sexo',p_datos->>'sexo','grado',p_datos->>'grado','seccion',p_datos->>'seccion','correo_estudiante',p_datos->>'correo_estudiante','nombre_acudiente',p_datos->>'nombre_acudiente','telefono_acudiente',p_datos->>'telefono_acudiente','telefono_estudiante',nullif(trim(p_datos->>'telefono_estudiante'),''),'anio_lectivo','2027','estado','activo');
if exists(select 1 from public.portal2027_inscripcion_huellas where huella=encode(extensions.hmac(ced,c.llave,'sha256'),'hex')) then raise exception 'Cédula ya registrada'; end if;
insert into public.portal2027_inscripciones(datos,cedula_cifrada,huella,foto) values(d,extensions.pgp_sym_encrypt(ced,c.llave),encode(extensions.hmac(ced,c.llave,'sha256'),'hex'),p_foto) returning id into nuevo; return nuevo;
exception when unique_violation then raise exception 'Ya existe una solicitud pendiente con esa cédula'; end $$;

create or replace function public.portal2027_inscripcion_calificar_interna(p_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare x record; e record; n record; g uuid; v numeric; nid uuid; total int:=0;
begin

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
  if public.portal2027_trimestre_cerrado(x.aid,x.tid) then continue; end if;
  perform public.portal2027_asegurar_semanas_plan_interna(x.aid,x.tid);
  select * into e from public.portal2027_evaluaciones where asignacion_id=x.aid and trimestre_id=x.tid and categoria='apreciacion' and semana=1 and eliminada_en is null order by orden,id limit 1 for update;
  if not found then
   insert into public.portal2027_evaluaciones(asignacion_id,trimestre_id,categoria,tema,tipo,orden,semana,semana_inicio,semana_fin)
   values(x.aid,x.tid,'apreciacion','Semana 1 · Inscripción estudiantil','',coalesce((select min(orden)-1 from public.portal2027_evaluaciones where asignacion_id=x.aid and trimestre_id=x.tid),1),1,date '2027-03-01',date '2027-03-05') returning * into e;
   insert into public.portal2027_historial_evaluaciones(evaluacion_id,accion,version) values(e.id,'crear',1);
  end if;
  if e.bloqueada then continue; end if;
  select grupo into g from public.portal2027_registros_semana where evaluacion_id=e.id and tipo='Formulario' and descripcion='Actualización de datos personales y del acudiente' order by grupo limit 1;
  if g is null then g:=gen_random_uuid(); end if;
  insert into public.portal2027_registros_semana(evaluacion_id,matricula_id,grupo,tipo,descripcion,valor,actualizado_por)
  values(e.id,x.mid,g,'Formulario','Actualización de datos personales y del acudiente',5,auth.uid())
  on conflict(evaluacion_id,grupo,matricula_id) do update set valor=5;
  select round(avg(valor),2) into v from public.portal2027_registros_semana where evaluacion_id=e.id and matricula_id=x.mid;
  select * into n from public.portal2027_notas where evaluacion_id=e.id and matricula_id=x.mid for update;
  if not found then
   insert into public.portal2027_notas(evaluacion_id,matricula_id,valor,actualizado_por) values(e.id,x.mid,v,auth.uid()) returning id into nid;
   insert into public.portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_nuevo,version,motivo) values(nid,e.id,x.mid,v,1,'Inscripción automática');
  elsif not n.nota_manual and n.valor is distinct from v then
   update public.portal2027_notas set valor=v,version=version+1,actualizado_por=auth.uid(),actualizado_en=now() where id=n.id;
   insert into public.portal2027_historial_notas(nota_id,evaluacion_id,matricula_id,valor_anterior,valor_nuevo,version,motivo) values(n.id,e.id,x.mid,n.valor,v,n.version+1,'Inscripción automática');
  end if;
  total:=total+1;
 end loop;


end $$;

create or replace function public.portal2027_inscripcion_finalizar(p_id uuid,p_uid uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.portal2027_inscripciones%rowtype; d jsonb; a uuid; salon uuid;
begin
 select * into strict i from public.portal2027_inscripciones where id=p_id for update;
 d:=i.datos;
 select s.anio_id,s.id into strict a,salon from public.portal2027_salones s join public.portal2027_anios y on y.id=s.anio_id where y.anio=2027 and s.grado=d->>'grado' and s.seccion=d->>'seccion';
 insert into public.portal2027_estudiantes(id,codigo,nombres,apellidos,sexo,correo_estudiante,nombre_acudiente,telefono_acudiente,telefono_estudiante,usuario_id,invitado_en,foto_ruta)
 values(p_id,'REG2027-'||p_id::text,d->>'nombres',d->>'apellidos',d->>'sexo',nullif(lower(trim(d->>'correo_estudiante')),''),d->>'nombre_acudiente',d->>'telefono_acudiente',d->>'telefono_estudiante',p_uid,now(),p_id::text||'/foto');
 insert into public.portal2027_inscripcion_huellas values(i.huella,p_id);
 insert into public.portal2027_matriculas(estudiante_id,anio_id,salon_id,estado) values(p_id,a,salon,'activo');
 insert into public.portal2027_roles_usuario(usuario_id,rol) values(p_uid,'estudiante');
 perform public.portal2027_inscripcion_calificar_interna(p_id);
 delete from public.portal2027_inscripciones where id=p_id;
end $$;
revoke all on function public.portal2027_inscripcion_reservar(jsonb,text,text),public.portal2027_inscripcion_finalizar(uuid,uuid),public.portal2027_inscripcion_calificar_interna(uuid) from public,anon,authenticated;
grant execute on function public.portal2027_inscripcion_reservar(jsonb,text,text),public.portal2027_inscripcion_finalizar(uuid,uuid) to service_role;
revoke execute on function public.portal2027_inscripcion_enviar(jsonb,text,text) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
