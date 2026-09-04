-- Verificación read-only, sin datos personales, de las horas canónicas.

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

DO $$
DECLARE
  required_session_columns integer;
  required_exception_columns integer;
  required_constraints integer;
  required_triggers integer;
  series_index_definition text;
BEGIN
  SELECT count(*) INTO required_session_columns
    FROM information_schema.columns
   WHERE table_schema = current_schema()
     AND table_name = 'schedule_sessions'
     AND column_name IN ('startTime', 'endTime')
     AND is_nullable = 'NO'
     AND data_type = 'time without time zone';
  IF required_session_columns <> 2 THEN
    RAISE EXCEPTION 'Faltan horas canónicas NOT NULL en schedule_sessions (%)',
      required_session_columns;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'schedule_sessions'
       AND column_name = 'timeSlotId'
       AND is_nullable = 'YES'
  ) THEN
    RAISE EXCEPTION 'timeSlotId no es un ancla legacy nullable';
  END IF;

  SELECT count(*) INTO required_exception_columns
    FROM information_schema.columns
   WHERE table_schema = current_schema()
     AND table_name = 'schedule_session_exceptions'
     AND column_name IN ('replacementStartTime', 'replacementEndTime')
     AND data_type = 'time without time zone';
  IF required_exception_columns <> 2 THEN
    RAISE EXCEPTION 'Faltan horas canónicas en las excepciones (%)',
      required_exception_columns;
  END IF;

  SELECT count(*) INTO required_constraints
    FROM pg_constraint
   WHERE convalidated
     AND (
       (conrelid = 'schedule_sessions'::regclass
        AND conname = 'chk_schedule_session_clock_interval')
       OR
       (conrelid = 'schedule_session_exceptions'::regclass
        AND conname IN (
          'chk_schedule_exception_clock_pair',
          'chk_schedule_exception_clock_interval'
        ))
     );
  IF required_constraints <> 3 THEN
    RAISE EXCEPTION 'Faltan constraints horarias validadas (%)',
      required_constraints;
  END IF;

  SELECT count(*) INTO required_triggers
    FROM pg_trigger
   WHERE tgname IN (
       'trg_academic_fill_legacy_session_clock',
       'trg_academic_fill_legacy_exception_clock'
     )
     AND tgenabled <> 'D'
     AND NOT tgisinternal;
  IF required_triggers <> 2 THEN
    RAISE EXCEPTION 'Los triggers de compatibilidad legacy no están activos (%)',
      required_triggers;
  END IF;

  SELECT pg_get_indexdef(to_regclass('uq_schedule_sessions_series_shape'))
    INTO series_index_definition;
  IF series_index_definition IS NULL
     OR position('"startTime"' IN series_index_definition) = 0
     OR position('"endTime"' IN series_index_definition) = 0
     OR position('"timeSlotId"' IN series_index_definition) > 0 THEN
    RAISE EXCEPTION 'El índice único de series no usa el intervalo canónico';
  END IF;

  IF to_regclass('idx_schedule_sessions_conflict_clock') IS NULL THEN
    RAISE EXCEPTION 'Falta el índice de búsqueda de conflictos por intervalo';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM migrations
     WHERE timestamp = 1793000001000
       AND name = 'AcademicSessionCanonicalClockTimes1793000001000'
  ) THEN
    RAISE EXCEPTION 'Falta el registro idempotente de la migración horaria';
  END IF;

  IF EXISTS (
    SELECT 1 FROM schedule_sessions
     WHERE "startTime" IS NULL OR "endTime" IS NULL
        OR "endTime" <= "startTime"
        OR "endTime" - "startTime" < interval '15 minutes'
        OR "endTime" - "startTime" > interval '12 hours'
        OR extract(second FROM "startTime") <> 0
        OR extract(second FROM "endTime") <> 0
  ) THEN
    RAISE EXCEPTION 'Hay sesiones con intervalo canónico inválido';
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
    RAISE EXCEPTION 'Hay excepciones con intervalo canónico inválido';
  END IF;
END $$;

SELECT 'schedule_sessions_total' AS metric, count(*)::bigint AS value
  FROM schedule_sessions
UNION ALL
SELECT 'schedule_sessions_free_interval', count(*)::bigint
  FROM schedule_sessions session
  LEFT JOIN time_slots slot ON slot.id = session."timeSlotId"
 WHERE slot.id IS NULL
    OR session."startTime" IS DISTINCT FROM slot."startTime"
    OR session."endTime" IS DISTINCT FROM slot."endTime"
UNION ALL
SELECT 'schedule_session_invalid_intervals', count(*)::bigint
  FROM schedule_sessions
 WHERE "endTime" <= "startTime"
    OR "endTime" - "startTime" < interval '15 minutes'
    OR "endTime" - "startTime" > interval '12 hours'
    OR extract(second FROM "startTime") <> 0
    OR extract(second FROM "endTime") <> 0
UNION ALL
SELECT 'schedule_exception_custom_intervals', count(*)::bigint
  FROM schedule_session_exceptions
 WHERE "replacementStartTime" IS NOT NULL
UNION ALL
SELECT 'schedule_exception_invalid_intervals', count(*)::bigint
  FROM schedule_session_exceptions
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
    );

COMMIT;
