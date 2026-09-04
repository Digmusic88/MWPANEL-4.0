-- Intervalos horarios canónicos por sesión.
--
-- Migración expand/contract compatible con el escritor legacy:
--   * startTime/endTime se copian desde time_slots para todas las filas.
--   * timeSlotId queda como ancla opcional de rejilla, no como duración.
--   * triggers temporales de compatibilidad permiten que una versión anterior
--     siga insertando solo timeSlotId durante un despliegue escalonado.
--   * ninguna fila se corrige o elimina silenciosamente.

BEGIN;

SELECT pg_advisory_xact_lock(hashtext('mw:academic-session-clock-times'));

ALTER TABLE schedule_sessions
  ADD COLUMN IF NOT EXISTS "startTime" time without time zone,
  ADD COLUMN IF NOT EXISTS "endTime" time without time zone;

ALTER TABLE schedule_session_exceptions
  ADD COLUMN IF NOT EXISTS "replacementStartTime" time without time zone,
  ADD COLUMN IF NOT EXISTS "replacementEndTime" time without time zone;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM schedule_sessions
     WHERE ("startTime" IS NULL) <> ("endTime" IS NULL)
  ) THEN
    RAISE EXCEPTION
      'Backfill bloqueado: hay una sesión con un intervalo canónico parcial';
  END IF;
  IF EXISTS (
    SELECT 1 FROM schedule_session_exceptions
     WHERE ("replacementStartTime" IS NULL) <> ("replacementEndTime" IS NULL)
  ) THEN
    RAISE EXCEPTION
      'Backfill bloqueado: hay una excepción con un intervalo canónico parcial';
  END IF;
END $$;

-- Snapshot inicial: cambiar posteriormente una franja no altera la duración
-- histórica de las sesiones que ya existían.
UPDATE schedule_sessions session
   SET "startTime" = slot."startTime",
       "endTime" = slot."endTime"
  FROM time_slots slot
 WHERE session."timeSlotId" = slot.id
   AND session."startTime" IS NULL
   AND session."endTime" IS NULL;

UPDATE schedule_session_exceptions exception_row
   SET "replacementStartTime" = slot."startTime",
       "replacementEndTime" = slot."endTime"
  FROM time_slots slot
 WHERE exception_row."replacementTimeSlotId" = slot.id
   AND exception_row."replacementStartTime" IS NULL
   AND exception_row."replacementEndTime" IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM schedule_sessions
     WHERE "startTime" IS NULL OR "endTime" IS NULL
  ) THEN
    RAISE EXCEPTION
      'Backfill horario incompleto: existe una sesión sin franja legacy resoluble';
  END IF;

  IF EXISTS (
    SELECT 1 FROM schedule_sessions
     WHERE "endTime" <= "startTime"
        OR "endTime" - "startTime" < interval '15 minutes'
        OR "endTime" - "startTime" > interval '12 hours'
        OR extract(second FROM "startTime") <> 0
        OR extract(second FROM "endTime") <> 0
  ) THEN
    RAISE EXCEPTION
      'Hay sesiones legacy fuera del rango seguro o que no están expresadas al minuto exacto';
  END IF;

  IF EXISTS (
    SELECT 1 FROM schedule_session_exceptions
     WHERE ("replacementStartTime" IS NULL) <> ("replacementEndTime" IS NULL)
        OR (
          "replacementStartTime" IS NOT NULL
          AND (
            "replacementEndTime" <= "replacementStartTime"
            OR "replacementEndTime" - "replacementStartTime" < interval '15 minutes'
            OR "replacementEndTime" - "replacementStartTime" > interval '12 hours'
            OR extract(second FROM "replacementStartTime") <> 0
            OR extract(second FROM "replacementEndTime") <> 0
          )
        )
  ) THEN
    RAISE EXCEPTION 'Hay excepciones con un intervalo alternativo inválido';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION academic_fill_legacy_session_clock()
RETURNS trigger AS $$
DECLARE
  legacy_start time without time zone;
  legacy_end time without time zone;
  old_slot_start time without time zone;
  old_slot_end time without time zone;
BEGIN
  IF (NEW."startTime" IS NULL) <> (NEW."endTime" IS NULL) THEN
    RAISE EXCEPTION 'startTime y endTime deben indicarse juntos';
  END IF;

  IF TG_OP = 'INSERT' AND NEW."startTime" IS NULL THEN
    IF NEW."timeSlotId" IS NULL THEN
      RAISE EXCEPTION 'La sesión necesita horas canónicas o una franja legacy';
    END IF;
    SELECT "startTime", "endTime"
      INTO legacy_start, legacy_end
      FROM time_slots
     WHERE id = NEW."timeSlotId";
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La franja legacy de la sesión no existe';
    END IF;
    NEW."startTime" := legacy_start;
    NEW."endTime" := legacy_end;
  ELSIF TG_OP = 'UPDATE'
    AND NEW."timeSlotId" IS DISTINCT FROM OLD."timeSlotId"
    AND NEW."startTime" IS NOT DISTINCT FROM OLD."startTime"
    AND NEW."endTime" IS NOT DISTINCT FROM OLD."endTime"
    AND OLD."timeSlotId" IS NOT NULL
    AND NEW."timeSlotId" IS NOT NULL
  THEN
    -- Solo emula el PATCH antiguo si la fila seguía representando exactamente
    -- su franja anterior. Una sesión con horas libres nunca se recalcula.
    SELECT "startTime", "endTime"
      INTO old_slot_start, old_slot_end
      FROM time_slots
     WHERE id = OLD."timeSlotId";
    IF OLD."startTime" = old_slot_start AND OLD."endTime" = old_slot_end THEN
      SELECT "startTime", "endTime"
        INTO legacy_start, legacy_end
        FROM time_slots
       WHERE id = NEW."timeSlotId";
      IF NOT FOUND THEN
        RAISE EXCEPTION 'La nueva franja legacy de la sesión no existe';
      END IF;
      NEW."startTime" := legacy_start;
      NEW."endTime" := legacy_end;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_academic_fill_legacy_session_clock
  ON schedule_sessions;
