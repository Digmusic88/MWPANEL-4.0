import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { NotebookController } from './notebook.controller';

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
const EXPECTED = /EXISTS \(SELECT 1 FROM secretaria\.v_group_all_teachers vgt WHERE vgt\.group_id=g\.id AND vgt\.teacher_id=\$2\)/;
// week() usa params [from, to, teacherId], así que su placeholder es $3, no $2.
const EXPECTED_WEEK = /EXISTS \(SELECT 1 FROM secretaria\.v_group_all_teachers vgt WHERE vgt\.group_id=g\.id AND vgt\.teacher_id=\$3\)/;

test('sessions() de un profesor filtra por v_group_all_teachers', async () => {
  const { ds, calls } = stub();
  await new NotebookController(ds).sessions({ user: teacherUser } as any, undefined);
  // Nota: con yearId=undefined, sessions() hace 3 llamadas: teacherIdOf()
  // (calls[0]), la resolución del año activo (calls[1]) y la query principal
  // (calls[2]) — el brief asumía calls[1] para la principal, pero al no pasar
  // academicYearId hay una consulta intermedia que desplaza el índice.
  assert.match(calls[2].sql, EXPECTED);
});

test('search() de un profesor filtra por v_group_all_teachers', async () => {
  const { ds, calls } = stub();
  await new NotebookController(ds).search({ user: teacherUser } as any, 'writing', undefined);
  assert.match(calls[1].sql, EXPECTED);
});

test('day() de un profesor filtra por v_group_all_teachers', async () => {
  const { ds, calls } = stub();
  await new NotebookController(ds).day({ user: teacherUser } as any, '2026-09-10');
  assert.match(calls[1].sql, EXPECTED);
});

test('week() de un profesor filtra por v_group_all_teachers', async () => {
  const { ds, calls } = stub();
  await new NotebookController(ds).week({ user: teacherUser } as any, '2026-09-01', '2026-09-30');
  // week() llama primero a teacherIdOf() (calls[0]) y luego a la query
  // principal de "rows" (calls[1]); el stub devuelve [] para esa query, así
  // que el bucle posterior sobre rows no dispara más llamadas.
  assert.match(calls[1].sql, EXPECTED_WEEK);
  assert.doesNotMatch(calls[1].sql, /g\.teacher_id=\$3\)?$/m);
});
