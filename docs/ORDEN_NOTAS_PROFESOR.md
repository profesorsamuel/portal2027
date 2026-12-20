# Orden de notas y seguridad para el profesor (migración 0173)

## Regla única de notas
Toda nota escrita a mano es un número de **0.0 a 5.0 con un solo decimal** (4.5, 3.0, 5.0).
- Se acepta coma o punto; «4» se muestra «4.0». No se aceptan 4.25, 5.1 ni letras.
- Vacío no es cero.
- La regla vive en `js/core/portal2027-notas.js` (`portal2027.notas.leer` y `.formato`) y la usan Libreta, Clases (calificar tareas),
  Apreciación, Asistencia/Conducta/Preguntas, el desglose semanal y la importación desde Excel.
- Los promedios automáticos pueden tener más decimales internamente; siempre se muestran con uno.

## Dónde se hace cada cosa
- **Libreta**: lugar principal para ver, escribir y corregir notas.
- **Asistencia y conducta**: marcas diarias; ahí también están apreciación y preguntas.
- **Clases y tareas**: calificar tareas de los estudiantes; la nota llega sola a la Libreta.

## Borrar con cuidado
- Corregir una nota ya escrita pide **motivo** y deja la nota anterior en el historial (se recupera con «Recuperar»).
- Quitar una nota ya escrita avisa que lo mejor es escribir la nota correcta.
- Eliminar columnas o registros pide **escribir ELIMINAR**. Una columna con notas solo puede ir a la **Papelera** (escribiendo PAPELERA) y se restaura con un botón.
- Los registros semanales eliminados se recuperan desde **Libreta > Papelera > Registros semanales eliminados** (función `portal2027_restaurar_registro_semana`).
- Las columnas ligadas a la planificación no se pueden eliminar desde la Libreta.

## Instalación
1. Pegar `supabase/migrations/0173_notas_un_decimal_y_restaurar_registros.sql` en Supabase > SQL Editor > Run.
2. Subir los archivos al repositorio y recargar con Ctrl+F5 (la versión de caché pasó a 20261221).

## Límites conocidos
- La base solo rechaza más de un decimal en notas semanales manuales y notas agregadas; en otras notas la regla la aplica la pantalla,
  porque varios procesos automáticos guardan promedios con más decimales.
- No se probó contra el Supabase real: ejecute primero en una copia o con un grupo de prueba.
