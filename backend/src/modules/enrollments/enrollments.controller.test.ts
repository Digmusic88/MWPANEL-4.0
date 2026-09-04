import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { EnrollmentsController } from './enrollments.controller';

test('board incluye todas las matrículas activas del alumno del mismo curso', async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (calls.length === 1) return [];
      return [];
    },
  } as unknown as DataSource;

  await new EnrollmentsController(ds).board(
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
  );

  assert.equal(calls.length, 2);
  const studentsSql = calls[1].sql;
  assert.match(studentsSql, /e\.student_id AS "studentId"/);
  assert.match(studentsSql, /AS "activeEnrollments"/);
  assert.match(studentsSql, /ea\.student_id=st\.id/);
  assert.match(studentsSql, /ea\.academic_year_id=e\.academic_year_id/);
  assert.match(studentsSql, /ea\.status IN \('matriculado','preinscrito','lista_espera','pendiente'\)/);
  assert.match(studentsSql, /'serviceName', sva\.name/);
  assert.match(studentsSql, /'groupName', ga\.name/);
  assert.match(studentsSql, /'groupNames', COALESCE/);
  assert.match(studentsSql, /WHERE ge\.id=ea\.group_id/);
  assert.match(studentsSql, /FROM secretaria\.apoyo_assignments aa/);
  assert.match(studentsSql, /aa\.enrollment_id=ea\.id/);
  assert.match(studentsSql, /FROM secretaria\.danza_assignments da/);
  assert.match(studentsSql, /da\.enrollment_id=ea\.id/);
  assert.match(studentsSql, /UNION/);
});

test('board calcula ageAtDec31 a partir del curso académico activo', async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return [];
    },
  } as unknown as DataSource;

  await new EnrollmentsController(ds).board(
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
  );

  const studentsSql = calls[1].sql;
  assert.match(studentsSql, /JOIN secretaria\.academic_years ay ON ay\.id=\$1/);
  assert.match(
    studentsSql,
    /EXTRACT\(YEAR FROM ay\.start_date\) - EXTRACT\(YEAR FROM COALESCE\(st\.birth_date, va\.birth_date\)\)/,
  );
  assert.match(studentsSql, /AS "ageAtDec31"/);
});

test('board incluye additionalTeacherNames en la query de groups', async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => { calls.push({ sql, params }); return []; },
  } as unknown as DataSource;

  await new EnrollmentsController(ds).board(
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
  );

  const groupsSql = calls[0].sql;
  assert.match(groupsSql, /FROM secretaria\.group_teachers gt2/);
  assert.match(groupsSql, /JOIN secretaria\.teachers t2 ON t2\.id=gt2\.teacher_id/);
  assert.match(groupsSql, /AS "additionalTeacherNames"/);
});
