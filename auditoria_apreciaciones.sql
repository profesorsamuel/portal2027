-- Solo lectura: comprueba que cada semana tenga su apreciación correspondiente.
SELECT s.grado,s.seccion,mt.nombre AS materia,p.trimestre_id,p.numero AS semana,p.tema,
 CASE WHEN p.numero=1 THEN 1 WHEN p.numero BETWEEN 2 AND 11 THEN (p.numero/2)*2 ELSE NULL END AS semana_apreciacion_esperada,
 e.semana AS semana_apreciacion_real,
 CASE WHEN p.numero BETWEEN 12 AND 13 THEN CASE WHEN p.evaluacion_id IS NULL THEN 'OK' ELSE 'REVISAR' END
 WHEN p.numero BETWEEN 1 AND 11 AND e.categoria='apreciacion' AND e.eliminada_en IS NULL AND e.asignacion_id=p.asignacion_id AND e.trimestre_id=p.trimestre_id AND e.semana=CASE WHEN p.numero=1 THEN 1 ELSE (p.numero/2)*2 END THEN 'OK' ELSE 'REVISAR' END AS estado
FROM public.portal2027_plan_clases p
JOIN public.portal2027_asignaciones a ON a.id=p.asignacion_id
JOIN public.portal2027_salones s ON s.id=a.salon_id
JOIN public.portal2027_materias mt ON mt.id=a.materia_id
LEFT JOIN public.portal2027_evaluaciones e ON e.id=p.evaluacion_id
WHERE p.eliminada_en IS NULL
ORDER BY s.grado,s.seccion,mt.nombre,p.trimestre_id,p.numero;
