-- Cuaderno Sub-proyecto 2: sortOrder puramente organizativo/visual para reordenar
-- ítems dentro de una columna (categoría) del cuaderno. Cero impacto en el cálculo.
-- Idempotente: ALTER TABLE con guarda de columna existente (mismo patrón que category_id).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='activities' AND column_name='sort_order') THEN
    ALTER TABLE "activities" ADD COLUMN "sort_order" integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='tasks' AND column_name='sortOrder') THEN
    ALTER TABLE "tasks" ADD COLUMN "sortOrder" integer NOT NULL DEFAULT 0;
  END IF;
END $$;

INSERT INTO migrations (timestamp, name)
SELECT 1791750000000, 'AddGradebookSortOrder1791750000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'AddGradebookSortOrder1791750000000'
);