CREATE TRIGGER trg_academic_fill_legacy_session_clock
BEFORE INSERT OR UPDATE OF "timeSlotId", "startTime", "endTime"
ON schedule_sessions
FOR EACH ROW EXECUTE FUNCTION academic_fill_legacy_session_clock();

CREATE OR REPLACE FUNCTION academic_fill_legacy_exception_clock()
RETURNS trigger AS $$
DECLARE
  legacy_start time without time zone;
  legacy_end time without time zone;
BEGIN
  IF (NEW."replacementStartTime" IS NULL)
     <> (NEW."replacementEndTime" IS NULL) THEN
    RAISE EXCEPTION
      'replacementStartTime y replacementEndTime deben indicarse juntos';
  END IF;

  IF NEW."replacementStartTime" IS NULL
     AND NEW."replacementTimeSlotId" IS NOT NULL THEN
    SELECT "startTime", "endTime"
      INTO legacy_start, legacy_end
      FROM time_slots
     WHERE id = NEW."replacementTimeSlotId";
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La franja legacy de la excepción no existe';
    END IF;
    NEW."replacementStartTime" := legacy_start;
    NEW."replacementEndTime" := legacy_end;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_academic_fill_legacy_exception_clock
  ON schedule_session_exceptions;
CREATE TRIGGER trg_academic_fill_legacy_exception_clock
BEFORE INSERT OR UPDATE OF
  "replacementTimeSlotId", "replacementStartTime", "replacementEndTime"
ON schedule_session_exceptions
FOR EACH ROW EXECUTE FUNCTION academic_fill_legacy_exception_clock();

ALTER TABLE schedule_sessions
  ALTER COLUMN "startTime" SET NOT NULL,
  ALTER COLUMN "endTime" SET NOT NULL,
  ALTER COLUMN "timeSlotId" DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'schedule_sessions'::regclass
       AND conname = 'chk_schedule_session_clock_interval'
  ) THEN
    ALTER TABLE schedule_sessions
      ADD CONSTRAINT chk_schedule_session_clock_interval CHECK (
        "endTime" > "startTime"
        AND "endTime" - "startTime" >= interval '15 minutes'
        AND "endTime" - "startTime" <= interval '12 hours'
        AND extract(second FROM "startTime") = 0
        AND extract(second FROM "endTime") = 0
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'schedule_session_exceptions'::regclass
       AND conname = 'chk_schedule_exception_clock_pair'
  ) THEN
    ALTER TABLE schedule_session_exceptions
      ADD CONSTRAINT chk_schedule_exception_clock_pair CHECK (
        ("replacementStartTime" IS NULL AND "replacementEndTime" IS NULL)
        OR
        ("replacementStartTime" IS NOT NULL AND "replacementEndTime" IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'schedule_session_exceptions'::regclass
       AND conname = 'chk_schedule_exception_clock_interval'
  ) THEN
    ALTER TABLE schedule_session_exceptions
      ADD CONSTRAINT chk_schedule_exception_clock_interval CHECK (
        "replacementStartTime" IS NULL
        OR (
          "replacementEndTime" > "replacementStartTime"
          AND "replacementEndTime" - "replacementStartTime" >= interval '15 minutes'
          AND "replacementEndTime" - "replacementStartTime" <= interval '12 hours'
          AND extract(second FROM "replacementStartTime") = 0
          AND extract(second FROM "replacementEndTime") = 0
        )
      );
  END IF;
END $$;

-- Las horas, y no la franja nullable, definen ahora la forma de una serie.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM schedule_sessions
     WHERE status <> 'archived'
     GROUP BY
       "subjectAssignmentId", "dayOfWeek", "startTime", "endTime",
       "academicYearId", "startDate", "endDate", "recurrenceType",
       "weekParity", "occurrenceDate"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'No puede crearse la unicidad canónica: existen series horarias duplicadas';
  END IF;
END $$;

DROP INDEX IF EXISTS uq_schedule_sessions_series_shape;
CREATE UNIQUE INDEX uq_schedule_sessions_series_shape
  ON schedule_sessions (
    "subjectAssignmentId", "dayOfWeek", "startTime", "endTime",
    "academicYearId", "startDate", "endDate", "recurrenceType",
    "weekParity", "occurrenceDate"
  ) NULLS NOT DISTINCT
  WHERE status <> 'archived';

CREATE INDEX IF NOT EXISTS idx_schedule_sessions_conflict_clock
  ON schedule_sessions (
    "academicYearId", "dayOfWeek", "startTime", "endTime",
    "startDate", "endDate", status
  );

INSERT INTO migrations (timestamp, name)
SELECT 1793000001000, 'AcademicSessionCanonicalClockTimes1793000001000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE timestamp = 1793000001000
);

COMMIT;
