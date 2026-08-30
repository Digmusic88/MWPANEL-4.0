-- Pond3 (ponderación de 3 niveles): sustituye el reparto por tipo (Test Yourself/
-- Tareas/Actividades) por el componente único CUADERNO, calculado con la propia
-- jerarquía Pestaña/Columna/Ítem del profesor. Preserva el peso de Criterios
-- (LOMLOE) tal cual estaba. Idempotente: una fila que ya tenga 'cuaderno' no se
-- vuelve a tocar.

UPDATE grade_configurations
SET weight_configuration = jsonb_build_object(
  'cuaderno', jsonb_build_object(
    'weight', 100 - COALESCE((weight_configuration->'criteria'->>'weight')::numeric, 0),
    'enabled', true,
    'minimumItems', 1,
    'scale', 'numeric_0_100'
  )
) || CASE
  WHEN weight_configuration ? 'criteria'
  THEN jsonb_build_object('criteria', weight_configuration->'criteria')
  ELSE '{}'::jsonb
END
WHERE NOT (weight_configuration ? 'cuaderno');

INSERT INTO migrations (timestamp, name)
SELECT 1791780000000, 'MigrateGradeWeightConfigToCuaderno1791780000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'MigrateGradeWeightConfigToCuaderno1791780000000'
);
