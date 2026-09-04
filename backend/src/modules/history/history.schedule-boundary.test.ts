import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL } from '../schedule/schedule.controller';
import { HistoryController } from './history.controller';

test('revertir auditoría no puede recrear ni editar un slot ESCUELA', async () => {
  const calls: string[] = [];
  const manager = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM secretaria.audit_log')) {
        return [{ table: 'schedule_slots', groupId: 'school-group' }];
      }
      if (sql.includes('FROM secretaria.groups g')) return [{ code: 'ESCUELA' }];
      return [{ res: { ok: true } }];
    },
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;

  await assert.rejects(
    () => new HistoryController(ds).revert('audit-id'),
    (error: BadRequestException) => {
      assert.equal(error.message, SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL);
      return true;
    },
  );
  assert.equal(calls.filter(sql => /fn_revert_audit/.test(sql)).length, 0);
});
