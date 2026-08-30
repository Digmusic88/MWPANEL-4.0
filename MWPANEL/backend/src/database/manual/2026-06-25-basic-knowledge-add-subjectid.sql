-- 2026-06-25 · Aditivo · Anclar los saberes básicos al ÁREA (subject) en Infantil.
-- IDEMPOTENTE. Aplicar SOLO tras BACKUP. basic_knowledge está vacía en prod (0 filas).
-- Nota: basic_knowledge."specificCompetencyId" YA es nullable en la BD; aquí solo
-- añadimos "subjectId" + FK + índice, en el estilo del SQL de reconciliación (identificadores
-- camelCase entre comillas, ADD COLUMN IF NOT EXISTS, DROP/ADD CONSTRAINT para FKs).
BEGIN;

ALTER TABLE basic_knowledge ADD COLUMN IF NOT EXISTS "subjectId" uuid;

-- Asegura que los saberes anclados al ÁREA puedan tener specificCompetencyId NULL (no-op si ya es nullable).
ALTER TABLE basic_knowledge ALTER COLUMN "specificCompetencyId" DROP NOT NULL;

ALTER TABLE basic_knowledge DROP CONSTRAINT IF EXISTS "FK_bk_subject";
ALTER TABLE basic_knowledge ADD CONSTRAINT "FK_bk_subject"
  FOREIGN KEY ("subjectId") REFERENCES subjects(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "IDX_basic_knowledge_subject"
  ON basic_knowledge ("subjectId");

COMMIT;
