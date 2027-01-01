> **COPIA DE SIMULACIÓN: no publicar en el repositorio ni conectar al Supabase original.** Lea primero [INSTALAR_SIMULACION.txt](INSTALAR_SIMULACION.txt). Las instrucciones siguientes pertenecen al proyecto base; sustituya todas las referencias de despliegue por las del entorno de prueba.

# Portal 2027

Portal escolar del C.E.B.G. El Jiral, en HTML, CSS y JavaScript plano (sin framework). Usa Supabase para autenticación, base de datos (con RLS), archivos privados y Edge Functions (Deno). Se publica en GitHub Pages: https://profesorsamuel.github.io/portal2027/

Toda la documentación detallada está en [`docs/`](docs/INDICE.md). Los documentos de `docs/` son una **bitácora histórica**: sus avisos, cantidades de migraciones y pendientes describen el momento en que se escribieron. Para instalar, mandan las instrucciones de este README.

## Requisitos

- Un proyecto Supabase con acceso a SQL Editor, Authentication, Storage y Edge Functions.
- Alojamiento estático que conserve las carpetas (GitHub Pages desde la raíz del repositorio).
- Navegador con internet: las bibliotecas externas se cargan desde CDN con integridad SRI.
- Para desplegar funciones por terminal: Supabase CLI autenticada y vinculada al proyecto (`supabase link`).
- Para pruebas: Node.js 20 o superior.
- Para respaldos: Bash, PostgreSQL (`pg_dump` y `pg_restore`) y Node.js.

## Orden de instalación de la base de datos

Aplique en el SQL Editor, **uno por uno y en orden ascendente**, los archivos aplicables de `supabase/migrations/` (de `0001` a `0183`). Verifique que cada uno termine sin errores antes de seguir; si uno falla, no continúe. La migración `0150` crea la rúbrica única de clase y elimina las rúbricas antiguas de tareas normales del portal de pruebas; conserva las de juegos y fichas. La migración `0151` documenta el cálculo anterior por partes; el Registro único reemplaza ese cálculo para clases con las cuatro evidencias completas. La migración `0152` agrega comentarios por estudiante y día al registro de comportamiento. La migración `0153` calcula el promedio de comportamiento con Bien = 5 y Mal = 1. La migración `0154` registra la fecha de creación de las columnas de notas agregadas y permite editar sus encabezados. La migración `0155` comparte los porcentajes entre las asignaciones del mismo docente y año escolar. La migración `0156` guarda el resultado del diagnóstico inicial. La migración `0157` amplía el diagnóstico a 10 preguntas por grado. La migración `0158` guarda las respuestas de cada pregunta y permite repetir el diagnóstico al finalizar el trimestre para comparar los resultados. La migración `0159` exige el correo y teléfono del estudiante al guardar su ficha. La migración `0160` permite publicar horarios PDF o imagen por grupo y mostrarlos solo a sus estudiantes. La migración `0161` distribuye automáticamente las franjas del horario semanal del profesor a los estudiantes de cada salón. La migración `0162` guarda qué actividades generales marcó como realizadas cada estudiante. La migración `0163` valida la fecha de nacimiento con la fecha académica en la base de simulación. La migración `0164` agrega fechas límite a los ejercicios escritos y los muestra en la agenda del estudiante. La migración `0172` hace que «Actualizar apreciación» conserve la nota guardada de un estudiante que no tiene marcas diarias de asistencia o conducta en esas fechas, en lugar de fallar para todos. La migración `0173` exige un solo decimal en las notas escritas a mano (4.5) y permite recuperar registros semanales eliminados por error. La migración `0175` restaura el orden de los materiales en la respuesta del portal del estudiante. La migración `0176` permite a los estudiantes armar grupos numerados con nombre por clase; la migración `0177` separa los grupos de cada clase del equipo permanente de Ciencias en Escena y conserva los datos previos. La migración `0178` exige que el profesor designe a los coordinadores antes de formar nuevos grupos. La migración `0179` permite al docente consultar todos los grupos y valoraciones del trimestre para descargarlos en PDF. La migración `0180` permite que cualquier estudiante forme su grupo de clase como líder, con 4 a 6 integrantes. La migración `0181` permite que el líder cambie el nombre del grupo y asigne un nombre de clase a cada integrante. La migración `0182` asigna automáticamente un nombre clave a cada integrante según el tema de la clase; el líder puede cambiarlo. La migración `0183` mantiene los grupos de cada clase numerados en orden y sin saltos.

