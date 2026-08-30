-- B1: agrupaciones de asignatura (nombre + membresía explícita de alumnos)
ALTER TABLE subject_assignments ADD COLUMN IF NOT EXISTS name varchar(160);

CREATE TABLE IF NOT EXISTS subject_assignment_students (
  "subjectAssignmentId" uuid NOT NULL REFERENCES subject_assignments(id) ON DELETE CASCADE,
  "studentId" uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  PRIMARY KEY ("subjectAssignmentId", "studentId")
);
CREATE INDEX IF NOT EXISTS idx_subject_assignment_students_student
  ON subject_assignment_students("studentId");

-- Registro de migración (timestamp SIN índice único → WHERE NOT EXISTS)
INSERT INTO migrations (timestamp, name)
SELECT 1792000000000, 'AddSubjectGroups1792000000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE timestamp = 1792000000000);
