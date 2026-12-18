// Etapa 4: calificar con un toque, filtro por semana, duplicar y plantillas de tarea.
// Prueba las funciones reales de portal2027-clases-comun.js y revisa que la migración 0121 y el código estén de acuerdo.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const raiz = path.resolve(__dirname, '..');
const leer = f => fs.readFileSync(path.join(raiz, f), 'utf8');

function cargarComun() {
  const P = { archivos: { LIMITES: { materiales: { bucket: 'm', maxBytes: 1 }, entregas: { bucket: 'e' } } }, db: {}, el() { return {}; } };
  vm.runInNewContext(leer('js/modulos/portal2027-clases-comun.js'), { window: { portal2027: P }, console, URL });
  return P.clases;
}
const C = cargarComun();

test('Un toque solo guarda al instante si el estudiante aún no tiene nota', () => {
  assert.equal(C.puedeGuardarAlTocar(undefined, true), true);
  assert.equal(C.puedeGuardarAlTocar(null, true), true);
  assert.equal(C.puedeGuardarAlTocar(4, true), false, 'cambiar una nota ya puesta exige motivo');
  assert.equal(C.puedeGuardarAlTocar(0, true), false, 'un cero también es una nota puesta');
  assert.equal(C.puedeGuardarAlTocar(undefined, false), false, 'interruptor apagado');
});

test('El filtro por semana elige las tareas correctas', () => {
  const a = { clase_id: 'c1' }, b = { clase_id: 'c2' }, sin = { clase_id: null }, sin2 = {};
  assert.deepEqual([a, b, sin].filter(t => C.tareaEnFiltro(t, null, 'c1')), [a]);
  assert.deepEqual([a, b, sin].filter(t => C.tareaEnFiltro(t, null, null)), [sin]);
  assert.equal([a, b, sin, sin2].filter(t => C.tareaEnFiltro(t, 'todas', 'c1')).length, 4);
  assert.deepEqual([a, b, sin].filter(t => C.tareaEnFiltro(t, 'c2', 'c1')), [b]);
  assert.deepEqual([a, b, sin, sin2].filter(t => C.tareaEnFiltro(t, '__sin__', 'c1')), [sin, sin2]);
});

test('Tipo de nota y columna nueva al duplicar', () => {
  assert.equal(C.tipoNotaTarea({ clase_id: 'c1' }, null), 'apreciacion');
  assert.equal(C.tipoNotaTarea({ clase_id: null }, null), 'sin_nota');
  assert.equal(C.tipoNotaTarea({ clase_id: 'c1' }, { categoria: 'ejercicio_escrito' }), 'ejercicio_escrito');
  assert.equal(C.tipoNotaTarea({ clase_id: null }, { categoria: 'apreciacion' }), 'apreciacion');
  assert.equal(C.columnaParaCopia('ejercicio_escrito', true), 'ejercicio_escrito');
  assert.equal(C.columnaParaCopia('ejercicio_escrito', false), 'ejercicio_escrito');
  assert.equal(C.columnaParaCopia('apreciacion', true), null, 'con clase entra al desglose de la semana');
  assert.equal(C.columnaParaCopia('apreciacion', false), 'apreciacion');
  assert.equal(C.columnaParaCopia('sin_nota', true), null);
});

test('Título de la copia: marca en la misma clase y límite de 120 caracteres', () => {
  assert.equal(C.tituloCopia('Esquema', true), 'Esquema (copia)');
  assert.equal(C.tituloCopia('Esquema', false), 'Esquema');
  assert.equal(C.tituloCopia('  Esquema  ', false), 'Esquema');
  const largo = 'x'.repeat(120);
  assert.equal(C.tituloCopia(largo, true).length, 120);
  assert.ok(C.tituloCopia(largo, true).endsWith(' (copia)'));
  assert.equal(C.tituloCopia(largo + 'yyy', false).length, 120);
});

test('Lecturas, prácticas, juegos y fichas no se duplican; las tareas comunes sí', () => {
  assert.equal(C.tareaDuplicable({ instrucciones: 'Copie el esquema' }), true);
  assert.equal(C.tareaDuplicable({ instrucciones: '' }), true);
  assert.equal(C.tareaDuplicable({ instrucciones: 'LECTURA:120\ntexto' }), false);
  assert.equal(C.tareaDuplicable({ instrucciones: 'PRACTICA:30\nx' }), false);
  assert.equal(C.tareaDuplicable({ instrucciones: 'DUELO2027: x' }), false);
  assert.equal(C.tareaDuplicable({ instrucciones: 'FICHA2027: x' }), false);
  assert.equal(C.tareaDuplicable({ instrucciones: 'x', eliminada_en: '2027-01-01' }), false);
  assert.equal(C.tareaDuplicable(null), false);
});

test('La migración 0121 define las funciones y la tabla que usa la pantalla, con permisos mínimos', () => {
  const sql = leer('supabase/migrations/0121_plantillas_tarea.sql');
  const js = leer('js/modulos/portal2027-clases.js');
  ['portal2027_mis_plantillas_tarea', 'portal2027_guardar_plantilla_tarea', 'portal2027_borrar_plantilla_tarea'].forEach(f => {
    assert.ok(js.includes("'" + f + "'"), 'la pantalla no llama a ' + f);
    assert.match(sql, new RegExp('CREATE OR REPLACE FUNCTION public\\.' + f + '\\('), 'falta ' + f);
    assert.match(sql, new RegExp('REVOKE ALL ON FUNCTION public\\.' + f + '\\([^)]*\\) FROM PUBLIC, anon'), 'sin REVOKE para ' + f);
    assert.match(sql, new RegExp('GRANT EXECUTE ON FUNCTION public\\.' + f + '\\([^)]*\\) TO authenticated'), 'sin GRANT para ' + f);
  });
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON public\.portal2027_tareas_plantilla FROM PUBLIC, anon, authenticated/);
  assert.equal((sql.match(/SECURITY DEFINER SET search_path = public/g) || []).length, 3, 'las tres funciones fijan search_path');
  // Los datos de la pantalla coinciden con las columnas de la tabla.
  ['p_nombre', 'p_titulo', 'p_instrucciones', 'p_ambito', 'p_tipo_nota', 'p_rubrica'].forEach(p => assert.ok(js.includes(p + ':'), 'la pantalla no envía ' + p));
  assert.match(sql, /tipo_nota IN \('apreciacion', 'ejercicio_escrito', 'sin_nota'\)/);
});

test('El promedio semanal se lee de la libreta: el navegador no lo recalcula', () => {
  const js = leer('js/modulos/portal2027-clases.js');
  assert.ok(js.includes("select('matricula_id,valor').eq('evaluacion_id', ev.id)"), 'debe leer la nota de la apreciación de la semana');
  assert.ok(js.includes(".select('id,categoria,tema,orden,semana,fecha_limite')"), 'las evaluaciones deben traer la semana');
});

test('Todas las páginas usan la misma versión de caché', () => {
  const versiones = new Set();
  (function recorrer(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') { continue; }
      const r = path.join(d, e.name);
      if (e.isDirectory()) { recorrer(r); continue; }
      if (!/\.(html|js)$/.test(e.name)) { continue; }
      for (const m of fs.readFileSync(r, 'utf8').matchAll(/\?v=(2026\d+)/g)) { versiones.add(m[1]); }
    }
  })(raiz);
  assert.equal(versiones.size, 1, 'versiones distintas: ' + [...versiones].join(', '));
});
