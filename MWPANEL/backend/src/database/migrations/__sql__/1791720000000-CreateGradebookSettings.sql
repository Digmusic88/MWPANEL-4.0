-- Cuaderno del Profesor Bloque A: colores/valores condicionales por columna + plantillas por profesor.
-- Idempotente: CREATE TABLE IF NOT EXISTS + INSERT con NOT EXISTS.

CREATE TABLE IF NOT EXISTS "teacher_value_templates" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "teacherId" uuid NOT NULL,
  "name" character varying(255) NOT NULL,
  "ranges" jsonb NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "PK_teacher_value_templates" PRIMARY KEY ("id"),
  CONSTRAINT "FK_tvt_teacher" FOREIGN KEY ("teacherId") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "gradebook_column_settings" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "columnType" character varying(10) NOT NULL,
  "columnId" uuid NOT NULL,
  "teacherId" uuid NOT NULL,
  "colorRanges" jsonb,
  "valueTemplateId" uuid,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "PK_gradebook_column_settings" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_gcs_column" UNIQUE ("columnType", "columnId", "teacherId"),
  CONSTRAINT "FK_gcs_teacher" FOREIGN KEY ("teacherId") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "FK_gcs_template" FOREIGN KEY ("valueTemplateId") REFERENCES "teacher_value_templates"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "IDX_gcs_column" ON "gradebook_column_settings" ("columnType", "columnId");
CREATE INDEX IF NOT EXISTS "IDX_tvt_teacher" ON "teacher_value_templates" ("teacherId");

INSERT INTO migrations (timestamp, name)
SELECT 1791720000000, 'CreateGradebookSettings1791720000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'CreateGradebookSettings1791720000000'
);
