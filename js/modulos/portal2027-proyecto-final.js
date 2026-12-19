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

  function textoObservacion(momento, ejemplo, pedido) {
    return [
      '**Mientras haces tu proyecto, observa y anota. Este es el registro: ' + momento + '.**',
      'Toma fotos de tu proyecto y escribe en tu hoja de observaciones:',
      '1. Fecha y hora.',
      '2. Qué observo (con mis sentidos: color, tamaño, olor, forma, cambios).',
      '3. Qué medí (número y unidad, por ejemplo 3 cm).',
      '4. Qué cambió desde el registro anterior.',
      '5. Algún problema que tuve y cómo lo resolví.',
      '6. Conexión con mis otras materias: qué usé de ellas (por ejemplo, Matemática para medir o Artes para dibujar lo que vi).',
      '',
      '**Ejemplo (frijol):**',
      ejemplo,
      '',
      '**Qué debes subir:** ' + pedido,
      'IMPORTANTE: cuando subes de nuevo en una misma tarea, las fotos nuevas reemplazan a las anteriores. Por eso sube todas las fotos de este registro juntas, en una sola entrega.'
    ].join('\n');
  }

  var ETAPAS = [
    {
      clave: 'anteproyecto', corto: 'Anteproy.', frac: 0.12, titulo: PREFIJO + '1. Anteproyecto',
      sube: 'Foto de la hoja del anteproyecto y de los materiales',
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
      clave: 'obs1', corto: 'Obs. 1', frac: 0.25, titulo: PREFIJO + '2. Observaciones 1 · Inicio',
      sube: 'Fotos del montaje inicial y de tu hoja de observaciones',
      texto: textoObservacion('inicio del proyecto',
        '• Día 1: puse las semillas en los dos vasos. No se ve nada todavía. Medida: 0 cm en los dos vasos.',
        'las fotos de cómo quedó armado tu proyecto al empezar (todos los materiales y el montaje) y una foto de tu hoja de observaciones.')
    },
    {
      clave: 'entrevista', corto: 'Entrevista', frac: 0.4, titulo: PREFIJO + '3. Entrevista a un profesor',
      sube: 'Foto del equipo con el profesor y foto de la hoja de preguntas y respuestas',
      texto: [
        '**Entrevista a un profesor (en equipo)**',
        'Vas a entrevistar a un profesor de una de las materias con las que relacionaste tu proyecto (o a un profesor de Ciencias) para saber cómo esa materia ayuda a tu proyecto.',
        '',
        '**Cómo hacerlo:**',
        '1. Forma un equipo de 2 o 3 compañeros. Cada equipo acuerda su propia fecha con el profesor (puede ser un día distinto al de otros equipos, pero antes de la fecha límite).',
        '2. Pidan permiso al profesor y acuerden día y hora.',
        '3. Escriban 5 preguntas sobre su proyecto. Repartan roles: entrevistador, anotador y fotógrafo (pueden rotarlos).',
        '4. Hagan la entrevista y anoten las respuestas. Sean puntuales y respetuosos.',
        '5. Cada estudiante escribe en su hoja: fecha de la entrevista, nombre del profesor, materia, integrantes del equipo, las preguntas y las respuestas.',
        '',
        '**Ejemplo de preguntas (frijol + Matemática):**',
        '• ¿Qué gráfico sirve mejor para comparar la altura de dos plantas?',
        '• ¿Cómo se calcula el promedio de 3 semillas?',
        '• ¿Qué hago si mis medidas salen distintas cada día?',
        '',
        '**Qué debes subir:** una foto del equipo con el profesor (solo si él lo permite) y una foto de tu hoja con las preguntas y respuestas. Cada integrante sube su propia entrega.'
      ].join('\n')
    },
    {
      clave: 'obs2', corto: 'Obs. 2', frac: 0.55, titulo: PREFIJO + '4. Observaciones 2 · Mitad',
      sube: 'Fotos del proyecto a la mitad y de tu hoja de observaciones',
      texto: textoObservacion('mitad del proyecto',
        '• Día 3: el vaso de la ventana tiene una raíz blanca pequeña. El de la caja también. Medida: 1 cm / 1 cm.',
        'las fotos de tu proyecto a la mitad del trabajo (qué cambió desde el inicio) y una foto de tu hoja de observaciones.')
    },
    {
      clave: 'obs3', corto: 'Obs. 3', frac: 0.7, titulo: PREFIJO + '5. Observaciones 3 · Final',
      sube: 'Fotos del proyecto terminado y de tu hoja de observaciones',
      texto: textoObservacion('final del proyecto',
        '• Día 6: el frijol de la ventana tiene tallo verde de 4 cm. El de la caja tiene tallo de 6 cm, pero es amarillo y delgado.',
        'las fotos de tu proyecto ya terminado (cómo quedó al final) y una foto de tu hoja de observaciones.')
    },
    {
      clave: 'resultados', corto: 'Result.', frac: 0.85, titulo: PREFIJO + '6. Resultados y conclusión',
      sube: 'Foto final del proyecto y de la hoja con resultados y conclusión',
      texto: [
        '**Ahora organiza lo que encontraste.**',
        'Escribe en tu hoja:',
        '1. Resultados: una tabla o lista con tus medidas (y un dibujo o gráfico sencillo si puedes).',
        '2. Análisis: ¿qué pasó? ¿Hubo diferencias? ¿Por qué crees que pasó?',
        '3. Conclusión: ¿mi hipótesis era correcta, parcialmente correcta o incorrecta? (Equivocarse también es ciencia.)',
        '4. ¿Qué mejoraría si lo repitiera?',
        '5. Mis otras materias: haz el gráfico o la tabla (Matemática), explica con tus palabras (Español) o dibuja el resultado (Artes), según las materias que elegiste.',
        '6. Lo que aprendí en la entrevista con el profesor.',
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
      clave: 'presentacion', corto: 'Present.', frac: 1, titulo: PREFIJO + '7. Presentación final: PowerPoint e informe',
      sube: 'PDF del PowerPoint y PDF (o fotos) del informe',
      texto: [
        '**Entrega final de tu proyecto.** Debes subir dos documentos:',
        '',
        '**A) Presentación en PowerPoint (9 diapositivas):**',
        '1. Portada: título, tu nombre y tu grupo.',
        '2. Observación y pregunta.',
        '3. Hipótesis.',
        '4. Materiales y pasos (con foto).',
        '5. Observaciones durante el proyecto (con 2 o 3 fotos).',
        '6. Entrevista al profesor: con quién, qué preguntaron y qué aprendieron.',
        '7. Resultados (tabla o gráfico).',
        '8. Conexión con otras materias: qué materias usé (1 o 2) y cómo me ayudaron.',
        '9. Conclusión: ¿mi hipótesis fue correcta?',
        '',
        '**B) Informe (1 o 2 páginas) explicando lo que hiciste con el método científico:**',
        '• Introducción: qué quería saber y por qué.',
        '• Pregunta e hipótesis.',
        '• Materiales y procedimiento: qué hice, paso a paso.',
        '• Observaciones y resultados.',
        '• Entrevista: qué me dijo el profesor y cómo me ayudó.',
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
