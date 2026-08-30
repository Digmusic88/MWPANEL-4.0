-- Cuaderno Sub-proyecto 3: seguimiento de tareas por asignatura (semáforo verde/
-- naranja/roja), propio de MW Panel — sustituye al semáforo de Academia/Secretaría
-- para la pestaña "Tareas" del cuaderno. Cero impacto en el cálculo de la nota.

CREATE TABLE IF NOT EXISTS "subject_task_records" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "subjectAssignmentId" uuid NOT NULL,
  "studentId" uuid NOT NULL,
  "date" date NOT NULL,
  "level" character varying(10) NOT NULL,
  "notes" text,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "PK_subject_task_records" PRIMARY KEY ("id"),
  CONSTRAINT "UQ_subject_task_records" UNIQUE ("subjectAssignmentId", "studentId", "date"),
  CONSTRAINT "FK_str_subject_assignment" FOREIGN KEY ("subjectAssignmentId") REFERENCES "subject_assignments"("id") ON DELETE CASCADE,
  CONSTRAINT "FK_str_student" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "IDX_str_assignment_date" ON "subject_task_records" ("subjectAssignmentId", "date");

-- Renombrado cosmético de las pestañas "afternoon_tasks" ya existentes (creadas en
-- el Sub-proyecto 1 solo para profesores con Academia). Idempotente: en un segundo
-- pase el WHERE ya no encuentra filas con el nombre antiguo.
UPDATE "gradebook_tabs" SET "name" = 'Tareas' WHERE "type" = 'afternoon_tasks' AND "name" = 'Tareas de tarde';

INSERT INTO migrations (timestamp, name)
SELECT 1791770000000, 'CreateSubjectTasks1791770000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'CreateSubjectTasks1791770000000'
);
