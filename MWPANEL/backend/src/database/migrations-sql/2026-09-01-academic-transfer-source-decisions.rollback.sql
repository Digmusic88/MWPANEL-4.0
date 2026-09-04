-- Rollback protegido. Solo es seguro antes de que exista una decisión resuelta.

BEGIN;

SELECT pg_advisory_xact_lock(hashtext('mw:academic-transfer-source-decisions'));

DO $$
BEGIN
  IF to_regclass('public.academic_transfer_request_source_decisions') IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM academic_transfer_request_source_decisions
       WHERE status <> 'pending'
          OR "decidedByUserId" IS NOT NULL
          OR "decisionReason" IS NOT NULL
          OR "decidedAt" IS NOT NULL
     ) THEN
    RAISE EXCEPTION
      'Rollback bloqueado: existen decisiones de origen resueltas que deben conservarse';
  END IF;
END $$;

DROP TABLE IF EXISTS academic_transfer_request_source_decisions;

ALTER TABLE subject_group_memberships
  DROP CONSTRAINT IF EXISTS ex_membership_student_subject_period,
  DROP CONSTRAINT IF EXISTS fk_membership_assignment_year_subject;
DROP TRIGGER IF EXISTS trg_academic_membership_subject_scope
  ON subject_group_memberships;
DROP FUNCTION IF EXISTS academic_fill_membership_subject_scope();
ALTER TABLE subject_group_memberships
  DROP COLUMN IF EXISTS "subjectId";
DROP INDEX IF EXISTS uq_subject_assignment_id_year_subject;

DELETE FROM migrations WHERE timestamp = 1793000002000;

COMMIT;