Los números **no son consecutivos a propósito**: `0003`, `0034`, `0035` y `0043` viven en `supabase/especificas/` y no forman parte del orden general. No ejecute esa carpeta en lote.

| Número | Qué hacer |
| --- | --- |
| 0003 (`especificas/`) | Datos ficticios de prueba. Opcional; no lo use en producción. |
| 0004 | Administrador inicial. Cree primero la cuenta en Authentication y sustituya `CORREO_DEL_ADMINISTRADOR` en el SQL. Compruebe que la consulta final devuelve ese administrador. |
| 0034 (`especificas/`) | Reparación del horario existente. Revise si aplica a su base. |
| 0035 (`especificas/`) | Asignaciones específicas de Samuel 2027. Opcional; depende de sus grupos y cuenta. |
| 0043 (`especificas/`) | Restauración puntual de la clase 3 de 9B. Solo para ese caso. |
| 0044 | Relaciona materiales y tareas con cada clase. Necesaria para la pantalla de recursos por clase. |
| 0045 y 0046 | Entregas múltiples y límites de archivos. Instálelas antes de publicar los módulos que las usan. |
| 0047 | Estado de cambio obligatorio de clave. Debe estar instalada antes que 0048. |
| 0048 | Restricciones sobre tablas existentes y acceso privado a Storage. Falla a propósito si falta 0047. |
| 0049 | Tabla de control de intentos, de uso exclusivo de las Edge Functions (`service_role`). |
| 0050 | Adjuntos de tareas (PDF, imágenes y enlaces). Instálela después de 0049 y antes de publicar la pantalla de clases con adjuntos. |
| 0051 | Numeración inicial de tareas. La numeración actual del desglose se define en 0138. |

Las migraciones posteriores a 0051 requieren revisar su finalidad y dependencias. Hay números repetidos (0058 y 0065) y scripts de reparación o limpieza que requieren revisión individual. No ejecute limpiezas de prueba sobre datos reales.

`supabase/migrations/PRUEBA_MANUAL.sql` **no es una migración**: es una prueba para ejecutar a mano **después de 0049**, que termina con `rollback`. No la incluya al aplicar las migraciones en lote.

**En una base que ya está en uso**, no vuelva a ejecutar migraciones a ciegas. Revise primero cuáles están aplicadas, en especial 0047, 0048 y 0049. Este repositorio no puede confirmar el estado de su proyecto real (ver [VERIFICACION_SUPABASE_REAL.md](docs/VERIFICACION_SUPABASE_REAL.md)).

## Autenticación y configuración de la web

1. Configure acceso por correo y contraseña y **desactive el registro libre**; la administración crea las cuentas.
2. Configure Site URL y Redirect URLs con `https://profesorsamuel.github.io/portal2027/`.
3. Escriba la URL del proyecto y la clave pública (`sb_publishable_…`) en `js/core/portal2027-conexion.js`. Esa clave es pública por diseño. **Nunca** ponga claves secretas ni `service_role` en la interfaz ni en el repositorio.
4. Publique conservando las rutas. `manifest.webmanifest` va en la raíz, junto a `index.html`.
5. Versión de caché: todas las páginas deben usar la misma `?v=AAAAMMDD`. Para cambiarla en todo el portal: `node scripts/portal2027-version.mjs AAAAMMDD`. Una prueba falla si quedan versiones mezcladas.
6. Tras publicar, recargue con Ctrl+F5.

## Edge Functions

Hay 7 funciones en `supabase/functions/` (con código compartido en `_shared/`). Despliéguelas **sin** `--no-verify-jwt`, para que se aplique `supabase/config.toml`:

