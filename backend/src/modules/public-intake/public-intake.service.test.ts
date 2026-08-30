import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { PublicIntakeService } from './public-intake.service';

const YEAR_ID = '11111111-1111-4111-8111-111111111111';
const FAMILY_ID = '22222222-2222-4222-8222-222222222222';
const SUBMISSION_ID = '33333333-3333-4333-8333-333333333333';
const STUDENT_IDS = [
  '44444444-4444-4444-8444-444444444444',
  '55555555-5555-4555-8555-555555555555',
];
const ENROLLMENT_IDS = [
  '66666666-6666-4666-8666-666666666666',
  '77777777-7777-4777-8777-777777777777',
];

test('createPreinscripcion crea una submission y enlaza todos los hijos en la misma transacción', async () => {
  const transactionCalls: Array<{ sql: string; params: unknown[] }> = [];
  let studentIndex = 0;
  let enrollmentIndex = 0;
  let transactionRuns = 0;

  const manager = {
    query: async (sql: string, params: unknown[] = []) => {
      transactionCalls.push({ sql, params });
      if (sql.includes('INSERT INTO secretaria.families')) return [{ id: FAMILY_ID }];
      if (sql.includes('INSERT INTO secretaria.web_intake_submissions')) return [{ id: SUBMISSION_ID }];
      if (sql.includes('INSERT INTO secretaria.students')) return [{ id: STUDENT_IDS[studentIndex++] }];
      if (sql.includes('INSERT INTO secretaria.enrollments')) return [{ id: ENROLLMENT_IDS[enrollmentIndex++] }];
      return [];
    },
  };
  const ds = {
    query: async (sql: string) => {
      if (sql.includes('secretaria.academic_years')) return [{ id: YEAR_ID }];
      throw new Error(`Consulta inesperada fuera de la transacción: ${sql}`);
    },
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => {
      transactionRuns += 1;
      return work(manager);
    },
  } as unknown as DataSource;

  const result = await new PublicIntakeService(ds).createPreinscripcion(
    {
      webRef: 'WEB-123',
      familia: {},
      hijos: [
        { alumno: { nombre: 'Ana', apellidos: 'Uno', dniNiePasaporte: ' x 123-45 ' }, servicios: ['escuela'] },
        { alumno: { nombre: 'Luis', apellidos: 'Dos' }, servicios: ['escuela'] },
      ],
    },
    { byHijo: [] },
  );

  assert.equal(transactionRuns, 1);
  assert.equal(result.submissionId, SUBMISSION_ID);
  assert.equal(result.familyId, FAMILY_ID);
  assert.equal(result.studentId, STUDENT_IDS[0]);
  assert.deepEqual(result.students, [
    { studentId: STUDENT_IDS[0], enrollmentIds: [ENROLLMENT_IDS[0]] },
    { studentId: STUDENT_IDS[1], enrollmentIds: [ENROLLMENT_IDS[1]] },
  ]);

  const submissionInsert = transactionCalls.find((call) =>
    call.sql.includes('INSERT INTO secretaria.web_intake_submissions'))!;
  assert.deepEqual(submissionInsert.params, [FAMILY_ID, 'WEB-123']);

  const studentLinks = transactionCalls.filter((call) =>
    call.sql.includes('INSERT INTO secretaria.web_intake_submission_students'));
  assert.deepEqual(studentLinks.map((call) => call.params), [
    [SUBMISSION_ID, STUDENT_IDS[0]],
    [SUBMISSION_ID, STUDENT_IDS[1]],
  ]);

  const studentInserts = transactionCalls.filter((call) =>
    call.sql.includes('INSERT INTO secretaria.students'));
  assert.match(studentInserts[0].sql, /document_number/);
  assert.equal(studentInserts[0].params[3], 'X123-45');
  assert.equal(studentInserts[1].params[3], null);
});

test('createPreinscripcion aborta toda la solicitud si falta algún servicio solicitado', async () => {
  let transactionRuns = 0;
  const ds = {
    query: async (sql: string) => {
      if (sql.includes('secretaria.academic_years')) return [{ id: YEAR_ID }];
      if (sql.includes('secretaria.services')) return [];
      throw new Error(`Consulta inesperada: ${sql}`);
    },
    transaction: async () => {
      transactionRuns += 1;
      throw new Error('La transacción no debería comenzar');
    },
  } as unknown as DataSource;

  await assert.rejects(
    () => new PublicIntakeService(ds).createPreinscripcion(
      {
        familia: {},
        hijos: [{ alumno: { nombre: 'Ana', apellidos: 'Uno' }, servicios: ['ingles'] }],
      },
      { byHijo: [] },
    ),
    /No se pudieron resolver los servicios: ingles/,
  );
  assert.equal(transactionRuns, 0);
});
