import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { ApoyoController } from './apoyo.controller';

const ENROLLMENT_ID = '11111111-1111-4111-8111-111111111111';
const TARGET_GROUP_ID = '22222222-2222-4222-8222-222222222222';
const ORIGIN_GROUP_ID = '33333333-3333-4333-8333-333333333333';

test('replaceAssignments guarda varias franjas de Apoyo y mueve el origen en una sola transacción', async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const manager = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql.includes('SELECT se.code')) {
        return [{ enrollmentService: 'APOYO', groupService: 'APOYO' }];
      }
      if (sql.includes('FROM secretaria.schedule_slots')) {
        return [
          { weekday: 1, slotTime: '16:30', room: 'Aula 1' },
          { weekday: 3, slotTime: '17:15', room: 'Aula 2' },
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

  const result = await new ApoyoController(ds).replaceAssignments({
    enrollmentId: ENROLLMENT_ID,
    groupId: TARGET_GROUP_ID,
    originGroupId: ORIGIN_GROUP_ID,
    slots: [
      { weekday: 1, slotTime: '16:30', hours: 1 },
      { weekday: 3, slotTime: '17:15', hours: 1.5 },
    ],
  } as any);

  assert.equal(transactions, 1);
  assert.deepEqual(result, { ok: true, assignedSlots: 2 });
  assert.equal(calls.filter(call => call.sql.includes('INSERT INTO secretaria.apoyo_assignments')).length, 2);
  assert.ok(calls.some(call => call.sql.includes('DELETE FROM secretaria.apoyo_assignments') && call.params?.[1] === ORIGIN_GROUP_ID));
  assert.ok(calls.some(call => call.sql.includes('UPDATE secretaria.enrollments')));
});

test('replaceAssignments rechaza una franja que no pertenece al grupo', async () => {
  const manager = {
    query: async (sql: string) => {
      if (sql.includes('SELECT se.code')) return [{ enrollmentService: 'APOYO', groupService: 'APOYO' }];
      if (sql.includes('FROM secretaria.schedule_slots')) return [{ weekday: 1, slotTime: '16:30' }];
      return [];
    },
  };
  const ds = { transaction: (run: (value: typeof manager) => Promise<unknown>) => run(manager) } as unknown as DataSource;

  await assert.rejects(
    () => new ApoyoController(ds).replaceAssignments({
      enrollmentId: ENROLLMENT_ID,
      groupId: TARGET_GROUP_ID,
      slots: [{ weekday: 2, slotTime: '16:30', hours: 1 }],
    } as any),
    /no pertenece al horario del grupo/,
  );
});
