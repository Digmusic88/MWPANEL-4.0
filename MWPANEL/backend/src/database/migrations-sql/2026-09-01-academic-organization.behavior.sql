-- Prueba conductual destructiva solo sobre una copia efímera y aislada.
-- Todas las filas sintéticas viven dentro de una transacción que termina en
-- ROLLBACK. El guard de nombre impide ejecutarla por error sobre producción.

\set ON_ERROR_STOP on

DO $$
BEGIN
  IF current_database() NOT LIKE 'mw_academic_behavior_%' THEN
    RAISE EXCEPTION 'Esta prueba solo puede ejecutarse en mw_academic_behavior_%%';
  END IF;
END $$;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  year_id uuid;
  year_start date;
  year_end date;
  group_id uuid;
  other_group_id uuid;
  teacher_id uuid;
  student_one_id uuid;
  student_two_id uuid;
  classroom_id uuid;
  slot_id uuid;
  slot_start time;
  slot_end time;
  actor_id uuid;
  occurrence_date date;
  alternate_date date;
  session_id uuid := gen_random_uuid();
  attendance_one_id uuid := gen_random_uuid();
  attendance_two_id uuid := gen_random_uuid();
  passed integer := 0;
BEGIN
  SELECT id, "startDate"::date, "endDate"::date
    INTO year_id, year_start, year_end
    FROM academic_years
   WHERE "isCurrent" = true
   ORDER BY id
   LIMIT 1;

  SELECT assignment.id, assignment."teacherId"
    INTO group_id, teacher_id
    FROM subject_assignments assignment
   WHERE assignment."academicYearId" = year_id
   ORDER BY assignment.id
   LIMIT 1;

  SELECT assignment.id
    INTO other_group_id
    FROM subject_assignments assignment
   WHERE assignment."academicYearId" = year_id
     AND assignment.id <> group_id
   ORDER BY assignment.id
   LIMIT 1;

  SELECT student.id
    INTO student_one_id
    FROM students student
    JOIN users account ON account.id = student."userId"
   WHERE account."isActive" = true
   ORDER BY student.id
   LIMIT 1;

  SELECT student.id
    INTO student_two_id
    FROM students student
    JOIN users account ON account.id = student."userId"
   WHERE account."isActive" = true
     AND student.id <> student_one_id
   ORDER BY student.id
   LIMIT 1;

  SELECT id INTO classroom_id
    FROM classrooms
   WHERE "isActive" = true
   ORDER BY id
   LIMIT 1;

  SELECT id, "startTime", "endTime"
    INTO slot_id, slot_start, slot_end
    FROM time_slots
   WHERE "isActive" = true
     AND "isBreak" = false
     AND "startTime" < "endTime"
   ORDER BY "order", id
   LIMIT 1;

  SELECT id INTO actor_id
    FROM users
   WHERE role = 'admin' AND "isActive" = true
   ORDER BY id
   LIMIT 1;

  SELECT day_value::date
    INTO occurrence_date
    FROM generate_series(year_start, year_end, interval '1 day') day_value
   WHERE extract(isodow FROM day_value) BETWEEN 1 AND 5
   ORDER BY day_value
   LIMIT 1;

  SELECT day_value::date
    INTO alternate_date
    FROM generate_series(occurrence_date + 1, year_end, interval '1 day') day_value
   ORDER BY day_value
   LIMIT 1;

  IF year_id IS NULL OR group_id IS NULL OR other_group_id IS NULL
     OR teacher_id IS NULL OR student_one_id IS NULL OR student_two_id IS NULL
     OR classroom_id IS NULL OR slot_id IS NULL OR actor_id IS NULL
     OR occurrence_date IS NULL OR alternate_date IS NULL THEN
    RAISE EXCEPTION 'La copia no contiene fixtures académicas suficientes';
  END IF;

  INSERT INTO subject_group_memberships (
    "studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
    status, reason, source, "sourceRecordId", "changedByUserId", "changedByRole"
  ) VALUES (
    student_one_id, group_id, year_id, year_start,
    'active', 'Prueba conductual aislada', 'behavior_test', gen_random_uuid(), actor_id, 'admin'
  );

  INSERT INTO schedule_sessions (
    id, "subjectAssignmentId", "classroomId", "timeSlotId", "dayOfWeek",
    "academicYearId", "startDate", "endDate", "isActive", "recurrenceType",
    "occurrenceDate", timezone, status, version, notes
  ) VALUES (
    session_id, group_id, classroom_id, slot_id,
    extract(isodow FROM occurrence_date)::integer::text::schedule_sessions_dayofweek_enum,
    year_id, occurrence_date, occurrence_date, true, 'one_off',
    occurrence_date, 'Europe/Madrid', 'active', 1, 'academic behavior test'
  );

  INSERT INTO attendance_session_records (
    id, "studentId", "subjectAssignmentId", "scheduleSessionId",
    "academicYearId", "occurrenceDate", "occurrenceStartTime",
    "occurrenceEndTime", "occurrenceClassroomId", "occurrenceTimezone",
    "responsibleTeacherIds", status, "markedByUserId",
    "responsibleTeacherId", version
  ) VALUES (
    attendance_one_id, student_one_id, group_id, session_id,
    year_id, occurrence_date, slot_start, slot_end, classroom_id,
    'Europe/Madrid', ARRAY[teacher_id], 'present', actor_id, teacher_id, 1
  );
  passed := passed + 1;

  -- Corregir el estado y su versión está permitido; el snapshot no cambia.
  UPDATE attendance_session_records
     SET status = 'absent', version = 2, "updatedAt" = now()
   WHERE id = attendance_one_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se pudo corregir la asistencia'; END IF;
  passed := passed + 1;

  -- Cambiar cualquier parte del contexto histórico debe rechazarse.
  BEGIN
    UPDATE attendance_session_records
       SET "occurrenceStartTime" = ("occurrenceStartTime" + interval '1 minute')::time
     WHERE id = attendance_one_id;
    RAISE EXCEPTION 'El snapshot histórico pudo modificarse';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    passed := passed + 1;
  END;

  -- No puede registrarse a un alumno que no pertenecía al grupo en la fecha.
  BEGIN
    INSERT INTO attendance_session_records (
      "studentId", "subjectAssignmentId", "scheduleSessionId",
      "academicYearId", "occurrenceDate", "occurrenceStartTime",
      "occurrenceEndTime", "occurrenceClassroomId", "occurrenceTimezone",
      "responsibleTeacherIds", status, "markedByUserId", "responsibleTeacherId"
    ) VALUES (
      student_two_id, group_id, session_id, year_id, occurrence_date,
      slot_start, slot_end, classroom_id, 'Europe/Madrid', ARRAY[teacher_id],
      'present', actor_id, teacher_id
    );
    RAISE EXCEPTION 'Se aceptó asistencia sin pertenencia efectiva';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    passed := passed + 1;
  END;

  INSERT INTO subject_group_memberships (
    "studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
    status, reason, source, "sourceRecordId", "changedByUserId", "changedByRole"
  ) VALUES (
    student_two_id, group_id, year_id, year_start,
    'active', 'Prueba conductual aislada', 'behavior_test', gen_random_uuid(), actor_id, 'admin'
  );

  -- Todos los alumnos de una ocurrencia comparten exactamente el contexto.
  BEGIN
    INSERT INTO attendance_session_records (
      "studentId", "subjectAssignmentId", "scheduleSessionId",
      "academicYearId", "occurrenceDate", "occurrenceStartTime",
      "occurrenceEndTime", "occurrenceClassroomId", "occurrenceTimezone",
      "responsibleTeacherIds", status, "markedByUserId", "responsibleTeacherId"
    ) VALUES (
      student_two_id, group_id, session_id, year_id, occurrence_date,
      (slot_start + interval '1 minute')::time, slot_end, classroom_id,
      'Europe/Madrid', ARRAY[teacher_id], 'present', actor_id, teacher_id
    );
    RAISE EXCEPTION 'Se aceptaron dos contextos para la misma ocurrencia';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    passed := passed + 1;
  END;

  INSERT INTO attendance_session_records (
    id, "studentId", "subjectAssignmentId", "scheduleSessionId",
    "academicYearId", "occurrenceDate", "occurrenceStartTime",
    "occurrenceEndTime", "occurrenceClassroomId", "occurrenceTimezone",
    "responsibleTeacherIds", status, "markedByUserId",
    "responsibleTeacherId", version
  ) VALUES (
    attendance_two_id, student_two_id, group_id, session_id,
    year_id, occurrence_date, slot_start, slot_end, classroom_id,
    'Europe/Madrid', ARRAY[teacher_id], 'present', actor_id, teacher_id, 1
  );
  passed := passed + 1;

  -- La fecha efectiva siempre debe pertenecer al curso académico.
  BEGIN
    INSERT INTO attendance_session_records (
      "studentId", "subjectAssignmentId", "scheduleSessionId",
      "academicYearId", "occurrenceDate", "occurrenceStartTime",
      "occurrenceEndTime", "occurrenceClassroomId", "occurrenceTimezone",
      "responsibleTeacherIds", status, "markedByUserId", "responsibleTeacherId"
    ) VALUES (
      student_one_id, group_id, session_id, year_id, year_end + 1,
      slot_start, slot_end, classroom_id, 'Europe/Madrid', ARRAY[teacher_id],
      'present', actor_id, teacher_id
    );
    RAISE EXCEPTION 'Se aceptó asistencia fuera del curso';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    passed := passed + 1;
  END;

  -- El array de docentes no puede contener identidades inexistentes.
  BEGIN
    INSERT INTO attendance_session_records (
      "studentId", "subjectAssignmentId", "scheduleSessionId",
      "academicYearId", "occurrenceDate", "occurrenceStartTime",
      "occurrenceEndTime", "occurrenceClassroomId", "occurrenceTimezone",
      "responsibleTeacherIds", status, "markedByUserId", "responsibleTeacherId"
    ) VALUES (
      student_one_id, group_id, session_id, year_id, alternate_date,
      slot_start, slot_end, classroom_id, 'Europe/Madrid',
      ARRAY['00000000-0000-4000-8000-000000000001'::uuid],
      'present', actor_id, NULL
    );
    RAISE EXCEPTION 'Se aceptó un docente inexistente en el snapshot';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    passed := passed + 1;
  END;

  -- La FK compuesta impide reinterpretar la sesión como otro grupo.
  INSERT INTO subject_group_memberships (
    "studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
    status, reason, source, "sourceRecordId", "changedByUserId", "changedByRole"
  ) VALUES (
    student_one_id, other_group_id, year_id, year_start,
    'active', 'Prueba conductual aislada', 'behavior_test', gen_random_uuid(), actor_id, 'admin'
  );
  BEGIN
    INSERT INTO attendance_session_records (
      "studentId", "subjectAssignmentId", "scheduleSessionId",
      "academicYearId", "occurrenceDate", "occurrenceStartTime",
      "occurrenceEndTime", "occurrenceClassroomId", "occurrenceTimezone",
      "responsibleTeacherIds", status, "markedByUserId", "responsibleTeacherId"
    ) VALUES (
      student_one_id, other_group_id, session_id, year_id, alternate_date,
      slot_start, slot_end, classroom_id, 'Europe/Madrid', ARRAY[teacher_id],
      'present', actor_id, teacher_id
    );
    RAISE EXCEPTION 'La FK compuesta aceptó un grupo ajeno a la sesión';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    passed := passed + 1;
  END;

  -- Un segundo intervalo del mismo alumno/grupo no puede solaparse.
  BEGIN
    INSERT INTO subject_group_memberships (
      "studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
      "effectiveTo", status, reason, source, "sourceRecordId",
      "changedByUserId", "changedByRole"
    ) VALUES (
      student_one_id, group_id, year_id, occurrence_date,
      occurrence_date + 2, 'ended', 'Prueba conductual aislada',
      'behavior_test', gen_random_uuid(), actor_id, 'admin'
    );
    RAISE EXCEPTION 'Se aceptó una pertenencia temporal solapada';
  EXCEPTION WHEN SQLSTATE '23P01' THEN
    passed := passed + 1;
  END;

  -- Un docente usado por un snapshot no puede borrarse físicamente.
  BEGIN
    DELETE FROM teachers WHERE id = teacher_id;
    RAISE EXCEPTION 'Se pudo borrar un docente con historial de asistencia';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    passed := passed + 1;
  END;

  IF (SELECT count(*) FROM attendance_session_records
       WHERE "scheduleSessionId" = session_id) <> 2 THEN
    RAISE EXCEPTION 'La ocurrencia no conserva exactamente dos filas válidas';
  END IF;
  passed := passed + 1;

  IF passed <> 12 THEN
    RAISE EXCEPTION 'Pruebas conductuales incompletas: %/12', passed;
  END IF;

  RAISE NOTICE 'academic_behavior_passed=%', passed;
END $$;

ROLLBACK;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM subject_group_memberships WHERE source = 'behavior_test')
     OR EXISTS (SELECT 1 FROM schedule_sessions WHERE notes = 'academic behavior test') THEN
    RAISE EXCEPTION 'El rollback de la prueba conductual dejó residuos';
  END IF;
  RAISE NOTICE 'academic_behavior_rollback=clean';
END $$;
