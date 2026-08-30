-- 2026-07-06-curricular-adaptations.sql
-- Tabla `dua_curricular_adaptations` (NO `curricular_adaptations`): ya existe una tabla
-- DORMIDA `curricular_adaptations` (modelo rico DUA de competencies/, migración
-- 1753000000000, sin cablear, 0 filas) con esquema incompatible. Esta es la marca
-- ligera por asignatura×año ("concepto propio nuevo").
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'dua_curricular_adaptations') THEN
    CREATE TABLE dua_curricular_adaptations (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      "studentId" uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      "subjectId" uuid NOT NULL REFERENCES subjects(id),
      "academicYearId" uuid NOT NULL REFERENCES academic_years(id),
      "type" varchar(20) NOT NULL,
      "notes" text,
      "startDate" date,
      "endDate" date,
      "createdBy" uuid,
      "createdAt" timestamp NOT NULL DEFAULT now(),
      "updatedAt" timestamp NOT NULL DEFAULT now()
    );
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "UQ_dua_curricular_adaptation_student_subject_year"
  ON dua_curricular_adaptations ("studentId", "subjectId", "academicYearId");
CREATE INDEX IF NOT EXISTS "IDX_dua_curricular_adaptation_student_year"
  ON dua_curricular_adaptations ("studentId", "academicYearId");
INSERT INTO migrations ("timestamp", name)
  SELECT 1752700000000, 'CreateDuaCurricularAdaptations1752700000000'
  WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE name = 'CreateDuaCurricularAdaptations1752700000000');
