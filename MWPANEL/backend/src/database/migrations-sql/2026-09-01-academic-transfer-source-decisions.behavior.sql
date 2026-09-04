-- Prueba conductual aislada. Debe ejecutarse solo en una base de ensayo con la
-- migración aplicada; toda la información sintética se revierte al terminar.

BEGIN;

INSERT INTO academic_years (id, name, "startDate", "endDate", "isCurrent")
VALUES (
  '10000000-0000-4000-8000-000000000001',
  '2098-2099-transfer-test',
  '2098-09-01',
  '2099-06-30',
  false
);

INSERT INTO users (id, email, "passwordHash", role)
VALUES
  ('20000000-0000-4000-8000-000000000001', 'source-transfer-test@example.invalid', 'not-a-password', 'teacher'),
  ('20000000-0000-4000-8000-000000000002', 'target-transfer-test@example.invalid', 'not-a-password', 'teacher');

INSERT INTO teachers (id, "employeeNumber", "userId")
VALUES
  ('30000000-0000-4000-8000-000000000001', 'TRANSFER-SOURCE-TEST', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002', 'TRANSFER-TARGET-TEST', '20000000-0000-4000-8000-000000000002');

INSERT INTO students (id, "enrollmentNumber", "birthDate")
VALUES ('40000000-0000-4000-8000-000000000001', 'TRANSFER-STUDENT-TEST', '2015-01-01');

INSERT INTO subjects (id, name, code, "weeklyHours")
VALUES
  ('50000000-0000-4000-8000-000000000001', 'Asignatura transferencia', 'TRANSFER-SUBJECT-1', 1),
  ('50000000-0000-4000-8000-000000000002', 'Asignatura compatible', 'TRANSFER-SUBJECT-2', 1);

INSERT INTO subject_assignments (
  id, "teacherId", "subjectId", "academicYearId", name,
  "organizationStatus", "validFrom", "validTo"
)
VALUES
  (
    '60000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000001',
    '50000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'Origen', 'active', '2098-09-01', '2099-06-30'
  ),
  (
    '60000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000002',
    '50000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'Destino', 'active', '2098-09-01', '2099-06-30'
  ),
  (
    '60000000-0000-4000-8000-000000000003',
    '30000000-0000-4000-8000-000000000002',
    '50000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000001',
    'Compatible', 'active', '2098-09-01', '2099-06-30'
  );

-- El escritor legacy no envía subjectId: el trigger lo completa y valida año.
INSERT INTO subject_group_memberships (
  id, "studentId", "subjectAssignmentId", "academicYearId",
  "effectiveFrom", "effectiveTo", status, reason
)
VALUES (
  '70000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '2098-09-01', '2098-10-01', 'ended', 'Prueba de origen'
);

DO $$
BEGIN
  IF (
    SELECT "subjectId" FROM subject_group_memberships
    WHERE id = '70000000-0000-4000-8000-000000000001'
  ) IS DISTINCT FROM '50000000-0000-4000-8000-000000000001'::uuid THEN
    RAISE EXCEPTION 'El trigger no completó subjectId';
  END IF;
END $$;

-- Dos periodos consecutivos de la misma asignatura son válidos.
INSERT INTO subject_group_memberships (
  id, "studentId", "subjectAssignmentId", "academicYearId",
  "effectiveFrom", status, reason
)
VALUES (
  '70000000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000001',
  '2098-10-01', 'active', 'Prueba de destino'
);

-- Un solapamiento real entre dos grupos de la misma asignatura se rechaza.
DO $$
BEGIN
  BEGIN
    INSERT INTO subject_group_memberships (
      "studentId", "subjectAssignmentId", "academicYearId",
      "effectiveFrom", "effectiveTo", status, reason
    ) VALUES (
      '40000000-0000-4000-8000-000000000001',
      '60000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001',
      '2098-10-15', '2098-11-01', 'ended', 'Debe rechazarse'
    );
    RAISE EXCEPTION 'Se aceptó un solapamiento de la misma asignatura';
  EXCEPTION WHEN exclusion_violation THEN
    NULL;
  END;
END $$;

-- Otra asignatura puede coexistir; los choques de horario se validan aparte.
INSERT INTO subject_group_memberships (
  "studentId", "subjectAssignmentId", "academicYearId",
  "effectiveFrom", status, reason
)
VALUES (
  '40000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000001',
  '2098-10-01', 'active', 'Asignatura distinta compatible'
);

DO $$
BEGIN
  BEGIN
    INSERT INTO subject_group_memberships (
      "studentId", "subjectAssignmentId", "academicYearId",
      "effectiveFrom", status, reason
    ) VALUES (
      '40000000-0000-4000-8000-000000000001',
      '60000000-0000-4000-8000-000000000003',
      '10000000-0000-4000-8000-000000000099',
      '2098-11-01', 'active', 'Año incoherente'
    );
    RAISE EXCEPTION 'Se aceptó un curso académico incoherente';
  EXCEPTION WHEN check_violation OR foreign_key_violation THEN
    NULL;
  END;
END $$;

INSERT INTO academic_transfer_requests (
  id, "studentId", "targetSubjectAssignmentId", "sourceSubjectAssignmentIds",
  "academicYearId", "effectiveFrom", reason, "previewHash", "requestedByUserId"
)
VALUES (
  '80000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000002',
  ARRAY['60000000-0000-4000-8000-000000000001'::uuid],
  '10000000-0000-4000-8000-000000000001',
  '2098-10-01', 'Solicitud de prueba aislada', repeat('a', 64),
  '20000000-0000-4000-8000-000000000002'
);

INSERT INTO academic_transfer_request_source_decisions (
  "transferRequestId", "sourceSubjectAssignmentId",
  "requestedApproverUserId", cause
)
VALUES (
  '80000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'same_subject'
);

DO $$
BEGIN
  BEGIN
    INSERT INTO academic_transfer_request_source_decisions (
      "transferRequestId", "sourceSubjectAssignmentId",
      "requestedApproverUserId", cause
    ) VALUES (
      '80000000-0000-4000-8000-000000000001',
      '60000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      'same_subject'
    );
    RAISE EXCEPTION 'Se aceptó una decisión duplicada para el mismo origen';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END $$;

ROLLBACK;
