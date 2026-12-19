/* Proyecto final científico: 4 etapas que el profesor crea como tareas de la clase.
   Cada etapa trae una plantilla modelo (formato escolar MEDUCA) y sus fechas de «desde» y «hasta».
   Los estudiantes suben sus fotos con el sistema de entregas que ya existe (no usa tablas nuevas).
   Para cambiar el trimestre, edite solo TRIM_INICIO y TRIM_FIN. */
(function () {
  'use strict';
  var P = window.portal2027;
  var PREFIJO = 'Proyecto final · ';

  /* ---------- fechas del trimestre ---------- */
  var TRIM_INICIO = '2027-03-01';   /* lunes de la semana 1 (primera clase) */
  var TRIM_FIN = '2027-05-28';      /* viernes de la semana 13 (fin del trimestre) */
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function aFecha(iso) { return new Date(iso + 'T12:00:00'); }
  function sumarDias(iso, n) {
    var d = aFecha(iso); d.setDate(d.getDate() + n);
    var p = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function largo(iso) {
    var d = aFecha(iso);
    return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear();
  }
  function corto(iso) { return largo(iso).replace(/ de \d{4}$/, ''); }
  /* La fecha límite del proyecto es 2 semanas antes de que termine el trimestre (semanas 12 y 13: repaso y examen). */
  var LIMITE = sumarDias(TRIM_FIN, -14);
  function lunes(s) { return sumarDias(TRIM_INICIO, (s - 1) * 7); }
  function viernes(s) { return sumarDias(TRIM_INICIO, (s - 1) * 7 + 4); }

  function bloqueFechas(sem1, sem2, hasta) {
    return [
      '**📅 Fechas de esta etapa**',
      '• Desde: ' + largo(lunes(sem1)) + '.',
      '• Hasta (fecha límite de entrega): ' + largo(hasta || viernes(sem2)) + '.',
      '• Semanas del trimestre: ' + (sem1 === sem2 ? 'semana ' + sem1 : 'semanas ' + sem1 + ' a ' + sem2) + '.',
      'Si entregas después de esa fecha, la entrega se marca como tardía.'
    ].join('\n');
  }

  var ENCABEZADO = [
    'REPÚBLICA DE PANAMÁ · MINISTERIO DE EDUCACIÓN',
    'C.E.B.G. EL JIRAL',
    'Asignatura: Ciencias Naturales · Grado y grupo: ______ · Trimestre: I · Año: 2027',
    'Estudiante: ____________________ · Docente: ____________________ · Fecha: ____________'
  ].join('\n');

  function rubrica(criterios) {
    return [
      '**⭐ Cómo te evaluarán (escala MEDUCA de 1 a 5: 5 Excelente · 4 Bueno · 3 Satisfactorio · 2 Por mejorar · 1 Insuficiente)**',
      criterios.map(function (c) { return '• ' + c[0] + ' → 5: ' + c[1] + ' · 3: ' + c[2] + ' · 1: ' + c[3] + '.'; }).join('\n')
    ].join('\n');
  }

  var EJEMPLO = [
    '**Ejemplo (básico): ¿Cuánta agua necesita una planta para crecer mejor?**',
    '• Observación: vi que las plantas del patio crecen más después de las lluvias.',
    '• Pregunta: ¿Una planta crece más si recibe más agua?',
    '• Hipótesis: «Creo que mientras más agua reciba la planta, más va a crecer, porque el agua es necesaria para vivir».',
    '• Variables: Independiente (lo que yo cambio): la cantidad de agua (Planta 1: 1 gota, Planta 2: 2 gotas, Planta 3: 3 gotas). Dependiente (lo que yo mido): el crecimiento de la planta, en cm. Controladas (lo que dejo igual): la misma luz del sol, la misma tierra y el mismo tipo de planta.',
    '• Materiales: 3 macetas pequeñas, tierra, 3 plantas pequeñas del mismo tipo, un gotero, agua y una regla.',
    '• Pasos: 1) Siembro una planta del mismo tipo en cada maceta, con la misma tierra. 2) Pongo las tres macetas en el mismo lugar, con la misma luz. 3) Cada día riego con 1, 2 y 3 gotas. 4) Cada semana mido la altura con la regla y la anoto.'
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
    '**Ejemplo (plantas y agua):** Ciencias + Matemática + Español. Matemática: mido la altura en cm, hago una tabla y un gráfico de barras. Español: escribo mi informe con oraciones claras y sin faltas de ortografía.'
  ].join('\n');

  /* ---------- etapa 1: semanas 1 y 2 ---------- */
  var T1 = [
    bloqueFechas(1, 2),
    '',
    '**Tu proyecto científico del trimestre**',
    'Harás un proyecto sencillo usando el método científico y lo relacionarás con 1 o 2 materias más. Lo trabajas desde la primera clase hasta la fecha límite de la etapa 4. Primero haces el plan: el anteproyecto.',
    '',
    '**📝 PLANTILLA MODELO (cópiala en una hoja o en tu cuaderno y complétala)**',
    ENCABEZADO,
    '',
    'ANTEPROYECTO DE INVESTIGACIÓN',
    '1. Título del proyecto: ______________________________',
    '2. Observación (¿qué vi que me dio curiosidad?): ______________________________',
    '3. Pregunta de investigación (¿…?): ______________________________',
    '4. Objetivo (empieza con un verbo: comparar, medir, descubrir…): Comparar ______ para saber ______.',
    '5. Hipótesis: «Creo que ______ porque ______».',
    '6. Variables: independiente (lo que yo cambio) ______ · dependiente (lo que yo mido) ______ · controladas (lo que dejo igual) ______. Mira el dibujo de variables en el Word de esta parte.',
    '7. Materiales (lista): ______________________________',
    '8. Procedimiento (pasos en orden): 1) ______ 2) ______ 3) ______ 4) ______',
    '9. Materias con las que se relaciona (1 o 2) y cómo las usaré: ______________________________',
    '10. Mi cronograma: observaciones del ' + corto(lunes(3)) + ' al ' + corto(viernes(7)) + ' · resultados del ' + corto(lunes(8)) + ' al ' + corto(viernes(9)) + ' · entrega final el ' + corto(LIMITE) + '.',
    '',
    BLOQUE_INTER,
    '',
    EJEMPLO,
    '',
    rubrica([
      ['Pregunta e hipótesis', 'clara, se puede probar y explica el porqué', 'se entiende pero falta el porqué', 'no hay pregunta o hipótesis'],
      ['Plan (variables, materiales, pasos)', 'completo y en orden', 'le faltan 1 o 2 partes', 'casi no se entiende cómo lo hará'],
      ['Conexión con otras materias', 'explica cómo usará 1 o 2 materias', 'nombra la materia sin explicar', 'no la menciona']
    ]),
    '',
    '**Qué debes subir:** una foto clara de tu hoja con el anteproyecto (puedes subir más de una foto). Si es posible, agrega una foto de tus materiales.',
    'Elige un tema fácil que puedas hacer en casa con cosas baratas. Espera la revisión de tu profesor antes de empezar.'
  ].join('\n');

  /* ---------- etapa 2: semanas 3 a 7 ---------- */
  var T2 = [
    bloqueFechas(3, 7),
    '',
    '**Mientras haces tu proyecto, observa y anota.**',
    'Durante estas 5 semanas haz un registro por semana (mínimo 5 registros). Toma fotos y llena la tabla en tu hoja de observaciones.',
    '',
    '**📝 PLANTILLA MODELO (úsala en tu hoja y repítela por cada registro)**',
    ENCABEZADO,
    '',
    'REGISTRO DE OBSERVACIONES · Proyecto: ______________________________',
    'Registro n.º ___ · Fecha y hora: ________ · Semana ___',
    '1. Qué observo (con mis sentidos: color, tamaño, olor, forma, cambios): ______________________________',
    '2. Qué medí (número y unidad, por ejemplo 3 cm): ______________________________',
    '3. Qué cambió desde el registro anterior: ______________________________',
    '4. Problema que tuve y cómo lo resolví: ______________________________',
    '5. Conexión con mis otras materias (qué usé de ellas): ______________________________',
    '6. Foto n.º ___ (pégala o dibújala).',
    '',
    '**Ejemplo (plantas y agua):**',
    '• Registro 1, semana 3: puse una planta en cada maceta. Las tres se ven iguales. Medida: 0 cm en las tres.',
    '• Registro 3, semana 5: la planta 3 tiene más hojas que la planta 1. Medida: 1 cm / 2 cm / 3 cm.',
    '• Registro 5, semana 7: la planta 3 es la más alta y tiene las hojas más grandes. Medida: 3 cm / 6 cm / 9 cm.',
    '',
    rubrica([
      ['Registros', '5 o más, con fecha, medida y foto', '3 o 4 registros o les faltan datos', '1 o 2 registros'],
      ['Observación y medidas', 'detalladas, con número y unidad', 'generales, con pocas medidas', 'sin medidas'],
      ['Constancia', 'registros repartidos en las 5 semanas', 'registros juntos en pocos días', 'todo hecho el último día']
    ]),
    '',
    '**Qué debes subir:** las fotos de tu proyecto en sus distintos momentos y las fotos de tu hoja de observaciones.',
    'IMPORTANTE: cuando subes de nuevo en una misma tarea, las fotos nuevas reemplazan a las anteriores. Por eso sube todas las fotos de esta etapa juntas, en una sola entrega, antes de la fecha límite.'
  ].join('\n');

  /* ---------- etapa 3: semanas 8 y 9 ---------- */
  var T3 = [
    bloqueFechas(8, 9),
    '',
    '**Ahora organiza lo que encontraste.**',
    '',
    '**📝 PLANTILLA MODELO (cópiala en una hoja y complétala)**',
    ENCABEZADO,
    '',
    'RESULTADOS Y CONCLUSIÓN · Proyecto: ______________________________',
    '1. Resultados: tabla con mis medidas (fecha | muestra A | muestra B | observación).',
    '2. Gráfico: de barras o de líneas con los datos de la tabla (a mano, en el celular o en la computadora).',
    '3. Análisis: ¿qué pasó? ¿Hubo diferencias? ¿Por qué crees que pasó?',
    '4. Conclusión: mi hipótesis fue correcta / parcialmente correcta / incorrecta, porque ______. (Equivocarse también es ciencia.)',
    '5. ¿Qué mejoraría si lo repitiera? ______________________________',
    '6. Mis otras materias: gráfico o promedio (Matemática), explicación con mis palabras (Español), dibujo del resultado (Artística), según las que elegí.',
    '',
    '**Ejemplo (plantas y agua):**',
    '• Resultados: en la semana 7 la planta 1 (1 gota) midió 3 cm, la planta 2 (2 gotas) midió 6 cm y la planta 3 (3 gotas) midió 9 cm.',
    '• Conclusión: mi hipótesis fue correcta: mientras más agua recibió la planta, más creció. No sé si seguiría igual con mucha más agua.',
    '• Mejoraría: usar más plantas por cada cantidad de agua y medir por más semanas.',
    '• Matemática: gráfico de barras con la altura de cada planta y el promedio.',
    '',
    rubrica([
      ['Tabla y gráfico', 'correctos, con título, unidades y datos reales', 'con algún error o sin unidades', 'no hay tabla ni gráfico'],
      ['Análisis y conclusión', 'explica el porqué y dice si la hipótesis se cumplió', 'conclusión sin explicar el porqué', 'no responde a la pregunta'],
      ['Mejoras y otras materias', 'propone mejoras y usa 1 o 2 materias', 'cumple solo una de las dos', 'ninguna']
    ]),
    '',
    '**Qué debes subir:** una foto final de tu proyecto y una foto de tu hoja con los resultados, el gráfico y la conclusión.'
  ].join('\n');

  /* ---------- etapa 4: semanas 10 y 11 (fecha límite del proyecto) ---------- */
  var T4 = [
    bloqueFechas(10, 11, LIMITE),
    'Esta es la fecha límite de todo el proyecto. Queda 2 semanas antes de que termine el trimestre (semana 12: repaso general · semana 13: examen).',
    '',
    '**Entrega final de tu proyecto.** Debes subir dos documentos:',
    '',
    '**A) Presentación en PowerPoint (9 diapositivas). Modelo:**',
    '1. Portada: República de Panamá, Ministerio de Educación, C.E.B.G. El Jiral, título del proyecto, tu nombre, grado y grupo, docente y fecha.',
    '2. Observación y pregunta.',
    '3. Hipótesis y objetivo.',
    '4. Materiales y pasos (con foto).',
    '5. Observaciones durante el proyecto (2 o 3 fotos).',
    '6. Resultados (tabla o gráfico).',
    '7. Conexión con otras materias: cuáles usé (1 o 2) y cómo me ayudaron.',
    '8. Conclusión: ¿mi hipótesis fue correcta?',
    '9. Lo que aprendí y bibliografía (si consultaste libros o páginas).',
    '',
    '**B) Informe escrito (1 o 2 páginas). Modelo:**',
    ENCABEZADO,
    'TÍTULO DEL PROYECTO: ______________________________',
    '1. Introducción: qué quería saber y por qué me interesó.',
    '2. Objetivo, pregunta e hipótesis.',
    '3. Materiales y procedimiento: qué hice, paso a paso.',
    '4. Observaciones y resultados (con tabla o gráfico).',
    '5. Conexión interdisciplinaria: qué materias usé además de Ciencias y cómo las apliqué.',
    '6. Conclusión: lo que aprendí y qué mejoraría.',
    '7. Bibliografía (autor, título, año o página web) y anexos (fotos).',
    '',
    rubrica([
      ['Informe', 'tiene las 7 partes, ordenado y sin faltas de ortografía', 'le faltan 1 o 2 partes', 'incompleto o desordenado'],
      ['PowerPoint', '9 diapositivas claras, con fotos y gráfico', 'faltan diapositivas o es difícil de leer', 'solo texto copiado'],
      ['Explicación del proyecto', 'explica con sus palabras y responde preguntas', 'explica leyendo, con ayuda', 'no logra explicar su proyecto']
    ]),
    '',
    '**Cómo subirlos:** en PowerPoint ve a Archivo > Guardar como > PDF y sube el PDF. El informe también lo puedes subir en PDF, o como fotos claras de tus hojas escritas a mano. Tu profesor te pedirá que expliques tu proyecto en clase.'
  ].join('\n');

  var ETAPAS = [
    { clave: 'anteproyecto', corto: 'Anteproy.', titulo: PREFIJO + '1. Anteproyecto', desde: lunes(1), hasta: viernes(2),
      sube: 'Foto de la hoja del anteproyecto y de los materiales', texto: T1 },
    { clave: 'observaciones', corto: 'Observ.', titulo: PREFIJO + '2. Mis observaciones mientras trabajo', desde: lunes(3), hasta: viernes(7),
      sube: 'Fotos del proyecto en sus distintos momentos y de tu hoja de observaciones', texto: T2 },
    { clave: 'resultados', corto: 'Result.', titulo: PREFIJO + '3. Resultados y conclusión', desde: lunes(8), hasta: viernes(9),
      sube: 'Foto final del proyecto y de la hoja con resultados y conclusión', texto: T3 },
    { clave: 'presentacion', corto: 'Present.', titulo: PREFIJO + '4. Presentación final: PowerPoint e informe', desde: lunes(10), hasta: LIMITE,
      sube: 'PDF del PowerPoint y PDF (o fotos) del informe', texto: T4 }
  ];

  /* ---------- ideas de proyectos (el estudiante elige una o propone la suya) ---------- */
  var IDEAS = [
    ['1. Medio ambiente y reciclaje', [
      ['EcoPlástico', 'Fabricación de plástico biodegradable a partir de almidón de yuca.'],
      ['Agua Limpia', 'Construcción de un filtro de agua con materiales naturales.'],
      ['Basura Inteligente', 'Diseño de un sistema de clasificación automática de residuos.'],
      ['Del Desperdicio al Abono', 'Elaboración de fertilizantes orgánicos.'],
      ['Ladrillos Ecológicos', 'Construcción de bloques utilizando materiales reciclados.'],
      ['El Poder de las Plantas', 'Evaluación de plantas que ayudan a mejorar la calidad del aire.']]],
    ['2. Energía y tecnología', [
      ['Soluciones Solares', 'Construcción de una casa alimentada con energía solar.'],
      ['Energía del Viento', 'Construcción de un pequeño generador eólico.'],
      ['Cocina Solar', 'Preparación de alimentos utilizando energía del sol.'],
      ['Ciudad Inteligente', 'Diseño de un sistema de iluminación automática.'],
      ['Electricidad con Frutas', 'Producción de electricidad mediante reacciones electroquímicas.'],
      ['Alarma Inteligente', 'Creación de un sistema de alerta para detectar movimientos.']]],
    ['3. Biología y salud', [
      ['Semillas del Futuro', 'Investigación sobre la germinación de diferentes semillas.'],
      ['El Poder de la Luz', 'Cómo influye la iluminación en el crecimiento de las plantas.'],
      ['Antibacterianos Naturales', 'Investigación experimental sobre sustancias naturales y microorganismos, con supervisión adecuada.'],
      ['Alimentos que se Conservan', 'Comparación de métodos naturales de conservación de alimentos.'],
      ['Agua para la Vida', 'Efectos de la calidad del agua en el crecimiento vegetal.'],
      ['Huerto Inteligente', 'Diseño de un sistema automatizado de riego.']]],
    ['4. Física e ingeniería', [
      ['Puentes del Futuro', 'Construcción de puentes resistentes con materiales económicos.'],
      ['Resistentes a los Terremotos', 'Diseño de edificios antisísmicos a escala.'],
      ['La Fuerza del Agua', 'Construcción de una turbina hidráulica.'],
      ['El Vuelo Perfecto', 'Investigación sobre la aerodinámica de los aviones de papel.'],
      ['Cohete de Agua', 'Estudio de los principios de acción y reacción.'],
      ['Grúa Hidráulica', 'Construcción de una grúa utilizando jeringas y agua.']]],
    ['5. Innovación y soluciones para la comunidad', [
      ['Escuela sin Desperdicios', 'Sistema para reducir el desperdicio de agua y energía.'],
      ['Detector de Inundaciones', 'Diseño de un dispositivo de alerta temprana.'],
      ['Lluvia Aprovechada', 'Sistema de recolección y almacenamiento de agua pluvial.'],
      ['Basurero Inteligente', 'Diseño de un recipiente que detecta cuándo está lleno.'],
      ['Cultivos sin Tierra', 'Investigación sobre el crecimiento de plantas mediante hidroponía.'],
      ['El Futuro en Nuestras Manos', 'Creación de un prototipo tecnológico para resolver un problema de la comunidad.']]]
  ];

  var PASOS_METODO = ['Observación', 'Pregunta', 'Hipótesis', 'Experimento', 'Resultados', 'Conclusión'];

  function crearPlantillaCopiable() {
    return ETAPAS.map(function (e) { return e.titulo + '\n\n' + e.texto; }).join('\n\n------------------------------\n\n');
  }

  P.proyectoFinal = {
    CONCEPTO: CONCEPTO, CARACTERISTICAS: CARACTERISTICAS, MATERIAS: MATERIAS, PREFIJO: PREFIJO, ETAPAS: ETAPAS,
    EJEMPLO: EJEMPLO, PASOS_METODO: PASOS_METODO, textoCompleto: crearPlantillaCopiable,
    TRIM_INICIO: TRIM_INICIO, TRIM_FIN: TRIM_FIN, LIMITE: LIMITE, IDEAS: IDEAS
  };
})();
