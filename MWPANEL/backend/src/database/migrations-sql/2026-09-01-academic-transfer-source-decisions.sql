-- Decisiones independientes por cada grupo de origen de una transferencia.
-- Aditiva, idempotente y compatible con las solicitudes históricas.

BEGIN;

SELECT pg_advisory_xact_lock(hashtext('mw:academic-transfer-source-decisions'));

DO $$
BEGIN
  IF to_regclass('public.academic_transfer_requests') IS NULL THEN
    RAISE EXCEPTION
      'Falta academic_transfer_requests; aplique primero AcademicOrganizationCore1793000000000';
  END IF;
END $$;

-- El ámbito de asignatura se materializa para poder expresar en PostgreSQL
-- que un alumno no puede tener dos pertenencias temporales de la misma
-- asignatura en grupos distintos. El trigger mantiene compatibles a los
-- escritores anteriores, que todavía no envían subjectId.
ALTER TABLE subject_group_memberships
  ADD COLUMN IF NOT EXISTS "subjectId" uuid;

CREATE OR REPLACE FUNCTION academic_fill_membership_subject_scope()
RETURNS trigger AS $$
DECLARE
  expected_subject_id uuid;
  expected_year_id uuid;
BEGIN
  SELECT "subjectId", "academicYearId"
    INTO expected_subject_id, expected_year_id
  FROM subject_assignments
  WHERE id = NEW."subjectAssignmentId"
  FOR KEY SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'La pertenencia referencia un grupo docente inexistente';
  END IF;
  IF NEW."academicYearId" IS DISTINCT FROM expected_year_id THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'El curso académico de la pertenencia no coincide con el grupo docente';
  END IF;
  IF NEW."subjectId" IS NULL THEN
    NEW."subjectId" := expected_subject_id;
  ELSIF NEW."subjectId" IS DISTINCT FROM expected_subject_id THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'La asignatura de la pertenencia no coincide con el grupo docente';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_academic_membership_subject_scope
  ON subject_group_memberships;
CREATE TRIGGER trg_academic_membership_subject_scope
  BEFORE INSERT OR UPDATE ON subject_group_memberships
  FOR EACH ROW EXECUTE FUNCTION academic_fill_membership_subject_scope();

UPDATE subject_group_memberships membership
SET "subjectId" = assignment."subjectId"
FROM subject_assignments assignment
WHERE assignment.id = membership."subjectAssignmentId"
  AND membership."subjectId" IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM subject_group_memberships membership
    JOIN subject_assignments assignment
      ON assignment.id = membership."subjectAssignmentId"
    WHERE membership."subjectId" IS DISTINCT FROM assignment."subjectId"
       OR membership."academicYearId" IS DISTINCT FROM assignment."academicYearId"
  ) THEN
    RAISE EXCEPTION
      'Migración bloqueada: una pertenencia no coincide con la asignatura o curso de su grupo';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM subject_group_memberships left_membership
    JOIN subject_group_memberships right_membership
      ON left_membership.id < right_membership.id
     AND left_membership."studentId" = right_membership."studentId"
     AND left_membership."academicYearId" = right_membership."academicYearId"
     AND left_membership."subjectId" = right_membership."subjectId"
     AND daterange(
           left_membership."effectiveFrom",
           COALESCE(left_membership."effectiveTo", 'infinity'::date),
           '[)'
         ) && daterange(
           right_membership."effectiveFrom",
           COALESCE(right_membership."effectiveTo", 'infinity'::date),
           '[)'
         )
    WHERE left_membership.status IN ('active', 'ended')
      AND right_membership.status IN ('active', 'ended')
  ) THEN
    RAISE EXCEPTION
      'Migración bloqueada: un alumno tiene periodos solapados en dos grupos de la misma asignatura';
  END IF;
END $$;

