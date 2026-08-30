-- SP-A: nivel flexible por asignatura (capa efectivo-datada) + auditoría
CREATE TABLE IF NOT EXISTS student_subject_level_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "studentId" uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  "subjectId" uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  "academicYearId" uuid NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  "courseId" uuid NOT NULL REFERENCES courses(id),
  "subjectAssignmentId" uuid NULL REFERENCES subject_assignments(id) ON DELETE SET NULL,
  "validFrom" date NOT NULL DEFAULT CURRENT_DATE,
  "validTo" date NULL,
  "createdById" uuid NULL REFERENCES users(id),
  reason text NOT NULL DEFAULT '',
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ssla_student_subject_year
  ON student_subject_level_assignments("studentId","subjectId","academicYearId");
CREATE INDEX IF NOT EXISTS idx_ssla_active
  ON student_subject_level_assignments("studentId","subjectId","validTo");

CREATE TABLE IF NOT EXISTS student_curriculum_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "studentId" uuid NOT NULL,
  "subjectId" uuid NOT NULL,
  "academicYearId" uuid NOT NULL,
  action varchar(32) NOT NULL,
  "oldValue" jsonb NULL,
  "newValue" jsonb NULL,
  reason text NOT NULL DEFAULT '',
  "changedById" uuid NULL REFERENCES users(id),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_scal_student
  ON student_curriculum_audit_log("studentId","subjectId");

-- Registro de migración (timestamp SIN índice único → WHERE NOT EXISTS, no ON CONFLICT)
INSERT INTO migrations (timestamp, name)
SELECT 1791000000000, 'SpAStudentSubjectLevel1791000000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE timestamp = 1791000000000);
