// Etapa 3: nivel de rúbrica del estudiante. Prueba las funciones reales de portal2027-clases-comun.js.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const raiz = path.resolve(__dirname, '..');

function cargarComun() {
  const P = { archivos: { LIMITES: { materiales: { bucket: 'm', maxBytes: 1 }, entregas: { bucket: 'e' } } }, db: {}, el() { return {}; } };
  const window = { portal2027: P };
  vm.runInNewContext(fs.readFileSync(path.join(raiz, 'js/modulos/portal2027-clases-comun.js'), 'utf8'), { window, console, URL });
  return P.clases;
}
const C = cargarComun();
const MEDUCA = [
  { nota: '5.0', nombre: 'Excelente', descripcion: 'a' },
  { nota: '4.0–4.9', nombre: 'Bueno', descripcion: 'b' },
  { nota: '3.0–3.9', nombre: 'Satisfactorio', descripcion: 'c' },
  { nota: '2.0–2.9', nombre: 'Por mejorar', descripcion: 'd' },
  { nota: '1.0–1.9', nombre: 'Insuficiente', descripcion: 'e' }
];

test('La nota cae en el nivel correcto de la rúbrica MEDUCA', () => {
  const nombre = n => { const i = C.nivelRubrica(MEDUCA, n); return i < 0 ? null : MEDUCA[i].nombre; };
  assert.equal(nombre(5), 'Excelente');
  assert.equal(nombre(4.9), 'Bueno');
  assert.equal(nombre(4.95), 'Bueno');
  assert.equal(nombre(4), 'Bueno');
  assert.equal(nombre(3.5), 'Satisfactorio');
  assert.equal(nombre('2.0'), 'Por mejorar');
  assert.equal(nombre(1), 'Insuficiente');
});

test('Una nota por debajo de todos los niveles queda en el más bajo', () => {
  assert.equal(MEDUCA[C.nivelRubrica(MEDUCA, 0.5)].nombre, 'Insuficiente');
});

test('Sin nota, sin rúbrica o con niveles sin números no se inventa un nivel', () => {
  assert.equal(C.nivelRubrica(MEDUCA, null), -1);
  assert.equal(C.nivelRubrica(MEDUCA, undefined), -1);
  assert.equal(C.nivelRubrica(MEDUCA, ''), -1);
  assert.equal(C.nivelRubrica(MEDUCA, 'abc'), -1);
  assert.equal(C.nivelRubrica([], 4), -1);
  assert.equal(C.nivelRubrica(null, 4), -1);
  assert.equal(C.nivelRubrica([{ nota: 'Logrado', nombre: 'x', descripcion: 'y' }], 4), -1);
});

test('Acepta coma decimal y niveles desordenados', () => {
  const r = [{ nota: '3,0', nombre: 'Medio', descripcion: 'x' }, { nota: '5,0', nombre: 'Alto', descripcion: 'y' }, { nota: '1,0', nombre: 'Bajo', descripcion: 'z' }];
  assert.equal(r[C.nivelRubrica(r, 4.4)].nombre, 'Medio');
  assert.equal(r[C.nivelRubrica(r, 5)].nombre, 'Alto');
});

test('La función SQL 0120 es solo de lectura, valida el rol y no se abre a anon', () => {
  const sql = fs.readFileSync(path.join(raiz, 'supabase/migrations/0120_rubrica_estudiante.sql'), 'utf8');
  assert.match(sql, /portal2027_tiene_rol\('estudiante'\)/);
  assert.match(sql, /SECURITY DEFINER SET search_path = public/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.portal2027_mis_rubricas\(uuid\) FROM PUBLIC, anon/);
  assert.doesNotMatch(sql, /\b(UPDATE|DELETE|INSERT|ALTER TABLE|DROP)\b/i);
});

test('Las clases muestran rúbricas y el reporte de apreciación usa solo el Registro único', () => {
  const clases = fs.readFileSync(path.join(raiz, 'js/modulos/portal2027-clases-estudiante.js'), 'utf8');
  const notas = fs.readFileSync(path.join(raiz, 'js/modulos/portal2027-estudiante-academico.js'), 'utf8');
  assert.match(clases, /portal2027_mis_rubricas/);
  assert.match(clases, /catch \(e2?\) \{ console\.warn/);
  assert.match(clases, /¿Qué se evaluará\?/);
  assert.match(notas, /portal2027_notas_registro_visible/);
  assert.doesNotMatch(notas, /portal2027_mis_partes_apreciacion/);
});
