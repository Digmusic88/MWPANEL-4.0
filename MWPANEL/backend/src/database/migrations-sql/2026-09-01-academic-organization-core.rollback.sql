-- Rollback seguro del núcleo académico.
-- Solo puede ejecutarse antes de introducir datos con la nueva funcionalidad.
-- Si detecta datos, aborta: tras el cutover la reversión correcta es desactivar
-- escritores nuevos y hacer forward-fix, nunca perder historial.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM migrations WHERE timestamp = 1793000002000
  ) THEN
    RAISE EXCEPTION
      'Rollback bloqueado: revierta primero AcademicTransferSourceDecisions1793000002000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM migrations WHERE timestamp = 1793000001000
  ) THEN
    RAISE EXCEPTION
      'Rollback bloqueado: revierta primero AcademicSessionCanonicalClockTimes1793000001000';
  END IF;
END $$;

DO $$
DECLARE
  has_new_data boolean;
  has_new_schedule_semantics boolean;
  has_new_group_semantics boolean;
BEGIN
  SELECT
    EXISTS (SELECT 1 FROM teaching_assignments) OR
    EXISTS (SELECT 1 FROM academic_calendar WHERE "createdByUserId" IS NOT NULL OR "archivedAt" IS NOT NULL) OR
    EXISTS (SELECT 1 FROM subject_group_memberships) OR
    EXISTS (SELECT 1 FROM subject_group_teachers) OR
    EXISTS (SELECT 1 FROM schedule_session_exceptions) OR
    EXISTS (SELECT 1 FROM attendance_session_records) OR
    EXISTS (SELECT 1 FROM academic_transfer_requests) OR
    EXISTS (SELECT 1 FROM academic_conflict_exceptions) OR
    EXISTS (SELECT 1 FROM academic_outbox_events) OR
    EXISTS (SELECT 1 FROM academic_audit_contexts) OR
    EXISTS (SELECT 1 FROM academic_membership_migration_issues)
  INTO has_new_data;

  SELECT EXISTS (
    SELECT 1
    FROM schedule_sessions
    WHERE "recurrenceType" <> 'weekly'
       OR "weekParity" IS NOT NULL
       OR "occurrenceDate" IS NOT NULL
       OR "recurrenceAnchorDate" IS DISTINCT FROM "startDate"
       OR timezone <> 'Europe/Madrid'
       OR status <> 'active'
       OR version <> 1
  ) INTO has_new_schedule_semantics;

  SELECT EXISTS (
    SELECT 1
    FROM subject_assignments
    WHERE "teachingAssignmentId" IS NOT NULL
       OR "organizationStatus" <> 'legacy'
       OR "validFrom" IS NOT NULL
       OR "validTo" IS NOT NULL
       OR "organizationVersion" <> 1
       OR "archivedAt" IS NOT NULL
  ) INTO has_new_group_semantics;

  IF has_new_data OR has_new_schedule_semantics OR has_new_group_semantics THEN
    RAISE EXCEPTION
      'Rollback bloqueado: existen datos o semántica académica nuevos. Use feature flag + forward-fix.';
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_academic_audit_context_immutable ON academic_audit_contexts;
DROP FUNCTION IF EXISTS prevent_academic_audit_context_mutation();

DROP TABLE IF EXISTS academic_membership_migration_issues;
DROP TABLE IF EXISTS academic_audit_contexts;
DROP INDEX IF EXISTS uq_notifications_academic_source_recipient;
ALTER TABLE notifications DROP COLUMN IF EXISTS "sourceEventId";
DROP TABLE IF EXISTS academic_outbox_events;
DROP TABLE IF EXISTS academic_command_idempotency;
DROP TABLE IF EXISTS academic_transfer_requests;

ALTER TABLE subject_group_memberships
  DROP CONSTRAINT IF EXISTS fk_membership_conflict_exception;
DROP TABLE IF EXISTS academic_conflict_exceptions;
DROP TRIGGER IF EXISTS trg_teacher_attendance_history_restrict ON teachers;
DROP FUNCTION IF EXISTS prevent_teacher_deletion_with_session_attendance();
DROP TRIGGER IF EXISTS trg_attendance_session_context_immutable
  ON attendance_session_records;
