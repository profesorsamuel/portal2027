const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const js=fs.readFileSync(path.join(root,'js/modulos/portal2027-asistencia.js'),'utf8');
const css=fs.readFileSync(path.join(root,'assets/css/portal2027-asistencia.css'),'utf8');
test('tocar un día abre la lista con función única y muestra el error junto a la lista',()=>{
 assert.match(js,/var abrirDiaFn = async function \(fecha\)/);
 assert.match(js,/crearCalendarioAsistencia\(inFecha, cSel, abrirDiaFn\)/);
 assert.match(js,/S\.errorDia = 'No se pudo abrir el día\. '/);
 assert.match(js,/S\.abrirDia\(fecha\)/);
 assert.match(js,/role:'alert',texto:S\.errorDia/);
});
test('modo día: botón de volver y clase para ocultar lo demás en el celular',()=>{
 assert.match(js,/asis-modo-dia/);assert.match(js,/← Calendario/);
 assert.match(css,/@media\(max-width:820px\)[\s\S]*asis-modo-dia \.asis-config/);
 assert.match(css,/data-etiqueta/);
});
test('la lista de estudiantes usa la fecha académica y los botones siguen bloqueados solo sin sesión, bloqueada o futura',()=>{
 assert.match(js,/bloqueado=!ses\|\|ses\.bloqueada\|\|ses\.fecha>hoy\(\)/);
 assert.match(js,/var d = P\.fechaAcademica\(\);/);
});
