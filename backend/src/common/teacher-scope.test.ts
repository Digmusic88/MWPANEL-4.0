import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { assertTeacherOwnsGroup, assertTeacherOwnsEnrollments } from './teacher-scope';

const onlyTeacherUser = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };
const adminUser = { id: 'user-2', secretariaRoles: ['secretaria_teacher', 'secretaria_admin'] };

function mockDs(rows: any[]): { ds: DataSource; calls: { sql: string; params?: unknown[] }[] } {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => { calls.push({ sql, params }); return rows; },
  } as unknown as DataSource;
  return { ds, calls };
}

test('assertTeacherOwnsGroup consulta v_group_all_teachers, no teacher_id directo', async () => {
  const { ds, calls } = mockDs([{ '?column?': 1 }]);
  await assertTeacherOwnsGroup(ds, onlyTeacherUser, 'group-1');
  assert.match(calls[0].sql, /FROM secretaria\.v_group_all_teachers vgt/);
  assert.match(calls[0].sql, /JOIN secretaria\.teachers t ON t\.id=vgt\.teacher_id/);
  assert.match(calls[0].sql, /WHERE vgt\.group_id=\$1 AND t\.user_id=\$2/);
});

test('assertTeacherOwnsGroup lanza 403 si el profesor no está en v_group_all_teachers', async () => {
  const { ds } = mockDs([]);
  await assert.rejects(() => assertTeacherOwnsGroup(ds, onlyTeacherUser, 'group-1'), ForbiddenException);
});

test('assertTeacherOwnsGroup no filtra para admin (no consulta la BD)', async () => {
  const { ds, calls } = mockDs([]);
  await assertTeacherOwnsGroup(ds, adminUser, 'group-1');
  assert.equal(calls.length, 0);
});

test('assertTeacherOwnsEnrollments consulta v_group_all_teachers para las matrículas', async () => {
  const { ds, calls } = mockDs([{ id: 'enr-1' }]);
  await assertTeacherOwnsEnrollments(ds, onlyTeacherUser, ['enr-1']);
  assert.match(calls[0].sql, /JOIN secretaria\.v_group_all_teachers vgt ON vgt\.group_id=e\.group_id/);
  assert.match(calls[0].sql, /JOIN secretaria\.teachers t ON t\.id=vgt\.teacher_id/);
});

test('assertTeacherOwnsEnrollments lanza 403 si falta alguna matrícula', async () => {
  const { ds } = mockDs([{ id: 'enr-1' }]);
  await assert.rejects(
    () => assertTeacherOwnsEnrollments(ds, onlyTeacherUser, ['enr-1', 'enr-2']),
    ForbiddenException,
  );
});
