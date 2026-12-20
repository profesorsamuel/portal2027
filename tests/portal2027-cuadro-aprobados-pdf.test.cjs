const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ctx = { portal2027: { evaluacion: { redondear1: n => (n === null ? null : Math.round(n * 10) / 10) } } };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['js/core/portal2027-aprobados-core.js', 'js/modulos/portal2027-cuadro-aprobados-pdf.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx);
}
const C = ctx.portal2027.aprobadosCore, Q = ctx.portal2027.cuadroAprobadosPdf;

// Documento falso: registra los textos que se dibujan (no necesita jsPDF).
function falso() {
  const textos = []; let paginas = 1;
  const doc = {
    textos, setFont() {}, setFontSize() {}, setTextColor() {}, setFillColor() {}, setDrawColor() {}, setLineWidth() {},
    rect() {}, line() {}, getTextWidth: t => String(t).length * 5, splitTextToSize: t => [String(t)],
    text(t) { textos.push(Array.isArray(t) ? t.join(' ') : String(t)); }, addPage() { paginas++; },
    getNumberOfPages: () => paginas, setProperties() {}
  };
  return doc;
}
const items = (n, aprobados, sin) => Array.from({ length: n }, (_, i) => ({
  nombre: 'E' + i, sexo: i % 2 ? 'F' : 'M', retirado: false,
  final: i < aprobados ? 4 : (i < aprobados + sin ? null : 2.5), cat: null
}));
const datos = (asig, mostrar) => ({
  institucion: 'MINISTERIO DE EDUCACIÓN – DIRECCIÓN REGIONAL DE COLÓN – C.E.B.G. EL JIRAL', profesor: 'samuel ortega', asignatura: asig,
  nivelesTxt: '8° A / 9° A', trimestre: 'Trimestre 3', anio: '2026', jornada: 'Matutina', mostrarExamen: mostrar,
  resumenes: [C.calcularGrupo('8°A', items(26, 26, 0)), C.calcularGrupo('9°A', items(22, 20, 1))]
});

function generar(d) { const doc = falso(); Q.construir(d, function () { return doc; }); return doc; }

test('el cuadro se llena solo: grados, matrícula, conteos y porcentajes', () => {
  const t = generar(datos('Ciencias Naturales', true)).textos;
  assert.ok(t.includes('CUADRO DE ESTUDIANTES APROBADOS Y REPROBADOS'));
  assert.ok(t.includes('NOMBRE DEL PROFESOR: samuel ortega'));
  assert.ok(t.includes('8°A') && t.includes('9°A') && t.includes('TOTALES'));
  assert.ok(t.includes('100.00%'));                 // 8°A: 26 de 26
  assert.ok(t.includes('90.91%'));                  // 9°A: 20 de 22
  assert.ok(t.includes('4.55%'));                   // 9°A: 1 reprobado y 1 sin nota de 22
  assert.ok(t.includes('FIRMA DEL PROFESOR') && t.includes('FIRMA DEL DIRECTOR'));
});

test('TOTALES suma los conteos y calcula el porcentaje sobre la matrícula total', () => {
  const d = datos('Ciencias Naturales', true), tot = Q.totales(d.resumenes);
  assert.equal(tot.activos, 48);
  assert.equal(C.tot(tot.ap), 46);
  assert.equal(C.pct(C.tot(tot.ap), tot.activos), '95.83%');   // nunca el promedio de 100% y 90.91%
});

test('sin estudiantes a la espera de examen se muestra el aviso oficial', () => {
  const t = generar(datos('Ciencias Naturales', true)).textos;
  assert.ok(t.some(x => x.startsWith('No hay estudiantes aprobados a la espera de nota de Examen')));
});

test('Informática (sin examen) no lleva la sección de examen', () => {
  const t = generar(datos('Informática', false)).textos;
  assert.ok(!t.some(x => x.includes('cuidar su nota de Examen')));
});

test('varios cuadros quedan en un solo PDF, una página por materia', () => {
  const doc = falso();
  Q.construir(datos('Ciencias Naturales', true), function () { return doc; });
  Q.construir(datos('Informática', false), null, doc);
  assert.equal(doc.getNumberOfPages(), 2);
});

test('el nombre del archivo no lleva acentos ni espacios', () => {
  assert.equal(Q.nombreArchivo(datos('Informática', false)), 'Cuadro_Aprobados_Informatica_Trimestre_3_2026.pdf');
});

test('el texto del PDF reemplaza símbolos que las fuentes estándar no tienen', () => {
  assert.equal(Q.seguro('Ciencias ✓ Naturales'), 'Ciencias ? Naturales');
  assert.equal(Q.seguro('Educación – El Jiral'), 'Educación – El Jiral');
});

test('el seguimiento tiene la pestaña «Imprimir todo» y carga el módulo del cuadro', () => {
  const js = fs.readFileSync(path.join(__dirname, '../js/modulos/portal2027-seguimiento.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../pages/portal2027-seguimiento.html'), 'utf8');
  assert.match(js, /\['todo', 'Imprimir todo', vistaTodo\]/);
  assert.match(html, /portal2027-cuadro-aprobados-pdf\.js\?v=\d{8}/);
  assert.ok(html.indexOf('portal2027-cuadro-aprobados-pdf.js') < html.indexOf('portal2027-seguimiento.js'));
});

test('el boletín en varias hojas ya no depende de una función que no existía', () => {
  const js = fs.readFileSync(path.join(__dirname, '../js/modulos/portal2027-boletin-pdf.js'), 'utf8');
  assert.match(js, /\n  function limpio\(t\)/);
});
