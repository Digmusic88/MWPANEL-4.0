-- Secretaría 049 — versión optimista de bloques de horario.
--
-- Los escritores anteriores siguen siendo compatibles: no están obligados a
-- enviar una versión, pero cada UPDATE incrementa updated_at para que los
-- clientes nuevos puedan rechazar ediciones obsoletas con HTTP 409.
BEGIN;

-- La migración se detiene con un diagnóstico claro antes de crear garantías si
-- hubiera datos históricos incompatibles. No corrige ni trunca horas de forma
-- silenciosa.
DO $$
DECLARE invalid_rows integer;
BEGIN
  SELECT count(*) INTO invalid_rows
    FROM secretaria.schedule_slots
   WHERE weekday NOT BETWEEN 1 AND 7
      OR end_time <= start_time
      OR end_time - start_time < interval '15 minutes'
      OR end_time - start_time > interval '12 hours'
      OR extract(second FROM start_time) <> 0
      OR extract(second FROM end_time) <> 0;
  IF invalid_rows > 0 THEN
    RAISE EXCEPTION
      'No se puede aplicar Secretaría 049: % franjas incumplen día, HH:mm o duración 15 min–12 h',
      invalid_rows;
  END IF;
END $$;

ALTER TABLE secretaria.schedule_slots
  ADD COLUMN IF NOT EXISTS updated_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid='secretaria.schedule_slots'::regclass
       AND conname='ck_schedule_slots_weekday'
  ) THEN
    ALTER TABLE secretaria.schedule_slots
      ADD CONSTRAINT ck_schedule_slots_weekday CHECK (weekday BETWEEN 1 AND 7);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid='secretaria.schedule_slots'::regclass
       AND conname='ck_schedule_slots_interval'
  ) THEN
    ALTER TABLE secretaria.schedule_slots
      ADD CONSTRAINT ck_schedule_slots_interval CHECK (
        end_time > start_time
        AND end_time - start_time >= interval '15 minutes'
        AND end_time - start_time <= interval '12 hours'
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid='secretaria.schedule_slots'::regclass
       AND conname='ck_schedule_slots_minute_precision'
  ) THEN
    ALTER TABLE secretaria.schedule_slots
      ADD CONSTRAINT ck_schedule_slots_minute_precision CHECK (
        extract(second FROM start_time) = 0
        AND extract(second FROM end_time) = 0
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION secretaria.fn_bump_schedule_slot_updated_at()
RETURNS trigger AS $$
BEGIN
  -- clock_timestamp (no el inicio fijo de la transacción) y el incremento
  -- mínimo garantizan que dos UPDATE muy próximos nunca compartan versión.
  NEW.updated_at := GREATEST(
    clock_timestamp()::timestamptz(3),
    OLD.updated_at + interval '1 millisecond'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_bump_schedule_slot_updated_at ON secretaria.schedule_slots;
CREATE TRIGGER trg_bump_schedule_slot_updated_at
  BEFORE UPDATE ON secretaria.schedule_slots
  FOR EACH ROW EXECUTE FUNCTION secretaria.fn_bump_schedule_slot_updated_at();

COMMENT ON COLUMN secretaria.schedule_slots.updated_at IS
  'Versión de milisegundos para control optimista; se actualiza también para escritores legacy.';

-- Verificación integrada: aborta la misma transacción si falta alguna garantía.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema='secretaria' AND table_name='schedule_slots'
       AND column_name='updated_at' AND datetime_precision=3
  ) THEN
    RAISE EXCEPTION 'Verificación 049 fallida: updated_at(3) no existe';
  END IF;
  IF (
    SELECT count(*) FROM pg_constraint
     WHERE conrelid='secretaria.schedule_slots'::regclass
       AND conname IN (
         'ck_schedule_slots_weekday',
         'ck_schedule_slots_interval',
         'ck_schedule_slots_minute_precision'
       )
  ) <> 3 THEN
    RAISE EXCEPTION 'Verificación 049 fallida: faltan restricciones de horario';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgrelid='secretaria.schedule_slots'::regclass
       AND tgname='trg_bump_schedule_slot_updated_at'
       AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Verificación 049 fallida: falta el trigger de versión';
  END IF;
END $$;

COMMIT;
