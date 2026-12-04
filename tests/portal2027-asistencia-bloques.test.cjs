const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../js/modulos/portal2027-asistencia.js'),'utf8');
const fn=vm.runInNewContext('('+src.slice(src.indexOf('function agruparPlan('),src.indexOf('  function claseDePlan(')).trim()+')');
const semanas=Array.from({length:13},(_,i)=>({id:String(i+1),numero:i+1,tema:'Tema '+(i+1),fecha_inicio:String(i+1),fecha_fin:String(i+1)}));
test('seis apreciaciones y dos períodos sin nota',()=>{const b=fn(semanas);assert.equal(b.length,8);assert.equal(b[1].etiqueta,'Apreciación 2 · Semanas 2 y 3');assert.equal(b[1].fecha_fin,'3');assert.equal(b[5].fecha_fin,'11');assert.equal(b[6].sinApreciacion,true);assert.equal(b[7].sinApreciacion,true);});
test('plan incompleto conserva semanas sin inventar bloques',()=>{assert.equal(fn(semanas.slice(0,3)).length,3);assert.equal(fn(semanas.slice(0,3))[1].etiqueta,'Semana 2');});
