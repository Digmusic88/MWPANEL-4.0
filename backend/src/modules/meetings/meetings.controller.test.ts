import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { MeetingsController, assigneeIdsFrom } from './meetings.controller';

const TEACHER_1 = '11111111-1111-4111-8111-111111111111';
const TEACHER_2 = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

type QueryCall = { sql: string; params: unknown[] };

function controllerWithTransaction(calls: QueryCall[]) {
  const manager = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes('MAX(order_index)')) return [{ n: 3 }];
      if (sql.includes('INSERT INTO secretaria.meeting_items')) return [{ id: ITEM_ID }];
      return [];
    },
  };
  const dataSource = {
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;
  return new MeetingsController(dataSource);
}

test('assigneeIdsFrom prioriza el contrato plural y conserva el singular antiguo', () => {
  assert.deepEqual(assigneeIdsFrom({ assigneeTeacherIds: [TEACHER_1, TEACHER_2] }), [TEACHER_1, TEACHER_2]);
  assert.deepEqual(assigneeIdsFrom({ assigneeTeacherId: TEACHER_1 }), [TEACHER_1]);
  assert.deepEqual(assigneeIdsFrom({ assigneeTeacherIds: [] }), []);
  assert.equal(assigneeIdsFrom({}), undefined);
});

test('addItem guarda todos los responsables y mantiene el primero en la columna compatible', async () => {
  const calls: QueryCall[] = [];
  const controller = controllerWithTransaction(calls);

  const result = await controller.addItem('sheet-1', {
    itemTitle: 'Preparar materiales',
    assigneeTeacherIds: [TEACHER_1, TEACHER_2],
  });

  assert.deepEqual(result, { ok: true, id: ITEM_ID });
  const itemInsert = calls.find(call => call.sql.includes('INSERT INTO secretaria.meeting_items'))!;
  assert.equal(itemInsert.params[5], TEACHER_1);
  const assigneeInsert = calls.find(call => call.sql.includes('INSERT INTO secretaria.meeting_item_assignees'))!;
  assert.deepEqual(assigneeInsert.params, [ITEM_ID, [TEACHER_1, TEACHER_2]]);
});

test('updateItem con lista vacía elimina todos los responsables', async () => {
  const calls: QueryCall[] = [];
  const controller = controllerWithTransaction(calls);

  await controller.updateItem(ITEM_ID, {
    itemTitle: 'Preparar materiales',
    assigneeTeacherIds: [],
  });

  const itemUpdate = calls.find(call => call.sql.includes('UPDATE secretaria.meeting_items'))!;
  assert.match(itemUpdate.sql, /assignee_teacher_id=\$3/);
  assert.deepEqual(itemUpdate.params, [ITEM_ID, 'Preparar materiales', null]);
  assert.ok(calls.some(call => call.sql.includes('DELETE FROM secretaria.meeting_item_assignees')));
  assert.ok(!calls.some(call => call.sql.includes('INSERT INTO secretaria.meeting_item_assignees')));
});

test('updateItem sin campo de responsables conserva las asignaciones existentes', async () => {
  const calls: QueryCall[] = [];
  const controller = controllerWithTransaction(calls);

  await controller.updateItem(ITEM_ID, { itemTitle: 'Título actualizado' });

  const itemUpdate = calls.find(call => call.sql.includes('UPDATE secretaria.meeting_items'))!;
  assert.doesNotMatch(itemUpdate.sql, /assignee_teacher_id/);
  assert.deepEqual(itemUpdate.params, [ITEM_ID, 'Título actualizado']);
  assert.ok(!calls.some(call => call.sql.includes('meeting_item_assignees')));
});

test('updateItem permite editar todos los datos y sustituir varios responsables', async () => {
  const calls: QueryCall[] = [];
  const controller = controllerWithTransaction(calls);

  await controller.updateItem(ITEM_ID, {
    itemTitle: 'Nuevo título',
    itemDescription: 'Nueva descripción',
    dueDate: '2026-09-15',
    priority: 'high',
    assigneeTeacherIds: [TEACHER_2, TEACHER_1],
  });

  const itemUpdate = calls.find(call => call.sql.includes('UPDATE secretaria.meeting_items'))!;
  assert.match(itemUpdate.sql, /item_title=\$2/);
  assert.match(itemUpdate.sql, /item_description=\$3/);
  assert.match(itemUpdate.sql, /due_date=\$4/);
  assert.match(itemUpdate.sql, /priority=\$5/);
  assert.match(itemUpdate.sql, /assignee_teacher_id=\$6/);
  assert.deepEqual(itemUpdate.params, [ITEM_ID, 'Nuevo título', 'Nueva descripción', '2026-09-15', 'high', TEACHER_2]);
  const assigneeInsert = calls.find(call => call.sql.includes('INSERT INTO secretaria.meeting_item_assignees'))!;
  assert.deepEqual(assigneeInsert.params, [ITEM_ID, [TEACHER_2, TEACHER_1]]);
});

test('updateItem parcial no borra descripción, fecha ni responsables omitidos', async () => {
  const calls: QueryCall[] = [];
  const controller = controllerWithTransaction(calls);

  await controller.updateItem(ITEM_ID, { priority: 'low' });

  const itemUpdate = calls.find(call => call.sql.includes('UPDATE secretaria.meeting_items'))!;
  assert.deepEqual(itemUpdate.params, [ITEM_ID, 'low']);
  assert.doesNotMatch(itemUpdate.sql, /item_description|due_date|assignee_teacher_id/);
  assert.ok(!calls.some(call => call.sql.includes('meeting_item_assignees')));
});

test('updateItem permite limpiar descripción y fecha explícitamente', async () => {
  const calls: QueryCall[] = [];
  const controller = controllerWithTransaction(calls);

  await controller.updateItem(ITEM_ID, { itemDescription: null, dueDate: null });

  const itemUpdate = calls.find(call => call.sql.includes('UPDATE secretaria.meeting_items'))!;
  assert.match(itemUpdate.sql, /item_description=\$2/);
  assert.match(itemUpdate.sql, /due_date=\$3/);
  assert.deepEqual(itemUpdate.params, [ITEM_ID, null, null]);
});
