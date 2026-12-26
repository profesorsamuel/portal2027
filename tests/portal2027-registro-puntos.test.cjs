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
