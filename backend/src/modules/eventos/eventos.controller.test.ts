import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { EventosController } from './eventos.controller';

test('agenda() de un profesor filtra eventos y clases por v_group_all_teachers', async () => {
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
  const user = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };
  await new EventosController(ds).agenda({ user } as any, '2026-09-01', '2026-09-30');

  const eventsSql = calls[1].sql; // 1) eventos manuales
  assert.match(eventsSql, /e\.group_id IS NULL OR EXISTS \(SELECT 1 FROM secretaria\.v_group_all_teachers vgt WHERE vgt\.group_id=g\.id AND vgt\.teacher_id=\$3\)/);

  const classesSql = calls[2].sql; // 2) clases
  assert.match(classesSql, /AND \(\$3::uuid IS NULL OR EXISTS \(SELECT 1 FROM secretaria\.v_group_all_teachers vgt WHERE vgt\.group_id=g\.id AND vgt\.teacher_id=\$3\)\)/);
});
