-- Verificación read-only posterior al núcleo de organización académica.
-- No devuelve datos personales: únicamente aborta ante una invariante rota y
-- emite conteos agregados aptos para el acta técnica de la migración.

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

DO $$
DECLARE
  required_columns integer;
  required_constraints integer;
  required_indexes integer;
  required_triggers integer;
BEGIN
  IF current_setting('server_version_num')::integer < 150000 THEN
    RAISE EXCEPTION 'La organización académica requiere PostgreSQL 15 o posterior';
  END IF;

  IF to_regclass('public.attendance_session_records') IS NULL THEN
    RAISE EXCEPTION 'Falta public.attendance_session_records';
  END IF;

  SELECT count(*) INTO required_columns
  FROM information_schema.columns
  WHERE table_schema = current_schema()
    AND table_name = 'attendance_session_records'
    AND is_nullable = 'NO'
    AND column_name IN (
      'occurrenceStartTime', 'occurrenceEndTime', 'occurrenceClassroomId',
      'occurrenceTimezone', 'responsibleTeacherIds'
    );
  IF required_columns <> 5 THEN
    RAISE EXCEPTION 'Faltan columnas NOT NULL del snapshot de asistencia (%)', required_columns;
  END IF;

  SELECT count(*) INTO required_constraints
  FROM pg_constraint
  WHERE convalidated
    AND (
      (conrelid = 'schedule_sessions'::regclass
       AND conname IN (
         'fk_schedule_session_group_year',
         'chk_schedule_session_timezone'
       ))
      OR
      (conrelid = 'attendance_session_records'::regclass
       AND conname IN (
         'uq_attendance_session_occurrence',
         'chk_attendance_session_effective_window',
         'chk_attendance_session_responsible_teachers',
         'fk_attendance_occurrence_classroom',
         'fk_attendance_session_context'
       ))
    );
  IF required_constraints <> 7 THEN
    RAISE EXCEPTION 'Faltan constraints validadas de asistencia (%)', required_constraints;
  END IF;

  SELECT count(*) INTO required_indexes
  FROM pg_class
  WHERE oid IN (
    to_regclass('uq_subject_assignments_academic_context'),
    to_regclass('uq_schedule_sessions_attendance_context'),
    to_regclass('uq_schedule_session_added_occurrence_active'),
    to_regclass('idx_attendance_session_occurrence_roster'),
    to_regclass('idx_attendance_session_responsible_teachers_gin')
  );
  IF required_indexes <> 5 THEN
    RAISE EXCEPTION 'Faltan índices de integridad/rendimiento de asistencia (%)', required_indexes;
  END IF;

  SELECT count(*) INTO required_triggers
  FROM pg_trigger
  WHERE (
      (tgrelid = 'attendance_session_records'::regclass
       AND tgname = 'trg_attendance_session_context_immutable')
      OR
      (tgrelid = 'teachers'::regclass
       AND tgname = 'trg_teacher_attendance_history_restrict')
    )
    AND tgenabled <> 'D'
    AND NOT tgisinternal;
  IF required_triggers <> 2 THEN
    RAISE EXCEPTION 'Los triggers de integridad histórica no están activos (%)', required_triggers;
  END IF;

  IF to_regprocedure('academic_uuid_array_is_unique_not_null(uuid[])') IS NULL THEN
    RAISE EXCEPTION 'Falta el validador de docentes responsables';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM schedule_sessions session
    JOIN subject_assignments group_row ON group_row.id = session."subjectAssignmentId"
    WHERE session."academicYearId" IS DISTINCT FROM group_row."academicYearId"
  ) THEN
    RAISE EXCEPTION 'Hay sesiones vinculadas al curso de otro grupo';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM attendance_session_records record
    JOIN schedule_sessions session ON session.id = record."scheduleSessionId"
    WHERE (record."subjectAssignmentId", record."academicYearId")
          IS DISTINCT FROM
          (session."subjectAssignmentId", session."academicYearId")
  ) THEN
    RAISE EXCEPTION 'Hay asistencias cuyo grupo/curso no coincide con la sesión';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM attendance_session_records record
    JOIN academic_years year_row ON year_row.id = record."academicYearId"
    WHERE record."occurrenceDate" < year_row."startDate"
       OR record."occurrenceDate" > year_row."endDate"
  ) THEN
    RAISE EXCEPTION 'Hay asistencias fuera de los límites de su curso académico';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM attendance_session_records record
    WHERE record."occurrenceStartTime" IS NULL
       OR record."occurrenceEndTime" IS NULL
       OR record."occurrenceClassroomId" IS NULL
       OR record."occurrenceTimezone" IS NULL
       OR record."responsibleTeacherIds" IS NULL
       OR NOT academic_uuid_array_is_unique_not_null(record."responsibleTeacherIds")
  ) THEN
    RAISE EXCEPTION 'Hay snapshots efectivos incompletos o inválidos';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM attendance_session_records record
    GROUP BY record."scheduleSessionId", record."occurrenceDate"
    HAVING count(DISTINCT ROW(
      record."subjectAssignmentId", record."academicYearId",
      record."occurrenceStartTime", record."occurrenceEndTime",
      record."occurrenceClassroomId", record."occurrenceTimezone",
      record."responsibleTeacherIds"
    )) > 1
  ) THEN
    RAISE EXCEPTION 'Una ocurrencia contiene más de un contexto histórico';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM attendance_session_records record
    CROSS JOIN LATERAL unnest(record."responsibleTeacherIds") teacher_id
    LEFT JOIN teachers teacher ON teacher.id = teacher_id
    WHERE teacher.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Hay docentes responsables inexistentes en snapshots de asistencia';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM attendance_session_records record
    WHERE NOT EXISTS (
      SELECT 1
      FROM subject_group_memberships membership
      WHERE membership."studentId" = record."studentId"
        AND membership."subjectAssignmentId" = record."subjectAssignmentId"
        AND membership."academicYearId" = record."academicYearId"
        AND membership.status IN ('active', 'ended')
        AND membership."effectiveFrom" <= record."occurrenceDate"
        AND (
          membership."effectiveTo" IS NULL
          OR membership."effectiveTo" > record."occurrenceDate"
        )
    )
  ) THEN
    RAISE EXCEPTION 'Hay asistencias sin pertenencia efectiva al grupo en esa fecha';
  END IF;
