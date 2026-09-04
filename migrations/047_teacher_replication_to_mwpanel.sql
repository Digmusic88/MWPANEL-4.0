-- Secretaría 047 — réplica segura de docentes hacia MW Panel
--
-- Aditiva e idempotente. No crea docentes ni modifica enlaces existentes.
-- Antes de aplicar en producción:
--   1. pg_dump del esquema secretaria.
--   2. ejecutar scripts/teacher-replication-preflight.sql.
--   3. aplicar este fichero con ON_ERROR_STOP=1.

SET search_path TO secretaria, public;

-- Abortar sin tocar el esquema si el legado contiene enlaces ambiguos. La
-- reconciliación de esos casos es necesariamente manual.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM secretaria.teachers
     WHERE user_id IS NOT NULL
     GROUP BY user_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'No se puede crear uq_secretaria_teachers_user_id: hay user_id duplicados';
  END IF;

  IF EXISTS (
    SELECT 1 FROM secretaria.teachers
     WHERE mwpanel_teacher_id IS NOT NULL
     GROUP BY mwpanel_teacher_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'No se puede crear uq_secretaria_teachers_mwpanel_teacher_id: hay enlaces MW duplicados';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_secretaria_teachers_user_id
  ON secretaria.teachers(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_secretaria_teachers_mwpanel_teacher_id
  ON secretaria.teachers(mwpanel_teacher_id);

-- Convertir los índices preflight en restricciones de tabla reales. PostgreSQL
-- sigue permitiendo múltiples NULL, pero impide dos enlaces no nulos iguales.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid='secretaria.teachers'::regclass
       AND conname='uq_secretaria_teachers_user_id'
  ) THEN
    ALTER TABLE secretaria.teachers
      ADD CONSTRAINT uq_secretaria_teachers_user_id
      UNIQUE USING INDEX uq_secretaria_teachers_user_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid='secretaria.teachers'::regclass
       AND conname='uq_secretaria_teachers_mwpanel_teacher_id'
  ) THEN
    ALTER TABLE secretaria.teachers
      ADD CONSTRAINT uq_secretaria_teachers_mwpanel_teacher_id
      UNIQUE USING INDEX uq_secretaria_teachers_mwpanel_teacher_id;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS secretaria.teacher_replication_audit (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  correlation_id uuid NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  secretaria_teacher_id uuid NOT NULL REFERENCES secretaria.teachers(id) ON DELETE RESTRICT,
  mwpanel_teacher_id uuid REFERENCES public.teachers(id) ON DELETE RESTRICT,
  action varchar(64) NOT NULL,
  mode varchar(16) NOT NULL,
  result varchar(16) NOT NULL,
  error_code varchar(64),
  previous_state jsonb,
  new_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_teacher_replication_mode
    CHECK (mode IN ('manual','automatic','backfill')),
  CONSTRAINT chk_teacher_replication_result
    CHECK (result IN ('succeeded','failed'))
);

CREATE INDEX IF NOT EXISTS idx_teacher_replication_audit_teacher_created
  ON secretaria.teacher_replication_audit(secretaria_teacher_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_teacher_replication_audit_correlation
  ON secretaria.teacher_replication_audit(correlation_id);

-- Una petición ya confirmada se puede repetir tras perder la respuesta sin
-- repetir la mutación ni el evento. El servicio devuelve new_state.
CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_replication_success_idempotency
  ON secretaria.teacher_replication_audit(correlation_id, secretaria_teacher_id)
  WHERE result = 'succeeded';

-- Auditoría de negocio inmutable e independiente de los logs técnicos.
CREATE OR REPLACE FUNCTION secretaria.fn_teacher_replication_audit_immutable()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'teacher_replication_audit es inmutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_teacher_replication_audit_immutable
  ON secretaria.teacher_replication_audit;
CREATE TRIGGER trg_teacher_replication_audit_immutable
  BEFORE UPDATE OR DELETE ON secretaria.teacher_replication_audit
  FOR EACH ROW EXECUTE FUNCTION secretaria.fn_teacher_replication_audit_immutable();

-- pg_notify se entrega únicamente cuando la transacción confirma. Por tanto,
-- el frontend nunca recibe un evento correspondiente a una réplica revertida.
DROP TRIGGER IF EXISTS trg_notify_teacher_replication
  ON secretaria.teacher_replication_audit;
CREATE TRIGGER trg_notify_teacher_replication
  AFTER INSERT ON secretaria.teacher_replication_audit
  FOR EACH ROW WHEN (NEW.result = 'succeeded')
  EXECUTE FUNCTION secretaria.fn_notify_change();
