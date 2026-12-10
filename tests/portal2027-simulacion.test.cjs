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
const CLAVE=/clavePublicable: '[^']*'/;
const sinClave=conn.replace(CLAVE,"clavePublicable: 'PEGUE_AQUI_SU_CLAVE_sb_publishable'");
const config=conn.replace(CLAVE,"clavePublicable: 'sb_publishable_test'");
test('sin configurar no conecta a ninguna base',()=>{const x=boot(sinClave);assert.equal(x.calls,0);assert.equal(x.P.db,null);});
test('proyecto real conectado con clave configurada',()=>{const x=boot(config);assert.equal(x.calls,1);});
test('fecha de prueba compartida y sesión conservada',async()=>{const x=boot(config);assert.equal(x.calls,1);assert.equal(x.opts.auth.storageKey,undefined);await x.P.cargarSimulacion();const d=x.P.fechaAcademica();assert.equal(d.getFullYear(),2027);assert.equal(d.getMonth(),7);assert.equal(d.getDate(),24);assert.equal(new Date(x.P.instanteAcademico()-5*3600000).toISOString().slice(0,10),'2027-08-24');x.P.simulacion.fecha=null;assert.ok(Math.abs(x.P.instanteAcademico()-Date.now())<1000);});
test('permisos de fecha en base y reloj de juegos no alterado',()=>{const sql=read('supabase/migrations/0128_simulacion_academica.sql');assert.match(sql,/enable row level security/i);assert.match(sql,/for update to authenticated using \(public.portal2027_es_admin\(\)\)/i);assert.doesNotMatch(read('js/modulos/duelo-cientifico.js'),/fechaAcademica|instanteAcademico/);});

// ---- Barra visible e interruptor del modo simulación (DOM mínimo simulado) ----
function elemento(tag){
 const e={tag,id:'',className:'',_t:'',children:[],parentNode:null,hidden:false,disabled:false,attrs:{},handlers:{},
  classList:{set:new Set(),add(c){this.set.add(c);},remove(c){this.set.delete(c);},contains(c){return this.set.has(c);}},
  setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k]===undefined?null:this.attrs[k];},
  addEventListener(n,f){this.handlers[n]=f;},
  appendChild(c){c.parentNode=this;this.children.push(c);return c;},
  prepend(c){c.parentNode=this;this.children.unshift(c);},
  removeChild(c){this.children=this.children.filter(x=>x!==c);c.parentNode=null;},
  get firstChild(){return this.children[0]||null;},
  set textContent(v){this._t=String(v);this.children=[];},get textContent(){return this._t+this.children.map(c=>c.textContent).join(' ');}};
 return e;
}
function entorno({fecha='2027-03-01',roles=['administrador'],sesion=true,confirmar}={}){
 const body=elemento('body');const raiz=elemento('html');const reg=new Map();
 const doc={readyState:'complete',body,documentElement:raiz,visibilityState:'visible',addEventListener(){},
  createElement(t){return elemento(t);},
  getElementById(id){const buscar=(n)=>{if(n.id===id)return n;for(const c of n.children){const r=buscar(c);if(r)return r;}return null;};return buscar(body);}};
 let guardada=null;let falla=false;
 const consulta=(tabla)=>{const q={_t:tabla,_upd:null};
  q.select=()=>q;q.eq=()=>q;q.update=(d)=>{q._upd=d;return q;};
  q.single=async()=>{ if(falla)throw Error('red');
   if(tabla==='portal2027_simulacion'){ if(q._upd){guardada=q._upd.fecha;fecha=q._upd.fecha;return {data:{id:1}};} return {data:{fecha}}; }
   return {data:null};};
  q.then=(ok)=>{ if(tabla==='portal2027_roles_usuario')return ok({data:roles.map(rol=>({rol}))});
   if(tabla==='portal2027_anios')return ok({data:[{activo:true,trimestres:[{numero:1,fecha_inicio:'2027-03-01',fecha_fin:'2027-05-28'}]}]});
   return ok({data:[]});};
  return q;};
 const db={from:consulta,auth:{getSession:async()=>({data:{session:sesion?{user:{id:'u1'}}:null}})}};
 let recargas=0;
 const win={supabase:{createClient:()=>db},location:{reload(){recargas++;}}};
 const ctx={window:win,document:doc,Date,Intl,Promise};
 vm.runInNewContext(config,ctx);
 if(confirmar)win.portal2027.confirmar=confirmar;
 return {P:win.portal2027,doc,raiz,body,get guardada(){return guardada;},cambiarFecha(f){fecha=f;},fallar(v){falla=v;},get recargas(){return recargas;}};
}
const pausa=()=>new Promise(r=>setTimeout(r,5));
const botones=(n)=>{const o=[];(function v(x){if(x.tag==='button')o.push(x);x.children.forEach(v);})(n);return o;};

