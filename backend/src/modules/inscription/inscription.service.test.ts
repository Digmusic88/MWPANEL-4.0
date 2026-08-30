import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { InscriptionPreview } from './inscription-field-map';
import { InscriptionService } from './inscription.service';

const FAMILY_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const YEAR_ID = '33333333-3333-4333-8333-333333333333';

const payload = (documentNumber: string): InscriptionPreview => ({
  student: {
    firstName: 'Ana', lastName: 'Gómez Ruiz', documentNumber,
    birthDate: '2017-05-03', birthPlace: '', email: '', phone: '',
    address: '', city: '', interests: '', notes: '', medicalText: '',
    photoConsent: null, exitConsent: null,
  },
  guardians: [],
  family: { displayName: 'Gómez Ruiz', siblings: '', notes: '' },
  bank: null,
  warnings: [],
});

test('commit persiste normalizado el documento extraído del PDF', async () => {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const manager = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes('INSERT INTO secretaria.families')) return [{ id: FAMILY_ID }];
      if (sql.includes('INSERT INTO secretaria.students')) return [{ id: STUDENT_ID }];
      return [];
    },
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;

  const result = await new InscriptionService(ds).commit(payload(' x 123-45 '), YEAR_ID);
  const insert = calls.find((call) => call.sql.includes('INSERT INTO secretaria.students'))!;

  assert.deepEqual(result, { studentId: STUDENT_ID, created: true });
  assert.match(insert.sql, /document_number/);
  assert.equal(insert.params[3], 'X123-45');
});

test('mergeInto completa el documento solo cuando el alumno existente lo tiene vacío', async () => {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const manager = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes('SELECT id, family_id FROM secretaria.students')) {
        return [{ id: STUDENT_ID, family_id: FAMILY_ID }];
      }
      return [];
    },
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;

  const result = await new InscriptionService(ds).commit(
    payload(' pa 12-345 '), YEAR_ID, null, STUDENT_ID,
  );
  const update = calls.find((call) =>
    call.sql.includes('document_number = COALESCE'))!;

  assert.deepEqual(result, { studentId: STUDENT_ID, created: false, merged: true });
  assert.equal(update.params[3], 'PA12-345');
});

test('al confirmar un duplicado completa su documento vacío sin crear otra ficha', async () => {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const ds = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return [{ id: STUDENT_ID }];
    },
  } as unknown as DataSource;

  const result = await new InscriptionService(ds).commit(
    payload(' 1234 5678 z '), YEAR_ID, STUDENT_ID,
  );

  assert.deepEqual(result, { studentId: STUDENT_ID, created: false });
  assert.match(calls[0].sql, /COALESCE\(NULLIF\(document_number,''\), \$2\)/);
  assert.deepEqual(calls[0].params, [STUDENT_ID, '12345678Z']);
});
