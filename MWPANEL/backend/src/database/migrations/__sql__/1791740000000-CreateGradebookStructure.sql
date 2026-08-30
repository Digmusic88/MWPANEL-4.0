-- Cuaderno Sub-proyecto 1: estructura Pestaña->Columna sobre el cuaderno (subjectAssignment).
-- NO confundir con custom_tabs (carpetas de Test Yourself por profesor, concepto distinto, no tocar).
-- Idempotente: CREATE TABLE/INDEX IF NOT EXISTS, ALTER TABLE con guarda de columna existente.

CREATE TABLE IF NOT EXISTS "gradebook_tabs" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "subjectAssignmentId" uuid NOT NULL,
  "name" character varying(255) NOT NULL,
  "type" character varying(20) NOT NULL DEFAULT 'evaluation',
  "weight" numeric(5,2),
  "sortOrder" integer NOT NULL DEFAULT 0,
  "isDefault" boolean NOT NULL DEFAULT false,
  "isDeletable" boolean NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "PK_gradebook_tabs" PRIMARY KEY ("id"),
  CONSTRAINT "FK_gt_subject_assignment" FOREIGN KEY ("subjectAssignmentId") REFERENCES "subject_assignments"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "gradebook_categories" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "tabId" uuid NOT NULL,
  "name" character varying(255) NOT NULL,
  "calculationMode" character varying(20),
  "weight" numeric(5,2),
  "sortOrder" integer NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "PK_gradebook_categories" PRIMARY KEY ("id"),
  CONSTRAINT "FK_gc_tab" FOREIGN KEY ("tabId") REFERENCES "gradebook_tabs"("id") ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS "IDX_gt_subject_assignment" ON "gradebook_tabs" ("subjectAssignmentId");
CREATE INDEX IF NOT EXISTS "IDX_gc_tab" ON "gradebook_categories" ("tabId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='activities' AND column_name='category_id') THEN
    ALTER TABLE "activities" ADD COLUMN "category_id" uuid;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_activities_category') THEN
    ALTER TABLE "activities" ADD CONSTRAINT "FK_activities_category" FOREIGN KEY ("category_id") REFERENCES "gradebook_categories"("id") ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='tasks' AND column_name='categoryId') THEN
    ALTER TABLE "tasks" ADD COLUMN "categoryId" uuid;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_tasks_category') THEN
    ALTER TABLE "tasks" ADD CONSTRAINT "FK_tasks_category" FOREIGN KEY ("categoryId") REFERENCES "gradebook_categories"("id") ON DELETE SET NULL;
  END IF;
END $$;

INSERT INTO migrations (timestamp, name)
SELECT 1791740000000, 'CreateGradebookStructure1791740000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'CreateGradebookStructure1791740000000'
);
