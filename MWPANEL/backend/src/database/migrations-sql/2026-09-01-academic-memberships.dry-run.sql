-- Simulación exclusivamente: no deja ninguna escritura persistida.
-- Requiere que el esquema 2026-09-01-academic-organization-core.sql exista.
-- En el estado auditado debe informar 103 deterministas y 18 ambiguas.

BEGIN;

CREATE TEMP TABLE tmp_legacy_membership_matches ON COMMIT DROP AS
SELECT
  legacy.id AS "sourceRecordId",
  legacy."studentId",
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

CREATE TEMP TABLE tmp_deterministic_memberships ON COMMIT DROP AS
SELECT DISTINCT ON ("sourceRecordId")
  "sourceRecordId", "studentId", "academicYearId", "subjectAssignmentId", "effectiveFrom"
FROM tmp_legacy_membership_matches
WHERE "candidateCount" = 1 AND "subjectAssignmentId" IS NOT NULL
ORDER BY "sourceRecordId", "subjectAssignmentId";

CREATE TEMP TABLE tmp_ambiguous_memberships ON COMMIT DROP AS
SELECT
  legacy.id AS "sourceRecordId",
  legacy."studentId",
  legacy."teacherId",
  legacy."subjectId",
  legacy."classGroupId",
  legacy."academicYearId",
  COALESCE(max(matches."candidateCount"), 0)::integer AS "candidateCount"
FROM student_subject_assignments legacy
LEFT JOIN tmp_legacy_membership_matches matches ON matches."sourceRecordId" = legacy.id
GROUP BY legacy.id;

DELETE FROM tmp_ambiguous_memberships issue
USING tmp_deterministic_memberships deterministic
WHERE deterministic."sourceRecordId" = issue."sourceRecordId";

INSERT INTO subject_group_memberships (
  "studentId", "subjectAssignmentId", "academicYearId",
  "effectiveFrom", status, reason, source, "sourceRecordId", "isInferred"
)
SELECT
  "studentId", "subjectAssignmentId", "academicYearId",
  "effectiveFrom", 'active',
  'Pertenencia legacy; fecha de entrada inferida desde el inicio del curso',
  'legacy_student_subject_assignment', "sourceRecordId", true
FROM tmp_deterministic_memberships
ON CONFLICT (source, "sourceRecordId") WHERE "sourceRecordId" IS NOT NULL DO NOTHING;

-- Simula también la proyección de compatibilidad que siguen leyendo los
-- módulos legacy. Todo queda revertido al final del dry-run.
INSERT INTO subject_assignment_students ("subjectAssignmentId", "studentId")
SELECT DISTINCT "subjectAssignmentId", "studentId"
FROM tmp_deterministic_memberships
ON CONFLICT DO NOTHING;

INSERT INTO academic_membership_migration_issues (
  "sourceTable", "sourceRecordId", reason, details
)
SELECT
  'student_subject_assignments', "sourceRecordId",
  CASE WHEN "candidateCount" = 0 THEN 'no_matching_subject_assignment'
       ELSE 'multiple_matching_subject_assignments' END,
  jsonb_build_object(
    'studentId', "studentId",
    'teacherId', "teacherId",
    'subjectId', "subjectId",
    'classGroupId', "classGroupId",
    'academicYearId', "academicYearId",
    'candidateCount', "candidateCount"
  )
FROM tmp_ambiguous_memberships
ON CONFLICT ("sourceTable", "sourceRecordId") DO NOTHING;

SELECT 'deterministic_memberships' AS metric, count(*)::bigint AS value
FROM tmp_deterministic_memberships
UNION ALL
SELECT 'quarantined_ambiguous', count(*)::bigint
FROM tmp_ambiguous_memberships
UNION ALL
SELECT 'simulated_membership_rows', count(*)::bigint
FROM subject_group_memberships
WHERE source = 'legacy_student_subject_assignment'
UNION ALL
SELECT 'simulated_legacy_roster_rows', count(*)::bigint
FROM subject_assignment_students sas
JOIN tmp_deterministic_memberships deterministic
  ON deterministic."subjectAssignmentId" = sas."subjectAssignmentId"
 AND deterministic."studentId" = sas."studentId"
UNION ALL
SELECT 'simulated_open_issues', count(*)::bigint
FROM academic_membership_migration_issues
WHERE "sourceTable" = 'student_subject_assignments' AND status = 'open';

-- Garantía explícita de simulación: incluso si una consulta anterior falla,
-- no se pretende confirmar nada manualmente.
ROLLBACK;
