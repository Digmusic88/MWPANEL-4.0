import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CatalogController, COPY_ACADEMY_SCHEDULE_SLOTS_SQL } from './catalog.controller';
import { SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL } from '../schedule/schedule-policy';

test('la copia de curso excluye explícitamente horarios del servicio ESCUELA', () => {
  assert.match(COPY_ACADEMY_SCHEDULE_SLOTS_SQL, /JOIN secretaria\.services source_service/);
  assert.match(COPY_ACADEMY_SCHEDULE_SLOTS_SQL, /source_service\.code <> 'ESCUELA'/);
});

test('la bolsa de grupos expone serviceCode para que el horario filtre ESCUELA', async () => {
  const groups = [{ id: 'group-id', programId: 'program-id', academicYearId: 'year-id', name: 'Grupo' }];
  const groupRepository = {
    find: async () => groups,
  };
  const ds = {
    query: async (sql: string) => {
      if (/SELECT p\.id, p\.service_id, sv\.code AS service_code/.test(sql)) {
        return [{ id: 'program-id', service_id: 'service-id', service_code: 'ESCUELA' }];
      }
      return [];
    },
  } as unknown as DataSource;
  const controller = new CatalogController(
    {} as any,
    {} as any,
    {} as any,
    groupRepository as any,
    ds,
    {} as any,
  );

  const result = await controller.listGroups({ user: { secretariaRoles: ['secretaria_admin'] } });
  assert.equal(result[0].serviceCode, 'ESCUELA');
});

test('cambiar el aula de un grupo nunca edita slots ESCUELA locales', async () => {
  const calls: string[] = [];
  const groupRepository = {
    update: async () => undefined,
    findOne: async () => ({ id: 'group-id', academicYearId: 'year-id' }),
  };
  const manager = {
    query: async (sql: string) => {
      calls.push(sql);
      if (/SELECT id FROM secretaria\.groups WHERE id=/.test(sql)) return [{ id: 'group-id' }];
      return [];
    },
    getRepository: () => groupRepository,
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;
  const controller = new CatalogController(
    {} as any,
    {} as any,
    {} as any,
    groupRepository as any,
    ds,
    {} as any,
  );

  await controller.updateGroup('group-id', { room: 'Aula 2' });
  const scheduleUpdate = calls.find(sql => /UPDATE secretaria\.schedule_slots/.test(sql));
  assert.ok(scheduleUpdate);
  assert.match(scheduleUpdate, /sv\.code <> 'ESCUELA'/);
});

test('no permite reclasificar como ESCUELA un grupo que conserva slots locales', async () => {
  const manager = {
    query: async (sql: string) => {
      if (/SELECT id FROM secretaria\.groups WHERE id=/.test(sql)) return [{ id: 'group-id' }];
      if (/EXISTS\(SELECT 1 FROM secretaria\.schedule_slots/.test(sql)) {
        return [{ code: 'ESCUELA', hasLocalSlots: true }];
      }
      return [];
    },
    getRepository: () => { throw new Error('no debe escribir'); },
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;
  const controller = new CatalogController(
    {} as any, {} as any, {} as any, {} as any, ds, {} as any,
  );

  await assert.rejects(
    () => controller.updateGroup('group-id', { programId: 'school-program' }),
    (error: BadRequestException) => {
      assert.equal(error.message, SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL);
      return true;
    },
  );
});

test('no permite convertir en ESCUELA un programa cuyos grupos tienen slots locales', async () => {
  const manager = {
    query: async (sql: string) => {
      if (/SELECT code FROM secretaria\.services/.test(sql)) return [{ code: 'ESCUELA' }];
      if (/SELECT id FROM secretaria\.groups WHERE program_id/.test(sql)) return [{ id: 'group-id' }];
      if (/SELECT EXISTS/.test(sql)) return [{ present: true }];
      return [];
    },
    getRepository: () => { throw new Error('no debe escribir'); },
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;
  const controller = new CatalogController(
    {} as any, {} as any, {} as any, {} as any, ds, {} as any,
  );

  await assert.rejects(
    () => controller.updateProgram('program-id', { serviceId: 'school-service' }),
    (error: BadRequestException) => {
      assert.equal(error.message, SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL);
      return true;
    },
  );
});
