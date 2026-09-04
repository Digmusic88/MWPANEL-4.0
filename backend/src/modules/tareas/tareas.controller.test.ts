import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { TareasController } from './tareas.controller';

test('alerts() de un profesor filtra por v_group_all_teachers, no por g.teacher_id directo', async () => {
  const calls: { sql: string; params?: unknown[] }[] = [];
  let call = 0;
  const ds = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      call++;
      if (call === 1) return [{ id: 'year-1' }]; // activeYearId()
      if (call === 2) return [{ id: 'teacher-1' }]; // teacherIdOf()
      return []; // query principal
    },
  } as unknown as DataSource;

  const user = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };
  await new TareasController(ds).alerts({ user } as any, undefined);

  const mainSql = calls[2].sql;
  assert.match(mainSql, /AND EXISTS \(SELECT 1 FROM secretaria\.v_group_all_teachers vgt WHERE vgt\.group_id=g\.id AND vgt\.teacher_id=\$3\)/);
  assert.doesNotMatch(mainSql, /g\.teacher_id = \$/);
});
