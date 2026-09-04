-- Verificación read-only del contrato de decisiones por grupo de origen.

DO $$
BEGIN
  IF to_regclass('public.academic_transfer_request_source_decisions') IS NULL THEN
    RAISE EXCEPTION 'Falta academic_transfer_request_source_decisions';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM migrations
    WHERE timestamp = 1793000002000
      AND name = 'AcademicTransferSourceDecisions1793000002000'
  ) THEN
    RAISE EXCEPTION 'Falta el ledger de AcademicTransferSourceDecisions1793000002000';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM academic_transfer_requests request
    WHERE cardinality(request."sourceSubjectAssignmentIds") <> (
      SELECT count(DISTINCT decision."sourceSubjectAssignmentId")
      FROM academic_transfer_request_source_decisions decision
      WHERE decision."transferRequestId" = request.id
    )
  ) THEN
    RAISE EXCEPTION 'Hay solicitudes sin una decisión por cada grupo de origen';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM academic_transfer_request_source_decisions decision
    JOIN academic_transfer_requests request ON request.id = decision."transferRequestId"
    WHERE NOT decision."sourceSubjectAssignmentId" = ANY(request."sourceSubjectAssignmentIds")
  ) THEN
    RAISE EXCEPTION 'Hay una decisión que no pertenece a los orígenes de su solicitud';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_membership_assignment_year_subject'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ex_membership_student_subject_period'
  ) THEN
    RAISE EXCEPTION 'Faltan las garantías de ámbito temporal de las pertenencias';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM subject_group_memberships membership
    JOIN subject_assignments assignment
      ON assignment.id = membership."subjectAssignmentId"
    WHERE membership."subjectId" IS DISTINCT FROM assignment."subjectId"
       OR membership."academicYearId" IS DISTINCT FROM assignment."academicYearId"
  ) THEN
    RAISE EXCEPTION 'Hay pertenencias con asignatura o curso académico incoherentes';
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
    RAISE EXCEPTION 'Hay periodos solapados en grupos de la misma asignatura';
  END IF;
END $$;

SELECT
  count(*) AS source_decisions,
  count(*) FILTER (WHERE status = 'pending') AS pending,
  count(*) FILTER (WHERE status = 'approved') AS approved,
  count(*) FILTER (WHERE status = 'rejected') AS rejected,
  count(*) FILTER (WHERE status = 'stale') AS stale
FROM academic_transfer_request_source_decisions;
