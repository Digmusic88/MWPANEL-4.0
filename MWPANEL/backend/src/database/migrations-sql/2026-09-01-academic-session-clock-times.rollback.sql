-- Rollback protegido de las horas canónicas.
-- Se niega a continuar si una sesión o excepción ya no puede representarse
-- exactamente mediante su timeSlotId legacy; nunca trunca intervalos libres.

BEGIN;

SELECT pg_advisory_xact_lock(hashtext('mw:academic-session-clock-times'));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM schedule_sessions session
      LEFT JOIN time_slots slot ON slot.id = session."timeSlotId"
     WHERE slot.id IS NULL
        OR session."startTime" IS DISTINCT FROM slot."startTime"
        OR session."endTime" IS DISTINCT FROM slot."endTime"
  ) THEN
    RAISE EXCEPTION
      'Rollback bloqueado: hay sesiones con horas libres no representables por su franja legacy';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM schedule_session_exceptions exception_row
      LEFT JOIN time_slots slot ON slot.id = exception_row."replacementTimeSlotId"
     WHERE exception_row."replacementStartTime" IS NOT NULL
       AND (
         slot.id IS NULL
         OR exception_row."replacementStartTime" IS DISTINCT FROM slot."startTime"
         OR exception_row."replacementEndTime" IS DISTINCT FROM slot."endTime"
       )
  ) THEN
    RAISE EXCEPTION
      'Rollback bloqueado: hay excepciones con horas libres no representables por su franja legacy';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM schedule_sessions
     WHERE status <> 'archived'
     GROUP BY
       "subjectAssignmentId", "dayOfWeek", "timeSlotId", "academicYearId",
       "startDate", "endDate", "recurrenceType", "weekParity", "occurrenceDate"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Rollback bloqueado: la unicidad legacy colisionaría entre series existentes';
  END IF;
END $$;

DROP INDEX IF EXISTS idx_schedule_sessions_conflict_clock;
DROP INDEX IF EXISTS uq_schedule_sessions_series_shape;
CREATE UNIQUE INDEX uq_schedule_sessions_series_shape
  ON schedule_sessions (
    "subjectAssignmentId", "dayOfWeek", "timeSlotId", "academicYearId",
    "startDate", "endDate", "recurrenceType", "weekParity", "occurrenceDate"
  ) NULLS NOT DISTINCT
  WHERE status <> 'archived';

DROP TRIGGER IF EXISTS trg_academic_fill_legacy_session_clock
  ON schedule_sessions;
DROP TRIGGER IF EXISTS trg_academic_fill_legacy_exception_clock
  ON schedule_session_exceptions;
DROP FUNCTION IF EXISTS academic_fill_legacy_session_clock();
DROP FUNCTION IF EXISTS academic_fill_legacy_exception_clock();

ALTER TABLE schedule_sessions
  DROP CONSTRAINT IF EXISTS chk_schedule_session_clock_interval,
  ALTER COLUMN "timeSlotId" SET NOT NULL,
  DROP COLUMN IF EXISTS "endTime",
  DROP COLUMN IF EXISTS "startTime";

ALTER TABLE schedule_session_exceptions
  DROP CONSTRAINT IF EXISTS chk_schedule_exception_clock_interval,
  DROP CONSTRAINT IF EXISTS chk_schedule_exception_clock_pair,
  DROP COLUMN IF EXISTS "replacementEndTime",
  DROP COLUMN IF EXISTS "replacementStartTime";

DELETE FROM migrations WHERE timestamp = 1793000001000;

COMMIT;