test('con fecha simulada la barra es visible, fija y con clase global',async()=>{
 const x=entorno();await x.P.cargarSimulacion();
 const b=x.doc.getElementById('simulacion-aviso');
 assert.ok(b&&!b.hidden);assert.match(b.textContent,/MODO SIMULACIÓN ACTIVO/);assert.match(b.textContent,/Semana 1/);
 assert.ok(x.raiz.classList.contains('simulacion-activa'));assert.equal(b.getAttribute('role'),'status');
});
test('sin fecha la barra se oculta y el administrador ve la píldora para activar',async()=>{
 const x=entorno({fecha:null});await x.P.cargarSimulacion();
 assert.ok(x.doc.getElementById('simulacion-aviso').hidden);assert.ok(!x.raiz.classList.contains('simulacion-activa'));
 assert.ok(x.doc.getElementById('simulacion-pildora'));
});
test('profesor no administrador solo ve el estado: sin botones ni píldora',async()=>{
 const x=entorno({roles:['profesor']});await x.P.cargarSimulacion();
 assert.equal(botones(x.doc.getElementById('simulacion-aviso')).length,0);
 const y=entorno({fecha:null,roles:['profesor']});await y.P.cargarSimulacion();
 assert.equal(y.doc.getElementById('simulacion-pildora'),null);
});
test('desactivar pide confirmación y no guarda si se cancela',async()=>{
 const x=entorno({confirmar:async()=>false});await x.P.cargarSimulacion();
 const off=botones(x.doc.getElementById('simulacion-aviso')).find(b=>/Desactivar/.test(b.textContent));
 await off.handlers.click();await pausa();
 assert.equal(x.guardada,null);assert.equal(x.recargas,0);
});
test('desactivar confirmado guarda null y recarga la página',async()=>{
 const x=entorno({confirmar:async()=>true});await x.P.cargarSimulacion();
 const off=botones(x.doc.getElementById('simulacion-aviso')).find(b=>/Desactivar/.test(b.textContent));
 await off.handlers.click();await pausa();await pausa();
 assert.equal(x.guardada,null);assert.equal(x.P.simulacion.fecha,null);assert.equal(x.recargas,1);
});
test('si la red falla no se rompe nada y se conserva el estado',async()=>{
 const x=entorno();await x.P.cargarSimulacion();x.fallar(true);
 await x.P.cargarSimulacion(true);
 assert.equal(x.P.simulacion.fecha,'2027-03-01');
});
test('cambio hecho desde otro dispositivo muestra aviso con botón Recargar',async()=>{
 const x=entorno();await x.P.cargarSimulacion();x.cambiarFecha(null);
 await x.P.cargarSimulacion(true);
 const b=x.doc.getElementById('simulacion-aviso');
 assert.ok(!b.hidden);assert.match(b.textContent,/desactivada/);assert.ok(botones(b).some(z=>/Recargar/.test(z.textContent)));
});
test('Configuración tiene interruptor y la barra no usa estilos en línea ni innerHTML',()=>{
 const cfg=read('js/modulos/portal2027-config.js');
 assert.match(cfg,/simulacion-interruptor/);assert.match(cfg,/P\.guardarSimulacion/);
 assert.doesNotMatch(conn,/innerHTML|\.style\b|setAttribute\('style'/);
 assert.doesNotMatch(read('assets/css/portal2027-simulacion.css'),/@import|url\(/);
});

test('tocar una semana del panel aplica la fecha de inmediato y recarga',async()=>{
 const x=entorno({fecha:null});await x.P.cargarSimulacion();
 await x.doc.getElementById('simulacion-pildora').handlers.click();await pausa();
 const sem=botones(x.doc.getElementById('simulacion-panel')).find(b=>/T1 · Semana 5/.test(b.textContent));
 await sem.handlers.click();await pausa();await pausa();
 assert.equal(x.guardada,'2027-03-29');assert.equal(x.P.simulacion.fecha,'2027-03-29');assert.equal(x.recargas,1);
});
