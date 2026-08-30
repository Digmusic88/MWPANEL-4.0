-- SP-4C: educational_resources.academicYearId (FK a academic_years) + backfill por nombre
ALTER TABLE educational_resources ADD COLUMN IF NOT EXISTS "academicYearId" uuid NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'FK_educational_resources_academicYearId'
      AND table_name = 'educational_resources'
  ) THEN
    ALTER TABLE educational_resources
      ADD CONSTRAINT "FK_educational_resources_academicYearId"
      FOREIGN KEY ("academicYearId") REFERENCES academic_years(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "IDX_educational_resources_academicYearId"
  ON educational_resources ("academicYearId");

-- Backfill: el varchar academicYear (p.ej. '2025-2026') coincide 1:1 con academic_years.name
UPDATE educational_resources er
  SET "academicYearId" = ay.id
  FROM academic_years ay
  WHERE er."academicYearId" IS NULL AND ay.name = er."academicYear";

-- Registro idempotente en la tabla migrations
INSERT INTO migrations (timestamp, name)
  SELECT 1790800000000, 'SpD4cEducationalResourcesAcademicYear'
  WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE name = 'SpD4cEducationalResourcesAcademicYear');
