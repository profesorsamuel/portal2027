const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const N = require('../js/core/portal2027-notas.js');
const raiz = path.join(__dirname, '..');

test('Una nota se escribe de 0 a 5 con un solo decimal', () => {
  for (const [t, v] of [['4', 4], ['4.5', 4.5], ['4,5', 4.5], ['4.50', 4.5], ['0', 0], ['5.0', 5]]) {
    const r = N.leer(t); assert.equal(r.ok, true, t); assert.equal(r.valor, v, t);
  }
  for (const t of ['4.25', '5.1', '-1', 'abc', '.5', '4.', '6']) assert.equal(N.leer(t).ok, false, t);
});

test('Vacío no es cero y las notas se muestran con un decimal', () => {
  const r = N.leer('  '); assert.equal(r.ok, true); assert.equal(r.vacio, true); assert.equal(r.valor, null);
  assert.equal(N.formato(null), ''); assert.equal(N.formato(4), '4.0'); assert.equal(N.formato('3.95'), '4.0');
});

test('Las pantallas que escriben notas cargan y usan la regla única', () => {
  for (const pag of ['libreta', 'clases', 'apreciacion', 'asistencia']) {
    assert.match(fs.readFileSync(path.join(raiz, `pages/portal2027-${pag}.html`), 'utf8'), /portal2027-notas\.js/, pag);
  }
  for (const m of ['libreta', 'clases', 'trimestre', 'libreta-desglose']) {
    assert.match(fs.readFileSync(path.join(raiz, `js/modulos/portal2027-${m}.js`), 'utf8'), /P\.notas\./, m);
  }
  assert.match(fs.readFileSync(path.join(raiz, 'js/modulos/portal2027-apreciacion.js'), 'utf8'), /portal2027-clases\.html/);
});
