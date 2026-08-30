-- Unifica los colores por defecto de Test Yourself con el diseño verde pastel.
ALTER TABLE custom_tabs ALTER COLUMN color SET DEFAULT '#6D9F83';
ALTER TABLE test_yourself_sections ALTER COLUMN color SET DEFAULT '#6D9F83';

-- Solo transforma el antiguo azul por defecto; conserva cualquier color elegido.
UPDATE custom_tabs SET color = '#6D9F83' WHERE color = '#1890ff';
UPDATE test_yourself_sections SET color = '#6D9F83' WHERE color = '#1890ff';

INSERT INTO migrations (timestamp, name)
SELECT 1791810000000, 'UsePastelGreenTaskDefaults1791810000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'UsePastelGreenTaskDefaults1791810000000'
);
