'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const raiz = path.resolve(__dirname, '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
const sql = leer('supabase/migrations/0170_ciencia_en_escena_equipos.sql');
const estudiante = leer('js/modulos/portal2027-clases-estudiante.js');
const profesor = leer('js/modulos/portal2027-clases.js');

test('Equipos: un estudiante solo puede estar en un equipo y las tablas tienen RLS', () => {
  assert.match(sql, /primary key \(estudiante_id\)/i);
  assert.match(sql, /portal2027_ce_equipos enable row level security/i);
  assert.match(sql, /portal2027_ce_integrantes enable row level security/i);
  assert.match(sql, /revoke all on public\.portal2027_ce_equipos, public\.portal2027_ce_integrantes/i);
});

test('Equipos: el tamaño permitido es de 4 a 6 integrantes', () => {
  assert.match(sql, /v_n >= 6/);
  assert.match(sql, /between 4 and 6/i);
  assert.match(sql, /'minimo',4,'maximo',6/);
});

test('Equipos: solo el líder agrega, quita, reparte roles y evalúa', () => {
  for (const f of ['ce_agregar', 'ce_quitar', 'ce_rol', 'ce_nota', 'ce_disolver']) {
    const i = sql.indexOf('function public.portal2027_' + f);
    assert.ok(i > 0, 'Falta ' + f);
    const cuerpo = sql.slice(i, sql.indexOf('end $$;', i));
    assert.match(cuerpo, /lider_id\s*=\s*y\.estudiante_id/, f + ' debe comprobar que quien llama es el líder');
  }
  assert.match(sql, /El líder no se evalúa a sí mismo/);
  assert.match(sql, /La nota debe estar entre 1 y 5/);
});

test('Equipos: las notas del líder solo se devuelven al líder', () => {
  assert.match(sql, /'nota',case when v_lider then i\.nota_lider end/);
});

test('Equipos: el servidor bloquea la entrega del proyecto a quien no es líder de un equipo válido', () => {
  assert.match(sql, /create trigger portal2027_ce_guardia_entrega before insert or update on public\.portal2027_entregas/i);
  assert.match(sql, /Solo el líder de un equipo de 4 a 6 integrantes puede entregar/);
  assert.match(sql, /like '🎬 Ciencia en Escena · %'/);
  assert.match(sql, /like 'Proyecto final · %'/);
});

test('Equipos: las funciones públicas están protegidas con revoke y grant', () => {
  assert.match(sql, /revoke all on function[\s\S]*from public, anon;/);
  assert.match(sql, /grant execute on function[\s\S]*to authenticated;/);
});

test('Equipos: el estudiante ve «Mi equipo» y los no líderes no pueden subir archivos', () => {
  assert.match(estudiante, /portal2027_ce_mi_equipo/);
  assert.match(estudiante, /portal2027_ce_crear_equipo/);
  assert.match(estudiante, /portal2027_ce_agregar/);
  assert.match(estudiante, /portal2027_ce_participacion_guardar/);
  assert.match(estudiante, /contenidoEntrega\.push\(bloqueEquipoEntrega\(t\) \|\| formEntrega\(/);
  assert.match(estudiante, /Solo tu líder/);
});

test('Equipos: si la actualización 0170 no está instalada no se bloquea nada', () => {
  assert.match(estudiante, /equipoEstado = null;\s*\/\* null = sin datos/);
  assert.match(estudiante, /if \(!E \|\| !esParteProyecto\(t\) \|\| E\.puede_entregar\) \{ return null; \}/);
});

test('Equipos: el profesor ve los equipos del salón', () => {
  assert.match(profesor, /portal2027_ce_equipos_salon/);
});
