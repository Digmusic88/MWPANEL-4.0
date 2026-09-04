-- Migración manual: Cuaderno Docente (Planificación) Fase 1
-- Versión: 1752900000000-CreateSubjectNotebook
-- Tablas nativas de planificación de clases de mañana (espejo de secretaria.notebook_*).

CREATE TABLE IF NOT EXISTS subject_notebook_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "subjectAssignmentId" UUID NOT NULL REFERENCES subject_assignments(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  "sortOrder" INT NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_snb_sections_assignment
  ON subject_notebook_sections("subjectAssignmentId");

CREATE TABLE IF NOT EXISTS subject_notebook_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "subjectAssignmentId" UUID NOT NULL REFERENCES subject_assignments(id) ON DELETE CASCADE,
  "sectionId" UUID NOT NULL REFERENCES subject_notebook_sections(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  content TEXT,
  "isDone" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_snb_entries_section_date UNIQUE ("sectionId", date)
);
CREATE INDEX IF NOT EXISTS idx_snb_entries_assignment_date
  ON subject_notebook_entries("subjectAssignmentId", date);
CREATE INDEX IF NOT EXISTS idx_snb_entries_content_fts
  ON subject_notebook_entries USING GIN (to_tsvector('spanish', COALESCE(content, '')));

-- Registro de migración para no re-ejecutar (idempotente sin depender de constraint)
INSERT INTO migrations (timestamp, name)
SELECT 1752900000000, 'CreateSubjectNotebook1752900000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE timestamp = 1752900000000);

SELECT '✅ Tablas subject_notebook_* creadas' AS result;
