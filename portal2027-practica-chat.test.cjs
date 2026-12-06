'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const raiz=path.resolve(__dirname,'..');const leer=p=>fs.readFileSync(path.join(raiz,p),'utf8');
test('La práctica con chatbot usa el mismo encabezado en SQL, profesor y estudiante',()=>{
  assert.match(leer('supabase/migrations/0105_practica_chatbot.sql'),/\^PRACTICA:\[0-9\]\+/);
  assert.match(leer('js/modulos/portal2027-clases.js'),/'PRACTICA:'/);
  assert.match(leer('js/modulos/portal2027-clases-estudiante.js'),/\^PRACTICA:/);
});
test('La Edge Function exige sesión y no acepta nota ni conteos del navegador',()=>{
  const f=leer('supabase/functions/portal2027-practica-chat/index.ts');
  assert.match(f,/auth\.getUser\(token\)/);
  assert.doesNotMatch(f,/cuerpo\??\.(nota|correctas|respondidas)/);
  assert.match(leer('supabase/config.toml'),/\[functions\.portal2027-practica-chat\]\s*verify_jwt = true/);
});
test('La base solo cierra la práctica si el servidor ya contó la meta',()=>{
  const s=leer('supabase/migrations/0105_practica_chatbot.sql');
  assert.match(s,/s\.correctas < meta/);
  assert.match(s,/revoke all on public\.portal2027_practica_sesiones from public, anon, authenticated/);
});
test('El navegador no usa estilos en línea para el chat',()=>{
  assert.doesNotMatch(leer('js/modulos/portal2027-practica-chat.js'),/setAttribute\(['"]style|\.cssText/);
});
