const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/portal2027-evaluacion.js');
test('Las 13 semanas corresponden a los bloques del docente', () => {
  assert.equal(M.bloqueSemana(1).titulo,'Introducción');
  for(let c=1;c<=5;c++) {
    const a=M.bloqueSemana(c*2), b=M.bloqueSemana(String(c*2+1));
    assert.deepEqual(a,b); assert.equal(a.titulo,'Clase '+c); assert.equal(a.apreciacion,c+1); assert.equal(a.ejercicio,c);
  }
  assert.equal(M.bloqueSemana(12).ejercicio,5); assert.equal(M.bloqueSemana(12).apreciacion,null);
  assert.equal(M.bloqueSemana(13).titulo,'Examen trimestral');
  for(const x of [null,undefined,0,14,'abc']) assert.equal(M.bloqueSemana(x),null);
});
test('El promedio conserva el motor compartido y omite pendientes',()=>{
  const r=M.calcular([{id:'a',categoria:'apreciacion'},{id:'b',categoria:'ejercicio_escrito'},{id:'c',categoria:'examen'}],{a:4,b:2,c:null});
  assert.equal(r.final,3);
});
