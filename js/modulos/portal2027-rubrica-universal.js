'use strict';
const NIVELES = ['Excelente','Bueno','Suficiente','En proceso','Inicial']; // 5 → 1
const CRITERIOS = [
 ['A','Contenido científico',3,['Todo correcto; usa vocabulario científico y explica con sus palabras.','Casi todo correcto; errores menores.','Parte correcta; algunas ideas confusas.','Pocos aciertos; errores de concepto.','Incorrecto, vacío o sin relación con el tema.']],
 ['B','Cumplimiento de la consigna',2,['Hizo todas las partes tal como se pidió.','Hizo casi todas las partes.','Hizo más de la mitad.','Hizo la mitad o menos.','Hizo una parte mínima o nada.']],
 ['C','Presentación y comunicación',1.5,['Muy claro y ordenado (letra, dibujos, fotos, voz o video).','Claro, con detalles pequeños por mejorar.','Se entiende, pero con desorden.','Difícil de leer, ver u oír.','No se puede entender.']],
 ['D','Trabajo propio y honestidad',2,['Todo es suyo, en sus palabras; cita fuentes.','Mayormente propio; alguna frase copiada.','Parte copiada.','Mucho copiado.','Copiado por completo o de otra persona.']],
 ['E','Puntualidad y responsabilidad',1.5,['Entrega a tiempo.','1 día de retraso.','2 a 3 días de retraso.','4 a 7 días de retraso.','Más de 7 días o incompleta.']]
];
// Cada tipo: nombre, guía y (criterio, niveles 5|4|3|2|1) de A a D. E (puntualidad) es igual para todos.
const BASE = CRITERIOS.map(c => [c[1], c[3].join('|')]);
const TIPOS = [
 ['General (cualquier tarea)', 'Sirve para una tarea que no encaje en los otros tipos.', BASE.slice(0, 4)],
 ['Trabajo escrito, cuaderno o ficha (2, 3, 4, 5 y 8)', 'Revisa que estén todas las preguntas, tablas y dibujos pedidos.', [
  BASE[0], BASE[1],
  ['Orden y presentación', 'Letra legible, título, dibujos claros y fotos nítidas.|Ordenado, con detalles pequeños.|Se entiende, pero con desorden.|Cuesta leerlo o las fotos se ven mal.|No se puede leer.'],
  BASE[3]]],
 ['Charla o explicación oral (7)', 'Respeta el tiempo pedido. La lista de cotejo del compañero apoya A, B y C.', [
  ['Dominio del tema', 'Explica con seguridad, sin errores y con sus palabras.|Explica bien, con errores menores.|Explica parte; algunas ideas confusas.|Muestra poco dominio del tema.|No explica el tema.'],
  ['Cumplimiento: ejemplo y tiempo', 'Saluda, explica, da un ejemplo, cierra y respeta el tiempo.|Falta un detalle.|Faltan dos partes o se pasa del tiempo.|Solo cumple una o dos partes.|No cumple o no presenta.'],
  ['Voz y expresión', 'Voz clara, buen ritmo y mira al público.|Claro, mira casi siempre al público.|Se oye, pero duda o lee bastante.|Voz baja o lee todo.|No se le entiende.'],
  ['Trabajo propio', 'Explica sin leer y responde preguntas.|Se apoya poco en notas.|Repite de memoria o lee en parte.|Lee casi todo sin comprender.|No demuestra preparación propia.']]],
 ['Coreografía (9)', 'Es en grupo: califica a cada estudiante. No se permite bailar sin cantar. Suma como bono.', [
  ['Letra y contenido científico', 'Canta toda la letra y sus movimientos explican los conceptos.|Domina casi toda la letra y los conceptos.|Sabe parte de la letra; conceptos poco claros.|Casi no canta ni representa el tema.|No canta o no hay relación con el tema.'],
  ['Coordinación, creatividad y participación', 'Coordinado, con ritmo, creativo y participa activamente.|Buen ritmo, con pequeños fallos.|Coordinación o creatividad regular.|Poca coordinación y participación.|No participa.'],
  ['Video', 'Horizontal, 2 a 3 minutos, nombres al inicio, cuerpos completos y audio claro.|Falla un detalle.|Fallan dos detalles.|Cuesta ver u oír.|No se ve ni se oye.'],
  ['Trabajo en equipo y originalidad', 'Coreografía propia y apoya a su grupo.|Mayormente propia y colabora.|Copia partes o colabora a veces.|Casi todo copiado o colabora poco.|Copiada por completo o no colabora.']]],
 ['Drama o teatro (11)', 'Es en grupo: califica a cada estudiante. Suma como bono.', [
  ['Contenido científico', 'La historia enseña el tema sin errores.|Errores menores.|El tema se entiende en parte.|Muchos errores o el tema casi no aparece.|Sin relación con el tema.'],
  ['Actuación y participación', 'Domina su papel, actúa con expresión y coopera.|Actúa bien, con pequeños olvidos.|Actúa con poca expresión u olvida partes.|Participa muy poco.|No participa.'],
  ['Voz, escena y video', 'Voces claras, todos visibles y recursos adecuados.|Claro, con detalles pequeños.|Se entiende, pero con desorden.|Cuesta ver u oír.|No se entiende.'],
  ['Trabajo propio', 'Guion y montaje propios.|Mayormente propio.|Copia partes.|Copia casi todo.|Copiado por completo.']]],
 ['Juego o página web (10)', 'Prueba el enlace antes de calificar. Se permite la IA con el prompt dado si el estudiante revisa y explica su trabajo. Suma como bono.', [
  ['Contenido científico', 'Preguntas y respuestas correctas y del tema.|Errores menores.|Algunas respuestas confusas o erradas.|Muchos errores.|Sin relación con el tema.'],
  ['Funcionamiento', 'Abre y todo funciona: botones, puntaje y final.|Funciona con un fallo pequeño.|Funciona en parte.|Casi nada funciona.|No abre o no se entregó.'],
  ['Diseño y facilidad de uso', 'Atractivo, legible, con instrucciones claras; sirve en celular.|Claro, con detalles por mejorar.|Usable, pero desordenado.|Confuso o difícil de leer.|No se puede usar.'],
  ['Trabajo propio y honestidad', 'Adaptó el prompt, revisó el resultado y explica cómo funciona.|Hizo cambios y explica casi todo.|Pocos cambios; explica en parte.|No cambió casi nada ni sabe explicarlo.|Entregó el trabajo de otra persona.']]],
 ['Automática (1 y 6)', 'Las tareas 1 y 6 conservan la nota del portal: no se usa la rúbrica.', BASE.slice(0, 4)]
];
/* Informática 8.º (?m=info): mismos criterios, sin lenguaje de ciencias. */
const MATERIA_RUBRICA = new URLSearchParams(location.search).get('m') === 'info' ? 'Informática 8.º' : 'Ciencias Naturales 7.º';
if (MATERIA_RUBRICA.startsWith('Inform')) {
  const aInfo = x => typeof x === 'string' ? x.replace(/vocabulario científico/gi, 'vocabulario técnico').replace(/científic[oa]s?/gi, 'de Informática')
    : Array.isArray(x) ? x.forEach((v, i) => { x[i] = aInfo(v); }) || x : x;
  aInfo(CRITERIOS); aInfo(TIPOS);
  document.title = 'Rúbrica de tareas · Informática';
  const sub = document.querySelector('header p'); if (sub) sub.textContent = sub.textContent.replace('Ciencias Naturales 7.º', 'Informática 8.º');
}
const AUTO = String(TIPOS.length - 1);
const BONOS = ['3', '4', '5'];
const $ = id => document.getElementById(id);
const estudiante = new URLSearchParams(location.search).get('modo') === 'estudiante';
let sinEntregar = false;