```bash
supabase functions deploy portal2027-buscar-estudiante
supabase functions deploy portal2027-cambiar-clave
supabase functions deploy portal2027-crear-accesos
supabase functions deploy portal2027-importar-profesores
supabase functions deploy portal2027-invitar-estudiante
supabase functions deploy portal2027-practica-chat
supabase functions deploy portal2027-duelo-preguntas
```

Verificación de JWT según `config.toml`:

| Función | `verify_jwt` | Motivo |
| --- | --- | --- |
| `portal2027-buscar-estudiante` | `false` | La llama la pantalla de entrada antes de tener sesión. Se protege con límite de intentos. |
| Las otras 6 | `true` | Exigen sesión válida. |

El indicador `--no-verify-jwt` de la CLI **sustituye** lo que diga `config.toml`; por eso no debe usarse con estas funciones. Después de desplegar, confirme en el panel de Supabase (Edge Functions → cada función) que el ajuste coincide con la tabla. Si despliega desde el editor del panel, configúrelo igual a mano.

### Secretos (solo nombres; nunca escriba valores en el repositorio)

Se definen con `supabase secrets set NOMBRE=valor` o en el panel (Edge Functions → Secrets).

| Nombre | Obligatorio | Uso |
| --- | --- | --- |
| `PORTAL2027_INTENTOS_SECRETO` | Sí | 64 caracteres hexadecimales para el control de intentos (`openssl rand -hex 32` genera uno). **Si falta o no tiene ese formato, `portal2027-buscar-estudiante` y `portal2027-cambiar-clave` responden 503** y el acceso de estudiantes deja de funcionar. |
| `PORTAL2027_ORIGEN` | No | Único origen permitido para llamadas desde el navegador (CORS): `https://...` sin ruta ni barra final. Si falta, se usa `https://profesorsamuel.github.io`. Un valor no válido impide que las funciones arranquen. Cámbielo solo si cambia el alojamiento. |
| `ANTHROPIC_API_KEY` | Solo para el chatbot | Clave de la API de Anthropic que usa `portal2027-practica-chat` para leer el PDF de la clase y generar y corregir preguntas. Sin ella, la práctica con chatbot responde error y el resto del portal no se afecta. Configure un límite mensual de gasto en la consola de Anthropic. |
| `PORTAL2027_PRACTICA_MODELO` | No | Modelo que usa el chatbot de práctica. Si falta, se usa `claude-haiku-5-5`. |
| `PORTAL2027_CLAVES_TEMPORALES` | No | **Debe permanecer sin definir.** Solo el valor exacto `true` activa las claves temporales, y no debe activarse hasta cerrar las pruebas de [criterios de activación](docs/portal2027-criterios-activacion-claves.md). |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` las proporciona Supabase automáticamente a sus funciones; no las copie a ningún archivo.

## Respaldo

Ejecute desde su equipo, con las credenciales en variables de entorno (nunca en archivos del repositorio):

```bash
export SUPABASE_DB_URL='postgresql://...'
bash scripts/portal2027-respaldo-db.sh /ruta/privada/respaldos diaria