DROP TABLE IF EXISTS attendance_session_records;
DROP FUNCTION IF EXISTS prevent_attendance_session_context_mutation();
DROP FUNCTION IF EXISTS academic_uuid_array_is_unique_not_null(uuid[]);
DROP TABLE IF EXISTS schedule_session_exceptions;
DROP TABLE IF EXISTS subject_group_memberships;
DROP TABLE IF EXISTS subject_group_teachers;

DROP INDEX IF EXISTS uq_schedule_sessions_series_shape;
DROP INDEX IF EXISTS idx_schedule_sessions_conflict_window;
DROP INDEX IF EXISTS idx_attendance_session_occurrence_roster;

ALTER TABLE schedule_sessions
  DROP CONSTRAINT IF EXISTS fk_schedule_session_group_year;
DROP INDEX IF EXISTS uq_schedule_sessions_attendance_context;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM schedule_sessions
    GROUP BY "subjectAssignmentId", "dayOfWeek", "timeSlotId", "academicYearId"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'No puede restaurarse la unicidad legacy: hay series válidas en periodos diferentes';
  END IF;
END $$;

DO $$
DECLARE
  stored_definition text;
  restored_count integer := 0;
BEGIN
  FOR stored_definition IN
    SELECT jsonb_array_elements_text(value)
    FROM academic_organization_migration_metadata
    WHERE key = 'legacy_schedule_unique_indexes'
  LOOP
    EXECUTE stored_definition;
    restored_count := restored_count + 1;
  END LOOP;
  IF restored_count = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_schedule_sessions_legacy_shape
      ON schedule_sessions ("subjectAssignmentId", "dayOfWeek", "timeSlotId", "academicYearId");
  END IF;
END $$;

ALTER TABLE schedule_sessions
  DROP CONSTRAINT IF EXISTS chk_schedule_session_version,
  DROP CONSTRAINT IF EXISTS chk_schedule_session_timezone,
  DROP CONSTRAINT IF EXISTS chk_schedule_session_status,
  DROP CONSTRAINT IF EXISTS chk_schedule_session_occurrence,
  DROP CONSTRAINT IF EXISTS chk_schedule_session_week_parity,
  DROP CONSTRAINT IF EXISTS chk_schedule_session_recurrence,
  DROP CONSTRAINT IF EXISTS chk_schedule_session_dates,
  DROP COLUMN IF EXISTS version,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS timezone,
  DROP COLUMN IF EXISTS "occurrenceDate",
  DROP COLUMN IF EXISTS "recurrenceAnchorDate",
  DROP COLUMN IF EXISTS "weekParity",
  DROP COLUMN IF EXISTS "recurrenceType";

ALTER TABLE subject_assignments
  DROP CONSTRAINT IF EXISTS fk_subject_assignment_teaching_assignment,
  DROP CONSTRAINT IF EXISTS chk_subject_assignment_org_status,
  DROP CONSTRAINT IF EXISTS chk_subject_assignment_validity,
  DROP CONSTRAINT IF EXISTS chk_subject_assignment_org_version,
  DROP COLUMN IF EXISTS "archivedAt",
  DROP COLUMN IF EXISTS "organizationVersion",
  DROP COLUMN IF EXISTS "validTo",
  DROP COLUMN IF EXISTS "validFrom",
  DROP COLUMN IF EXISTS "organizationStatus",
  DROP COLUMN IF EXISTS "teachingAssignmentId";

DROP INDEX IF EXISTS uq_subject_assignments_academic_context;

DROP INDEX IF EXISTS uq_academic_calendar_active_event;
DROP INDEX IF EXISTS idx_academic_calendar_year_active_date;
ALTER TABLE academic_calendar
  DROP CONSTRAINT IF EXISTS chk_academic_calendar_version,
  DROP COLUMN IF EXISTS "archivedAt",
  DROP COLUMN IF EXISTS "archivedByUserId",
  DROP COLUMN IF EXISTS "createdByUserId",
  DROP COLUMN IF EXISTS version,
  DROP COLUMN IF EXISTS "isActive";

DROP TABLE IF EXISTS teaching_assignment_classrooms;
DROP TABLE IF EXISTS teaching_assignment_time_slots;
DROP TABLE IF EXISTS teaching_assignment_class_groups;
DROP TABLE IF EXISTS teaching_assignments;
DROP TABLE IF EXISTS academic_organization_migration_metadata;

DELETE FROM migrations WHERE timestamp = 1793000000000;

COMMIT;
