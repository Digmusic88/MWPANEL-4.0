-- Campos personalizados de centro en la ficha del alumno (Prompt 3, Pieza 1)
-- Idempotente: CREATE TABLE IF NOT EXISTS + INSERT con NOT EXISTS.

CREATE TABLE IF NOT EXISTS "custom_field_definitions" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "key" character varying(100) NOT NULL,
  "name" character varying(255) NOT NULL,
  "description" text,
  "dataType" character varying(20) NOT NULL DEFAULT 'text',
  "options" jsonb,
  "isSensitive" boolean NOT NULL DEFAULT false,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "PK_custom_field_definitions" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_custom_field_definitions_key" UNIQUE ("key")
);

CREATE TABLE IF NOT EXISTS "student_custom_field_values" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "studentId" uuid NOT NULL,
  "fieldDefinitionId" uuid NOT NULL,
  "value" text,
  "updatedBy" uuid,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "PK_student_custom_field_values" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_scfv_student_field" UNIQUE ("studentId", "fieldDefinitionId"),
  CONSTRAINT "FK_scfv_student" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE,
  CONSTRAINT "FK_scfv_field" FOREIGN KEY ("fieldDefinitionId") REFERENCES "custom_field_definitions"("id") ON DELETE CASCADE,
  CONSTRAINT "FK_scfv_updated_by" FOREIGN KEY ("updatedBy") REFERENCES "users"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "IDX_scfv_student" ON "student_custom_field_values" ("studentId");

INSERT INTO migrations (timestamp, name)
SELECT 1791700000000, 'CreateStudentCustomFields1791700000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'CreateStudentCustomFields1791700000000'
);
