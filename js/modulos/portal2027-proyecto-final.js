/* Proyecto final científico: plantilla de 4 etapas que el profesor crea como tareas de la clase.
   Los estudiantes suben sus fotos con el sistema de entregas que ya existe (no usa tablas nuevas). */
(function () {
  'use strict';
  var P = window.portal2027;
  var PREFIJO = 'Proyecto final · ';

  var EJEMPLO = [
    '**Ejemplo (básico): ¿Las semillas de frijol crecen mejor con luz o en la oscuridad?**',
    '• Observación: vi que las plantas del patio están en el sol.',
    '• Pregunta: ¿Una semilla de frijol crece mejor con luz o sin luz?',
    '• Hipótesis: «Creo que el frijol con luz crece más porque las plantas necesitan luz».',
    '• Qué cambio: la luz (un vaso junto a la ventana y otro dentro de una caja). Qué mido: la altura del tallo en cm. Lo que dejo igual: la misma cantidad de agua, algodón y el mismo tipo de semilla.',
    '• Materiales: 2 vasos plásticos, algodón, 6 semillas de frijol, agua, una caja de cartón y una regla.',
    '• Pasos: 1) Pongo algodón mojado y 3 semillas en cada vaso. 2) Un vaso junto a la ventana y otro dentro de la caja. 3) Cada día riego igual los dos vasos. 4) Anoto lo que veo y mido con la regla.'
  ].join('\n');

  var CONCEPTO = [
    '**Proyecto interdisciplinario**',
    'Un proyecto interdisciplinario es una estrategia de aprendizaje activo donde los estudiantes abordan un tema, problema o reto usando y conectando los conocimientos y métodos de dos o más asignaturas de manera integrada.'
  ].join('\n');
  var CARACTERISTICAS = [
    ['Integración', 'Los contenidos de las materias se fusionan para entender mejor el tema central, no se trabajan por separado.'],
    ['Reto central', 'Gira en torno a una pregunta o problema abierto que no se resuelve con una sola materia.'],
    ['Competencias', 'Desarrolla pensamiento crítico, resolución de problemas, creatividad y colaboración.'],
    ['Producto final', 'Termina en un producto tangible (informe, modelo o presentación) que usa las habilidades de todas las materias.']
  ];
  var MATERIAS = [
    ['Matemática', 'medir, hacer tablas, promedios y gráficos de barras o líneas'],
    ['Español', 'redactar el informe, describir lo observado y cuidar la ortografía'],
    ['Inglés', 'poner el título, los materiales y una conclusión corta en inglés'],
    ['Estudios Sociales', 'investigar dónde, cuándo o cómo afecta el tema a tu comunidad o a Panamá'],
    ['Educación Artística', 'dibujar el esquema, hacer un afiche o un modelo del proyecto'],
    ['Tecnología', 'usar el celular para fotos, una hoja de cálculo o un gráfico digital'],
    ['Educación Física', 'cuando el proyecto trata del cuerpo, el pulso, la respiración o el ejercicio'],
    ['Familia y Desarrollo', 'cuando el proyecto trata de hábitos, salud o cuidado del ambiente en el hogar']
  ];
  var BLOQUE_INTER = [
    '**Mi proyecto interdisciplinario (elige 1 o 2 materias)**',
    'Además de Ciencias Naturales, tu proyecto debe usar al menos una y máximo dos materias más. No es hacer dos tareas separadas: es usar la otra materia dentro de tu proyecto.',
    'Materias y cómo puedes usarlas:',
    MATERIAS.map(function (m) { return '• ' + m[0] + ': ' + m[1] + '.'; }).join('\n'),
    '',
    '**Ejemplo (frijol):** Ciencias + Matemática + Español. Matemática: mido la altura en cm, hago una tabla y un gráfico de barras. Español: escribo mi informe con oraciones claras y sin faltas de ortografía.'
  ].join('\n');

  var ETAPAS = [
    {
      clave: 'anteproyecto', titulo: PREFIJO + '1. Anteproyecto',
      texto: [
        '**Tu proyecto científico de esta clase**',
        'En cada clase harás un proyecto pequeño y sencillo usando el método científico. Primero haces el plan: el anteproyecto.',
        '',
        '**Escribe en una hoja o en tu cuaderno:**',
        '1. Título de mi proyecto.',
        '2. Observación: ¿qué cosa vi que me dio curiosidad?',
        '3. Pregunta: lo que quiero saber (¿…?).',
        '4. Hipótesis: lo que creo que va a pasar y por qué («Creo que… porque…»).',
        '5. Qué voy a cambiar, qué voy a medir y qué dejo igual.',
        '6. Materiales: lista de lo que necesito.',
        '7. Pasos: cómo lo voy a hacer, en orden.',
        '8. Mis materias: Ciencias Naturales y 1 o 2 materias más con las que se relaciona (y cómo las voy a usar).',
        '',
        BLOQUE_INTER,
        '',
        EJEMPLO,
        '',
        '**Qué debes subir:** una foto clara de tu hoja con el anteproyecto (puedes subir más de una foto). Si es posible, agrega una foto de tus materiales.',
        'Elige un tema fácil que puedas hacer en casa con cosas baratas. Espera la revisión de tu profesor antes de empezar.'
      ].join('\n')
    },
    {
      clave: 'observaciones', titulo: PREFIJO + '2. Mis observaciones mientras trabajo',
      texto: [
        '**Mientras haces tu proyecto, observa y anota.**',
        'Cada vez que trabajes en tu proyecto toma una foto y escribe en tu hoja de observaciones:',
        '1. Fecha y hora.',
        '2. Qué observo (con mis sentidos: color, tamaño, olor, forma, cambios).',
        '3. Qué medí (número y unidad, por ejemplo 3 cm).',
        '4. Qué cambió desde la última vez.',
        '5. Algún problema que tuve y cómo lo resolví.',
        '6. Conexión con mis otras materias: qué usé de ellas hoy (por ejemplo, Matemática para medir o Artes para dibujar lo que vi).',
        '',
        '**Ejemplo de mi hoja de observaciones (frijol):**',
        '• Día 1: puse las semillas. No se ve nada todavía. Medida: 0 cm en los dos vasos.',
        '• Día 3: el vaso de la ventana tiene una raíz blanca pequeña. El de la caja también. Medida: 1 cm / 1 cm.',
        '• Día 6: el frijol de la ventana tiene tallo verde de 4 cm. El de la caja tiene tallo de 6 cm, pero es amarillo y delgado.',
        '',
        '**Qué debes subir:** las fotos de tu proyecto mientras lo haces (cada día o cada vez que trabajes) y una foto de tu hoja de observaciones. Puedes volver a subir más fotos durante la clase.',
        'Las fotos deben mostrar tu proyecto. No olvides tomar una foto del inicio, una del medio y una del final.'
      ].join('\n')
    },
    {
      clave: 'resultados', titulo: PREFIJO + '3. Resultados y conclusión',
      texto: [
        '**Ahora organiza lo que encontraste.**',
        'Escribe en tu hoja:',
        '1. Resultados: una tabla o lista con tus medidas (y un dibujo o gráfico sencillo si puedes).',
        '2. Análisis: ¿qué pasó? ¿Hubo diferencias? ¿Por qué crees que pasó?',
        '3. Conclusión: ¿mi hipótesis era correcta, parcialmente correcta o incorrecta? (Equivocarse también es ciencia.)',
        '4. ¿Qué mejoraría si lo repitiera?',
        '5. Mis otras materias: haz el gráfico o la tabla (Matemática), explica con tus palabras (Español) o dibuja el resultado (Artes), según las materias que elegiste.',
        '',
        '**Ejemplo (frijol):**',
        '• Resultados: al día 6 el frijol con luz midió 4 cm y era verde. El frijol en la caja midió 6 cm pero era amarillo y débil.',
        '• Conclusión: mi hipótesis fue parcialmente correcta. Sin luz el frijol creció más alto, pero estaba débil y sin color verde. Con luz creció más sano.',
        '• Mejoraría: usar más semillas y medir por más días.',
        '• Matemática: gráfico de barras con la altura de cada vaso y el promedio de las semillas.',
        '',
        '**Qué debes subir:** una foto final de tu proyecto y una foto de tu hoja con los resultados y la conclusión.'
      ].join('\n')
    },
    {
      clave: 'presentacion', titulo: PREFIJO + '4. Presentación final: PowerPoint e informe',
      texto: [
        '**Entrega final de tu proyecto.** Debes subir dos documentos:',
        '',
        '**A) Presentación en PowerPoint (8 diapositivas):**',
        '1. Portada: título, tu nombre y tu grupo.',
        '2. Observación y pregunta.',
        '3. Hipótesis.',
        '4. Materiales y pasos (con foto).',
        '5. Observaciones durante el proyecto (con 2 o 3 fotos).',
        '6. Resultados (tabla o gráfico).',
        '7. Conclusión: ¿mi hipótesis fue correcta?',
        '8. Conexión con otras materias: qué materias usé (1 o 2) y cómo me ayudaron en el proyecto.',
        '',
        '**B) Informe (1 o 2 páginas) explicando lo que hiciste con el método científico:**',
        '• Introducción: qué quería saber y por qué.',
        '• Pregunta e hipótesis.',
        '• Materiales y procedimiento: qué hice, paso a paso.',
        '• Observaciones y resultados.',
        '• Conexión interdisciplinaria: qué materias usé además de Ciencias y cómo las apliqué.',
        '• Conclusión: lo que aprendí.',
        '',
        '**Cómo subirlos:** en PowerPoint ve a Archivo > Guardar como > PDF y sube el PDF. El informe también lo puedes subir en PDF, o como fotos claras de tus hojas escritas a mano. Tu profesor te pedirá que expliques tu proyecto en clase.'
      ].join('\n')
    }
  ];

  var PASOS_METODO = ['Observación', 'Pregunta', 'Hipótesis', 'Experimento', 'Resultados', 'Conclusión'];

  function crearPlantillaCopiable() {
    return ETAPAS.map(function (e) { return e.titulo + '\n\n' + e.texto; }).join('\n\n------------------------------\n\n');
  }

  P.proyectoFinal = { CONCEPTO: CONCEPTO, CARACTERISTICAS: CARACTERISTICAS, MATERIAS: MATERIAS, PREFIJO: PREFIJO, ETAPAS: ETAPAS, EJEMPLO: EJEMPLO, PASOS_METODO: PASOS_METODO, textoCompleto: crearPlantillaCopiable };
})();
