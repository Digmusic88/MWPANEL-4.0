import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { CatalogController } from './catalog.controller';

function buildController(dsQueryImpl: (sql: string, params?: unknown[]) => Promise<any[]>) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => { calls.push({ sql, params }); return dsQueryImpl(sql, params); },
    manager: { query: async (sql: string, params?: unknown[]) => { calls.push({ sql, params }); return dsQueryImpl(sql, params); } },
  } as unknown as DataSource;
  const groupsRepo = {
    find: async () => [],
    create: (data: any) => data,
    save: async (data: any) => ({ id: 'new-group-1', ...data }),
  } as any;
  const controller = new CatalogController(
    {} as any, {} as any, {} as any, groupsRepo, ds, {} as any,
  );
  return { controller, calls, ds };
}

test('listGroups() de un profesor consulta v_group_all_teachers en vez de filtrar por teacherId directo', async () => {
  const { controller, calls } = buildController(async (sql) => {
    if (sql.includes('v_group_all_teachers')) return [{ group_id: 'group-1' }];
    if (sql.includes('secretaria.teachers WHERE user_id')) return [{ id: 'teacher-1' }];
    return [];
  });
  const user = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };
  await controller.listGroups({ user } as any, undefined);
  const scopeSql = calls.find(c => c.sql.includes('v_group_all_teachers WHERE teacher_id'));
  assert.ok(scopeSql, 'debe consultar v_group_all_teachers para resolver los grupos permitidos');
});

test('replaceAdditionalTeachers vía createGroup inserta solo los adicionales distintos del titular', async () => {
  const inserted: unknown[][] = [];
  const { controller } = buildController(async (sql, params) => {
    if (sql.startsWith('INSERT INTO secretaria.group_teachers')) inserted.push(params!);
    return [];
  });
  await controller.createGroup({
    academicYearId: 'year-1', programId: 'program-1', name: 'Grupo X',
    teacherId: 'teacher-titular', additionalTeacherIds: ['teacher-titular', 'teacher-extra', 'teacher-extra'],
  } as any);
  assert.deepEqual(inserted, [['new-group-1', 'teacher-extra']]);
});
