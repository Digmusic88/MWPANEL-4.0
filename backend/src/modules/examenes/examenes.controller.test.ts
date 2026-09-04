import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataSource } from 'typeorm';
import { ExamenesController } from './examenes.controller';

test('list() de un profesor filtra convocatorias por v_group_all_teachers', async () => {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => { calls.push({ sql, params }); return []; },
  } as unknown as DataSource;
  const user = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };
  await new ExamenesController(ds).list({ user } as any);

  const sql = calls[0].sql;
  // Nota: el brief tenía un typo en esta regex ("JOIN secretaria.v_group_all_teachers")
  // que no coincide con el SQL real de Step 9 ("EXISTS (SELECT 1 FROM secretaria.v_group_all_teachers...").
  // Se corrige a FROM para que la aserción compruebe el SQL efectivamente aplicado.
  assert.match(sql, /FROM secretaria\.v_group_all_teachers vgt JOIN secretaria\.teachers ct ON ct\.id=vgt\.teacher_id WHERE vgt\.group_id=cg\.id AND ct\.user_id=\$2/);
  assert.match(sql, /JOIN secretaria\.v_group_all_teachers vgt ON vgt\.group_id=c\.group_id\s+JOIN secretaria\.teachers t ON t\.id=vgt\.teacher_id/);
  assert.doesNotMatch(sql, /ct\.id=cg\.teacher_id/);
  assert.doesNotMatch(sql, /t\.id=g\.teacher_id/);
});

test('candidates() de un profesor filtra por v_group_all_teachers', async () => {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => { calls.push({ sql, params }); return []; },
  } as unknown as DataSource;
  const user = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };
  await new ExamenesController(ds).candidates({ user } as any, 'session-1');
  assert.match(calls[0].sql, /EXISTS \(\s*SELECT 1 FROM secretaria\.v_group_all_teachers vgt\s*JOIN secretaria\.teachers t ON t\.id=vgt\.teacher_id\s*WHERE vgt\.group_id=g\.id AND t\.user_id=\$3\s*\)/);
});

test('mark() de un profesor comprueba pertenencia vía v_group_all_teachers', async () => {
  const calls: { sql: string; params?: unknown[] }[] = [];
  let call = 0;
  const ds = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      call++;
      if (call === 1) return [{ '?column?': 1 }]; // ownership check: candidato sí pertenece
      return [];
    },
  } as unknown as DataSource;
  const user = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };
  await new ExamenesController(ds).mark({ user } as any, 'cand-1', { status: 'asiste' } as any);
  assert.match(calls[0].sql, /JOIN secretaria\.v_group_all_teachers vgt ON vgt\.group_id=c\.group_id/);
  assert.match(calls[0].sql, /JOIN secretaria\.teachers t ON t\.id=vgt\.teacher_id WHERE c\.id=\$1 AND t\.user_id=\$2/);
});
