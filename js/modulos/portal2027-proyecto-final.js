/* 🎬 Ciencia en Escena: 4 partes que el profesor crea como tareas de la clase.
   Cada etapa trae una plantilla modelo (formato escolar MEDUCA) y sus fechas de «desde» y «hasta».
   Los estudiantes suben sus fotos con el sistema de entregas que ya existe (no usa tablas nuevas).
   Para cambiar el trimestre, edite solo TRIM_INICIO y TRIM_FIN. */
(function () {
  'use strict';
  var P = window.portal2027;
  var PREFIJO = '🎬 Ciencia en Escena · ';
  var PREFIJO_ANTERIOR = 'Proyecto final · ';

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

  /* ---------- festival: semana 11 (lunes a jueves presenta un salón; viernes, gran final) ---------- */
  var SEMANA_FESTIVAL = 11;
  var SALONES_FESTIVAL = ['7.º A', '7.º B', '7.º C', '9.º B'];   /* uno por día, de lunes a jueves */
  var NOMBRES_DIA = ['Lunes', 'Martes', 'Miércoles', 'Jueves'];
  var DIAS_FESTIVAL = SALONES_FESTIVAL.map(function (salon, i) {
    return { dia: NOMBRES_DIA[i], fecha: sumarDias(lunes(SEMANA_FESTIVAL), i), salon: salon,
      texto: 'Presenta el salón ' + salon + '. Todos sus equipos muestran las 4 actividades.' + (i === SALONES_FESTIVAL.length - 1 ? ' Al terminar, el jurado elige el proyecto ganador.' : '') };
  }).concat([{ dia: 'Viernes', fecha: viernes(SEMANA_FESTIVAL), salon: null,
    texto: 'GRAN FINAL: el equipo ganador presenta de nuevo su proyecto y se corona al campeón del festival.' }]);
  var ACTIVIDADES_FESTIVAL = [
    ['1. Nuestro equipo', 'nombre, grito y roles'],
    ['2. El experimento', 'lo demuestran y explican lo que descubrieron'],
    ['3. Número artístico', 'canción, baile o dramatización sobre su experimento'],
    ['4. Tres chistes de ciencia', 'originales, limpios y respetuosos']
  ];
  /* Tabla de evaluación del festival: cada criterio vale de 1 a 5 (escala MEDUCA). */
  var JURADO_FESTIVAL = [
    ['Conocimiento científico y dominio del tema', 'explica con sus palabras la pregunta, la hipótesis y la conclusión, y responde preguntas'],
    ['Calidad del experimento', 'se hizo de verdad, con materiales, pasos, medidas y resultados claros'],
    ['Creatividad e innovación', 'ideas originales en el experimento y en la forma de presentarlo'],
    ['Trabajo en equipo', 'todos participan y cumplen su rol'],
    ['Número artístico', 'la canción, el baile o la dramatización explica bien el experimento'],
    ['Chistes de ciencia', 'los 3 chistes son originales, limpios, se entienden y hacen reír'],
    ['😄 Alegría y entusiasmo', 'energía, sonrisas, el grito del equipo y la forma en que contagian de alegría al público']
  ];
  var PUNTAJE_FESTIVAL = 'Cada criterio se califica de 1 a 5 (5 Excelente · 4 Bueno · 3 Satisfactorio · 2 Por mejorar · 1 Insuficiente). Total: ' + JURADO_FESTIVAL.length + ' criterios × 5 = ' + (JURADO_FESTIVAL.length * 5) + ' puntos. Gana el equipo con más puntos; si hay empate, decide el jurado.';
  var INTRO_FESTIVAL = 'Ciencia en Escena es un festival: serán 4 días de presentaciones y el viernes la gran final. Cada día presenta un salón (7.º A, 7.º B, 7.º C y 9.º B) y cada equipo muestra 4 actividades. El jurado elige el proyecto ganador y el viernes ese equipo lo presenta otra vez.';
  var FESTIVAL = { semana: SEMANA_FESTIVAL, intro: INTRO_FESTIVAL, dias: DIAS_FESTIVAL, actividades: ACTIVIDADES_FESTIVAL, jurado: JURADO_FESTIVAL, puntaje: PUNTAJE_FESTIVAL };
  function bloqueFestival() {
    return [
      '**🎪 Festival Ciencia en Escena (semana ' + SEMANA_FESTIVAL + ')**',
      INTRO_FESTIVAL,
      DIAS_FESTIVAL.map(function (d) { return '• ' + corto(d.fecha) + ': ' + (d.salon ? 'salón ' + d.salon : 'gran final') + '.'; }).join('\n'),
      'Las 4 actividades que presenta cada equipo: ' + ACTIVIDADES_FESTIVAL.map(function (a) { return a[0] + ' (' + a[1] + ')'; }).join('; ') + '.',
      'El jurado evalúa (de 1 a 5 cada uno): ' + JURADO_FESTIVAL.map(function (j) { return j[0]; }).join(', ') + '. La alegría también cuenta: ¡disfruten y contagien al público!'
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

  /* ---------- parte 1: semanas 1 y 2 ---------- */
  var T1 = [
    bloqueFechas(1, 2),
    '',
    '**🎬 Ciencia en Escena: tu equipo hará un experimento y lo mostrará en un show**',
    'Con tu equipo harás un experimento sencillo usando el método científico, lo relacionarás con 1 o 2 materias más y lo presentarás en el show con un número artístico (canción, baile o dramatización) y 3 chistes de ciencia. Primero haces el plan: el anteproyecto. Cada integrante sube su entrega.',
    '',
    bloqueFestival(),
    '',
    '**📝 PLANTILLA MODELO (cópiala en una hoja o en tu cuaderno y complétala)**',
    ENCABEZADO,
    '',
    'MI EQUIPO Y ANTEPROYECTO',
    '1. Nombre del equipo: ______________________________',
    '2. Grito del equipo (una frase corta y alegre que lo represente): ______________________________',
    '3. Integrantes y roles: Líder (organiza al equipo): ______ · Secretario/a (anota todo): ______ · Encargado/a de materiales: ______ · Fotógrafo/a o vocero/a: ______',
    '4. Título del experimento: ______________________________',
    '5. Observación (¿qué vimos que nos dio curiosidad?): ______________________________',
    '6. Pregunta de investigación (¿…?): ______________________________',
    '7. Objetivo (empieza con un verbo: comparar, medir, descubrir…): Comparar ______ para saber ______.',
    '8. Hipótesis: «Creemos que ______ porque ______».',
    '9. Variables: independiente (lo que cambiamos) ______ · dependiente (lo que medimos) ______ · controladas (lo que dejamos igual) ______.',
    '10. Materiales (lista): ______________________________',
    '11. Procedimiento (pasos en orden): 1) ______ 2) ______ 3) ______ 4) ______',
    '12. Materias con las que se relaciona (1 o 2) y cómo las usaremos: ______________________________',
    '13. Nuestro cronograma: observaciones del ' + corto(lunes(3)) + ' al ' + corto(viernes(7)) + ' · número artístico del ' + corto(lunes(8)) + ' al ' + corto(viernes(9)) + ' · presentación en el show el ' + corto(LIMITE) + '.',
    '',
    BLOQUE_INTER,
    '',
    '**Ejemplo de equipo:**',
    '• Nombre del equipo: Los Científicos Locos.',
    '• Grito: «¡Con ciencia y alegría, el saber se multiplica!».',
    '• Roles: Ana (líder), Luis (secretario), María (materiales), Carlos (fotógrafo y vocero).',
    '',
    EJEMPLO,
    '',
    rubrica([
      ['Equipo (nombre, grito y roles)', 'tiene nombre, grito y todos los roles claros', 'falta el grito o algún rol', 'no hay equipo organizado'],
      ['Pregunta e hipótesis', 'clara, se puede probar y explica el porqué', 'se entiende pero falta el porqué', 'no hay pregunta o hipótesis'],
      ['Plan (variables, materiales, pasos)', 'completo y en orden', 'le faltan 1 o 2 partes', 'casi no se entiende cómo lo harán']
    ]),
    '',
    '**Qué debes subir:** una foto clara de la hoja con el nombre del equipo, el grito, los roles y la hipótesis (puedes subir más de una foto). Si es posible, agrega una foto de los materiales.',
    'Elijan un tema fácil que puedan hacer en casa con cosas baratas. Esperen la revisión de su profesor antes de empezar.'
  ].join('\n');

  /* ---------- parte 2: semanas 3 a 7 ---------- */
  var T2 = [
    bloqueFechas(3, 7),
    '',
    '**Mientras hacen su experimento, observen y anoten.**',
    'Durante estas 5 semanas hagan un registro por semana (mínimo 5 registros). Tomen fotos y llenen la tabla en su hoja de observaciones.',
    '',
    '**📝 PLANTILLA MODELO (úsala en tu hoja y repítela por cada registro)**',
    ENCABEZADO,
    '',
    'EXPERIMENTO Y OBSERVACIONES · Equipo: ____________________ · Experimento: ______________________________',
    'Registro n.º ___ · Fecha y hora: ________ · Semana ___ · Quién lo anotó: ________',
    '1. Qué observamos (con los sentidos: color, tamaño, olor, forma, cambios): ______________________________',
    '2. Qué medimos (número y unidad, por ejemplo 3 cm): ______________________________',
    '3. Qué cambió desde el registro anterior: ______________________________',
    '4. Problema que tuvimos y cómo lo resolvimos: ______________________________',
    '5. Conexión con nuestras otras materias (qué usamos de ellas): ______________________________',
    '6. Foto n.º ___ (pégala o dibújala).',
    '',
    '**Ejemplo (plantas y agua):**',
    '• Registro 1, semana 3: pusimos una planta en cada maceta. Las tres se ven iguales. Medida: 0 cm en las tres.',
    '• Registro 3, semana 5: la planta 3 tiene más hojas que la planta 1. Medida: 1 cm / 2 cm / 3 cm.',
    '• Registro 5, semana 7: la planta 3 es la más alta y tiene las hojas más grandes. Medida: 3 cm / 6 cm / 9 cm.',
    '',
    rubrica([
      ['Registros', '5 o más, con fecha, medida y foto', '3 o 4 registros o les faltan datos', '1 o 2 registros'],
      ['Observación y medidas', 'detalladas, con número y unidad', 'generales, con pocas medidas', 'sin medidas'],
      ['Constancia y trabajo en equipo', 'registros repartidos en las 5 semanas y todos participan', 'registros juntos en pocos días', 'todo hecho el último día']
    ]),
    '',
    '**Qué debes subir:** las fotos del experimento en sus distintos momentos y las fotos de la hoja de observaciones.',
    'IMPORTANTE: cuando subes de nuevo en una misma tarea, las fotos nuevas reemplazan a las anteriores. Por eso sube todas las fotos de esta parte juntas, en una sola entrega, antes de la fecha límite.'
  ].join('\n');

  /* ---------- parte 3: semanas 8 y 9 ---------- */
  var T3 = [
    bloqueFechas(8, 9),
    '',
    '**Ahora preparen el número artístico del show.**',
    'Expliquen su experimento y lo que descubrieron con una canción, un baile o una dramatización de 2 a 3 minutos. Deben incluir 3 chistes de ciencia limpios y respetuosos (nada que ofenda a nadie).',
    '',
    '**📝 PLANTILLA MODELO (cópiala en una hoja y complétala)**',
    ENCABEZADO,
    '',
    'NÚMERO ARTÍSTICO Y 3 CHISTES · Equipo: ____________________',
    '1. Tipo de número (marca uno): canción / baile / dramatización.',
    '2. Título del número: ______________________________',
    '3. Qué explica del experimento (pregunta, procedimiento, resultado y conclusión): ______________________________',
    '4. Guion, letra o pasos del baile (escríbelo o dibújalo): ______________________________',
    '5. Chiste 1: ______________________________',
    '6. Chiste 2: ______________________________',
    '7. Chiste 3: ______________________________',
    '8. Quién hace qué (cada integrante con su parte): ______________________________',
    '9. Materiales, música o vestuario que usaremos: ______________________________',
    '10. Ensayos: fechas en que ensayamos: ______________________________',
    '',
    '**Ejemplo (plantas y agua):**',
    '• Tipo: canción con ritmo de merengue, inventada por el equipo.',
    '• Título: «El agua y la plantita».',
    '• Explica: con 1, 2 y 3 gotas de agua, la planta con más agua creció más (3 cm, 6 cm y 9 cm).',
    '• Verso de ejemplo: «Una gota, dos gotas, tres; mi planta crece a cada vez».',
    '• Chiste 1: ¿Por qué la planta no fue a la fiesta? Porque no tenía con quién «echar raíces».',
    '• Chiste 2: ¿Qué le dijo un átomo a otro? «¡Creo que perdí un electrón!» «¿Estás seguro?» «¡Sí, estoy positivo!».',
    '• Chiste 3: ¿Por qué el científico se llevó una regla a la cama? Para ver cuánto medía su sueño.',
    '',
    rubrica([
      ['Número artístico', 'explica bien el experimento, es creativo y participan todos', 'explica solo una parte o participan pocos', 'no se relaciona con el experimento'],
      ['Los 3 chistes', 'los 3 son de ciencia, limpios y se entienden', 'solo 1 o 2 cumplen', 'no hay chistes o ofenden'],
      ['Preparación', 'guion o letra completo y ensayado', 'guion incompleto o sin ensayar', 'sin guion']
    ]),
    '',
    '**Qué debes subir:** una foto del guion o la letra con los 3 chistes y una foto del ensayo del equipo.'
  ].join('\n');

  /* ---------- parte 4: semanas 10 y 11 (fecha límite del proyecto) ---------- */
  var T4 = [
    bloqueFechas(10, 11, LIMITE),
    'Esta es la fecha límite de todo el proyecto. Queda 2 semanas antes de que termine el trimestre (semana 12: repaso general · semana 13: examen).',
    '',
    '**🎬 ¡Llegó el show!** Presentarán su experimento y su número artístico. Además, cada integrante debe subir dos documentos:',
    '',
    bloqueFestival(),
    '',
    '**A) Presentación en PowerPoint (9 diapositivas). Modelo:**',
    '1. Portada: República de Panamá, Ministerio de Educación, C.E.B.G. El Jiral, nombre del equipo y su grito, título del experimento, integrantes con sus roles, grado y grupo, docente y fecha.',
    '2. Observación y pregunta.',
    '3. Hipótesis y objetivo.',
    '4. Materiales y pasos (con foto).',
    '5. Observaciones durante el experimento (2 o 3 fotos).',
    '6. Resultados (tabla o gráfico).',
    '7. Conexión con otras materias: cuáles usamos (1 o 2) y cómo nos ayudaron.',
    '8. Conclusión: ¿nuestra hipótesis fue correcta?',
    '9. Lo que aprendimos, foto de nuestro número artístico y bibliografía (si consultaron libros o páginas).',
    '',
    '**B) Informe escrito (1 o 2 páginas). Modelo:**',
    ENCABEZADO,
    'TÍTULO DEL EXPERIMENTO: ______________________________ · Equipo: ____________________',
    '1. Introducción: qué queríamos saber y por qué nos interesó.',
    '2. Objetivo, pregunta e hipótesis.',
    '3. Materiales y procedimiento: qué hicimos, paso a paso.',
    '4. Observaciones y resultados (con tabla o gráfico).',
    '5. Conexión interdisciplinaria: qué materias usamos además de Ciencias y cómo las aplicamos.',
    '6. Conclusión: lo que aprendimos y qué mejoraríamos.',
    '7. Bibliografía (autor, título, año o página web) y anexos (fotos).',
    '',
    '**Ejemplo de la portada:** «Los Científicos Locos · ¡Con ciencia y alegría, el saber se multiplica! · ¿Cuánta agua necesita una planta para crecer mejor? · Ana, Luis, María y Carlos · 8.º A · Fecha».',
    '',
    rubrica([
      ['Informe', 'tiene las 7 partes, ordenado y sin faltas de ortografía', 'le faltan 1 o 2 partes', 'incompleto o desordenado'],
      ['PowerPoint', '9 diapositivas claras, con fotos y gráfico', 'faltan diapositivas o es difícil de leer', 'solo texto copiado'],
      ['Presentación en el show', 'explica con sus palabras, hace su parte y responde preguntas', 'explica leyendo, con ayuda', 'no logra explicar su experimento']
    ]),
    '',
    '**Cómo subirlos:** en PowerPoint ve a Archivo > Guardar como > PDF y sube el PDF. El informe también lo puedes subir en PDF, o como fotos claras de tus hojas escritas a mano. Tu profesor te pedirá que expliques el experimento en el show.'
  ].join('\n');

  /* Etapas repartidas por unidad: primera clase completa, cuatro seguimientos y seis entregas del examen. */
  var ETAPAS = [
    { clave:'inicio', corto:'Proyecto', clase:2, titulo:PREFIJO+'1. Proyecto completo y anteproyecto', desde:lunes(2), hasta:viernes(3), texto:[T1,T2,T3,T4].join('\n\n────────────\n\n') },
    { clave:'avance2', corto:'Clase 2', clase:4, titulo:PREFIJO+'2. Seguimiento de la clase 2', desde:lunes(4), hasta:viernes(5), texto:'**Ciencia en Escena — seguimiento 2**\nSube fotografías claras de lo que hizo el equipo durante estas semanas y escribe un resumen de 5 a 10 líneas: actividades, resultados parciales, dificultades y próximos pasos. No repitas el proyecto completo.' },
    { clave:'avance3', corto:'Clase 3', clase:6, titulo:PREFIJO+'3. Seguimiento de la clase 3', desde:lunes(6), hasta:viernes(7), texto:'**Ciencia en Escena — seguimiento 3**\nSube fotografías de los avances y un resumen de 5 a 10 líneas de lo realizado, observaciones científicas y lo que falta por hacer.' },
    { clave:'avance4', corto:'Clase 4', clase:8, titulo:PREFIJO+'4. Seguimiento de la clase 4', desde:lunes(8), hasta:viernes(9), texto:'**Ciencia en Escena — seguimiento 4**\nSube fotos del experimento y de los ensayos; resume en 5 a 10 líneas los resultados y los preparativos para la presentación.' },
    { clave:'avance5', corto:'Clase 5', clase:10, titulo:PREFIJO+'5. Seguimiento de la clase 5', desde:lunes(10), hasta:viernes(11), texto:'**Ciencia en Escena — seguimiento 5**\nSube fotografías de los últimos preparativos y escribe un resumen de 5 a 10 líneas con resultados, conclusión provisional y pendientes.' },
    { clave:'video', corto:'Video', clase:13, titulo:PREFIJO+'6. Entrega final · Video', desde:lunes(13), hasta:viernes(13), texto:'**Examen trimestral — video final**\nSube el video final del proyecto. Debe mostrar el experimento, la explicación científica y la participación del equipo. Si el archivo es demasiado grande, utiliza un enlace público permitido por el profesor.' },
    { clave:'cancion', corto:'Canción', clase:13, titulo:PREFIJO+'7. Entrega final · Canción', desde:lunes(13), hasta:viernes(13), texto:'**Examen trimestral — canción final**\nSube la canción final (audio o video) o su letra en un archivo admitido. Debe estar relacionada con el experimento.' },
    { clave:'chistes', corto:'Chistes', clase:13, titulo:PREFIJO+'8. Entrega final · Chistes', desde:lunes(13), hasta:viernes(13), texto:'**Examen trimestral — chistes finales**\nEntrega los chistes científicos finales, en un documento o una grabación, con lenguaje respetuoso.' },
    { clave:'ppt', corto:'PPT', clase:13, titulo:PREFIJO+'9. Entrega final · PowerPoint', desde:lunes(13), hasta:viernes(13), texto:'**Examen trimestral — presentación final**\nSube la presentación PowerPoint final o su versión PDF, con introducción, hipótesis, materiales, procedimiento, resultados y conclusiones.' },
    { clave:'informe', corto:'Informe', clase:13, titulo:PREFIJO+'10. Entrega final · Informe', desde:lunes(13), hasta:viernes(13), texto:'**Examen trimestral — informe final**\nSube el informe escrito final con portada, pregunta, hipótesis, procedimiento, resultados, conclusión y fuentes.' },
    { clave:'fotos', corto:'Fotos', clase:13, titulo:PREFIJO+'11. Entrega final · Fotografías', desde:lunes(13), hasta:viernes(13), texto:'**Examen trimestral — fotografías finales**\nSube fotografías claras de las distintas fases del proyecto y de la presentación final.' }
  ];
  var PESO_EXAMEN = { escrito: 50, proyecto: 50 };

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
    CONCEPTO: CONCEPTO, CARACTERISTICAS: CARACTERISTICAS, MATERIAS: MATERIAS, PREFIJO: PREFIJO, PREFIJO_ANTERIOR: PREFIJO_ANTERIOR, ETAPAS: ETAPAS,
    EJEMPLO: EJEMPLO, PASOS_METODO: PASOS_METODO, textoCompleto: crearPlantillaCopiable,
    TRIM_INICIO: TRIM_INICIO, TRIM_FIN: TRIM_FIN, LIMITE: LIMITE, IDEAS: IDEAS, FESTIVAL: FESTIVAL, PESO_EXAMEN: PESO_EXAMEN
  };
})();
