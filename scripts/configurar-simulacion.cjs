const fs=require('node:fs'),path=require('node:path');
const [ref,key]=process.argv.slice(2);
const original='gwxghgpsgvaletrqmwcn';
if(!/^[a-z0-9]{20}$/.test(ref||'')||ref===original||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||'')) {console.error('Uso: node scripts/configurar-simulacion.cjs REFERENCIA_NUEVA sb_publishable_... (nunca producción)');process.exit(1);}
const root=path.resolve(__dirname,'..');const conexion=path.join(root,'js/core/portal2027-conexion.js');let s=fs.readFileSync(conexion,'utf8');
if(!s.includes('PROYECTO_SIMULACION'))throw Error('Ya configurado; use una copia nueva del ZIP.');
for(const dir of [root,path.join(root,'pages')])for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.html'))){const f=path.join(dir,name);fs.writeFileSync(f,fs.readFileSync(f,'utf8').replaceAll(original+'.supabase.co',ref+'.supabase.co'));}
for(const name of ['supabase/config.toml','supabase/functions/config.toml']){const f=path.join(root,name);fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('PROYECTO_SIMULACION',ref));}
s=s.replace('PROYECTO_SIMULACION',ref).replace("clavePublicable: 'CLAVE_PUBLICABLE_SIMULACION'",`clavePublicable: '${key}'`);fs.writeFileSync(conexion,s);console.log('Configurado únicamente para '+ref);
