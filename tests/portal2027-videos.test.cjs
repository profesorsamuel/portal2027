// Videos en las entregas: límites, tipos permitidos, migración y CSP (sin Supabase real).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const raiz = path.resolve(__dirname, '..'), MB = 1024 * 1024;
const P = { el: () => ({}), db: {} };
const c = { window: { portal2027: P }, console: { error() {} }, document: {} };
vm.createContext(c);
for (const rel of ['js/core/portal2027-archivos.js', 'js/modulos/portal2027-clases-comun.js']) {
  vm.runInContext(fs.readFileSync(path.join(raiz, rel), 'utf8'), c);
}
const F = P.archivos, C = P.clases;
const video = (nombre, size) => ({ name: nombre, type: '', size });

test('MP4, MOV y WEBM se aceptan hasta 50 MB en entregas', () => {
  assert.equal(C.validar(video('clip.mp4', 50 * MB), 'entregas').tipo, 'video/mp4');
  assert.equal(C.validar(video('IMG_1.MOV', 20 * MB), 'entregas').tipo, 'video/quicktime');
  assert.equal(C.validar(video('clip.webm', 1 * MB), 'entregas').tipo, 'video/webm');
  assert.ok(C.validar(video('clip.mp4', 50 * MB + 1), 'entregas').error.includes('50 MB'));
});
test('Fotos y documentos conservan el límite de 15 MB', () => {
  assert.ok(C.validar({ name: 'guia.pdf', type: 'application/pdf', size: 16 * MB }, 'entregas').error);
  assert.equal(F.maxMB('entregas'), 15);
});
test('Los documentos administrativos siguen limitados a 5 MB', () => {
  assert.ok(F.errorTamano(video('clip.mp4', 20 * MB), 'documentos'));
});
test('Nombre para guardar en la PC es válido en Windows', () => {
  const n = C.nombreParaPC(['9B', 'Pérez: Ana/María', 'Video "1"?'], 'x.MP4');
  assert.equal(n, '9B - Pérez Ana María - Video 1.mp4');
  assert.ok(!/[\\/:*?"<>|]/.test(n));
});
test('La migración 0072 coincide con el límite web y los tipos permitidos', () => {
  const sql = fs.readFileSync(path.join(raiz, 'supabase/migrations/0072_entregas_videos.sql'), 'utf8');
  assert.ok(sql.includes(String(F.VIDEO.maxBytes)));
  for (const t of ['video/mp4', 'video/quicktime', 'video/webm']) { assert.ok(sql.includes(t)); }
  assert.equal(F.VIDEO.bucket, F.LIMITES.entregas.bucket);
});
test('Las páginas que muestran videos permiten media-src de Supabase y blob:', () => {
  for (const f of ['admin', 'clases', 'estudiante', 'profesor']) {
    const html = fs.readFileSync(path.join(raiz, `pages/portal2027-${f}.html`), 'utf8');
    assert.match(html, /media-src 'self' blob: https:\/\/gwxghgpsgvaletrqmwcn\.supabase\.co/);
  }
});
