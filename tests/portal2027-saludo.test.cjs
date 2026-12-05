const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const code = fs.readFileSync('js/modulos/portal2027-panel.js','utf8');
async function saludo(ficha) {
 const root={children:[],appendChild(x){this.children.push(x)},querySelector(){return null}};
 const el=(tag,attrs,children)=>({tag,attrs,children:children||[],appendChild(){}});
 const q={select(){return this},eq(k,v){assert.equal(k,'usuario_id');assert.equal(v,'usuario-prueba');return this},async maybeSingle(){return ficha}};
 const P={el,ROLES:{estudiante:{etiqueta:'Estudiante'}},nombreCompleto(){throw Error('No usar perfil antiguo')},requerirRol:async()=>({roles:['estudiante'],perfil:{nombres:'Nombre antiguo'},sesion:{user:{id:'usuario-prueba'}}}),db:{from(t){assert.equal(t,'portal2027_estudiantes');return q}},renderEstudianteFicha:async()=>{},renderEstudianteAcademico:async()=>{},renderEstudianteClases:async()=>{}};
 vm.runInNewContext(code,{window:{portal2027:P},document:{body:{getAttribute:()=> 'estudiante'},getElementById:()=>root}});
 await new Promise(r=>setImmediate(r));
 return root.children[0].children[0].children[1].attrs.texto;
}
test('El saludo usa la ficha vinculada y no el perfil antiguo',async()=>assert.equal(await saludo({data:{nombres:'Ana',apellidos:'Pérez'}}),'Hola, Ana Pérez'));
test('Sin ficha verificable el saludo es neutro',async()=>assert.equal(await saludo({error:{message:'sin ficha'}}),'Bienvenido al portal'));
