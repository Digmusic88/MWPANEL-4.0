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

test('replaceAssignments guarda varios días de Danza y mueve el origen en una sola transacción', async () => {
  const enrollmentId = '33333333-3333-4333-8333-333333333333';
  const targetGroupId = '44444444-4444-4444-8444-444444444444';
  const originGroupId = '55555555-5555-4555-8555-555555555555';
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const manager = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql.includes('SELECT se.code')) return [{ enrollmentService: 'DANZA', groupService: 'DANZA' }];
      if (sql.includes('FROM secretaria.schedule_slots')) {
        return [
          { weekday: 2, startTime: '17:00', room: 'Sala 1' },
          { weekday: 4, startTime: '17:00', room: 'Sala 1' },
        ];
      }
      return [];
    },
  };
  let transactions = 0;
  const ds = {
    transaction: async (run: (value: typeof manager) => Promise<unknown>) => {
      transactions += 1;
      return run(manager);
    },
  } as unknown as DataSource;

  const result = await new DanzaController(ds).replaceAssignments({
    enrollmentId,
    groupId: targetGroupId,
    originGroupId,
    days: [
      { weekday: 2, startTime: '17:00' },
      { weekday: 4, startTime: '17:00' },
    ],
  } as any);

  assert.equal(transactions, 1);
  assert.deepEqual(result, { ok: true, assignedDays: 2 });
  assert.equal(calls.filter(call => call.sql.includes('INSERT INTO secretaria.danza_assignments')).length, 2);
  assert.ok(calls.some(call => call.sql.includes('DELETE FROM secretaria.danza_assignments') && call.params?.[1] === originGroupId));
  assert.ok(calls.some(call => call.sql.includes('UPDATE secretaria.enrollments')));
});