export SUPABASE_URL='https://su-proyecto.supabase.co'
export SUPABASE_SERVICE_KEY='clave-solo-en-su-equipo'
node scripts/portal2027-respaldo-storage.mjs /ruta/privada/respaldos
```

La copia de la base no incluye los archivos de Storage; haga ambas. Guárdelas fuera del repositorio (`.gitignore` ya excluye `respaldos/` y `*.dump`). Haga una copia antes de importar datos o cerrar un trimestre, y registre el resultado real en Administración → Respaldos. Ensaye la restauración en un proyecto de prueba: [portal2027-respaldos-y-restauracion.md](docs/portal2027-respaldos-y-restauracion.md).

## Pruebas

```bash
npm ci
npx playwright install chromium
npm test
```

En Linux, si Chromium pide bibliotecas del sistema: `npx playwright install-deps chromium` (requiere permisos de administrador). En GitHub, `.github/workflows/pruebas.yml` corre lo mismo en cada `push` y `pull_request`.

`npm test` ejecuta las pruebas de `tests/*.test.cjs`, comprueba la sintaxis de todos los JavaScript y las referencias locales de los HTML, y abre cada página con Chromium a 390 × 844 (falla si hay desbordamiento horizontal). Esa prueba móvil corre con JavaScript desactivado y sin red.

**Lo que las pruebas automáticas no comprueban:** estados con sesión, guardado, permisos, RLS, Edge Functions desplegadas ni que las migraciones estén aplicadas. Para eso, siga [ETAPA_7_PRUEBAS_MANUALES.md](docs/ETAPA_7_PRUEBAS_MANUALES.md) y [VERIFICACION_SUPABASE_REAL.md](docs/VERIFICACION_SUPABASE_REAL.md) en un Supabase de prueba.

## Documentación

- [docs/INDICE.md](docs/INDICE.md): lista de todos los documentos.
- Estructura de archivos: [portal2027-estructura.md](docs/portal2027-estructura.md). Base de datos: [portal2027-base-de-datos.md](docs/portal2027-base-de-datos.md).
- Seguridad pendiente de verificar: [REVISION_SEGURIDAD_0047_0049.md](docs/REVISION_SEGURIDAD_0047_0049.md), [ESTADO_REAL_SEGURIDAD_Y_SIGUIENTES_PASOS.md](docs/ESTADO_REAL_SEGURIDAD_Y_SIGUIENTES_PASOS.md), [REVISION_HTML_Y_CSP.md](docs/historico/REVISION_HTML_Y_CSP.md).

Documentación: [vigente e histórica](docs/INDICE.md). Las etapas anteriores están en `docs/historico/`.

### Fecha de nacimiento y cédulas 9B
En instalaciones existentes aplique únicamente la migración nueva `0085_nacimiento_cedulas_9b.sql` antes de publicar esta actualización. Las imágenes son privadas y solo administración puede acceder a ellas mientras exista matrícula activa en 9B de 2027.

### Tarea 1: ficha del estudiante
En instalaciones existentes, después de 0085, aplique `0086_ficha_tarea1.sql` antes de publicar. Vincula la ficha a la apreciación semanal existente y recalcula las notas automáticas de matrículas activas 2027 con clase 1 planificada. No elimina estudiantes ni reemplaza notas manuales.

### Migración 0087

Después de 0086, aplique `0087_apreciaciones_bloques.sql` para agrupar las apreciaciones por bloques de semanas. Revise cualquier aviso de registros existentes antes de continuar.

### Migración 0088
Aplica el promedio por tipo de registro y permite preguntas de 0 o 5. Aplicar después de 0087.

### Migración 0099

Después de 0088, aplique `0099_control_cedulas.sql` para validar y auditar cédulas. Revise las alertas de registros existentes antes de operar con datos reales.

### Migración 0100
Aplique `0100_lectura_en_casa.sql` después de 0099.

### Migración 0102
Después de 0101, aplique `0102_guardar_lectura.sql` para calificar la referencia a nota en el promedio de lectura.

### Migración 0103
Aplique `0103_notas_provisionales.sql` después de 0102. Permite consultar las notas propias registradas antes de la publicación trimestral.

### Migración 0104
Aplique `0104_desglose_estudiante.sql` después de 0103. Devuelve los registros individuales de la apreciación propia.

### Migración 0105
Aplique `0105_practica_chatbot.sql` después de 0104 y despliegue `portal2027-practica-chat` con el secreto `ANTHROPIC_API_KEY`. Crea las tareas «🤖 Práctica con chatbot» (tarea en casa): el estudiante practica con el PDF de la clase y, al contestar bien la meta de preguntas (30 por defecto), recibe una nota de 1 a 5 que entra a la apreciación de la semana. SQL no probado en Supabase.

Para reiniciar la práctica de un estudiante (por ejemplo, si agotó las 120 respuestas) borre su fila en `portal2027_practica_sesiones`; no hace falta tocar la nota si aún no se guardó.

### Migración 0106
Aplique `0106_chat_dialogo.sql` después de 0105 para habilitar el historial de consultas del tutor conversacional.

### Migración 0107
Aplique `0107_duelo.sql` para Duelo Científico.

Variables adicionales del tutor (solo nombres): `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_MODEL`, `CLOUDFLARE_API_TOKEN`. Configure los valores en Supabase.

### Juegos por clase
Migración 0108: bancos y notas. La función portal2027-duelo-preguntas usa CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN y opcionalmente CLOUDFLARE_AI_MODEL. Requiere JWT y permiso docente sobre la clase. Revise las preguntas antes de publicar.


### Migración 0109
Aplique `0109_duelo_validacion.sql` después de 0108 para validar la tarea y el grupo del duelo.

### Migración 0110
Aplique `0110_duelo_cantidad.sql` después de 0109 para configurar la cantidad de preguntas. Compruebe el registro de notas con una partida de prueba.

### Migración 0111
Aplique `0111_duelo_autonomo.sql` después de 0110. Agrega el modo de juego sin profesor (práctica y evaluación individual).

### Migración 0112
Aplique `0112_duelo_resumen_uid.sql` después de 0111. El resumen de intentos del profesor incluye el `uid` del estudiante para autorizar repeticiones.

### Migración 0113
Aplique `0113_duelo_salones_mismo_grado.sql`. Los juegos se comparten entre salones del mismo grado, año, materia y profesor.

### Migración 0114
Aplique `0114_duelo_limpieza.sql`. Elimina `duelo_practica_banco_autonomo` y revoca el acceso directo a `duelo_bancos`.

### Migración 0115
Aplique `0115_duelo_practica_sin_libreta.sql`. Los circuitos de práctica (instrucciones `DUELO2027: PRACTICA`) no entran a la libreta ni llevan nota. `duelo_importar_circuito` recibe `p_practica`; `duelo_marcar_practica(tarea)` convierte un circuito existente.

### Migración 0116
Aplique `0116_duelo_presencia_autoactivar.sql`. Los circuitos individuales se activan solos «sin profesor» al crear (o abrir) la sesión (`duelo_evaluado_autoactivar`), y el profesor ve quién está en línea (tabla `duelo_presencia`; los estudiantes envían un latido cada 15 s con `duelo_presencia_latido`; `duelo_presencia_en_linea` lista a quienes se vieron en los últimos 45 s). No modifica notas ni funciones existentes.

### Migración 0117
Aplique `0117_duelo_acentuacion_separada.sql`. En «Español · Acentuación» la palabra con tilde y su clasificación (aguda, grave, esdrújula, sobresdrújula) se envían y se evalúan por separado (`duelo_auto_acento_partes`); la pregunta es correcta solo si ambas lo son. Normaliza mayúsculas, espacios y Unicode, conserva las tildes y sigue aceptando el formato antiguo `palabra - clasificación`. La vista del estudiante añade `pide_clase` pero nunca la respuesta correcta. En práctica, `duelo_auto_responder` devuelve el detalle por componente y suma unos segundos de lectura al reloj de la siguiente pregunta; en evaluación no revela nada. No modifica bancos, notas ni rankings. Incluye una autoprueba: si algún caso falla, la migración se revierte.

### Migración 0119
Aplique `0119_rubrica_tarea.sql`. Agrega rúbricas opcionales por tarea (hasta seis niveles) y plantillas reutilizables del profesor. No modifica las notas ni entregas existentes.

### Migración 0120
Aplique `0120_rubrica_estudiante.sql` (después de 0119). Agrega solo la función de lectura `portal2027_mis_rubricas`, con la que el estudiante ve la rúbrica de cada tarea publicada y, ya calificada, su nota y su nivel. No modifica tablas, notas ni entregas.

### Migración 0121
Aplique `0121_plantillas_tarea.sql` (después de 0119). Agrega la tabla privada de plantillas de tarea del profesor y tres funciones (listar, guardar y borrar las propias). No modifica tareas, notas ni entregas existentes.

### Migración 0122
Aplique `0122_entregas_desglose.sql`. Permite consultar entregas desde el desglose de la apreciación.

### Migración 0123
Aplique `0123_tareas_compartidas_septimo.sql`. Sincroniza tareas nuevas entre 7A, 7B y 7C de la misma materia y profesor.

### Migración 0124
Aplique `0124_proteger_tareas_calificadas.sql`. Protege las tareas con notas y recupera registros faltantes de apreciaciones vigentes sin sobrescribir notas existentes.

### Migración 0125
Aplique `0125_calificaciones_consistentes.sql` en su versión corregida. Vincula tareas con apreciaciones, recupera registros faltantes y protege materias con calificaciones existentes.

### Migración 0126
Aplique `0126_proteger_registros_calificados.sql`. Impide borrar notas, registros, entregas y clases con calificaciones. Las correcciones numéricas siguen permitidas.

### Migración 0127
Aplique `0127_ficha_unica_semana1.sql`. Unifica el registro de la ficha del estudiante en la primera semana y conserva las calificaciones existentes; si detecta notas duplicadas que requieren revisión, detiene la migración.

### Migración 0128
`0128_simulacion_academica.sql` configura el reloj académico compartido del entorno de pruebas. Aplíquela únicamente en el proyecto de simulación, según `INSTALAR_SIMULACION.txt`.

### Migración 0129
`0129_borrar_estudiantes_prueba_admin.sql` crea la función que borra los estudiantes de prueba (códigos `PRB-…` y `P8A01`…) desde el botón «Borrar estudiantes de prueba» de la administración. Solo la pueden ejecutar administradores y no toca clases, tareas, profesores ni estudiantes reales.

### Migración 0130
`0130_sincronizacion_tareas_salones.sql` amplía la sincronización de actividades entre salones del mismo grado, materia, año académico y docente, preservando las calificaciones individuales. Revise los conflictos históricos y realice una copia de seguridad antes de aplicarla.


## Diseño móvil primero
La plataforma está hecha para usarse sobre todo desde el celular. Ver [docs/DISENO_MOVIL_PRIMERO.md](docs/DISENO_MOVIL_PRIMERO.md).

### Migración 0131
`0131_sincronizar_materiales_clases.sql` sincroniza los materiales y la visibilidad de las clases entre asignaciones equivalentes. Revise la auditoría y realice una copia de seguridad antes de aplicarla.

### Migración 0132
`0132_orden_materiales_estudiantes.sql` guarda el orden de los materiales de clase en Supabase para compartirlo entre la vista docente y la estudiantil. Aplíquela después de la migración 0131.

### Migración 0133
`0133_unidades.sql` reúne las semanas de cada clase bajo un tema y un período de publicación académica editable. Aplique después de 0132. Despliegue las funciones portal2027-duelo-preguntas y portal2027-practica-chat con sus secretos ya configurados antes de publicar la web. Consulte INSTALAR_0133.md.

### Migración 0134
`0134_descripcion_opcional.sql` permite editar materiales con la descripción vacía.

### Migración 0135
`0135_lecturas.sql` permite crear y editar lecturas evaluadas de hasta 20 000 caracteres. Ejecute esta migración después de la 0134 y antes de publicar los módulos de clases del profesor y del estudiante.

### Migración 0136
`0136_tareas.sql` permite guardar tareas ocultas y adjuntar hasta 50 archivos o enlaces por tarea.

### Migración 0137
`0137_orden_adjuntos_tareas.sql` permite guardar y sincronizar el orden de los archivos adjuntos de las tareas. Ejecute esta migración después de la 0136.


### Migración 0138: orden de tareas en la libreta

Aplique `0138_orden_tareas_como_panel.sql` después de `0137_orden_adjuntos_tareas.sql`. Reemplaza la función `portal2027_tareas_de_semana` conservando su firma. El desglose de la apreciación toma la prioridad de lectura, el orden de presentación que el profesor guarda al mover tareas y, si no hay orden guardado, la fecha de creación. Los circuitos de varias etapas se presentan como una sola tarea y se numeran después de agruparlos. La migración `0137_orden_tareas_libreta.sql` de un paquete anterior queda sustituida por 0138: no la ejecute para esta actualización. No hay que volver a ejecutar las migraciones previas ya instaladas.

### Desglose de apreciación: vista docente

En `pages/portal2027-libreta.html`, el docente abre una apreciación y ve las tareas vinculadas en el mismo orden del panel «Clases y tareas», incluidas las lecturas y los circuitos. El orden de las tareas se guarda en la base; la numeración se recalcula cuando cambia el orden. Una tarea vinculada se elimina desde el panel de profesor, no desde «Eliminar columna» en el desglose. Las columnas creadas directamente en la apreciación (participación, preguntas, tarea en salón, tarea en casa u otro registro) sí conservan el botón «Eliminar columna», sujeto a los permisos y restricciones de notas existentes.

Los botones «Mostrar columnas» y «Mostrar estudiantes» permiten elegir varios elementos. El ganchito de cada encabezado o nombre oculta solo ese elemento, sin recargar toda la tabla. La selección se conserva por apreciación en el navegador usado; no modifica las notas ni la visibilidad en otros dispositivos. El promedio semanal sigue calculándose con todas las notas, incluso si hay columnas o filas ocultas.

Al escribir una nota, Enter la guarda y lleva a la siguiente fila visible de esa misma columna; Mayús+Enter sube. Las flechas recorren notas visibles arriba, abajo y a los lados; Tab avanza a la siguiente casilla visible. Las casillas automáticas o bloqueadas se omiten. Al guardar, no se pierde el foco de la siguiente nota.

La tabla compacta conserva la nota y un icono para abrir una entrega existente (✓ revisada, 📷 pendiente). Se omiten los contadores del encabezado y las leyendas repetidas «Sin entrega» o «Revisada · ver». El botón del encabezado permite revisar las entregas. Al crear un registro manual se solicitan fecha y descripción en campos separados; se guardan juntas en la descripción del registro como `AAAA-MM-DD · actividad` usando la función existente.

Archivos de la vista: `js/modulos/portal2027-libreta-desglose.js` y `assets/css/portal2027-libreta.css`. Para actualizar una instalación existente, publique esos dos archivos, ejecute 0138 solo si aún no se aplicó, y recargue la página con Ctrl+F5. Compruebe el orden con tareas de distintos tipos, una lectura, un circuito y una tarea movida mediante «Arrastrar».


### Orden de tareas en las notas del estudiante

La sección «Mis notas» de `portal2027-estudiante.html` consulta `portal2027_mis_unidades` para ordenar las tareas con la misma regla del panel «Clases y tareas». Las lecturas tienen prioridad y después se respeta el orden de presentación que guarda el profesor al arrastrar; las etapas de un circuito se agrupan antes de mostrarse. Se presentan juntas las tareas del salón y de casa para conservar un único orden. Los registros de participación y asistencia se muestran por separado. El archivo de esta vista es `js/modulos/portal2027-estudiante-academico.js`; la consulta de orden no cambia las calificaciones.

### Migración 0140: hasta 20 fotos por entrega

Aplique `0140_laboratorios_20_fotos.sql` después de 0138 para ampliar a 20 el límite de fotografías por entrega en la validación de Supabase. Publique los archivos de clases y estudiantes al mismo tiempo.

## Horario semanal desde Excel

En el portal del profesor, abra **Editar mi horario semanal** y luego **Cargar horario desde Excel o JSON**. Descargue el ejemplo en Excel, modifique las celdas de lunes a viernes y súbalo como `.xlsx`. Revise la vista previa y pulse **Confirmar y guardar horario del Excel**. Esta acción reemplaza el horario semanal completo del profesor; el portal reparte las clases por salón en la sección 10 del estudiante. Para otras franjas, agregue filas con hora de inicio y hora de fin. Deje vacíos los espacios sin clase y escriba `Recreo` en las pausas.

La migración 0165 muestra los ejercicios escritos con fecha en actividades, clases y notas del estudiante, aun antes de publicar la libreta.

La migración 0166 crea la Tarea 09 de foto del ejercicio escrito al fijar su fecha. La entrega se evalúa en la apreciación de la clase, independiente de la nota del ejercicio escrito.

La migración 0167 permite al administrador subir, tomar con el celular, ver y quitar la imagen del horario de cada grupo (Administración > Grupos). La ven los administradores, profesores y consejeros del grupo y los estudiantes matriculados.

La migración 0168 permite que ese horario de grupo también sea un archivo Excel (.xlsx), con plantilla y demo descargables en Administración > Grupos.