function crear(tag, texto, padre) {
  const e = document.createElement(tag);
  if (texto) e.textContent = texto;
  if (padre) padre.appendChild(e);
  return e;
}
CRITERIOS.forEach(([letra, nombre, peso, textos]) => {
  const f = crear('fieldset', '', $('criterios'));
  f.disabled = estudiante;
  crear('legend', `${letra}. ${nombre} (${peso * 10}%)`, f);
  const fila = crear('div', '', f); fila.className = 'niveles';
  textos.forEach((t, i) => {
    const l = crear('label', '', fila), r = crear('input', '', l);
    r.type = 'radio'; r.name = letra; r.value = 5 - i;
    crear('b', `${5 - i} · ${NIVELES[i]}`, l);
    crear('span', t, l);
  });
});
TIPOS.forEach(([n], i) => { crear('option', n, $('tipo')).value = i; });

function actualizar() {
  const auto = $('tipo').value === AUTO;
  document.querySelectorAll('fieldset').forEach(f => { f.disabled = estudiante || auto; });
  $('guia').textContent = TIPOS[$('tipo').value][1];
  const v = CRITERIOS.map(c => Number(document.querySelector(`input[name="${c[0]}"]:checked`)?.value || 0));
  const completa = !auto && (sinEntregar || v.every(Boolean));
  const nota = sinEntregar ? 1 : v.reduce((s, x, i) => s + x * CRITERIOS[i][2], 0) / 10;
  $('nota').textContent = completa ? nota.toFixed(2) : '—';
  $('estado').textContent = auto ? 'Usa la nota del portal' : completa ? (nota >= 3 ? 'Aprobado' : 'No aprobado') : `Marcados ${v.filter(Boolean).length} de 5`;
  $('copiar').disabled = !completa;
  $('sinEntregar').disabled = auto;
  if (!completa) { $('resultado').value = ''; return; }
  const lineas = ['EVALUACIÓN · ' + MATERIA_RUBRICA,
    `Estudiante: ${$('estudiante').value.trim() || '—'}`,
    `Tarea: ${$('tarea').value.trim() || '—'}`,
    `Rúbrica: ${TIPOS[$('tipo').value][0]}`,
    `Fecha de evaluación: ${new Date().toLocaleDateString('es-PA')}`, ''];
  if (sinEntregar) lineas.push('Tarea sin entregar: vale 1.0 según la rúbrica.');
  else {
    CRITERIOS.forEach(([letra, nombre, peso, textos], i) =>
      lineas.push(`${letra}. ${nombre} (${peso * 10}%): ${v[i]} · ${NIVELES[5 - v[i]]}. ${textos[5 - v[i]]}`));
    lineas.push('', `Cálculo: (${CRITERIOS.map((c, i) => `${c[2]}×${v[i]}`).join(' + ')}) ÷ 10`);
  }
  lineas.push(`NOTA FINAL: ${nota.toFixed(2)} / 5.0 (${nota >= 3 ? 'Aprobado' : 'No aprobado'}; mínimo 3.0)`);
  if (BONOS.includes($('tipo').value)) lineas.push('Esta tarea suma como bono.');
  if ($('comentario').value.trim()) lineas.push('', `Comentario del profesor: ${$('comentario').value.trim()}`);
  $('resultado').value = lineas.join('\n');
}
function reiniciarMarcas() {
  sinEntregar = false;
  document.querySelectorAll('input[type=radio]').forEach(r => { r.checked = false; });
}
function aplicarTipo() {
  const [, guia, filas] = TIPOS[$('tipo').value];
  reiniciarMarcas();
  document.querySelectorAll('fieldset').forEach((f, i) => {
    if (i < 4) { CRITERIOS[i][1] = filas[i][0]; CRITERIOS[i][3] = filas[i][1].split('|'); }
    const [letra, nombre, peso, textos] = CRITERIOS[i];
    f.querySelector('legend').textContent = `${letra}. ${nombre} (${peso * 10}%)`;
    f.querySelectorAll('.niveles span').forEach((span, j) => { span.textContent = textos[j]; });
  });
  $('guia').textContent = guia;
}
document.addEventListener('input', e => {
  if (e.target.id === 'tipo') aplicarTipo();
  if (e.target.type === 'radio') sinEntregar = false;
  if (!estudiante) actualizar();
});
$('sinEntregar').onclick = () => { reiniciarMarcas(); sinEntregar = true; actualizar(); };
$('limpiar').onclick = () => {
  reiniciarMarcas();
  $('estudiante').value = $('comentario').value = ''; // la tarea se conserva para el siguiente
  actualizar();
};
$('copiar').onclick = async () => {
  try { await navigator.clipboard.writeText($('resultado').value); }
  catch { $('resultado').select(); if (!document.execCommand('copy')) { $('estado').textContent = 'Presiona Ctrl+C para copiar'; return; } }
  $('estado').textContent = 'Evaluación copiada';
};
$('volver').onclick = () => { if (history.length > 1) history.back(); else { window.close(); location.href = '../'; } };
if (estudiante) {
  document.body.classList.add('estudiante');
  $('criterios').before($('tipo').parentElement);
  $('guia').textContent = 'Elige el tipo de trabajo y revisa cómo se califica antes de entregar.';
} else actualizar();

const encabezado = document.createElement('div');
encabezado.className = 'encabezado';
crear('span', 'Criterio (peso)', encabezado);
NIVELES.forEach((n, i) => crear('span', `${5 - i} · ${n}`, encabezado));
$('criterios').prepend(encabezado);
