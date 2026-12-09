const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const UI = require('../js/modulos/duelo-componentes.js');
const leer = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('Normaliza mayúsculas, espacios y Unicode sin perder la tilde', () => {
  assert.equal(UI.normalizarPalabra('  CIENTÍFICO  '), 'científico');
  assert.equal(UI.normalizarPalabra('cienti\u0301fico'), 'científico');
  assert.equal(UI.normalizarPalabra('cien\u200Btífico\u00A0'), 'científico');
  assert.notEqual(UI.normalizarPalabra('cientifico'), UI.normalizarPalabra('científico'));
});

test('Reconoce la clasificación y acepta «llana» como grave', () => {
  assert.equal(UI.normalizarClase('Esdrújula'), 'esdrújula');
  assert.equal(UI.normalizarClase('esdrujula'), 'esdrújula');
  assert.equal(UI.normalizarClase('llana'), 'grave');
  assert.equal(UI.normalizarClase('SOBRESDRÚJULA'), 'sobresdrújula');
  assert.equal(UI.normalizarClase('otra'), '');
});

test('Palabra y clasificación se evalúan por separado', () => {
  const c = 'científico - esdrújula';
  let r = UI.evaluarAcento({ palabra: 'Científico ', clase: 'esdrújula' }, c);
  assert.deepEqual([r.palabraOk, r.claseOk, r.ok], [true, true, true]);
  r = UI.evaluarAcento({ palabra: 'cientifico', clase: 'esdrújula' }, c);
  assert.deepEqual([r.palabraOk, r.claseOk, r.ok], [false, true, false]);
  r = UI.evaluarAcento({ palabra: 'científico', clase: 'grave' }, c);
  assert.deepEqual([r.palabraOk, r.claseOk, r.ok], [true, false, false]);
  r = UI.evaluarAcento({ palabra: 'científico', clase: '' }, c);
  assert.equal(r.ok, false);
});

test('Acepta el formato antiguo y el JSON sin exigir guiones', () => {
  const c = 'árbol - llana';
  assert.equal(UI.evaluarAcento('árbol - grave', c).ok, true);
  assert.equal(UI.evaluarAcento('Árbol – Llana', c).ok, true);
  assert.equal(UI.evaluarAcento('{"palabra":"ÁRBOL","clase":"grave"}', c).ok, true);
  assert.equal(UI.evaluarAcento({ palabra: 'árbol', clase: 'aguda' }, c).claseOk, false);
});

test('Si el banco no trae clasificación solo se evalúa la palabra', () => {
  assert.equal(UI.separar('canción').clase, '');
  assert.equal(UI.evaluarAcento({ palabra: 'CANCIÓN' }, 'canción').ok, true);
  assert.equal(UI.evaluarAcento({ palabra: 'cancion' }, 'canción').ok, false);
  assert.equal(UI.evaluarAcento({ palabra: 'canción' }, 'canción').pideClase, false);
});

test('La retroalimentación indica qué falló y muestra la respuesta correcta', () => {
  const c = 'científico - esdrújula';
  const ev = UI.evaluarAcento({ palabra: 'cientifico', clase: 'grave' }, c);
  const t = UI.describirAcento(ev, c);
  assert.match(t, /Palabra mal escrita/);
  assert.match(t, /Clasificación incorrecta/);
  assert.match(t, /científico \(esdrújula\)/);
  const ok = UI.describirAcento(UI.evaluarAcento({ palabra: 'científico', clase: 'esdrújula' }, c), c);
  assert.doesNotMatch(ok, /Respuesta correcta/);
});

test('El juego carga el componente nuevo y ya no usa select nativo en el emparejamiento ni un campo único para acentuación', () => {
  const html = leer('duelo-cientifico.html');
  assert.ok(html.indexOf('duelo-componentes.js') > -1 && html.indexOf('duelo-componentes.js') < html.indexOf('duelo-cientifico.js'));
  const js = leer('js/modulos/duelo-cientifico.js');
  assert.doesNotMatch(js, /E\('select','',row,'matching-select'\)/);
  assert.doesNotMatch(js, /E\('select','',body,'matching-select'\)/);
  assert.doesNotMatch(js, /Palabra con tilde - clasificación/);
  assert.match(js, /UI\.crearEmparejamiento/);
  assert.match(js, /UI\.crearAcentuacion/);
  assert.match(js, /JSON\.stringify\(pideClase\?/);
});

test('El componente no usa innerHTML ni estilos en línea (CSP)', () => {
  const js = leer('js/modulos/duelo-componentes.js');
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.doesNotMatch(js, /setAttribute\('style'/);
});

test('La migración 0117 valida en el servidor sin exponer la respuesta correcta', () => {
  const sql = leer('supabase/migrations/0117_duelo_acentuacion_separada.sql');
  assert.match(sql, /duelo_auto_acento_partes/);
  assert.match(sql, /\(r\.preguntas->r\.posicion\) - 'correct'/);
  assert.match(sql, /revoke all on function/);
  assert.match(sql, /grant execute on function public\.duelo_auto_responder/);
});
