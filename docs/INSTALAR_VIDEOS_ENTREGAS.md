# Videos en las tareas: instalación y uso

## Instalar (una sola vez)
1. Suba a GitHub los archivos cambiados conservando las carpetas.
2. En Supabase > SQL Editor ejecute `supabase/migrations/0072_entregas_videos.sql`.
3. Abra el portal con Ctrl+F5 para limpiar la caché.

## Cómo lo usa el estudiante
En «Mis clases y tareas» elige el video (MP4, MOV de iPhone o WEBM, máximo 50 MB). Se sube solo y puede verlo en la misma página.

## Cómo lo usa el profesor
1. Cree la tarea y márquela «Con nota» para que cada video lleve su nota en la libreta.
2. «Ver entregas»: los estudiantes con video aparecen con 🎬.
3. «Revisar»: el video se reproduce en pantalla; escriba la nota (0 a 5) y el comentario.
4. «💾 Guardar en mi PC» (Chrome o Edge) pide una carpeta una sola vez y guarda el video como `9B - Apellido Nombre - Tarea.mp4`.
   «💾 Guardar todos los videos…» guarda los de toda la tarea; los que ya están en la carpeta no se repiten.
   En Firefox o Safari el botón es «⬇ Descargar» y va a la carpeta Descargas.
5. Respaldo completo: `scripts/portal2027-respaldo-storage.mjs` copia todos los archivos (incluidos los videos) a una carpeta de su PC.

## Espacio
El plan gratuito de Supabase da 1 GB en total y 50 MB por archivo. Con 3 salones de 25 estudiantes, pida videos de 1 a 3 minutos
en calidad 720p (unos 10 a 25 MB) y guarde una copia en su PC al terminar cada tarea.
