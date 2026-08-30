import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { DanzaController } from './danza.controller';
import { SECRETARIA_ROLES } from '../../common/secretaria-auth.guard';

const YEAR_ID = '11111111-1111-4111-8111-111111111111';
const DANZA_SERVICE_ID = '22222222-2222-4222-8222-222222222222';

test('board limita la lectura transversal a los roles de gestión', () => {
  const roles = Reflect.getMetadata(SECRETARIA_ROLES, DanzaController.prototype.board);
  assert.deepEqual(roles, ['secretaria_admin', 'secretaria_staff', 'direccion']);
});

test('board incluye alumno y todas sus matrículas activas con grupos deduplicados', async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (calls.length === 1) return [{ id: DANZA_SERVICE_ID }];
      return [];
    },
  } as unknown as DataSource;

  await new DanzaController(ds).board(YEAR_ID);

  assert.equal(calls.length, 3);
  assert.deepEqual(calls[1].params, [YEAR_ID, DANZA_SERVICE_ID]);
  assert.deepEqual(calls[2].params, [YEAR_ID, DANZA_SERVICE_ID]);

  const studentsSql = calls[2].sql;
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
  assert.match(studentsSql, /FROM secretaria\.danza_assignments da_active/);
  assert.match(studentsSql, /da_active\.enrollment_id=ea\.id/);
  assert.match(studentsSql, /UNION/);
});
