import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { LevelTestsController } from './level-tests.controller';

function stub() {
  const calls: { sql: string; params?: unknown[] }[] = [];
  let call = 0;
  const ds = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      call++;
      if (call === 1) return [{ id: 'teacher-1' }]; // teacherIdOf()
      return [];
    },
  } as unknown as DataSource;
  return { ds, calls };
}

const teacherUser = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };

test('list() de un profesor filtra por v_group_all_teachers', async () => {
  const { ds, calls } = stub();
  await new LevelTestsController(ds).list({ user: teacherUser } as any, undefined);
  // list() llama primero a teacherIdOf() (calls[0]) y luego a la query
  // principal (calls[1]).
  assert.match(
    calls[1].sql,
    /JOIN secretaria\.v_group_all_teachers vgt ON vgt\.group_id=e\.group_id/,
  );
  assert.match(calls[1].sql, /vgt\.teacher_id=\$2/);
  assert.doesNotMatch(calls[1].sql, /g\.teacher_id=\$2/);
});
