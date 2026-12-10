const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
function boot(code){
 let calls=0,opts;
 const chain={single:async()=>({data:{fecha:'2027-08-24'}})};
 chain.from=chain.select=chain.eq=()=>chain;
 const window={supabase:{createClient:(url,key,o)=>{calls++;opts=o;return chain;}}};
 const document={readyState:'loading',addEventListener(){},getElementById(){return null;}};
 vm.runInNewContext(code,{window,document,Date,Intl});return {P:window.portal2027,calls,opts};
}
const conn=read('js/core/portal2027-conexion.js');
const config=conn.replace('PROYECTO_SIMULACION','abcdefghijklmnopqrst').replace('CLAVE_PUBLICABLE_SIMULACION','sb_publishable_test');
test('sin configurar no conecta a ninguna base',()=>{const x=boot(conn);assert.equal(x.calls,0);assert.equal(x.P.db,null);});
test('proyecto original queda bloqueado incluso si se configura por error',()=>{const x=boot(config.replace('abcdefghijklmnopqrst','gwxghgpsgvaletrqmwcn'));assert.equal(x.calls,0);});
test('fecha de prueba compartida y sesión separada',async()=>{const x=boot(config);assert.equal(x.calls,1);assert.equal(x.opts.auth.storageKey,'portal2027_simulacion_sesion');await x.P.cargarSimulacion();const d=x.P.fechaAcademica();assert.equal(d.getFullYear(),2027);assert.equal(d.getMonth(),7);assert.equal(d.getDate(),24);assert.equal(new Date(x.P.instanteAcademico()-5*3600000).toISOString().slice(0,10),'2027-08-24');x.P.simulacion.fecha=null;assert.ok(Math.abs(x.P.instanteAcademico()-Date.now())<1000);});
test('permisos de fecha en base y reloj de juegos no alterado',()=>{const sql=read('supabase/migrations/0128_simulacion_academica.sql');assert.match(sql,/enable row level security/i);assert.match(sql,/for update to authenticated using \(public.portal2027_es_admin\(\)\)/i);assert.doesNotMatch(read('js/modulos/duelo-cientifico.js'),/fechaAcademica|instanteAcademico/);});