END $$;

SELECT 'attendance_session_records' AS metric, count(*)::bigint AS value
FROM attendance_session_records
UNION ALL
SELECT 'session_group_year_mismatches', count(*)::bigint
FROM schedule_sessions session
JOIN subject_assignments group_row ON group_row.id = session."subjectAssignmentId"
WHERE session."academicYearId" IS DISTINCT FROM group_row."academicYearId"
UNION ALL
SELECT 'attendance_context_mismatches', count(*)::bigint
FROM attendance_session_records record
JOIN schedule_sessions session ON session.id = record."scheduleSessionId"
WHERE (record."subjectAssignmentId", record."academicYearId")
      IS DISTINCT FROM
      (session."subjectAssignmentId", session."academicYearId")
UNION ALL
SELECT 'attendance_outside_academic_year', count(*)::bigint
FROM attendance_session_records record
JOIN academic_years year_row ON year_row.id = record."academicYearId"
WHERE record."occurrenceDate" < year_row."startDate"
   OR record."occurrenceDate" > year_row."endDate"
UNION ALL
SELECT 'attendance_missing_effective_membership', count(*)::bigint
FROM attendance_session_records record
WHERE NOT EXISTS (
  SELECT 1
  FROM subject_group_memberships membership
  WHERE membership."studentId" = record."studentId"
    AND membership."subjectAssignmentId" = record."subjectAssignmentId"
    AND membership."academicYearId" = record."academicYearId"
    AND membership.status IN ('active', 'ended')
    AND membership."effectiveFrom" <= record."occurrenceDate"
    AND (
      membership."effectiveTo" IS NULL
      OR membership."effectiveTo" > record."occurrenceDate"
    )
)
UNION ALL
SELECT 'attendance_orphan_teacher_snapshots', count(*)::bigint
FROM attendance_session_records record
CROSS JOIN LATERAL unnest(record."responsibleTeacherIds") teacher_id
LEFT JOIN teachers teacher ON teacher.id = teacher_id
WHERE teacher.id IS NULL
UNION ALL
SELECT 'attendance_ambiguous_occurrence_contexts', count(*)::bigint
FROM (
  SELECT record."scheduleSessionId", record."occurrenceDate"
  FROM attendance_session_records record
  GROUP BY record."scheduleSessionId", record."occurrenceDate"
  HAVING count(DISTINCT ROW(
    record."subjectAssignmentId", record."academicYearId",
    record."occurrenceStartTime", record."occurrenceEndTime",
    record."occurrenceClassroomId", record."occurrenceTimezone",
    record."responsibleTeacherIds"
  )) > 1
) ambiguous;

COMMIT;
