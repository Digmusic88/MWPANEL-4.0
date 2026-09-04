-- Núcleo de organización académica (aditivo, idempotente y compatible).
--
-- IMPORTANTE:
--   * No ejecutar con migration:run. Este repositorio aplica SQL idempotente
--     directo después de backup verificado.
--   * No migra matrículas legacy: usar primero el dry-run complementario.
--   * subject_assignments conserva sus ids y continúa siendo el agregado de
--     grupo docente consumido por cuaderno, calificaciones y expediente.

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS teaching_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "academicYearId" uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  "subjectId" uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  "teacherId" uuid NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  "classGroupId" uuid REFERENCES class_groups(id) ON DELETE RESTRICT,
  "validFrom" date NOT NULL,
  "validTo" date NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'draft',
  "canCreateGroups" boolean NOT NULL DEFAULT false,
  "canManageMemberships" boolean NOT NULL DEFAULT false,
  "canManageSchedule" boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  "createdByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_teaching_assignment_dates CHECK ("validTo" >= "validFrom"),
  CONSTRAINT chk_teaching_assignment_status CHECK (
    status IN ('draft', 'active', 'suspended', 'ended', 'archived')
  ),
  CONSTRAINT chk_teaching_assignment_version CHECK (version > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_teaching_assignment_scope
  ON teaching_assignments (
    "academicYearId", "subjectId", "teacherId", "classGroupId", "validFrom", "validTo"
  ) NULLS NOT DISTINCT
  WHERE status <> 'archived';
CREATE INDEX IF NOT EXISTS idx_teaching_assignments_teacher_year
  ON teaching_assignments ("teacherId", "academicYearId", status);
CREATE INDEX IF NOT EXISTS idx_teaching_assignments_subject_year
  ON teaching_assignments ("subjectId", "academicYearId", status);

CREATE TABLE IF NOT EXISTS teaching_assignment_class_groups (
  "teachingAssignmentId" uuid NOT NULL REFERENCES teaching_assignments(id) ON DELETE RESTRICT,
  "classGroupId" uuid NOT NULL REFERENCES class_groups(id) ON DELETE RESTRICT,
  PRIMARY KEY ("teachingAssignmentId", "classGroupId")
);

CREATE TABLE IF NOT EXISTS teaching_assignment_time_slots (
  "teachingAssignmentId" uuid NOT NULL REFERENCES teaching_assignments(id) ON DELETE RESTRICT,
  "timeSlotId" uuid NOT NULL REFERENCES time_slots(id) ON DELETE RESTRICT,
  PRIMARY KEY ("teachingAssignmentId", "timeSlotId")
);

CREATE TABLE IF NOT EXISTS teaching_assignment_classrooms (
  "teachingAssignmentId" uuid NOT NULL REFERENCES teaching_assignments(id) ON DELETE RESTRICT,
  "classroomId" uuid NOT NULL REFERENCES classrooms(id) ON DELETE RESTRICT,
  PRIMARY KEY ("teachingAssignmentId", "classroomId")
);

ALTER TABLE subject_assignments
  ADD COLUMN IF NOT EXISTS "teachingAssignmentId" uuid,
  ADD COLUMN IF NOT EXISTS "organizationStatus" varchar(24) NOT NULL DEFAULT 'legacy',
  ADD COLUMN IF NOT EXISTS "validFrom" date,
  ADD COLUMN IF NOT EXISTS "validTo" date,
  ADD COLUMN IF NOT EXISTS "organizationVersion" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "archivedAt" timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_subject_assignment_teaching_assignment'
  ) THEN
    ALTER TABLE subject_assignments
      ADD CONSTRAINT fk_subject_assignment_teaching_assignment
      FOREIGN KEY ("teachingAssignmentId") REFERENCES teaching_assignments(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_subject_assignment_org_status'
  ) THEN
    ALTER TABLE subject_assignments
      ADD CONSTRAINT chk_subject_assignment_org_status CHECK (
        "organizationStatus" IN ('legacy', 'draft', 'active', 'finalized', 'archived')
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_subject_assignment_validity'
  ) THEN
    ALTER TABLE subject_assignments
      ADD CONSTRAINT chk_subject_assignment_validity CHECK (
        "validFrom" IS NULL OR "validTo" IS NULL OR "validTo" >= "validFrom"
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_subject_assignment_org_version'
  ) THEN
    ALTER TABLE subject_assignments
      ADD CONSTRAINT chk_subject_assignment_org_version CHECK ("organizationVersion" > 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_subject_assignments_teaching_assignment
  ON subject_assignments ("teachingAssignmentId");
CREATE INDEX IF NOT EXISTS idx_subject_assignments_org_year_status
  ON subject_assignments ("academicYearId", "organizationStatus");
-- PostgreSQL necesita una clave única no parcial sobre el contexto completo
-- para poder garantizar mediante FK que una sesión no se vincula a un grupo de
-- otro curso. `id` ya es único, pero esta clave permite expresar esa invariante
-- entre tablas sin depender únicamente del escritor de aplicación.
CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_assignments_academic_context
  ON subject_assignments (id, "academicYearId");

-- `academic_calendar` es la fuente canónica de días lectivos. El calendario
-- general (`calendar_events`) conserva su función comunicativa, pero no decide
-- si existe clase. Se añade ciclo de vida sin borrar eventos históricos.
ALTER TABLE academic_calendar
  ADD COLUMN IF NOT EXISTS "isActive" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "createdByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "archivedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "archivedAt" timestamptz;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_academic_calendar_version') THEN
    ALTER TABLE academic_calendar ADD CONSTRAINT chk_academic_calendar_version CHECK (version > 0);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'schedule_sessions'::regclass
      AND conname = 'fk_schedule_session_group_year'
  ) THEN
    ALTER TABLE schedule_sessions
      ADD CONSTRAINT fk_schedule_session_group_year
      FOREIGN KEY ("subjectAssignmentId", "academicYearId")
      REFERENCES subject_assignments (id, "academicYearId")
      ON DELETE RESTRICT NOT VALID;
  END IF;
