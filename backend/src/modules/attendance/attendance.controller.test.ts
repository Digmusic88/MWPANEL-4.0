import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { AttendanceController } from './attendance.controller';

function teacherQueryStub(finalRows: any[] = []) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  let call = 0;
  const ds = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      call++;
      if (call === 1) return [{ id: 'year-1' }]; // activeYearId()
      if (call === 2) return [{ id: 'teacher-1' }]; // teacherIdOf()
      return finalRows;
    },
  } as unknown as DataSource;
  return { ds, calls };
}

const teacherUser = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };

test('alerts() de un profesor filtra por v_group_all_teachers, no por g.teacher_id directo', async () => {
  const { ds, calls } = teacherQueryStub();
  await new AttendanceController(ds).alerts({ user: teacherUser } as any, undefined);
  const mainSql = calls[2].sql;
  assert.match(mainSql, /AND EXISTS \(SELECT 1 FROM secretaria\.v_group_all_teachers vgt WHERE vgt\.group_id=g\.id AND vgt\.teacher_id=\$3\)/);
  assert.doesNotMatch(mainSql, /g\.teacher_id = \$/);
});

test('stats() de un profesor filtra por v_group_all_teachers, no por g.teacher_id directo', async () => {
  const { ds, calls } = teacherQueryStub();
  await new AttendanceController(ds).stats({ user: teacherUser } as any, '2026-09-01', '2026-09-30', undefined, undefined);
  // Nota: a diferencia de alerts(), stats() no llama a activeYearId() (no usa
  // el año activo), así que solo hay 2 llamadas: teacherIdOf() (calls[0]) y la
  // query principal (calls[1]) — no calls[2] como en alerts().
  const mainSql = calls[1].sql;
  assert.match(mainSql, /AND EXISTS \(SELECT 1 FROM secretaria\.v_group_all_teachers vgt WHERE vgt\.group_id=g\.id AND vgt\.teacher_id=\$3\)/);
  assert.doesNotMatch(mainSql, /g\.teacher_id = \$/);
});
