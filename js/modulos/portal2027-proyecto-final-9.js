/* 🎬 Ciencia en Escena · versión de 9.º grado.
   Es el MISMO proyecto de 7.º (mismas 11 etapas, mismos títulos, mismas fechas, mismo festival y equipos),
   pero con textos, ejemplos, rúbricas e ideas de nivel 9.º: más datos, repeticiones, gráficos, análisis,
   fuentes y un informe científico formal.
   Debe cargarse DESPUÉS de portal2027-proyecto-final.js y portal2027-festival-compacto.js.
   Uso: P.proyectoFinalDe(9) devuelve la versión de 9.º; para cualquier otro grado devuelve la versión base. */
(function () {
  'use strict';
  var P = window.portal2027;
  var BASE = P && P.proyectoFinal;
  if (!BASE) { return; }

  var MARCA = 'Grado: 9.º';   /* esta frase identifica las tareas de 9.º en la vista del estudiante */
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function aFecha(iso) { return new Date(iso + 'T12:00:00'); }
  function largo(iso) { var d = aFecha(iso); return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear(); }
  function corto(iso) { return largo(iso).replace(/ de \d{4}$/, ''); }

  function bloqueFechas(e) {
    return [
      '**📅 Fechas de esta etapa**',
      '• Desde: ' + largo(e.desde) + '.',
      '• Hasta (fecha límite de entrega): ' + largo(e.hasta) + '.',
      'Si entregas después de esa fecha, la entrega se marca como tardía.'
    ].join('\n');
  }
  function bloqueFestival() {
    var F = BASE.FESTIVAL;
    return [
      '**🎪 Festival Ciencia en Escena (semana ' + F.semana + ')**',
      F.intro,
      F.dias.map(function (d) { return '• ' + corto(d.fecha) + ': ' + (d.salon ? 'salón ' + d.salon : 'gran final') + '.'; }).join('\n'),
      'Las 4 actividades que presenta cada equipo: ' + F.actividades.map(function (a) { return a[0] + ' (' + a[1] + ')'; }).join('; ') + '.',
      'El jurado evalúa (de 1 a 5 cada uno): ' + F.jurado.map(function (j) { return j[0]; }).join(', ') + '. En 9.º se espera además rigor científico: datos, repeticiones y explicación con base teórica.'
    ].join('\n');
  }
  function rubrica(criterios) {
    return [
      '**⭐ Cómo te evaluarán (escala MEDUCA de 1 a 5: 5 Excelente · 4 Bueno · 3 Satisfactorio · 2 Por mejorar · 1 Insuficiente)**',
      criterios.map(function (c) { return '• ' + c[0] + ' → 5: ' + c[1] + ' · 3: ' + c[2] + ' · 1: ' + c[3] + '.'; }).join('\n')
    ].join('\n');
  }

  var ENCABEZADO = [
    'REPÚBLICA DE PANAMÁ · MINISTERIO DE EDUCACIÓN',
    'C.E.B.G. EL JIRAL',
    'Asignatura: Ciencias Naturales · ' + MARCA + ' · Grupo: ______ · Trimestre: I · Año: 2027',
    'Estudiante: ____________________ · Docente: ____________________ · Fecha: ____________'
  ].join('\n');

  var EJEMPLO = [
    '**Ejemplo (nivel 9.º): ¿Cómo influye la temperatura del agua en la rapidez con que se disuelve una tableta efervescente?**',
    '• Observación: una tableta efervescente se disuelve más rápido en un vaso de agua tibia que en uno de agua fría.',
    '• Pregunta: ¿Cómo cambia el tiempo de disolución de una tableta cuando aumenta la temperatura del agua?',
    '• Marco teórico (resumen de 5 a 8 líneas con 2 fuentes): a mayor temperatura, las partículas tienen más energía cinética, chocan con más frecuencia y con más energía, y la reacción es más rápida (teoría de colisiones).',
    '• Hipótesis: «Si aumentamos la temperatura del agua de 10 °C a 40 °C, entonces el tiempo de disolución disminuirá, porque las partículas se mueven más rápido y chocan más veces».',
    '• Variables: independiente: temperatura del agua (10 °C, 25 °C y 40 °C) · dependiente: tiempo de disolución en segundos · controladas: volumen de agua (200 mL), tipo y tamaño de la tableta, el mismo vaso y el mismo cronómetro. Grupo de comparación: agua a temperatura ambiente (25 °C).',
    '• Materiales: 9 vasos transparentes, 9 tabletas iguales, termómetro, cronómetro, probeta o taza medidora, hielo, agua caliente.',
    '• Procedimiento: 1) Preparo 200 mL de agua a cada temperatura y la compruebo con el termómetro. 2) Dejo caer una tableta y activo el cronómetro. 3) Paro el cronómetro cuando ya no hay burbujas ni tableta visible. 4) Repito 3 ensayos por temperatura y anoto cada tiempo.',
    '• Datos (ejemplo): 10 °C → 62 s, 58 s, 60 s (promedio 60 s) · 25 °C → 38 s, 41 s, 35 s (promedio 38 s) · 40 °C → 20 s, 22 s, 18 s (promedio 20 s).',
    '• Análisis: al subir de 10 °C a 40 °C el tiempo bajó de 60 s a 20 s, es decir, un 67 % menos. Posibles errores: reaccionar tarde al cronómetro y que el agua cambie de temperatura mientras se hace la prueba.',
    '• Conclusión: los datos apoyan la hipótesis. Para mejorar, mediríamos con un cronómetro de video y haríamos 5 ensayos por temperatura.'
  ].join('\n');

  var CONCEPTO = [
    '**Proyecto interdisciplinario**',
    'Un proyecto interdisciplinario es una estrategia de aprendizaje activo donde los estudiantes abordan un tema, problema o reto usando y conectando los conocimientos y métodos de dos o más asignaturas de manera integrada. En 9.º se espera que esa conexión se note en los datos, el análisis y el informe, no solo en un adorno del trabajo.'
  ].join('\n');
  var CARACTERISTICAS = BASE.CARACTERISTICAS;
  var MATERIAS = [
    ['Matemática', 'calcular promedios y porcentajes de cambio, hacer tablas y gráficos con ejes rotulados, y comentar la tendencia de los datos'],
    ['Español', 'redactar un informe formal, con citas de las fuentes, párrafos bien conectados y ortografía cuidada'],
    ['Inglés', 'escribir un «abstract» de 80 a 100 palabras y 5 palabras clave («keywords») en inglés'],
    ['Estudios Sociales', 'investigar con datos reales cómo afecta el tema a tu comunidad, a Panamá o a la región'],
    ['Educación Artística', 'diseñar el afiche científico, el esquema del montaje o el vestuario del número artístico'],
    ['Tecnología', 'usar hoja de cálculo para tablas y gráficos, video para registrar el tiempo, o un sensor sencillo'],
    ['Educación Física', 'cuando el proyecto trata del pulso, la respiración, el movimiento o el rendimiento del cuerpo'],
    ['Familia y Desarrollo', 'cuando el proyecto trata de salud, hábitos, alimentación o cuidado del ambiente en el hogar']
  ];
  var BLOQUE_INTER = [
    '**Mi proyecto interdisciplinario (elige 1 o 2 materias)**',
    'Además de Ciencias Naturales, tu proyecto debe usar al menos una y máximo dos materias más, dentro del mismo experimento (no como tareas separadas).',
    'Materias y cómo puedes usarlas:',
    MATERIAS.map(function (m) { return '• ' + m[0] + ': ' + m[1] + '.'; }).join('\n'),
    '',
    '**Ejemplo (tableta efervescente):** Ciencias + Matemática + Inglés. Matemática: promedio de 3 ensayos, porcentaje de cambio del tiempo y gráfico de líneas. Inglés: abstract y 5 keywords del informe.'
  ].join('\n');

  function etapaTextos(E) {
    var T = {};

    T.inicio = [
      bloqueFechas(E.inicio),
      '',
      '**🎬 Ciencia en Escena (9.º): tu equipo investigará un fenómeno con un experimento controlado y lo mostrará en un show**',
      'Con tu equipo diseñarás un experimento con el método científico, con variables bien definidas, un grupo de comparación y mediciones repetidas. Lo relacionarás con 1 o 2 materias más y lo presentarás con un número artístico (canción, baile o dramatización) y 3 chistes de ciencia. Primero haces el plan: el anteproyecto. Cada integrante sube su entrega.',
      '',
      bloqueFestival(),
      '',
      '**📝 PLANTILLA MODELO (cópiala en una hoja o en tu cuaderno y complétala)**',
      ENCABEZADO,
      '',
      'MI EQUIPO Y ANTEPROYECTO (9.º)',
      '1. Nombre del equipo: ______________________________',
      '2. Grito del equipo (una frase corta y alegre que lo represente): ______________________________',
      '3. Integrantes y roles: Líder (organiza al equipo): ______ · Secretario/a (anota los datos): ______ · Encargado/a de materiales y seguridad: ______ · Fotógrafo/a o vocero/a: ______',
      '4. Título del experimento: ______________________________',
      '5. Observación (¿qué fenómeno nos dio curiosidad?): ______________________________',
      '6. Pregunta de investigación (¿Cómo influye ______ en ______?): ______________________________',
      '7. Marco teórico: resumen de 5 a 8 líneas con las ideas científicas que explican el fenómeno. Cita al menos 2 fuentes confiables (libro, sitio educativo o científico): ______________________________',
      '8. Objetivo general y 2 objetivos específicos (empiezan con un verbo: determinar, comparar, medir, analizar): ______________________________',
      '9. Hipótesis: «Si ______, entonces ______, porque ______».',
      '10. Variables: independiente (con al menos 3 niveles o valores) ______ · dependiente (cómo la medimos y en qué unidad) ______ · controladas (mínimo 3) ______ · grupo de comparación o control ______.',
      '11. Materiales (lista con cantidades) y medidas de seguridad: ______________________________',
      '12. Procedimiento (pasos numerados). Cada condición se repite como mínimo 3 veces: 1) ______ 2) ______ 3) ______ 4) ______ 5) ______',
      '13. Cómo vamos a registrar y analizar los datos (tabla, promedio, tipo de gráfico): ______________________________',
      '14. Materias con las que se relaciona (1 o 2) y cómo las usaremos: ______________________________',
      '15. Nuestro cronograma: experimento y registros de la semana 3 a la 7 · número artístico y borrador del informe de la semana 8 a la 9 · entrega final del proyecto el ' + corto(BASE.LIMITE) + ' · show en la semana ' + BASE.FESTIVAL.semana + '.',
      '',
      BLOQUE_INTER,
      '',
      '**Ejemplo de equipo:**',
      '• Nombre del equipo: Los Reactivos.',
      '• Grito: «¡Con datos y alegría, la ciencia se renueva cada día!».',
      '• Roles: Ana (líder), Luis (secretario y análisis de datos), María (materiales y seguridad), Carlos (fotógrafo y vocero).',
      '',
      EJEMPLO,
      '',
      rubrica([
        ['Equipo (nombre, grito y roles)', 'tiene nombre, grito y todos los roles claros', 'falta el grito o algún rol', 'no hay equipo organizado'],
        ['Pregunta, marco teórico e hipótesis', 'pregunta clara, 2 fuentes citadas e hipótesis «Si… entonces… porque…» que se puede probar', 'hipótesis sin el porqué o con una sola fuente', 'no hay hipótesis ni fuentes'],
        ['Diseño del experimento (variables, control, repeticiones)', 'variables y control bien definidos, 3 o más niveles y 3 ensayos', 'faltan el control o las repeticiones', 'no se entiende cómo se medirá'],
        ['Seguridad y materiales', 'lista completa, económica y con medidas de seguridad', 'lista incompleta', 'sin materiales o con riesgos']
      ]),
      '',
      '**Qué debes subir:** una foto clara de la hoja de tu anteproyecto (puedes subir más de una foto o un PDF): equipo, pregunta, fuentes, hipótesis, variables y procedimiento. Si es posible, agrega una foto de los materiales.',
      'Elijan un tema que puedan medir con números y hacer en casa o en la escuela con materiales baratos y seguros. Esperen la aprobación de su profesor antes de empezar.'
    ].join('\n');

    T.avance2 = [
      bloqueFechas(E.avance2),
      '',
      '**Ciencia en Escena (9.º) — seguimiento 2: puesta en marcha del experimento**',
      'Sube fotografías claras del montaje y de los primeros ensayos, y la tabla de datos que llevan hasta ahora. Escribe un resumen de 5 a 10 líneas: qué hicieron, qué datos obtuvieron, qué problemas tuvieron y cómo los resolvieron.',
      '',
      '**📝 PLANTILLA DE REGISTRO (úsala por cada ensayo)**',
      'Ensayo n.º ___ · Fecha y hora: ________ · Condición (valor de la variable independiente): ________',
      '• Medición (número y unidad): ________ · Instrumento usado: ________ · Quién midió: ________',
      '• Observaciones cualitativas (color, olor, forma, cambios): ________',
      '• Qué variables controlamos y cómo: ________',
      '',
      'Recuerda: mínimo 3 ensayos por cada condición y un grupo de comparación.',
      '',
      rubrica([
        ['Datos registrados', 'tabla con número, unidad, fecha y ensayos repetidos', 'tabla con pocos datos o sin unidades', 'sin tabla de datos'],
        ['Evidencia (fotos)', 'fotos claras del montaje y de las mediciones', 'fotos poco claras', 'sin fotos del experimento'],
        ['Resumen', '5 a 10 líneas claras con problemas y soluciones', 'resumen corto o general', 'sin resumen']
      ])
    ].join('\n');

    T.avance3 = [
      bloqueFechas(E.avance3),
      '',
      '**Ciencia en Escena (9.º) — seguimiento 3: análisis preliminar de datos**',
      'Sube fotografías de los avances, la tabla de datos actualizada y un primer gráfico (a mano, en hoja de cálculo o en computadora) con los ejes rotulados y con unidades. Escribe 5 a 10 líneas: qué tendencia se observa, si va a favor o en contra de la hipótesis y qué falta por hacer.',
      '',
      '**Guía para el gráfico:** eje horizontal = variable independiente · eje vertical = variable dependiente (promedio de los ensayos) · título claro · escala regular.',
      '**Guía para el análisis:** calcula el promedio de cada condición y el porcentaje de cambio entre la primera y la última condición: (valor final − valor inicial) ÷ valor inicial × 100.',
      '',
      rubrica([
        ['Gráfico', 'tipo adecuado, ejes rotulados con unidades y título', 'le falta rotular o la escala no es regular', 'sin gráfico'],
        ['Análisis preliminar', 'describe la tendencia con números y la relaciona con la hipótesis', 'describe sin usar números', 'sin análisis'],
        ['Avance del experimento', 'todas las condiciones con 3 o más ensayos', 'faltan ensayos', 'avance mínimo']
      ])
    ].join('\n');

    T.avance4 = [
      bloqueFechas(E.avance4),
      '',
      '**Ciencia en Escena (9.º) — seguimiento 4: número artístico y borrador del informe**',
      'Sube fotos del experimento y de los ensayos del número artístico. Adjunta (foto o PDF) el guion o la letra con los 3 chistes y el borrador de las secciones del informe que ya redactaron (introducción, materiales y procedimiento). Resume en 5 a 10 líneas los resultados finales y los preparativos para la presentación.',
      '',
      '**📝 PLANTILLA: NÚMERO ARTÍSTICO Y 3 CHISTES**',
      ENCABEZADO,
      '1. Tipo de número (canción / baile / dramatización) y título: ______________________________',
      '2. Qué explica del experimento (pregunta, variables, resultado y conclusión con datos): ______________________________',
      '3. Guion, letra o pasos del baile: ______________________________',
      '4. Chiste 1: ______ · Chiste 2: ______ · Chiste 3: ______ (de ciencia, originales, limpios y respetuosos).',
      '5. Quién hace qué, ensayos y materiales: ______________________________',
      '',
      '**Ejemplo (tableta efervescente):**',
      '• Tipo: canción con ritmo de reguetón suave, inventada por el equipo.',
      '• Explica: «A diez grados, un minuto; a cuarenta, veinte segundos: ¡el calor acelera todos los mundos!».',
      '• Chiste 1: ¿Qué le dijo el ácido a la base? «¡Necesitamos neutralizar nuestras diferencias!».',
      '• Chiste 2: ¿Por qué no se puede confiar en los átomos? Porque lo componen todo.',
      '• Chiste 3: Si no eres parte de la solución, eres parte del precipitado.',
      '',
      rubrica([
        ['Número artístico', 'explica el experimento con datos reales, es creativo y participan todos', 'explica solo una parte o sin datos', 'no se relaciona con el experimento'],
        ['Los 3 chistes', 'los 3 son de ciencia, limpios y se entienden', 'solo 1 o 2 cumplen', 'no hay chistes o ofenden'],
        ['Borrador del informe', 'tres o más secciones redactadas con ortografía cuidada', 'una o dos secciones', 'sin borrador']
      ])
    ].join('\n');

    T.avance5 = [
      bloqueFechas(E.avance5),
      'Esta es la fecha límite de todo el proyecto: queda 1 semana antes del festival y 2 semanas antes del fin del trimestre.',
      '',
      '**Ciencia en Escena (9.º) — seguimiento 5: preparativos finales**',
      'Sube fotografías de los últimos preparativos (ensayo general, materiales, diapositivas) y escribe un resumen de 5 a 10 líneas con: resultados finales con datos, conclusión (¿se acepta o se rechaza la hipótesis y por qué?), fuentes de error y lo que falta por entregar.',
      '',
      bloqueFestival(),
      '',
      '**Lista de verificación antes de las entregas finales:**',
      '• Tabla de datos completa, con promedios y unidades.',
      '• Gráfico claro con ejes rotulados.',
      '• Conclusión basada en datos, con fuentes de error y mejoras.',
      '• Presentación PowerPoint (9 diapositivas), informe formal, video, canción, chistes y fotografías.',
      '• Bibliografía con al menos 3 fuentes en formato APA sencillo: Autor. (Año). Título. Editorial o sitio web.'
    ].join('\n');

    T.video = '**Examen trimestral — video final (9.º)**\nSube el video final del proyecto (máximo 5 minutos). Debe mostrar el problema o pregunta, el montaje del experimento, las mediciones reales, el análisis de los resultados con un gráfico y la conclusión, con la participación de todo el equipo. Si el archivo es demasiado grande, utiliza un enlace público permitido por el profesor.';
    T.cancion = '**Examen trimestral — canción final (9.º)**\nSube la canción final (audio o video) o su letra en un archivo admitido. Debe explicar el experimento con sus resultados numéricos y su conclusión, usando al menos 4 términos científicos del tema (por ejemplo: variable, hipótesis, reacción, energía).';
    T.chistes = '**Examen trimestral — chistes finales (9.º)**\nEntrega los 3 chistes científicos finales, en un documento o una grabación, originales, limpios y respetuosos. Al lado de cada chiste, explica en una línea el concepto científico en que se basa.';
    T.ppt = [
      '**Examen trimestral — presentación final (9.º)**',
      'Sube la presentación PowerPoint final o su versión PDF (9 diapositivas). Modelo:',
      '1. Portada (República de Panamá, Ministerio de Educación, C.E.B.G. El Jiral, nombre del equipo y grito, título, integrantes y roles, ' + MARCA + ', grupo, docente y fecha).',
      '2. Observación, pregunta y objetivos.',
      '3. Marco teórico (con las fuentes citadas).',
      '4. Hipótesis y variables (independiente, dependiente, controladas y grupo de comparación).',
      '5. Materiales, seguridad y procedimiento (con foto).',
      '6. Tabla de datos con promedios.',
      '7. Gráfico y análisis de los resultados (tendencia y porcentaje de cambio).',
      '8. Conclusión: ¿se acepta o se rechaza la hipótesis? Fuentes de error y mejoras. Conexión con 1 o 2 materias.',
      '9. Lo que aprendimos, foto del número artístico y bibliografía en formato APA.'
    ].join('\n');
    T.informe = [
      '**Examen trimestral — informe final (9.º)**',
      'Sube el informe científico formal (2 a 3 páginas, en PDF, o fotos claras si es a mano). Modelo:',
      ENCABEZADO,
      'TÍTULO DEL EXPERIMENTO: ______________________________ · Equipo: ____________________',
      '1. Resumen (abstract) en español de 80 a 100 palabras y 5 palabras clave. Si eligieron Inglés, agreguen también el abstract y los keywords en inglés.',
      '2. Introducción y marco teórico, con citas de las fuentes.',
      '3. Objetivos, pregunta e hipótesis («Si… entonces… porque…»).',
      '4. Materiales y procedimiento, con variables y medidas de seguridad.',
      '5. Resultados: tabla de datos, promedios y gráfico.',
      '6. Análisis y discusión: tendencia, porcentaje de cambio, fuentes de error.',
      '7. Conclusión (¿se acepta o se rechaza la hipótesis?) y recomendaciones.',
      '8. Conexión interdisciplinaria: cómo usaron la otra materia.',
      '9. Bibliografía en formato APA (mínimo 3 fuentes) y anexos (fotos).',
      '',
      rubrica([
        ['Informe', 'tiene las 9 partes, ordenado, con citas y ortografía cuidada', 'le faltan 1 o 2 partes', 'incompleto o desordenado'],
        ['Análisis de datos', 'tabla, promedios, gráfico y porcentaje de cambio bien interpretados', 'datos sin interpretar a fondo', 'sin datos o sin análisis'],
        ['Fuentes', '3 o más fuentes confiables citadas en APA', 'menos de 3 o sin formato', 'sin fuentes']
      ])
    ].join('\n');
    T.fotos = '**Examen trimestral — fotografías finales (9.º)**\nSube entre 6 y 10 fotografías claras del proyecto: planteamiento, materiales, montaje, mediciones con el instrumento visible, tabla de datos, gráfico, número artístico y presentación final. Cada foto debe ser nítida y mostrar al equipo trabajando.';
    return T;
  }

  /* Ideas de proyectos para 9.º (nivel: se pueden medir con números y repetir). */
  var IDEAS = [
    ['1. Química cotidiana', [
      ['Indicador de col morada', 'Preparar un indicador natural y medir el pH de 6 sustancias de la casa.'],
      ['Velocidad de reacción', 'Cómo influyen la temperatura o el tamaño de las partículas en el tiempo de disolución de una tableta efervescente.'],
      ['Corrosión del hierro', 'Comparar la oxidación de clavos en agua dulce, salada, vinagre y aceite.'],
      ['Cristales perfectos', 'Cómo influye la concentración de una solución de azúcar o sal en el tamaño de los cristales.'],
      ['Antiácidos', 'Comparar cuánto ácido neutralizan distintos antiácidos con un indicador natural.'],
      ['Densidad y soluciones', 'Medir cómo cambia la densidad del agua al aumentar la cantidad de sal disuelta.']]],
    ['2. Física y energía', [
      ['El péndulo exacto', 'Cómo influyen la longitud y la masa en el período de un péndulo.'],
      ['Plano inclinado', 'Relación entre el ángulo de la rampa y la aceleración de un carrito.'],
      ['Eficiencia solar', 'Comparar el calentamiento del agua con cocinas solares de distintos materiales.'],
      ['Enfriamiento del agua', 'Registrar cómo se enfría el agua en recipientes de materiales distintos.'],
      ['Circuito con frutas', 'Medir el voltaje que produce una pila de limón, naranja o papa con distintos electrodos.'],
      ['Cohete de agua', 'Relación entre la cantidad de agua y la altura o distancia alcanzada.']]],
    ['3. Biología y salud', [
      ['Germinación y pH', 'Cómo influye el pH del agua de riego en la germinación de semillas de frijol o maíz.'],
      ['Fermentación de la levadura', 'Efecto de la temperatura o del azúcar en el CO₂ producido (medido con un globo).'],
      ['Luz y crecimiento', 'Crecimiento de plantas bajo luz roja, azul, blanca y oscuridad.'],
      ['Conservación de alimentos', 'Comparar métodos naturales de conservación (sal, azúcar, vinagre, frío).'],
      ['Ejercicio y pulso', 'Relación entre intensidad del ejercicio y frecuencia cardíaca, con voluntarios autorizados.'],
      ['Capacidad pulmonar', 'Comparar la capacidad pulmonar estimada con un método casero y seguro.']]],
    ['4. Ambiente y comunidad', [
      ['Filtro de agua', 'Comparar la turbidez del agua antes y después de filtros con distintos materiales.'],
      ['Compost', 'Cómo influyen la humedad y el tipo de residuo en la rapidez de descomposición.'],
      ['Aprovechar la lluvia', 'Medir la cantidad de agua que se puede recolectar de un techo en una semana.'],
      ['Aire y plantas', 'Comparar el polvo captado en hojas de distintos lugares de la escuela o del barrio.'],
      ['Plástico biodegradable', 'Comparar la resistencia de bioplásticos hechos con almidón y glicerina.'],
      ['Ahorro de energía', 'Medir el consumo de distintos tipos de bombillos y comparar costos.']]],
    ['5. Tecnología e ingeniería', [
      ['Puente resistente', 'Cómo influye la forma de la estructura en la carga que soporta un puente de papel o palitos.'],
      ['Paracaídas', 'Relación entre el área del paracaídas y el tiempo de caída.'],
      ['Sistema de riego', 'Diseñar y probar un riego por goteo casero y medir el ahorro de agua.'],
      ['Aislamiento térmico', 'Comparar materiales para mantener frío un recipiente con hielo.'],
      ['Edificio antisísmico', 'Probar estructuras a escala sobre una base que simula un temblor.'],
      ['Alarma con sensor', 'Diseñar una alarma sencilla y medir su tiempo de respuesta.']]]
  ];

  var cache = null;
  function construir() {
    if (cache) { return cache; }
    var base = BASE.ETAPAS;
    var E = {};
    base.forEach(function (e) { E[e.clave] = e; });
    var T = etapaTextos(E);
    var etapas = base.map(function (e) {
      var copia = {};
      Object.keys(e).forEach(function (k) { copia[k] = e[k]; });
      copia.texto = T[e.clave] || e.texto;
      return copia;
    });
    var v9 = {};
    Object.keys(BASE).forEach(function (k) { v9[k] = BASE[k]; });
    v9.ETAPAS = etapas;
    v9.IDEAS = IDEAS;
    v9.EJEMPLO = EJEMPLO;
    v9.CONCEPTO = CONCEPTO;
    v9.MATERIAS = MATERIAS;
    v9.GRADO = 9;
    v9.MARCA = MARCA;
    v9.textoCompleto = function () {
      return etapas.map(function (e) { return e.titulo + '\n\n' + e.texto; }).join('\n\n------------------------------\n\n');
    };
    cache = v9;
    return cache;
  }

  /* Devuelve la versión del proyecto para un grado ("9", 9, "9.º B"…). Cualquier otro grado usa la versión base. */
  P.proyectoFinalDe = function (grado) {
    var g = String(grado == null ? '' : grado).match(/[789]/);
    return g && g[0] === '9' ? construir() : BASE;
  };
  /* Vista del estudiante: usa el grado de su salón; si no se pudo leer, la marca de las tareas de 9.º. */
  P.proyectoFinalEstudiante = function (grado, tareas) {
    var g = String(grado == null ? '' : grado).match(/[789]/);
    if (g && g[0] === '9') { return construir(); }
    return g ? BASE : P.proyectoFinalDeTareas(tareas);
  };
  /* Para la vista del estudiante: detecta el grado por la marca que llevan las tareas de 9.º. */
  P.proyectoFinalDeTareas = function (tareas) {
    var es9 = (tareas || []).some(function (t) { return String((t && t.instrucciones) || '').indexOf(MARCA) !== -1; });
    return es9 ? construir() : BASE;
  };
})();
