'use strict';

/**
 * Carrera real sobre una copia PostgreSQL efímera. Nunca se ejecuta contra una
 * base cuyo nombre no empiece por mw_academic_behavior_. No imprime IDs ni PII.
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const { randomUUID } = require('crypto');
const { Pool } = require('pg');

const database = process.env.DB_NAME;
if (!database || !database.startsWith('mw_academic_behavior_')) {
  throw new Error('La prueba de concurrencia solo admite una copia mw_academic_behavior_*');
}

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database,
  max: 6,
});

const source = 'behavior_concurrency';
let sessionId = null;

async function waitForLock(client, pid, label) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const result = await client.query(
      `SELECT wait_event_type AS "waitEventType"
         FROM pg_stat_activity
        WHERE pid = $1`,
      [pid],
    );
    if (result.rows[0]?.waitEventType === 'Lock') {
      console.log(`${label}_wait=Lock`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${label}: la segunda transacción no esperó un lock`);
}

async function fixture(control) {
  const context = await control.query(
    `SELECT year_row.id AS "yearId",
            year_row."startDate"::date AS "yearStart",
            year_row."endDate"::date AS "yearEnd",
            assignment.id AS "groupId",
            assignment."teacherId" AS "teacherId",
            other_assignment.id AS "otherGroupId",
            classroom.id AS "classroomId",
            slot.id AS "slotId",
            slot."startTime" AS "startTime",
            slot."endTime" AS "endTime",
            actor.id AS "actorId",
            occurrence.day_value::date AS "occurrenceDate"
       FROM academic_years year_row
       JOIN LATERAL (
         SELECT row_value.* FROM subject_assignments row_value
          WHERE row_value."academicYearId" = year_row.id
          ORDER BY row_value.id LIMIT 1
       ) assignment ON true
       JOIN LATERAL (
         SELECT row_value.* FROM subject_assignments row_value
          WHERE row_value."academicYearId" = year_row.id
            AND row_value.id <> assignment.id
          ORDER BY row_value.id LIMIT 1
       ) other_assignment ON true
       JOIN LATERAL (
         SELECT row_value.* FROM classrooms row_value
          WHERE row_value."isActive" = true ORDER BY row_value.id LIMIT 1
       ) classroom ON true
       JOIN LATERAL (
         SELECT row_value.* FROM time_slots row_value
          WHERE row_value."isActive" = true
            AND row_value."isBreak" = false
            AND row_value."startTime" < row_value."endTime"
          ORDER BY row_value."order", row_value.id LIMIT 1
       ) slot ON true
       JOIN LATERAL (
         SELECT row_value.* FROM users row_value
          WHERE row_value.role = 'admin' AND row_value."isActive" = true
          ORDER BY row_value.id LIMIT 1
       ) actor ON true
       JOIN LATERAL (
         SELECT day_value
           FROM generate_series(year_row."startDate", year_row."endDate", interval '1 day') day_value
          WHERE extract(isodow FROM day_value) BETWEEN 1 AND 5
          ORDER BY day_value LIMIT 1
       ) occurrence ON true
      WHERE year_row."isCurrent" = true
      ORDER BY year_row.id
      LIMIT 1`,
  );
  const students = await control.query(
    `SELECT student.id
       FROM students student
       JOIN users account ON account.id = student."userId"
      WHERE account."isActive" = true
      ORDER BY student.id
      LIMIT 3`,
  );
  if (!context.rows[0] || students.rows.length < 3) {
    throw new Error('La copia no contiene fixtures suficientes para la carrera');
  }
  return { ...context.rows[0], studentIds: students.rows.map((row) => row.id) };
}

async function setup(control, data) {
  sessionId = randomUUID();
  await control.query('BEGIN');
  try {
    for (const studentId of data.studentIds.slice(0, 2)) {
      await control.query(
        `INSERT INTO subject_group_memberships(
           "studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
           status, reason, source, "sourceRecordId", "changedByUserId", "changedByRole"
         ) VALUES ($1,$2,$3,$4,'active','Carrera aislada',$5,$6,$7,'admin')`,
        [studentId, data.groupId, data.yearId, data.yearStart, source, randomUUID(), data.actorId],
      );
    }
    await control.query(
      `INSERT INTO schedule_sessions(
         id, "subjectAssignmentId", "classroomId", "timeSlotId", "dayOfWeek",
         "academicYearId", "startDate", "endDate", "isActive", "recurrenceType",
         "occurrenceDate", timezone, status, version, notes
       ) VALUES (
         $1,$2,$3,$4,
         extract(isodow FROM $5::date)::integer::text::schedule_sessions_dayofweek_enum,
         $6,$5,$5,true,'one_off',$5,'Europe/Madrid','active',1,$7
       )`,
      [sessionId, data.groupId, data.classroomId, data.slotId, data.occurrenceDate, data.yearId, source],
    );
    await control.query('COMMIT');
  } catch (error) {
    await control.query('ROLLBACK');
    throw error;
  }
}

function attendanceInsert(differentContext = false) {
  return `INSERT INTO attendance_session_records(
      "studentId", "subjectAssignmentId", "scheduleSessionId", "academicYearId",
      "occurrenceDate", "occurrenceStartTime", "occurrenceEndTime",
      "occurrenceClassroomId", "occurrenceTimezone", "responsibleTeacherIds",
      status, "markedByUserId", "responsibleTeacherId", version
    ) VALUES (
      $1,$2,$3,$4,$5,
      ${differentContext ? "($6::time + interval '1 minute')::time" : '$6::time'},
      $7::time,$8,'Europe/Madrid',ARRAY[$9::uuid],
      'present',$10,$9,1
    )`;
}

async function attendanceRace(control, first, second, data) {
  await first.query('BEGIN');
  await second.query('BEGIN');
  const values = [
    data.studentIds[0], data.groupId, sessionId, data.yearId,
    data.occurrenceDate, data.startTime, data.endTime, data.classroomId,
    data.teacherId, data.actorId,
  ];
  await first.query(attendanceInsert(false), values);

  const competing = second
    .query(attendanceInsert(true), [data.studentIds[1], ...values.slice(1)])
    .then(() => ({ ok: true }))
    .catch((error) => ({ ok: false, code: error.code }));

  await waitForLock(control, second.processID, 'attendance_race');
  await first.query('COMMIT');
  const result = await competing;
  await second.query('ROLLBACK');
  if (result.ok || result.code !== '23514') {
    throw new Error(`La carrera de snapshot terminó con ${result.code || 'commit'}`);
  }
  const count = await control.query(
    `SELECT count(*)::int AS count FROM attendance_session_records
      WHERE "scheduleSessionId" = $1`,
    [sessionId],
  );
  if (count.rows[0].count !== 1) throw new Error('La carrera dejó más de un snapshot');
  console.log('attendance_race_rejected=23514 rows=1');
}

async function membershipRace(control, first, second, data) {
  await first.query('BEGIN');
  await second.query('BEGIN');
  const insert = `INSERT INTO subject_group_memberships(
      "studentId", "subjectAssignmentId", "academicYearId", "effectiveFrom",
      status, reason, source, "sourceRecordId", "changedByUserId", "changedByRole"
    ) VALUES ($1,$2,$3,$4,'active','Carrera aislada',$5,$6,$7,'admin')`;
  const base = [data.studentIds[2], data.otherGroupId, data.yearId, data.yearStart, source];
  await first.query(insert, [...base, randomUUID(), data.actorId]);
  const competing = second
    .query(insert, [...base, randomUUID(), data.actorId])
    .then(() => ({ ok: true }))
    .catch((error) => ({ ok: false, code: error.code }));

  await waitForLock(control, second.processID, 'membership_race');
  await first.query('COMMIT');
  const result = await competing;
  await second.query('ROLLBACK');
  if (result.ok || !['23505', '23P01'].includes(result.code)) {
    throw new Error(`La carrera de pertenencia terminó con ${result.code || 'commit'}`);
  }
  const count = await control.query(
    `SELECT count(*)::int AS count FROM subject_group_memberships
      WHERE "studentId" = $1 AND "subjectAssignmentId" = $2 AND status = 'active'`,
    [data.studentIds[2], data.otherGroupId],
  );
  if (count.rows[0].count !== 1) throw new Error('La carrera dejó pertenencias duplicadas');
  console.log(`membership_race_rejected=${result.code} rows=1`);
}

async function cleanup(control) {
  await control.query('BEGIN');
  try {
    if (sessionId) {
      await control.query(
        'DELETE FROM attendance_session_records WHERE "scheduleSessionId" = $1',
        [sessionId],
      );
      await control.query('DELETE FROM schedule_sessions WHERE id = $1', [sessionId]);
    }
    await control.query('DELETE FROM subject_group_memberships WHERE source = $1', [source]);
    await control.query('COMMIT');
  } catch (error) {
    await control.query('ROLLBACK');
    throw error;
  }
  const residue = await control.query(
    `SELECT
       (SELECT count(*)::int FROM subject_group_memberships WHERE source = $1)
       + (SELECT count(*)::int FROM schedule_sessions WHERE notes = $1) AS count`,
    [source],
  );
  if (residue.rows[0].count !== 0) throw new Error('La carrera dejó residuos');
  console.log('concurrency_cleanup=clean');
}

async function main() {
  const control = await pool.connect();
  const first = await pool.connect();
  const second = await pool.connect();
  let exitError = null;
  try {
    const current = await control.query('SELECT current_database() AS name');
    if (!current.rows[0].name.startsWith('mw_academic_behavior_')) {
      throw new Error('Guard de base efímera incumplido');
    }
    const data = await fixture(control);
    await setup(control, data);
    await attendanceRace(control, first, second, data);
    await membershipRace(control, first, second, data);
  } catch (error) {
    exitError = error;
    await first.query('ROLLBACK').catch(() => undefined);
    await second.query('ROLLBACK').catch(() => undefined);
  }
  try {
    await cleanup(control);
  } catch (cleanupError) {
    exitError = exitError || cleanupError;
  }
  control.release();
  first.release();
  second.release();
  await pool.end();
  if (exitError) throw exitError;
}

main().catch((error) => {
  console.error(`concurrency_check_error=${error.message}`);
  process.exit(1);
});
