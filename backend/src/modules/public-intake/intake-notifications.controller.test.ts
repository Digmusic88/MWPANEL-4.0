import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SECRETARIA_ROLES } from '../../common/secretaria-auth.guard';
import {
  groupIntakeNotifications,
  IntakeNotificationsController,
  IntakeNotificationRow,
} from './intake-notifications.controller';

const SUBMISSION_1 = '11111111-1111-4111-8111-111111111111';
const SUBMISSION_2 = '22222222-2222-4222-8222-222222222222';
const FAMILY_1 = '33333333-3333-4333-8333-333333333333';
const FAMILY_2 = '44444444-4444-4444-8444-444444444444';
const STUDENT_1 = '55555555-5555-4555-8555-555555555555';
const STUDENT_2 = '66666666-6666-4666-8666-666666666666';
const STUDENT_3 = '77777777-7777-4777-8777-777777777777';
const ENROLLMENT_1 = '88888888-8888-4888-8888-888888888888';
const ENROLLMENT_2 = '99999999-9999-4999-8999-999999999999';
const ENROLLMENT_3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function row(overrides: Partial<IntakeNotificationRow> = {}): IntakeNotificationRow {
  return {
    submissionId: SUBMISSION_1,
    familyId: FAMILY_1,
    familyName: 'Familia Uno',
    webRef: 'WEB-10',
    createdAt: '2026-08-25T08:00:00.000Z',
    primaryContactName: 'Tutor Uno',
    primaryPhone: '600000000',
    primaryEmail: 'tutor@example.test',
    studentId: STUDENT_1,
    studentName: 'Ana Alumna',
    enrollmentId: ENROLLMENT_1,
    serviceName: 'Inglés',
    serviceStatus: 'preinscrito',
    ...overrides,
  };
}

test('groupIntakeNotifications agrupa servicios y alumnos y cuenta alumnos únicos', () => {
  const result = groupIntakeNotifications([
    row(),
    row({ enrollmentId: ENROLLMENT_2, serviceName: 'Danza' }),
    row({ studentId: STUDENT_2, studentName: 'Luis Alumno', enrollmentId: ENROLLMENT_3, serviceName: 'Apoyo' }),
    row({
      submissionId: SUBMISSION_2,
      familyId: FAMILY_2,
      familyName: 'Familia Dos',
      webRef: null,
      studentId: STUDENT_3,
      studentName: 'Marta Alumna',
      enrollmentId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    }),
  ]);

  assert.equal(result.count, 3);
  assert.equal(result.submissions.length, 2);
  assert.deepEqual(result.submissions[0].students.map((student) => student.id), [STUDENT_1, STUDENT_2]);
  assert.deepEqual(result.submissions[0].students[0].services, [
    { id: ENROLLMENT_1, name: 'Inglés', status: 'preinscrito' },
    { id: ENROLLMENT_2, name: 'Danza', status: 'preinscrito' },
  ]);
  assert.equal(result.submissions[1].students[0].id, STUDENT_3);
});

test('list limita la cola a joins sin revisar y preinscripciones del curso activo', async () => {
  let sql = '';
  const ds = {
    query: async (query: string) => {
      sql = query;
      return [row()];
    },
  } as unknown as DataSource;

  const result = await new IntakeNotificationsController(ds).list();

  assert.equal(result.count, 1);
  assert.match(sql, /wiss\.reviewed_at IS NULL/);
  assert.match(sql, /e\.status = 'preinscrito'/);
  assert.match(sql, /ay\.is_active = true/);
});

test('consulta y revisión permiten los tres roles de gestión', () => {
  const expected = ['secretaria_admin', 'secretaria_staff', 'direccion'];
  assert.deepEqual(
    Reflect.getMetadata(SECRETARIA_ROLES, IntakeNotificationsController.prototype.list),
    expected,
  );
  assert.deepEqual(
    Reflect.getMetadata(SECRETARIA_ROLES, IntakeNotificationsController.prototype.review),
    expected,
  );
});

test('review marca únicamente el alumno de la solicitud y registra al usuario', async () => {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const reviewedAt = '2026-08-25T10:00:00.000Z';
  const ds = {
    query: async (sql: string, params: unknown[]) => {
      calls.push({ sql, params });
      return [{ reviewedAt }];
    },
  } as unknown as DataSource;

  const result = await new IntakeNotificationsController(ds).review(
    SUBMISSION_1,
    STUDENT_1,
    { user: { id: USER_ID } },
  );

  assert.deepEqual(result, { ok: true, submissionId: SUBMISSION_1, studentId: STUDENT_1, reviewedAt });
  assert.deepEqual(calls[0].params, [SUBMISSION_1, STUDENT_1, USER_ID]);
  assert.match(calls[0].sql, /reviewed_at IS NULL/);
  assert.doesNotMatch(calls[0].sql, /academic_years|e\.status/);
});

test('review es idempotente si el alumno ya estaba revisado', async () => {
  const reviewedAt = '2026-08-24T10:00:00.000Z';
  let call = 0;
  const ds = {
    query: async () => (++call === 1 ? [] : [{ reviewedAt, isPending: true }]),
  } as unknown as DataSource;

  const result = await new IntakeNotificationsController(ds).review(
    SUBMISSION_1,
    STUDENT_1,
    { user: { id: USER_ID } },
  );

  assert.equal(result.ok, true);
  assert.equal(result.alreadyReviewed, true);
  assert.equal(result.reviewedAt, reviewedAt);
});

test('review devuelve 404 solo cuando no existe la relación solicitud-alumno', async () => {
  let call = 0;
  const ds = {
    query: async () => (++call === 1 ? [] : []),
  } as unknown as DataSource;
  const controller = new IntakeNotificationsController(ds);

  await assert.rejects(
    () => controller.review(SUBMISSION_1, STUDENT_1, { user: { id: USER_ID } }),
    NotFoundException,
  );
});
