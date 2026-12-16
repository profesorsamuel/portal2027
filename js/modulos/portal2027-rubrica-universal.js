'use strict';
const NIVELES = ['Excelente','Bueno','Suficiente','En proceso','Inicial']; // 5 → 1
const CRITERIOS = [
 ['A','Contenido científico',3,['Todo correcto; usa vocabulario científico y explica con sus palabras.','Casi todo correcto; errores menores.','Parte correcta; algunas ideas confusas.','Pocos aciertos; errores de concepto.','Incorrecto, vacío o sin relación con el tema.']],
 ['B','Cumplimiento de la consigna',2,['Hizo todas las partes tal como se pidió.','Hizo casi todas las partes.','Hizo más de la mitad.','Hizo la mitad o menos.','Hizo una parte mínima o nada.']],
 ['C','Presentación y comunicación',1.5,['Muy claro y ordenado (letra, dibujos, fotos, voz o video).','Claro, con detalles pequeños por mejorar.','Se entiende, pero con desorden.','Difícil de leer, ver u oír.','No se puede entender.']],
 ['D','Trabajo propio y honestidad',2,['Todo es suyo, en sus palabras; cita fuentes.','Mayormente propio; alguna frase copiada.','Parte copiada.','Mucho copiado.','Copiado por completo o de otra persona.']],
 ['E','Puntualidad y responsabilidad',1.5,['Entrega a tiempo.','1 día de retraso.','2 a 3 días de retraso.','4 a 7 días de retraso.','Más de 7 días o incompleta.']]
];
const TIPOS = [
 ['Sin especificar',''],
 ['Cuaderno o ficha (2, 3, 4, 5 y 8)','En C observa letra legible, dibujos claros, fotos nítidas, título y orden.'],
 ['Explicación oral (7)','En C observa que hable claro, mire al público y respete el minuto. La lista del compañero apoya A, B y C.'],
 ['Bono (9, 10 y 11)','Video claro, voces y música audibles, todos visibles; en la 10, el juego funciona. En la coreografía, A incluye dominio de la letra y B coordinación, creatividad y participación. Suma como bono.'],
 ['Automática (1 y 6)','Las tareas 1 y 6 conservan la nota del portal: no se usa la rúbrica.']
];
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
  const auto = $('tipo').value === '4';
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
  const lineas = ['EVALUACIÓN · Ciencias Naturales 7.º',
    `Estudiante: ${$('estudiante').value.trim() || '—'}`,
    `Tarea: ${$('tarea').value.trim() || '—'}`,
    `Fecha de evaluación: ${new Date().toLocaleDateString('es-PA')}`, ''];
  if (sinEntregar) lineas.push('Tarea sin entregar: vale 1.0 según la rúbrica.');
  else {
    CRITERIOS.forEach(([letra, nombre, peso, textos], i) =>
      lineas.push(`${letra}. ${nombre} (${peso * 10}%): ${v[i]} · ${NIVELES[5 - v[i]]}. ${textos[5 - v[i]]}`));
    lineas.push('', `Cálculo: (${CRITERIOS.map((c, i) => `${c[2]}×${v[i]}`).join(' + ')}) ÷ 10`);
  }
  lineas.push(`NOTA FINAL: ${nota.toFixed(2)} / 5.0 (${nota >= 3 ? 'Aprobado' : 'No aprobado'}; mínimo 3.0)`);
  if ($('tipo').value === '3') lineas.push('Esta tarea suma como bono.');
  if ($('comentario').value.trim()) lineas.push('', `Comentario del profesor: ${$('comentario').value.trim()}`);
  $('resultado').value = lineas.join('\n');
}
function reiniciarMarcas() {
  sinEntregar = false;
  document.querySelectorAll('input[type=radio]').forEach(r => { r.checked = false; });
}
document.addEventListener('input', e => { if (e.target.type === 'radio') sinEntregar = false; actualizar(); });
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
  $('guia').textContent = 'Así se califica tu tarea. Revisa cada criterio antes de entregar.';
} else actualizar();

const encabezado = document.createElement('div');
encabezado.className = 'encabezado';
crear('span', 'Criterio (peso)', encabezado);
NIVELES.forEach((n, i) => crear('span', `${5 - i} · ${n}`, encabezado));
$('criterios').prepend(encabezado);
