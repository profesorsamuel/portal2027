(function () {
  'use strict';
  const titulo = 'Tu primer trimestre de Ciencias Naturales · 2027';
  const etapas = [
    ['1 al 5 de marzo', 'Bienvenida, repaso y diagnóstico', '1 semana', 'Conoce el portal, las reglas y tu cuaderno; completa tu ficha y descubre lo que ya sabes.'],
    ['8 al 19 de marzo', 'Clase 1 · La investigación científica', '2 semanas', 'Pregunta, observa, investiga y aprende los pasos del método científico. Comienza Ciencias en Escena.'],
    ['22 de marzo al 2 de abril', 'Clase 2 · Estructura celular y tipos de células', '2 semanas', 'Explora cómo son las células y qué las diferencia. Organiza los materiales del proyecto.'],
    ['5 al 16 de abril', 'Clase 3 · Funciones vitales', '2 semanas', 'Descubre cómo se nutren, relacionan y reproducen los seres vivos. Sube evidencias del proyecto.'],
    ['19 al 30 de abril', 'Clase 4 · Tejidos, órganos y sistemas de las plantas', '2 semanas', 'Investiga cómo se organizan las plantas y comparte tus avances.'],
    ['3 al 14 de mayo', 'Clase 5 · Función de nutrición', '2 semanas', 'Estudia los sistemas digestivo, circulatorio, respiratorio, excretor y urinario. Prepara la presentación.'],
    ['17 al 21 de mayo', 'Ejercicio 5 · Repaso general del primer trimestre', '1 semana', 'Repasa, realiza el quinto ejercicio escrito y revisa tu proyecto.'],
    ['24 al 28 de mayo', 'Examen trimestral', '1 semana', 'Entrega Ciencias en Escena (50 %) y realiza la prueba escrita (50 %).']
  ];
  function node(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
  function build() {
    const wrap = node('section', 'guia-trimestre-2027'); wrap.id = 'guia-primer-trimestre-2027';
    wrap.append(node('p','guia-eyebrow','TU RUTA DE APRENDIZAJE · 1 DE MARZO AL 28 DE MAYO'), node('h2','',titulo),node('p','', 'Empieza con curiosidad: primero descubre qué sabes, después investiga, experimenta, crea y demuestra lo aprendido. Son 13 semanas de trabajo.'));
    const timeline = node('div','guia-etapas');
    etapas.forEach((e,i)=>{ const a=node('article','guia-etapa'); a.append(node('span','guia-numero',String(i+1).padStart(2,'0')),node('div','guia-fecha',e[0]+' · '+e[2]),node('h3','',e[1]),node('p','',e[3])); timeline.append(a); });
    wrap.append(timeline);
    const notas=node('div','guia-notas'); notas.append(node('h3','','¿Cómo se calcularán tus notas?'),node('p','','Cada apreciación: notas diarias 65 %, preguntas y notas agregadas 25 %, comportamiento 5 % y asistencia 5 %. Al final se promedian las apreciaciones, los cinco ejercicios escritos y el examen trimestral.'),node('h3','','Ciencias en Escena: un proyecto que crece contigo'),node('p','','Desde la Clase 1 hasta la Clase 5, sube evidencias de seguimiento en PDF, Word, MP3, video o fotos. La entrega completa se realiza en la semana del examen. El proyecto representa el 50 % de la nota del examen; la prueba escrita representa el otro 50 %.'),node('p','guia-aviso','Las fechas son las programadas en el portal y pueden ajustarse por feriados o indicaciones del centro educativo.'));
    wrap.append(notas); return wrap;
  }
  function insertar() {
    const target = document.getElementById('apartado-3') ||
      Array.from(document.querySelectorAll('main section')).find(s =>
        /mis clases y tareas|clases del trimestre|primera semana/i.test(
          (s.querySelector('h2,h3') || {}).textContent || ''));
    if (!target) return;
    const existing = document.getElementById('guia-primer-trimestre-2027');
    if (existing) {
      if (target.contains(existing)) return;
      existing.remove();
    }
    target.appendChild(build());
  }
  let pending = false;
  function requestInsert() {
    if (pending) return;
    pending = true;
    queueMicrotask(() => { pending = false; insertar(); });
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', requestInsert);
  else requestInsert();
  new MutationObserver(requestInsert).observe(document.documentElement, {
    childList: true, subtree: true
  });
})();
