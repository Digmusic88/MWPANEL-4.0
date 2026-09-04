import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { validate } from 'class-validator';
import { DataSource } from 'typeorm';
import { VersionConflictException } from '../../common/optimistic-lock';
import {
  ScheduleController,
  SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL,
  SlotDto,
  assertValidScheduleInterval,
} from './schedule.controller';

type QueryCall = { sql: string; params?: unknown[] };

function transactionDataSource(
  handler: (sql: string, params?: unknown[]) => Promise<any[]>,
): { ds: DataSource; calls: QueryCall[] } {
  const calls: QueryCall[] = [];
  const manager = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return handler(sql, params);
    },
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;
  return { ds, calls };
}

test('DTO limita weekday y exige horas HH:mm exactas', async () => {
  const valid = Object.assign(new SlotDto(), {
    groupId: '11111111-1111-4111-8111-111111111111',
    weekday: 5,
    startTime: '16:05',
    endTime: '16:45',
    room: 'Aula 1',
  });
  assert.equal((await validate(valid)).length, 0);

  const invalid = Object.assign(new SlotDto(), {
    groupId: valid.groupId,
    weekday: 0,
    startTime: '9:00',
    endTime: '25:00',
  });
  const properties = (await validate(invalid)).map(error => error.property).sort();
  assert.deepEqual(properties, ['endTime', 'startTime', 'weekday']);
});

test('validación semántica rechaza fin anterior, menos de 15 minutos y más de 12 horas', () => {
  assert.doesNotThrow(() => assertValidScheduleInterval('16:05', '16:45'));
  assert.throws(() => assertValidScheduleInterval('17:00', '16:45'), BadRequestException);
  assert.throws(() => assertValidScheduleInterval('17:00', '17:10'), BadRequestException);
  assert.throws(() => assertValidScheduleInterval('00:00', '12:01'), BadRequestException);
});

test('alta serializa y guarda franja y aula de grupo en una única transacción', async () => {
  const { ds, calls } = transactionDataSource(async (sql) => {
    if (sql.includes('FROM secretaria.groups')) return [{ id: 'group-id' }];
    if (sql.includes('FROM secretaria.schedule_slots')) return [];
    if (sql.includes('INSERT INTO secretaria.schedule_slots')) {
      return [{ id: 'slot-id', version: new Date('2026-09-01T10:00:00.000Z') }];
    }
    return [];
  });
  const result = await new ScheduleController(ds).create({
    groupId: '11111111-1111-4111-8111-111111111111',
    weekday: 1,
    startTime: '16:30',
    endTime: '17:30',
    room: ' Aula 2 ',
  });

  assert.equal(result.id, 'slot-id');
  assert.match(calls[0].sql, /pg_advisory_xact_lock/);
  assert.ok(calls.some(call => /UPDATE secretaria\.groups SET room/.test(call.sql)));
  assert.ok(calls.some(call => /INSERT INTO secretaria\.schedule_slots/.test(call.sql)));
  assert.ok(calls.every(call => !/COMMIT|BEGIN/.test(call.sql)));
});

test('alta rechaza un groupId manipulado que pertenece a ESCUELA', async () => {
  const { ds, calls } = transactionDataSource(async (sql) => {
    if (sql.includes('FROM secretaria.groups g')) {
      return [{ id: 'school-group', serviceCode: 'ESCUELA' }];
    }
    return [];
  });

  await assert.rejects(
    () => new ScheduleController(ds).create({
      groupId: '11111111-1111-4111-8111-111111111111',
      weekday: 1,
      startTime: '09:00',
      endTime: '10:00',
      room: 'Aula escolar',
    }),
    (error: BadRequestException) => {
      assert.equal(error.message, SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL);
      return true;
    },
  );
  assert.equal(calls.filter(call => /INSERT INTO secretaria\.schedule_slots/.test(call.sql)).length, 0);
  assert.equal(calls.filter(call => /UPDATE secretaria\.groups SET room/.test(call.sql)).length, 0);
});

test('PATCH rechaza versión obsoleta sin ejecutar actualizaciones', async () => {
  const { ds, calls } = transactionDataSource(async () => [{
    groupId: 'group-id',
    weekday: 1,
    startTime: '16:30',
    endTime: '17:30',
    room: 'Aula 1',
    version: new Date('2026-09-01T10:00:00.123Z'),
  }]);
  const controller = new ScheduleController(ds);

  await assert.rejects(
    () => controller.move('11111111-1111-4111-8111-111111111111', {
      endTime: '17:45',
      expectedVersion: '2026-09-01T09:59:59.123Z',
    }),
    VersionConflictException,
  );
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /FOR UPDATE/);
});

