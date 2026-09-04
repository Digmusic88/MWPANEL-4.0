-- Backfill idempotente para ejecutar únicamente después de:
--  1) backup verificado; 2) dry-run revisado; 3) aprobación de las cifras.
-- No se ejecuta automáticamente junto al esquema.

BEGIN;

CREATE TEMP TABLE tmp_legacy_membership_matches ON COMMIT DROP AS
SELECT
  legacy.id AS "sourceRecordId",
  legacy."studentId",
  legacy."teacherId",
  legacy."subjectId",
  legacy."classGroupId",
  legacy."academicYearId",
  candidate.id AS "subjectAssignmentId",
  year."startDate" AS "effectiveFrom",
  count(candidate.id) OVER (PARTITION BY legacy.id) AS "candidateCount"
FROM student_subject_assignments legacy
JOIN academic_years year ON year.id = legacy."academicYearId"
LEFT JOIN subject_assignments candidate
  ON candidate."teacherId" = legacy."teacherId"
 AND candidate."subjectId" = legacy."subjectId"
 AND candidate."classGroupId" = legacy."classGroupId"
 AND candidate."academicYearId" = legacy."academicYearId";

INSERT INTO subject_group_memberships (
  "studentId", "subjectAssignmentId", "academicYearId",
  "effectiveFrom", status, reason, source, "sourceRecordId", "isInferred"
)
SELECT DISTINCT ON ("sourceRecordId")
  "studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
  'active',
  'Pertenencia legacy; fecha de entrada inferida desde el inicio del curso',
  'legacy_student_subject_assignment', "sourceRecordId", true
FROM tmp_legacy_membership_matches
WHERE "candidateCount" = 1 AND "subjectAssignmentId" IS NOT NULL
ORDER BY "sourceRecordId", "subjectAssignmentId"
ON CONFLICT (source, "sourceRecordId") WHERE "sourceRecordId" IS NOT NULL DO NOTHING;

-- Proyección de compatibilidad para los módulos legacy (calificaciones,
-- recursos y horarios). La fuente de verdad sigue siendo
-- subject_group_memberships; esta tabla solo conserva el roster activo.
INSERT INTO subject_assignment_students ("subjectAssignmentId", "studentId")
SELECT DISTINCT "subjectAssignmentId", "studentId"
FROM tmp_legacy_membership_matches
WHERE "candidateCount" = 1 AND "subjectAssignmentId" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO academic_membership_migration_issues (
  "sourceTable", "sourceRecordId", reason, details
)
SELECT
  'student_subject_assignments', source_row.id,
  CASE WHEN count(matches."subjectAssignmentId") = 0
       THEN 'no_matching_subject_assignment'
       ELSE 'multiple_matching_subject_assignments' END,
  jsonb_build_object(
    'studentId', source_row."studentId",
    'teacherId', source_row."teacherId",
    'subjectId', source_row."subjectId",
    'classGroupId', source_row."classGroupId",
    'academicYearId', source_row."academicYearId",
    'candidateCount', count(matches."subjectAssignmentId")
  )
FROM student_subject_assignments source_row
LEFT JOIN tmp_legacy_membership_matches matches ON matches."sourceRecordId" = source_row.id
GROUP BY source_row.id
HAVING count(matches."subjectAssignmentId") <> 1
ON CONFLICT ("sourceTable", "sourceRecordId") DO UPDATE
SET reason = EXCLUDED.reason, details = EXCLUDED.details;

COMMIT;
