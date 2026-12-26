const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname,'../js/modulos/portal2027-clases.js'),'utf8');
const start = source.indexOf('  function notaAPuntos(');
const end = source.indexOf('  async function abrirRegistroClase(',start);
const conversion = vm.runInNewContext(source.slice(start,end)+';({notaAPuntos,puntosANota})');

test('La nota de cada evidencia se pondera sobre 100 y vuelve a escala de 5',()=>{
  const valores=[[4.5,45],[5,15],[2,20],[3,20]];
  const puntos=valores.map(([nota,peso])=>conversion.notaAPuntos(nota,peso));
  assert.deepEqual(puntos,[40.5,15,8,12]);
  assert.equal(puntos.reduce((a,b)=>a+b,0),75.5);
  assert.equal(puntos.reduce((a,b)=>a+b,0)/20,3.775);
  assert.equal(conversion.puntosANota(40.5,45),4.5);
  assert.equal(conversion.puntosANota(12,20),3);
});

test('La consulta de apreciaciones limita las notas al registro y al usuario autorizado',()=>{
  const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/0174_solo_notas_registro_unico.sql'),'utf8');
  assert.match(sql,/portal2027_nota_registro_completo\(e\.id,m\.id\)/);
  assert.match(sql,/s\.usuario_id=auth\.uid\(\)/);
  assert.match(sql,/portal2027_puede_editar_asignacion/);
  assert.match(sql,/revoke all on function public\.portal2027_notas_registro_visible/);
});

test('Los grupos de otras clases no se mezclan con Ciencia en Escena ni con otros salones',()=>{
  const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/0176_grupos_por_clase_estudiantes.sql'),'utf8');
  const vista=sql.slice(sql.indexOf('create or replace view public.portal2027_grupos_clase_compat'));
  assert.match(sql,/primary key\(clase_id,estudiante_id\)/);
  assert.match(vista,/where c.numero=2/);
  assert.match(vista,/union all[\s\S]*portal2027_grupos_clase_integrantes/);
  assert.match(sql,/i.clase_id=p_clase/);
  assert.match(sql,/salon_id=y.salon_id/);
  assert.match(sql,/criterio<>'cuaderno'/);
});

test('0177 separa el grupo por clase del equipo permanente y conserva datos anteriores',()=>{
  const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/0177_grupos_clase_y_escena_independientes.sql'),'utf8');
  const vista=sql.slice(sql.indexOf('create or replace view public.portal2027_grupos_clase_compat'),sql.indexOf('revoke all on public.portal2027_grupos_clase_compat'));
  assert.match(vista,/portal2027_grupos_clase_integrantes/);
  assert.doesNotMatch(vista,/portal2027_ce_equipos|union all/);
  assert.match(sql,/insert into public\.portal2027_grupos_clase\(clase_id,numero,nombre,lider_id,creado_en\)/);
  assert.match(sql,/insert into public\.portal2027_grupos_clase_integrantes/);
  assert.match(sql,/insert into public\.portal2027_ce_participacion_clase[\s\S]*nota_lider/);
  assert.match(sql,/primary key\(equipo_id,clase_id\)/);
  assert.match(sql,/portal2027_ce_guardar_seguimiento/);
  assert.match(sql,/portal2027_clase_participacion_guardar/);
  assert.doesNotMatch(sql.slice(sql.indexOf('create or replace function public.portal2027_ce_participacion_guardar')),/update\s+public\.portal2027_registro_clase_puntos/i);
});

test('Las rutas del alumno separan grupo de clase y proyecto',()=>{
  const alumno=fs.readFileSync(path.join(__dirname,'../js/modulos/portal2027-clases-estudiante.js'),'utf8');
  assert.match(alumno,/Grupo de esta clase ›/);
  assert.match(alumno,/Equipo de Ciencias en Escena ›/);
  assert.match(alumno,/seccion==='grupo'\)\{\s*panel\.append\(seccionGrupoClase/);
  assert.match(alumno,/seccion==='escena'\)\{\s*panel\.append\(seccionEquipo/);
  assert.match(alumno,/portal2027_clase_participacion_guardar/);
  assert.match(alumno,/portal2027_ce_participacion_guardar/);
});

test('0178 exige coordinador designado y muestra sus valoraciones al docente',()=>{
  const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/0178_designar_coordinadores_grupos.sql'),'utf8');
  const profesor=fs.readFileSync(path.join(__dirname,'../js/modulos/portal2027-clases.js'),'utf8');
  const alumno=fs.readFileSync(path.join(__dirname,'../js/modulos/portal2027-clases-estudiante.js'),'utf8');
  assert.match(sql,/portal2027_coordinadores_clase/);
  assert.match(sql,/portal2027_coordinadores_escena/);
  assert.match(sql,/portal2027_puedo_crear_grupo\(p_clase,false\)/);
  assert.match(sql,/El profesor debe designarte coordinador de Ciencias en Escena/);
  assert.match(profesor,/portal2027_designar_coordinador/);
  assert.match(profesor,/portal2027_clase_participacion_docente/);
  assert.match(profesor,/portal2027_ce_seguimiento_salon/);
  assert.match(alumno,/portal2027_puedo_crear_grupo/);
});

test('El docente ve todos los grupos de sus clases, valoraciones y comentarios y puede bajar PDF',()=>{
  const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/0179_informe_grupos_y_participacion.sql'),'utf8');
  const profesor=fs.readFileSync(path.join(__dirname,'../js/modulos/portal2027-clases.js'),'utf8');
  const pagina=fs.readFileSync(path.join(__dirname,'../pages/portal2027-clases.html'),'utf8');
  assert.match(sql,/portal2027_puede_editar_asignacion\(p_asignacion\)/);
  assert.match(sql,/c\.trimestre_id=p_trimestre/);
  assert.match(sql,/g\.clase_id=c\.id/);
  assert.match(sql,/left join public\.portal2027_grupo_clase_participacion/);
  assert.match(sql,/'nota',p\.nota,'comentario',p\.comentario/);
  assert.match(profesor,/portal2027_informe_grupos_clase/);
  assert.match(profesor,/Descargar todos los grupos en PDF/);
  assert.match(profesor,/pdf\.save\('grupos-participacion-/);
  assert.match(pagina,/jspdf@2\.5\.2/);
});

test('El botón Grupos pasa el filtro de apertura y muestra su sección',()=>{
  const profesor=fs.readFileSync(path.join(__dirname,'../js/modulos/portal2027-clases.js'),'utf8');
  const filtro=profesor.match(/var VENTANAS=(\{[^;]+\});/);
  assert.ok(filtro,'Debe existir la lista de secciones admitidas');
  assert.match(filtro[1],/grupos:'👥 Grupos y participación'/);
  assert.match(profesor,/hasOwnProperty\.call\(VENTANAS, clave\)/);
  assert.match(profesor,/S\.ventana === 'grupos' \? seccionInformeGrupos\(\)/);
});