test('PATCH valida el intervalo resultante y comprueba que la franja existe', async () => {
  const current = {
    groupId: 'group-id', weekday: 1, startTime: '16:30', endTime: '17:30', room: 'Aula 1',
    version: new Date('2026-09-01T10:00:00.123Z'),
  };
  const existing = transactionDataSource(async () => [current]);
  await assert.rejects(
    () => new ScheduleController(existing.ds).move(
      '11111111-1111-4111-8111-111111111111',
      { startTime: '17:20' },
    ),
    BadRequestException,
  );
  assert.equal(existing.calls.length, 1);

  const missing = transactionDataSource(async () => []);
  await assert.rejects(
    () => new ScheduleController(missing.ds).move(
      '11111111-1111-4111-8111-111111111111',
      { room: 'Aula 2' },
    ),
    NotFoundException,
  );
});

test('PATCH compatible sin expectedVersion actualiza bloque y grupo atómicamente', async () => {
  const oldVersion = new Date('2026-09-01T10:00:00.123Z');
  const newVersion = new Date('2026-09-01T10:00:01.456Z');
  const { ds, calls } = transactionDataSource(async (sql) => {
    if (sql.includes('FROM secretaria.schedule_slots')) return [{
      groupId: 'group-id', weekday: 1, startTime: '16:30', endTime: '17:30', room: 'Aula 1', version: oldVersion,
    }];
    if (sql.includes('UPDATE secretaria.schedule_slots')) return [{ version: newVersion }];
    return [];
  });
  const result = await new ScheduleController(ds).move(
    '11111111-1111-4111-8111-111111111111',
    { weekday: 2, startTime: '16:35', endTime: '17:15', room: 'Aula 3' },
  );

  assert.equal(result.version, newVersion);
  assert.equal(calls.filter(call => /UPDATE secretaria\.schedule_slots/.test(call.sql)).length, 1);
  assert.equal(calls.filter(call => /UPDATE secretaria\.groups SET room/.test(call.sql)).length, 1);
});

test('PATCH rechaza editar una franja ESCUELA aunque se conozca su id', async () => {
  const { ds, calls } = transactionDataSource(async () => [{
    groupId: 'school-group', weekday: 1, startTime: '09:00', endTime: '10:00', room: 'Aula escolar',
    version: new Date('2026-09-01T10:00:00.123Z'), serviceCode: 'ESCUELA',
  }]);
  await assert.rejects(
    () => new ScheduleController(ds).move(
      '11111111-1111-4111-8111-111111111111',
      { endTime: '10:30' },
    ),
    (error: BadRequestException) => {
      assert.equal(error.message, SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL);
      return true;
    },
  );
  assert.equal(calls.length, 1);
});

test('lecturas de horario y aulas excluyen server-side el servicio ESCUELA', async () => {
  const calls: QueryCall[] = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return sql.includes('SELECT name FROM secretaria.rooms') ? [] : [];
    },
  } as unknown as DataSource;
  const controller = new ScheduleController(ds);

  await controller.list({ user: { secretariaRoles: ['secretaria_admin'] } }, null);
  await controller.grid('11111111-1111-4111-8111-111111111111');

  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => /sv\.code <> 'ESCUELA'/.test(call.sql)));
});

test('list() de un profesor filtra por v_group_all_teachers, no por g.teacher_id directo', async () => {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const ds = {
    query: async (sql: string, params?: unknown[]) => { calls.push({ sql, params }); return []; },
  } as unknown as DataSource;
  const user = { id: 'user-1', secretariaRoles: ['secretaria_teacher'] };
  await new ScheduleController(ds).list({ user } as any, 'year-1', undefined);
  // Nota: list() llama primero a teacherIdOf() (calls[0]) y luego a la query
  // principal (calls[1]) — el brief asumía calls[0] para la query principal,
  // pero el orden real de llamadas la deja en calls[1].
  assert.match(calls[1].sql, /AND \(\$3::uuid IS NULL OR EXISTS \(SELECT 1 FROM secretaria\.v_group_all_teachers vgt WHERE vgt\.group_id=g\.id AND vgt\.teacher_id=\$3\)\)/);
  assert.doesNotMatch(calls[1].sql, /g\.teacher_id=\$3\)$/m);
});
