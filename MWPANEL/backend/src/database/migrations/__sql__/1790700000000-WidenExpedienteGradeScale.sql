-- SP-4B2 · Ensanchar escala del expediente decimal(4,2) -> decimal(5,2)
-- Idempotente: ALTER TYPE repetible sin daño; el INSERT usa NOT EXISTS.
-- APLICAR ANTES DE REPOBLAR (un numericValue 0-100 desbordaría decimal(4,2)).

ALTER TABLE "academic_record_entries" ALTER COLUMN "numericValue" TYPE numeric(5,2);
ALTER TABLE "academic_records" ALTER COLUMN "finalGPA" TYPE numeric(5,2);

INSERT INTO migrations (timestamp, name)
SELECT 1790700000000, 'WidenExpedienteGradeScale1790700000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'WidenExpedienteGradeScale1790700000000'
);
