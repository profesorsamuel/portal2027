# Apreciación por partes con porcentajes (migración 0151)

La nota de cada Apreciación semanal es la suma ponderada de 4 partes. El profesor escribe los porcentajes (deben sumar 100) en la página **Partes** de la apreciación (botón «Partes» en la columna de la libreta).

| Parte | De dónde sale |
| --- | --- |
| Notas diarias | Registros de la semana que no son de las otras partes (tareas, laboratorios, ejercicios, lecturas, formulario…). Igual que antes: cada tipo promedia sus notas (mínimo 1) y se promedian los tipos; en la semana 1, promedio simple. |
| Comportamiento | Registro tipo `Comportamiento`, calculado con «Bien»/«Mal» de las fechas de la semana. |
| Asistencia | Registro tipo `Asistencia`, calculado con ausencias y tardanzas de las fechas de la semana (la justificada no baja). |
| Preguntas y notas agregadas | Registros tipo `Pregunta`, `Pregunta en salón`, `Participación en clase`, `Nota agregada`, `Donación`, `Tarea extra`, que el profesor escribe a mano (0 a 5). |

## Reglas
- Nota = Σ(porcentaje × nota de la parte) ÷ Σ(porcentajes de las partes que tienen nota). Parte vacía **no es cero**: su peso se reparte.
- Los porcentajes valen por materia y grupo (tabla `portal2027_config_apreciacion`). Sin porcentajes guardados todo se calcula como antes.
- Un disparador en `portal2027_notas` aplica la fórmula a cualquier escritura de nota semanal (duelo, lecturas, práctica, tareas, desglose…). No toca las correcciones manuales (`nota_manual`).
- Al guardar porcentajes se recalculan las apreciaciones abiertas (trimestre abierto, columna sin bloquear, sin corrección manual) y queda historial de cada cambio.
- Descuentos de asistencia y comportamiento: los mismos de `portal2027_config_conducta_semanal` (botón de conducta de la libreta).
- El registro antiguo `Conducta` (asistencia y comportamiento juntos) no se cuenta cuando hay porcentajes, para no contar dos veces.

## Instalación
1. Probar primero en la copia de simulación. Hacer respaldo.
2. Ejecutar `supabase/migrations/0151_apreciacion_ponderada.sql` (una sola vez).
3. Publicar `pages/portal2027-apreciacion.html`, `js/modulos/portal2027-apreciacion.js`, `assets/css/portal2027-apreciacion.css` y los dos módulos de la libreta modificados (`portal2027-libreta-tabla.js`, `portal2027-libreta-desglose.js`).
4. Abrir la libreta → «Partes» → escribir los 4 porcentajes → Guardar.
5. En «Asistencia» o «Comportamiento» pulsar «Traer asistencia y comportamiento de la semana».

Para deshacer: `supabase/migrations/REVERTIR_0151_apreciacion_ponderada.sql`. No borra registros ni notas.

## Pruebas hechas
Cálculo probado en un Postgres 16 de prueba con tablas simplificadas (porcentajes que no suman 100, parte vacía, escritura antigua corregida por el disparador, nota manual, asistencia/comportamiento por separado, repetición sin cambios). La página se probó en Chromium con una base simulada. **No se probó contra el Supabase real.**