END $$;
-- VALIDATE comprueba también los horarios legacy. Una incoherencia previa es
-- motivo de no-go; no se corrige silenciosamente escogiendo otro curso.
ALTER TABLE schedule_sessions
  VALIDATE CONSTRAINT fk_schedule_session_group_year;

-- Clave candidata usada por la asistencia para congelar de forma atómica la
-- relación sesión-grupo-curso.
CREATE UNIQUE INDEX IF NOT EXISTS uq_schedule_sessions_attendance_context
  ON schedule_sessions (id, "subjectAssignmentId", "academicYearId");
CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_calendar_active_event
  ON academic_calendar ("academicYearId", date, type, name)
  WHERE "isActive" = true;
CREATE INDEX IF NOT EXISTS idx_academic_calendar_year_active_date
  ON academic_calendar ("academicYearId", "isActive", date);

CREATE TABLE IF NOT EXISTS subject_group_teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "subjectAssignmentId" uuid NOT NULL REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "teacherId" uuid NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  role varchar(24) NOT NULL DEFAULT 'primary',
  "effectiveFrom" date NOT NULL,
  "effectiveTo" date,
  status varchar(20) NOT NULL DEFAULT 'active',
  "createdByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subject_group_teacher_role CHECK (
    role IN ('primary', 'co_teacher', 'substitute', 'support')
  ),
  CONSTRAINT chk_subject_group_teacher_status CHECK (
    status IN ('active', 'ended', 'revoked')
  ),
  CONSTRAINT chk_subject_group_teacher_dates CHECK (
    "effectiveTo" IS NULL OR "effectiveTo" > "effectiveFrom"
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_group_teacher_current
  ON subject_group_teachers ("subjectAssignmentId", "teacherId", role)
  WHERE status = 'active' AND "effectiveTo" IS NULL;
CREATE INDEX IF NOT EXISTS idx_subject_group_teachers_teacher_dates
  ON subject_group_teachers ("teacherId", "effectiveFrom", "effectiveTo");

CREATE TABLE IF NOT EXISTS subject_group_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "studentId" uuid NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  "subjectAssignmentId" uuid NOT NULL REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "academicYearId" uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  "effectiveFrom" date NOT NULL,
  "effectiveTo" date,
  status varchar(20) NOT NULL DEFAULT 'active',
  reason text NOT NULL,
  source varchar(48) NOT NULL DEFAULT 'academic_organization',
  "sourceRecordId" uuid,
  "isInferred" boolean NOT NULL DEFAULT false,
  "changedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "changedByRole" varchar(32),
  "sourceSubjectAssignmentId" uuid REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "destinationSubjectAssignmentId" uuid REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "transferId" uuid,
  "conflictExceptionId" uuid,
  version integer NOT NULL DEFAULT 1,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subject_group_membership_status CHECK (
    status IN ('active', 'ended', 'pending', 'rejected')
  ),
  CONSTRAINT chk_subject_group_membership_dates CHECK (
    "effectiveTo" IS NULL OR "effectiveTo" > "effectiveFrom"
  ),
  CONSTRAINT chk_subject_group_membership_active_end CHECK (
    status <> 'active' OR "effectiveTo" IS NULL
  ),
  CONSTRAINT chk_subject_group_membership_ended_end CHECK (
    status <> 'ended' OR "effectiveTo" IS NOT NULL
  ),
  CONSTRAINT chk_subject_group_membership_version CHECK (version > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_group_membership_current
  ON subject_group_memberships ("studentId", "subjectAssignmentId")
  WHERE status = 'active' AND "effectiveTo" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_group_membership_source
  ON subject_group_memberships (source, "sourceRecordId")
  WHERE "sourceRecordId" IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_subject_group_memberships_student_dates
  ON subject_group_memberships ("studentId", "academicYearId", "effectiveFrom", "effectiveTo");
CREATE INDEX IF NOT EXISTS idx_subject_group_memberships_group_dates
  ON subject_group_memberships ("subjectAssignmentId", "effectiveFrom", "effectiveTo");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ex_subject_group_membership_period'
  ) THEN
    ALTER TABLE subject_group_memberships
      ADD CONSTRAINT ex_subject_group_membership_period
      EXCLUDE USING gist (
        "studentId" WITH =,
        "subjectAssignmentId" WITH =,
        daterange("effectiveFrom", COALESCE("effectiveTo", 'infinity'::date), '[)') WITH &&
      ) WHERE (status IN ('active', 'ended'));
  END IF;
END $$;

-- El horario existente conserva la misma tabla e ids. Se amplía el agregado.
ALTER TABLE schedule_sessions
  ADD COLUMN IF NOT EXISTS "recurrenceType" varchar(24) NOT NULL DEFAULT 'weekly',
  ADD COLUMN IF NOT EXISTS "weekParity" varchar(1),
  ADD COLUMN IF NOT EXISTS "recurrenceAnchorDate" date,
  ADD COLUMN IF NOT EXISTS "occurrenceDate" date,
  ADD COLUMN IF NOT EXISTS timezone varchar(64) NOT NULL DEFAULT 'Europe/Madrid',
  ADD COLUMN IF NOT EXISTS status varchar(20) NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

UPDATE schedule_sessions
SET "recurrenceAnchorDate" = "startDate"
WHERE "recurrenceAnchorDate" IS NULL AND "recurrenceType" <> 'one_off';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_schedule_session_dates') THEN
    ALTER TABLE schedule_sessions ADD CONSTRAINT chk_schedule_session_dates
      CHECK ("endDate" >= "startDate");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_schedule_session_recurrence') THEN
    ALTER TABLE schedule_sessions ADD CONSTRAINT chk_schedule_session_recurrence
      CHECK ("recurrenceType" IN ('weekly', 'alternating', 'fortnightly', 'one_off'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_schedule_session_week_parity') THEN
    ALTER TABLE schedule_sessions ADD CONSTRAINT chk_schedule_session_week_parity
      CHECK ("weekParity" IS NULL OR "weekParity" IN ('A', 'B'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_schedule_session_occurrence') THEN
    ALTER TABLE schedule_sessions ADD CONSTRAINT chk_schedule_session_occurrence CHECK (
      ("recurrenceType" = 'one_off' AND "occurrenceDate" IS NOT NULL)
      OR ("recurrenceType" <> 'one_off' AND "recurrenceAnchorDate" IS NOT NULL)
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_schedule_session_status') THEN
    ALTER TABLE schedule_sessions ADD CONSTRAINT chk_schedule_session_status
      CHECK (status IN ('draft', 'active', 'cancelled', 'completed', 'archived'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_schedule_session_version') THEN
    ALTER TABLE schedule_sessions ADD CONSTRAINT chk_schedule_session_version CHECK (version > 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'schedule_sessions'::regclass
      AND conname = 'chk_schedule_session_timezone'
  ) THEN
    ALTER TABLE schedule_sessions ADD CONSTRAINT chk_schedule_session_timezone
      CHECK (timezone = 'Europe/Madrid');
  END IF;
END $$;

-- La unicidad legacy impedía dos series iguales en periodos disjuntos. Solo se
-- retiran índices únicos que coincidan exactamente con sus cuatro columnas.
CREATE TABLE IF NOT EXISTS academic_organization_migration_metadata (
  key varchar(120) PRIMARY KEY,
  value jsonb NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

INSERT INTO academic_organization_migration_metadata (key, value)
SELECT
  'legacy_schedule_unique_indexes',
  COALESCE(jsonb_agg(indexdef ORDER BY indexname), '[]'::jsonb)
FROM pg_indexes
WHERE schemaname = current_schema()
  AND tablename = 'schedule_sessions'
  AND indexname <> 'uq_schedule_sessions_series_shape'
  AND indexdef LIKE 'CREATE UNIQUE INDEX%'
  AND indexdef LIKE '%"subjectAssignmentId"%'
  AND indexdef LIKE '%"dayOfWeek"%'
  AND indexdef LIKE '%"timeSlotId"%'
  AND indexdef LIKE '%"academicYearId"%'
  AND indexdef NOT LIKE '%"startDate"%'
ON CONFLICT (key) DO NOTHING;

DO $$
DECLARE
  legacy_index record;
BEGIN
  FOR legacy_index IN
    SELECT indexname
    FROM pg_indexes
    WHERE schemaname = current_schema()
      AND tablename = 'schedule_sessions'
      AND indexname <> 'uq_schedule_sessions_series_shape'
      AND indexdef LIKE 'CREATE UNIQUE INDEX%'
      AND indexdef LIKE '%"subjectAssignmentId"%'
      AND indexdef LIKE '%"dayOfWeek"%'
      AND indexdef LIKE '%"timeSlotId"%'
      AND indexdef LIKE '%"academicYearId"%'
      AND indexdef NOT LIKE '%"startDate"%'
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS %I', legacy_index.indexname);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_schedule_sessions_series_shape
  ON schedule_sessions (
    "subjectAssignmentId", "dayOfWeek", "timeSlotId", "academicYearId",
    "startDate", "endDate", "recurrenceType", "weekParity", "occurrenceDate"
  ) NULLS NOT DISTINCT
  WHERE status <> 'archived';
CREATE INDEX IF NOT EXISTS idx_schedule_sessions_conflict_window
  ON schedule_sessions ("academicYearId", "dayOfWeek", "startDate", "endDate", status);

CREATE TABLE IF NOT EXISTS schedule_session_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "scheduleSessionId" uuid NOT NULL REFERENCES schedule_sessions(id) ON DELETE RESTRICT,
  "exceptionDate" date NOT NULL,
  type varchar(32) NOT NULL,
  "replacementDate" date,
  "replacementTimeSlotId" uuid REFERENCES time_slots(id) ON DELETE RESTRICT,
  "replacementClassroomId" uuid REFERENCES classrooms(id) ON DELETE RESTRICT,
  "replacementTeacherId" uuid REFERENCES teachers(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL DEFAULT 'active',
  reason text NOT NULL,
  "createdByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "revokedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "revokedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_schedule_exception_type CHECK (
    type IN ('cancellation', 'one_off', 'reschedule', 'room_override', 'teacher_substitution')
  ),
  CONSTRAINT chk_schedule_exception_status CHECK (status IN ('active', 'revoked')),
  CONSTRAINT chk_schedule_exception_replacement CHECK (
    type NOT IN ('one_off', 'reschedule') OR "replacementDate" IS NOT NULL
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_schedule_session_exception_active
  ON schedule_session_exceptions ("scheduleSessionId", "exceptionDate", type)
  WHERE status = 'active';
-- La asistencia identifica una ocurrencia por (sesión, fecha). Dos adiciones
-- activas que desemboquen en la misma fecha serían indistinguibles y el motor
-- tendría que rechazarlas tarde; la base impide directamente ese estado.
CREATE UNIQUE INDEX IF NOT EXISTS uq_schedule_session_added_occurrence_active
  ON schedule_session_exceptions ("scheduleSessionId", "replacementDate")
  WHERE status = 'active' AND type IN ('one_off', 'reschedule');
CREATE INDEX IF NOT EXISTS idx_schedule_exceptions_replacement_date
  ON schedule_session_exceptions ("replacementDate") WHERE status = 'active';

-- La asistencia diaria existente se conserva intacta. Los registros nuevos se
-- anclan a una ocurrencia real de una sesión y mantienen el grupo, curso y
-- docente responsables originales aunque el alumno cambie después de grupo.
CREATE OR REPLACE FUNCTION academic_uuid_array_is_unique_not_null(values_to_check uuid[])
RETURNS boolean AS $$
  SELECT cardinality(values_to_check) > 0
     AND array_position(values_to_check, NULL) IS NULL
     AND cardinality(values_to_check) = (
       SELECT count(DISTINCT value)::integer FROM unnest(values_to_check) AS value
     );
$$ LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE;

CREATE TABLE IF NOT EXISTS attendance_session_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "studentId" uuid NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  "subjectAssignmentId" uuid NOT NULL REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "scheduleSessionId" uuid NOT NULL REFERENCES schedule_sessions(id) ON DELETE RESTRICT,
  "academicYearId" uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  "occurrenceDate" date NOT NULL,
  "occurrenceStartTime" time NOT NULL,
  "occurrenceEndTime" time NOT NULL,
  "occurrenceClassroomId" uuid NOT NULL,
  "occurrenceTimezone" varchar(64) NOT NULL,
  "responsibleTeacherIds" uuid[] NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'present',
  justification text,
  "arrivalTime" time,
  "departureTime" time,
  "markedByUserId" uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  "responsibleTeacherId" uuid REFERENCES teachers(id) ON DELETE RESTRICT,
  "markedAt" timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_session_occurrence
    UNIQUE ("studentId", "scheduleSessionId", "occurrenceDate"),
  CONSTRAINT chk_attendance_session_status CHECK (
    status IN ('present', 'absent', 'late', 'justified_late',
               'early_departure', 'justified_absence')
  ),
  CONSTRAINT chk_attendance_session_arrival CHECK (
    "arrivalTime" IS NULL OR status IN ('late', 'justified_late')
  ),
  CONSTRAINT chk_attendance_session_departure CHECK (
    "departureTime" IS NULL OR status = 'early_departure'
  ),
  CONSTRAINT chk_attendance_session_effective_window CHECK (
    "occurrenceStartTime" < "occurrenceEndTime"
    AND "occurrenceTimezone" = 'Europe/Madrid'
  ),
  CONSTRAINT chk_attendance_session_responsible_teachers CHECK (
    academic_uuid_array_is_unique_not_null("responsibleTeacherIds")
  ),
  CONSTRAINT chk_attendance_session_version CHECK (version > 0)
);

-- Compatibilidad con una ejecución anterior del SQL todavía sin snapshot.
-- Solo se completa automáticamente una tabla vacía: una fila ya registrada no
-- puede reconstruir con rigor el aula/hora efectiva si la sesión o su excepción
-- cambió después. En ese caso se aborta y se exige recuperación auditada.
ALTER TABLE attendance_session_records
  ADD COLUMN IF NOT EXISTS "occurrenceStartTime" time,
  ADD COLUMN IF NOT EXISTS "occurrenceEndTime" time,
  ADD COLUMN IF NOT EXISTS "occurrenceClassroomId" uuid,
  ADD COLUMN IF NOT EXISTS "occurrenceTimezone" varchar(64),
  ADD COLUMN IF NOT EXISTS "responsibleTeacherIds" uuid[];

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM attendance_session_records
    WHERE "occurrenceStartTime" IS NULL
       OR "occurrenceEndTime" IS NULL
       OR "occurrenceClassroomId" IS NULL
       OR "occurrenceTimezone" IS NULL
       OR "responsibleTeacherIds" IS NULL
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'attendance_session_records contiene filas sin snapshot efectivo',
      HINT = 'Recupere hora, aula y zona horaria desde evidencia auditada antes de reintentar; no use el horario actual como histórico.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM attendance_session_records record
    CROSS JOIN LATERAL unnest(record."responsibleTeacherIds") snapshot_teacher_id
    LEFT JOIN teachers teacher ON teacher.id = snapshot_teacher_id
    WHERE teacher.id IS NULL
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'attendance_session_records contiene docentes responsables inexistentes',
      HINT = 'Reconcilie el snapshot con la auditoría antes de reintentar la migración.';
  END IF;
END $$;

-- Una versión anterior podía conservar el mismo conjunto de docentes en un
-- orden diferente. Se normaliza antes de activar la inmutabilidad para que la
-- igualdad del snapshot sea semántica y no dependa del orden de la consulta.
DROP TRIGGER IF EXISTS trg_attendance_session_context_immutable
  ON attendance_session_records;
WITH normalized AS MATERIALIZED (
  SELECT
    record.id,
    (
      SELECT array_agg(teacher_id ORDER BY teacher_id)
      FROM unnest(record."responsibleTeacherIds") teacher_id
    ) AS teacher_ids
  FROM attendance_session_records record
)
UPDATE attendance_session_records record
SET "responsibleTeacherIds" = normalized.teacher_ids
FROM normalized
WHERE normalized.id = record.id
  AND record."responsibleTeacherIds" IS DISTINCT FROM normalized.teacher_ids;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM attendance_session_records record
    GROUP BY record."scheduleSessionId", record."occurrenceDate"
    HAVING count(DISTINCT ROW(
      record."subjectAssignmentId", record."academicYearId",
      record."occurrenceStartTime", record."occurrenceEndTime",
      record."occurrenceClassroomId", record."occurrenceTimezone",
      record."responsibleTeacherIds"
    )) > 1
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'attendance_session_records contiene contextos efectivos divergentes para una misma ocurrencia',
      HINT = 'Reconcilie los snapshots con la auditoría antes de reintentar la migración.';
  END IF;
END $$;

ALTER TABLE attendance_session_records
  ALTER COLUMN "occurrenceStartTime" SET NOT NULL,
  ALTER COLUMN "occurrenceEndTime" SET NOT NULL,
  ALTER COLUMN "occurrenceClassroomId" SET NOT NULL,
  ALTER COLUMN "occurrenceTimezone" SET NOT NULL,
  ALTER COLUMN "responsibleTeacherIds" SET NOT NULL;

DO $$
BEGIN
  -- Reemplaza de forma segura la primera versión del check, que solo exigía
  -- una zona no vacía, por la zona canónica del centro.
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'attendance_session_records'::regclass
      AND conname = 'chk_attendance_session_effective_window'
      AND position('Europe/Madrid' IN pg_get_constraintdef(oid)) = 0
  ) THEN
    ALTER TABLE attendance_session_records
      DROP CONSTRAINT chk_attendance_session_effective_window;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'attendance_session_records'::regclass
      AND conname = 'chk_attendance_session_effective_window'
  ) THEN
    ALTER TABLE attendance_session_records
      ADD CONSTRAINT chk_attendance_session_effective_window CHECK (
        "occurrenceStartTime" < "occurrenceEndTime"
        AND "occurrenceTimezone" = 'Europe/Madrid'
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'attendance_session_records'::regclass
      AND conname = 'fk_attendance_occurrence_classroom'
  ) THEN
    ALTER TABLE attendance_session_records
      ADD CONSTRAINT fk_attendance_occurrence_classroom
      FOREIGN KEY ("occurrenceClassroomId") REFERENCES classrooms(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'attendance_session_records'::regclass
      AND conname = 'chk_attendance_session_responsible_teachers'
  ) THEN
    ALTER TABLE attendance_session_records
      ADD CONSTRAINT chk_attendance_session_responsible_teachers CHECK (
        academic_uuid_array_is_unique_not_null("responsibleTeacherIds")
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'attendance_session_records'::regclass
      AND conname = 'fk_attendance_session_context'
  ) THEN
    ALTER TABLE attendance_session_records
      ADD CONSTRAINT fk_attendance_session_context
      FOREIGN KEY ("scheduleSessionId", "subjectAssignmentId", "academicYearId")
      REFERENCES schedule_sessions (id, "subjectAssignmentId", "academicYearId")
      ON DELETE RESTRICT;
  END IF;
END $$;

-- El contexto efectivo es histórico e inmutable. Las correcciones modifican
-- estado/detalle/versión y quedan auditadas, pero nunca reinterpretan en qué
-- sesión, grupo, curso, fecha, franja o aula ocurrió la asistencia.
CREATE OR REPLACE FUNCTION prevent_attendance_session_context_mutation()
RETURNS trigger AS $$
BEGIN
  NEW."responsibleTeacherIds" := (
    SELECT array_agg(snapshot_teacher_id ORDER BY snapshot_teacher_id)
    FROM unnest(NEW."responsibleTeacherIds") snapshot_teacher_id
  );

  -- Serializa el primer snapshot de una ocurrencia incluso para escritores que
  -- no pasen por el servicio. Así dos altas concurrentes no pueden congelar
  -- contextos distintos para alumnos de la misma clase.
  PERFORM 1
  FROM schedule_sessions
  WHERE id = NEW."scheduleSessionId"
  FOR UPDATE;

  -- Equivalente concurrente a una FK sobre el array: bloquea las fichas
  -- docentes hasta el commit para que una baja física simultánea no pueda
  -- colarse entre la comprobación y la inserción del snapshot.
  PERFORM 1
  FROM teachers
  WHERE id = ANY(NEW."responsibleTeacherIds")
  ORDER BY id
  FOR KEY SHARE;

  PERFORM 1
  FROM academic_years
  WHERE id = NEW."academicYearId"
    AND NEW."occurrenceDate" BETWEEN "startDate" AND "endDate"
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'La fecha de asistencia queda fuera del curso académico';
  END IF;

  -- La pertenencia temporal es parte del contexto que legitima el registro.
  -- FOR SHARE evita que una transferencia concurrente cierre esa pertenencia
  -- mientras se inserta o corrige la asistencia.
  PERFORM 1
  FROM subject_group_memberships membership
  WHERE membership."studentId" = NEW."studentId"
    AND membership."subjectAssignmentId" = NEW."subjectAssignmentId"
    AND membership."academicYearId" = NEW."academicYearId"
    AND membership.status IN ('active', 'ended')
    AND membership."effectiveFrom" <= NEW."occurrenceDate"
    AND (
      membership."effectiveTo" IS NULL
      OR membership."effectiveTo" > NEW."occurrenceDate"
    )
  ORDER BY membership.id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'El alumno no tenía pertenencia efectiva al grupo en la fecha de asistencia';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(NEW."responsibleTeacherIds") snapshot_teacher_id
    LEFT JOIN teachers teacher ON teacher.id = snapshot_teacher_id
    WHERE teacher.id IS NULL
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'El snapshot de asistencia contiene un docente inexistente';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM attendance_session_records existing
    WHERE existing."scheduleSessionId" = NEW."scheduleSessionId"
      AND existing."occurrenceDate" = NEW."occurrenceDate"
      AND existing.id IS DISTINCT FROM NEW.id
      AND ROW(
        existing."subjectAssignmentId", existing."academicYearId",
        existing."occurrenceStartTime", existing."occurrenceEndTime",
        existing."occurrenceClassroomId", existing."occurrenceTimezone",
        existing."responsibleTeacherIds"
      ) IS DISTINCT FROM ROW(
        NEW."subjectAssignmentId", NEW."academicYearId",
        NEW."occurrenceStartTime", NEW."occurrenceEndTime",
        NEW."occurrenceClassroomId", NEW."occurrenceTimezone",
        NEW."responsibleTeacherIds"
      )
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Todos los alumnos de una ocurrencia deben compartir el mismo contexto histórico';
  END IF;

  IF TG_OP = 'UPDATE' AND ROW(
    OLD."studentId", OLD."subjectAssignmentId", OLD."scheduleSessionId",
    OLD."academicYearId", OLD."occurrenceDate", OLD."occurrenceStartTime",
    OLD."occurrenceEndTime", OLD."occurrenceClassroomId", OLD."occurrenceTimezone",
    OLD."responsibleTeacherIds"
  ) IS DISTINCT FROM ROW(
    NEW."studentId", NEW."subjectAssignmentId", NEW."scheduleSessionId",
    NEW."academicYearId", NEW."occurrenceDate", NEW."occurrenceStartTime",
    NEW."occurrenceEndTime", NEW."occurrenceClassroomId", NEW."occurrenceTimezone",
    NEW."responsibleTeacherIds"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'El contexto histórico de una asistencia por sesión es inmutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_attendance_session_context_immutable
  ON attendance_session_records;
CREATE TRIGGER trg_attendance_session_context_immutable
  BEFORE INSERT OR UPDATE ON attendance_session_records
  FOR EACH ROW EXECUTE FUNCTION prevent_attendance_session_context_mutation();

-- Un array no admite una FK declarativa en PostgreSQL. Este trigger, apoyado
-- por GIN, aplica el equivalente al RESTRICT para que una baja física de un
-- docente nunca deje huérfano el snapshot histórico.
CREATE INDEX IF NOT EXISTS idx_attendance_session_responsible_teachers_gin
  ON attendance_session_records USING gin ("responsibleTeacherIds");
CREATE OR REPLACE FUNCTION prevent_teacher_deletion_with_session_attendance()
RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM attendance_session_records
    WHERE "responsibleTeacherIds" @> ARRAY[OLD.id]::uuid[]
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'No puede eliminarse un docente presente en el historial de asistencia';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_teacher_attendance_history_restrict ON teachers;
CREATE TRIGGER trg_teacher_attendance_history_restrict
  BEFORE DELETE ON teachers
  FOR EACH ROW EXECUTE FUNCTION prevent_teacher_deletion_with_session_attendance();

CREATE INDEX IF NOT EXISTS idx_attendance_session_student_history
  ON attendance_session_records ("studentId", "academicYearId", "occurrenceDate" DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_session_group_date
  ON attendance_session_records ("subjectAssignmentId", "occurrenceDate");
CREATE INDEX IF NOT EXISTS idx_attendance_session_occurrence_roster
  ON attendance_session_records ("scheduleSessionId", "occurrenceDate")
  INCLUDE ("studentId", status, version);

CREATE TABLE IF NOT EXISTS academic_conflict_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "academicYearId" uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  "resourceType" varchar(16) NOT NULL,
  "resourceId" uuid NOT NULL,
  "subjectAssignmentId" uuid NOT NULL REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "conflictingSubjectAssignmentId" uuid REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "validFrom" date NOT NULL,
  "validTo" date NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'approved',
  reason text NOT NULL,
  "approvedByUserId" uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  "revokedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "revokedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_academic_conflict_exception_resource CHECK (
    "resourceType" IN ('student', 'teacher', 'classroom')
  ),
  CONSTRAINT chk_academic_conflict_exception_status CHECK (
    status IN ('approved', 'revoked', 'expired')
  ),
  CONSTRAINT chk_academic_conflict_exception_dates CHECK ("validTo" >= "validFrom")
);
CREATE INDEX IF NOT EXISTS idx_academic_conflict_exception_lookup
  ON academic_conflict_exceptions (
    "academicYearId", "resourceType", "resourceId", "validFrom", "validTo"
  ) WHERE status = 'approved';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_membership_conflict_exception'
  ) THEN
    ALTER TABLE subject_group_memberships
      ADD CONSTRAINT fk_membership_conflict_exception
      FOREIGN KEY ("conflictExceptionId") REFERENCES academic_conflict_exceptions(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS academic_transfer_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "studentId" uuid NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  "targetSubjectAssignmentId" uuid NOT NULL REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  "sourceSubjectAssignmentIds" uuid[] NOT NULL DEFAULT '{}',
  "academicYearId" uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  "effectiveFrom" date NOT NULL,
  reason text NOT NULL,
  "previewHash" varchar(64) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'pending',
  "requestedByUserId" uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  "decidedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "decisionReason" text,
  "decidedAt" timestamptz,
  version integer NOT NULL DEFAULT 1,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_academic_transfer_request_status CHECK (
    status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed', 'stale')
  ),
  CONSTRAINT chk_academic_transfer_request_version CHECK (version > 0)
);
CREATE INDEX IF NOT EXISTS idx_academic_transfer_requests_status
  ON academic_transfer_requests (status, "academicYearId", "createdAt");
CREATE INDEX IF NOT EXISTS idx_academic_transfer_requests_student
  ON academic_transfer_requests ("studentId", status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_transfer_request_pending
  ON academic_transfer_requests ("studentId", "targetSubjectAssignmentId", "effectiveFrom")
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS academic_command_idempotency (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "actorUserId" uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  command varchar(80) NOT NULL,
  "idempotencyKey" varchar(120) NOT NULL,
  "requestHash" varchar(64) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'processing',
  response jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "completedAt" timestamptz,
  "expiresAt" timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  CONSTRAINT uq_academic_command_idempotency UNIQUE ("actorUserId", command, "idempotencyKey"),
  CONSTRAINT chk_academic_command_idempotency_status CHECK (
    status IN ('processing', 'completed')
  )
);
CREATE INDEX IF NOT EXISTS idx_academic_command_idempotency_expiry
  ON academic_command_idempotency ("expiresAt");

CREATE TABLE IF NOT EXISTS academic_outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "aggregateType" varchar(64) NOT NULL,
  "aggregateId" uuid NOT NULL,
  "eventType" varchar(96) NOT NULL,
  payload jsonb NOT NULL,
  "dedupeKey" varchar(180) NOT NULL UNIQUE,
  status varchar(16) NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  "availableAt" timestamptz NOT NULL DEFAULT now(),
  "processedAt" timestamptz,
  "lastErrorCode" varchar(80),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_academic_outbox_status CHECK (
    status IN ('pending', 'processing', 'processed', 'failed', 'dead_letter')
  ),
  CONSTRAINT chk_academic_outbox_attempts CHECK (attempts >= 0)
);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'chk_academic_outbox_status'
       AND pg_get_constraintdef(oid) NOT LIKE '%dead_letter%'
  ) THEN
    ALTER TABLE academic_outbox_events DROP CONSTRAINT chk_academic_outbox_status;
    ALTER TABLE academic_outbox_events ADD CONSTRAINT chk_academic_outbox_status CHECK (
      status IN ('pending', 'processing', 'processed', 'failed', 'dead_letter')
    );
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_academic_outbox_delivery
  ON academic_outbox_events (status, "availableAt", "createdAt");

-- Una entrega del outbox genera una notificación persistente por destinatario.
-- La clave de origen permite reintentar de forma segura si el proceso cae entre
-- la escritura de la notificación y el marcado del evento como procesado.
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS "sourceEventId" uuid;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_academic_source_recipient
  ON notifications ("sourceEventId", "userId")
  WHERE "sourceEventId" IS NOT NULL;

-- Contexto organizativo enlazado al libro académico inmutable ya existente.
-- El hash continúa residiendo en academic_audit_logs; este registro se crea en
-- la misma transacción y también es append-only.
CREATE TABLE IF NOT EXISTS academic_audit_contexts (
  "auditLogId" uuid PRIMARY KEY REFERENCES academic_audit_logs(id) ON DELETE RESTRICT,
  "actorRole" varchar(32),
  "effectiveAt" date,
  "correlationId" uuid NOT NULL,
  result varchar(20) NOT NULL DEFAULT 'success',
  origin varchar(48) NOT NULL DEFAULT 'mw_panel',
  "studentId" uuid REFERENCES students(id) ON DELETE RESTRICT,
  "subjectAssignmentId" uuid REFERENCES subject_assignments(id) ON DELETE RESTRICT,
  metadata jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_academic_audit_context_result CHECK (
    result IN ('success', 'rejected', 'failed', 'pending_approval')
  )
);
CREATE INDEX IF NOT EXISTS idx_academic_audit_context_correlation
  ON academic_audit_contexts ("correlationId");
CREATE INDEX IF NOT EXISTS idx_academic_audit_context_student
  ON academic_audit_contexts ("studentId", "createdAt");

CREATE OR REPLACE FUNCTION prevent_academic_audit_context_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'academic_audit_contexts is append-only';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_academic_audit_context_immutable ON academic_audit_contexts;
CREATE TRIGGER trg_academic_audit_context_immutable
  BEFORE UPDATE OR DELETE ON academic_audit_contexts
  FOR EACH ROW EXECUTE FUNCTION prevent_academic_audit_context_mutation();

CREATE TABLE IF NOT EXISTS academic_membership_migration_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "sourceTable" varchar(64) NOT NULL,
  "sourceRecordId" uuid NOT NULL,
  reason varchar(80) NOT NULL,
  details jsonb NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'open',
  "resolvedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
  "resolvedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_academic_membership_migration_issue UNIQUE ("sourceTable", "sourceRecordId"),
  CONSTRAINT chk_academic_membership_migration_issue_status CHECK (
    status IN ('open', 'resolved', 'ignored_with_reason')
  )
);

INSERT INTO migrations (timestamp, name)
SELECT 1793000000000, 'AcademicOrganizationCore1793000000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE timestamp = 1793000000000);

COMMIT;
