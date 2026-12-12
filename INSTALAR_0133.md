# Portal 2027 · Clases de dos semanas

## Orden de instalación

1. Conserve una copia del proyecto y un respaldo de la base antes de instalar. El paquete contiene los archivos completos que cambiaron frente al ZIP recibido y la dependencia compartida de las funciones. Mantenga los demás archivos del repositorio.
2. En Supabase, compruebe que su proyecto tenga las migraciones anteriores hasta la 0132, incluidas las de tareas compartidas, protección de notas, materiales y orden. Si ya están instaladas, no las repita. Si el servidor tiene correcciones propias, compare las funciones de vinculación y replicación antes de sustituirlas.
3. Abra SQL Editor en el proyecto de prueba. Cree una consulta y ejecute completo UNA vez el archivo `supabase/migrations/0133_unidades.sql`. Si ocurre un error, no continúe con la publicación. El script usa una transacción. El SQL descargable por separado es idéntico al del ZIP.
4. Copie las carpetas y archivos en la raíz de su copia local de portal2027. Compruebe que las rutas queden como `pages/portal2027-clases.html` y `js/modulos/portal2027-clases.js`. No cree una carpeta adicional dentro del repositorio.
5. Desde la raíz del proyecto, con Supabase CLI conectado al proyecto correcto, despliegue las dos funciones. Conserve la configuración de autenticación, los secretos del proyecto y el archivo compartido incluido. Si usa el editor web conserve también la ruta relativa de _shared.

   ```sh
   supabase functions deploy portal2027-duelo-preguntas
   supabase functions deploy portal2027-practica-chat
   ```

6. Suba los archivos actualizados a GitHub en las mismas rutas del proyecto. Espere a que termine GitHub Pages. Recargue la página con Ctrl + F5 y vuelva a entrar con el perfil de profesor.
7. En Planificación compruebe que existan las 13 semanas en cada salón relacionado. Para configurar el calendario de asistencia se mantienen los registros semanales. Para cambiar el tema y las fechas visibles entre en Clases y tareas, abra la clase y pulse **Editar clase**. Compruebe el interruptor de visibilidad. Si las antiguas semanas tenían estados diferentes, seleccione la visibilidad deseada para toda la clase, comprobando antes qué recursos se publicarán.

## Qué cambia

- Introducción y diagnóstico ocupa la semana 1. Las cinco clases reúnen los pares 2–3, 4–5, 6–7, 8–9 y 10–11. Semana 12 corresponde a Ejercicio 5 y semana 13 al examen. La agrupación se aplica a cada asignación y trimestre.
- Se eliminó la navegación por semana y por ubicación de las tareas dentro de la clase. Se usa inicialmente el tema de la primera semana disponible y el intervalo de las dos. Las fechas editadas afectan la presentación de la unidad y conservan el calendario original de asistencia. No abren o cierran tareas. Cada tarea mantiene su propio plazo.
- Los archivos y actividades existentes se agrupan sin copiar entregas ni eliminar datos de prueba. Las tareas nuevas normales usan internamente la categoría de entrega en casa. Las lecturas tienen prioridad. La práctica libre no aumenta el contador de actividades obligatorias.
- El profesor puede ordenar con el asa o las flechas. El orden se comparte con las copias vinculadas. El editor de materiales permite cambiar título, descripción y URL de enlaces. Para reemplazar un archivo binario, retire el anterior y suba el nuevo.
- La sincronización conserva año, grado, materia y profesor. Las notas siguen siendo individuales. El SQL usa evaluacion_id del plan para el desglose. Protege columnas con notas y elimina los registros vacíos vinculados al retirar una tarea de apreciación. Mantiene las evaluaciones independientes de la libreta. No intenta fusionar por título recursos antiguos sin clave compartida.
- Las funciones actualizadas consultan los PDF de las dos semanas. El chatbot utiliza el primer PDF publicado según el orden. Se conserva el visor de imágenes y se agrega reproducción de MP3 y videos compatibles con el navegador.
- Se actualizaron la versión de caché de las páginas, la documentación y la prueba de entregas. Se conservan los permisos por rol y los depósitos privados. El SQL amplía los tipos multimedia admitidos en materiales. No se modifican cuentas ni se borran tablas.

## Pruebas y límites

Se ejecutaron 168 pruebas del repositorio y la comprobación estática de 20 páginas a 390 × 844. En Chromium con datos simulados, a 375 y 1280 píxeles, se abrieron ambos paneles, la lista de ocho unidades, los materiales y tareas, el formulario de nueva tarea y una lectura. Se verificó la sintaxis de los módulos y de los dos archivos TypeScript.

La migración se ejecutó dos veces sobre un esquema local reducido en PostgreSQL (PGlite), con tres salones ficticios, permisos simulados y funciones del proyecto. Se probaron edición del período y tema, visibilidad, orden, réplica de material y tarea desde semana 3, cambio de título, separación de notas, rechazo del borrado con nota, baja sin nota, creación de lectura y categorías de escrito y examen. El ensayo no reproduce todas las políticas, datos, disparadores ni funciones de un servidor existente.

### Comprobaciones en Supabase antes del uso escolar

1. Edite una clase desde 7A. Revise tema, fechas, publicación y orden en 7B y 7C, y confirme que 9A permanezca independiente. Repita en otro trimestre. Verifique con cuentas reales de prueba que el alumno solo vea sus recursos publicados y sus entregas.
2. Suba PDF, dos imágenes, MP3, video y enlace. Reordene desde el teléfono, pruebe pantalla completa, zoom, descarga, reproducción y acceso a archivos privados desde otro salón vinculado.
3. Cree una tarea con plazo, rúbrica y adjuntos. Revise una entrega, califique, valide el promedio y confirme que la calificación impide eliminar en los otros salones. Retire otra tarea sin notas y compruebe su columna. Revise que no cambien las asistencias, conductas o participaciones semanales.
4. Complete lectura con micrófono, chatbot, práctica libre y juego con código. Compruebe la generación desde un PDF de la segunda semana, las notas, la actualización de estado y el cierre de sesión. Revise también ejercicio 5 y examen. Estas pruebas requieren el proyecto conectado y dispositivos reales.