ALTER TABLE subject_group_memberships
  ALTER COLUMN "subjectId" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_assignment_id_year_subject
  ON subject_assignments (id, "academicYearId", "subjectId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_membership_assignment_year_subject'
  ) THEN
    ALTER TABLE subject_group_memberships
      ADD CONSTRAINT fk_membership_assignment_year_subject
      FOREIGN KEY ("subjectAssignmentId", "academicYearId", "subjectId")
      REFERENCES subject_assignments (id, "academicYearId", "subjectId")
      ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ex_membership_student_subject_period'
  ) THEN
    ALTER TABLE subject_group_memberships
      ADD CONSTRAINT ex_membership_student_subject_period
      EXCLUDE USING gist (
        "studentId" WITH =,
        "academicYearId" WITH =,
        "subjectId" WITH =,
        daterange(
          "effectiveFrom",
          COALESCE("effectiveTo", 'infinity'::date),
          '[)'
        ) WITH &&
      ) WHERE (status IN ('active', 'ended'))
      DEFERRABLE INITIALLY IMMEDIATE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS academic_transfer_request_source_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "transferRequestId" uuid NOT NULL
    REFERENCES academic_transfer_requests(id) ON DELETE RESTRICT,
  "sourceSubjectAssignmentId" uuid NOT NULL
    REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "requestedApproverUserId" uuid NOT NULL
    REFERENCES users(id) ON DELETE RESTRICT,
  cause varchar(32) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'pending',
  "decidedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "decisionReason" text,
  "decidedAt" timestamptz,
  version integer NOT NULL DEFAULT 1,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_transfer_source_decision UNIQUE (
    "transferRequestId", "sourceSubjectAssignmentId"
  ),
  CONSTRAINT chk_transfer_source_decision_cause CHECK (
    cause IN ('same_subject', 'schedule_conflict', 'both')
  ),
  CONSTRAINT chk_transfer_source_decision_status CHECK (
    status IN ('pending', 'approved', 'rejected', 'cancelled', 'stale')
  ),
  CONSTRAINT chk_transfer_source_decision_version CHECK (version > 0),
  CONSTRAINT chk_transfer_source_decision_resolution CHECK (
    (status = 'pending' AND "decidedAt" IS NULL)
    OR status <> 'pending'
  )
);

CREATE INDEX IF NOT EXISTS idx_transfer_source_decision_approver
  ON academic_transfer_request_source_decisions (
    "requestedApproverUserId", status, "createdAt"
  );
CREATE INDEX IF NOT EXISTS idx_transfer_source_decision_request
  ON academic_transfer_request_source_decisions ("transferRequestId", status);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM academic_transfer_requests request
    CROSS JOIN LATERAL unnest(request."sourceSubjectAssignmentIds") source_id(id)
    LEFT JOIN subject_assignments source_group ON source_group.id = source_id.id
    LEFT JOIN teachers fallback_teacher ON fallback_teacher.id = source_group."teacherId"
    WHERE source_group.id IS NULL OR fallback_teacher.id IS NULL
  ) THEN
    RAISE EXCEPTION
      'Backfill bloqueado: una solicitud referencia un grupo o profesor de origen inexistente';
  END IF;
END $$;

INSERT INTO academic_transfer_request_source_decisions (
  "transferRequestId", "sourceSubjectAssignmentId", "requestedApproverUserId",
  cause, status, "decidedByUserId", "decisionReason", "decidedAt",
  "createdAt", "updatedAt"
)
SELECT
  request.id,
  source_group.id,
  COALESCE(
    effective_teacher."userId",
    fallback_teacher."userId",
    (
      SELECT admin_user.id
      FROM users admin_user
      WHERE admin_user.role = 'admin' AND admin_user."isActive" = true
      ORDER BY admin_user.id
      LIMIT 1
    )
  ),
  'schedule_conflict',
  CASE request.status
    WHEN 'pending' THEN 'pending'
    WHEN 'approved' THEN 'approved'
    WHEN 'completed' THEN 'approved'
    WHEN 'rejected' THEN 'rejected'
    WHEN 'stale' THEN 'stale'
    ELSE 'cancelled'
  END,
  request."decidedByUserId",
  request."decisionReason",
  request."decidedAt",
  request."createdAt",
  request."updatedAt"
FROM academic_transfer_requests request
CROSS JOIN LATERAL unnest(request."sourceSubjectAssignmentIds") source_id(id)
JOIN subject_assignments source_group ON source_group.id = source_id.id
JOIN teachers fallback_teacher ON fallback_teacher.id = source_group."teacherId"
LEFT JOIN LATERAL (
  SELECT teacher."userId"
  FROM subject_group_teachers group_teacher
  JOIN teachers teacher ON teacher.id = group_teacher."teacherId"
  WHERE group_teacher."subjectAssignmentId" = source_group.id
    AND group_teacher.role = 'primary'
    AND group_teacher.status IN ('active', 'ended')
    AND group_teacher."effectiveFrom" <= request."effectiveFrom"
    AND (
      group_teacher."effectiveTo" IS NULL
      OR request."effectiveFrom" < group_teacher."effectiveTo"
    )
  ORDER BY group_teacher."effectiveFrom" DESC, group_teacher.id
  LIMIT 1
) effective_teacher ON true
ON CONFLICT ("transferRequestId", "sourceSubjectAssignmentId") DO NOTHING;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM academic_transfer_requests request
    WHERE cardinality(request."sourceSubjectAssignmentIds") <> (
      SELECT count(DISTINCT decision."sourceSubjectAssignmentId")
      FROM academic_transfer_request_source_decisions decision
      WHERE decision."transferRequestId" = request.id
    )
  ) THEN
    RAISE EXCEPTION
      'Backfill incompleto: no todas las solicitudes tienen una decisión por grupo de origen';
  END IF;
END $$;

INSERT INTO migrations (timestamp, name)
SELECT 1793000002000, 'AcademicTransferSourceDecisions1793000002000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE timestamp = 1793000002000
);

COMMIT;
