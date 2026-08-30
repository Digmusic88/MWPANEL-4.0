-- SP-B: escala de criterios a varchar (configurable, incl. levels3) + modo LOMLOE por (asignatura, trimestre)
BEGIN;

-- 1) Enums -> varchar (idempotente: solo convierte si aún es USER-DEFINED/enum)
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_name='criterion_assessments' AND column_name='scaleType') = 'USER-DEFINED' THEN
    ALTER TABLE criterion_assessments ALTER COLUMN "scaleType" TYPE varchar(16) USING "scaleType"::text;
  END IF;
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_name='criterion_assessments' AND column_name='levelValue') = 'USER-DEFINED' THEN
    ALTER TABLE criterion_assessments ALTER COLUMN "levelValue" TYPE varchar(16) USING "levelValue"::text;
  END IF;
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_name='criterion_scale_configs' AND column_name='scaleType') = 'USER-DEFINED' THEN
    ALTER TABLE criterion_scale_configs ALTER COLUMN "scaleType" TYPE varchar(16) USING "scaleType"::text;
  END IF;
END$$;

-- 2) Tabla de modo LOMLOE por (asignatura, trimestre)
CREATE TABLE IF NOT EXISTS subject_lomloe_grade_modes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "subjectAssignmentId" uuid NOT NULL,
  "gradePeriod" varchar(20) NOT NULL,
  mode varchar(16) NOT NULL DEFAULT 'parallel',
  "updatedById" uuid NULL,
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "UQ_lomloe_grade_mode_sa_period"
  ON subject_lomloe_grade_modes ("subjectAssignmentId", "gradePeriod");

-- 3) Registro en migrations (timestamp SIN índice único -> NO ON CONFLICT)
INSERT INTO migrations (timestamp, name)
SELECT 1791500000000, 'SpBCriterionScaleAndMode1791500000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE name = 'SpBCriterionScaleAndMode1791500000000');

COMMIT;
