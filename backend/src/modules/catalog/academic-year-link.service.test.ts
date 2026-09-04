import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AcademicYearLinkService } from './academic-year-link.service';

const SECRETARIA_YEAR = {
  id: '11111111-1111-4111-8111-111111111111',
  label: '2026-2027',
  startDate: '2026-09-01',
  endDate: '2027-06-30',
  mwPanelAcademicYearId: null as string | null,
};
const MW_PANEL_YEAR = {
  id: '22222222-2222-4222-8222-222222222222',
  name: '2026-2027',
  startDate: '2026-09-01',
  endDate: '2027-06-30',
};

interface Scenario {
  secretariaYear?: typeof SECRETARIA_YEAR | null;
  matches?: Array<typeof MW_PANEL_YEAR>;
  conflictingYears?: Array<{ id: string; label: string }>;
}

function buildService(scenario: Scenario = {}) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  let updates = 0;
  const secretariaYear =
    scenario.secretariaYear === undefined ? { ...SECRETARIA_YEAR } : scenario.secretariaYear;
  const matches = scenario.matches === undefined ? [{ ...MW_PANEL_YEAR }] : scenario.matches;
  const manager = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes('FROM secretaria.academic_years') && sql.includes('WHERE id = $1')) {
        return secretariaYear ? [{ ...secretariaYear }] : [];
      }
      if (sql.includes('FROM public.academic_years')) return matches;
      if (sql.includes('WHERE mwpanel_academic_year_id = $1')) {
        return scenario.conflictingYears || [];
      }
      if (sql.includes('UPDATE secretaria.academic_years')) {
        updates++;
        return [
          {
            ...secretariaYear,
            mwPanelAcademicYearId: MW_PANEL_YEAR.id,
          },
        ];
      }
      return [];
    },
  };
  const dataSource = {
    transaction: async (work: (value: typeof manager) => Promise<unknown>) => work(manager),
  } as unknown as DataSource;
  return {
    service: new AcademicYearLinkService(dataSource),
    calls,
    updateCount: () => updates,
  };
}

test('enlaza únicamente el curso MW Panel con nombre y fechas exactos', async () => {
  const { service, calls, updateCount } = buildService();

  const result = await service.linkExact(SECRETARIA_YEAR.id);

  assert.equal(result.status, 'linked');
  assert.equal(result.changed, true);
  assert.equal(result.secretariaYear.mwPanelAcademicYearId, MW_PANEL_YEAR.id);
  assert.equal(updateCount(), 1);
  const exactLookup = calls.find((call) => call.sql.includes('FROM public.academic_years'))!;
  assert.deepEqual(exactLookup.params, [
    SECRETARIA_YEAR.label,
    SECRETARIA_YEAR.startDate,
    SECRETARIA_YEAR.endDate,
  ]);
  assert.match(exactLookup.sql, /name = \$1/);
  assert.match(exactLookup.sql, /"startDate"::date = \$2::date/);
  assert.match(exactLookup.sql, /"endDate"::date = \$3::date/);
  assert.match(exactLookup.sql, /FOR UPDATE/);
});

test('repetir el enlace exacto es idempotente y no vuelve a escribir', async () => {
  const { service, updateCount } = buildService({
    secretariaYear: {
      ...SECRETARIA_YEAR,
      mwPanelAcademicYearId: MW_PANEL_YEAR.id,
    },
  });

  const result = await service.linkExact(SECRETARIA_YEAR.id);

  assert.equal(result.status, 'already_linked');
  assert.equal(result.changed, false);
  assert.equal(updateCount(), 0);
});

test('rechaza la ausencia de coincidencia exacta sin modificar el enlace', async () => {
  const { service, updateCount } = buildService({ matches: [] });

  await assert.rejects(() => service.linkExact(SECRETARIA_YEAR.id), NotFoundException);
  assert.equal(updateCount(), 0);
});

test('rechaza una coincidencia ambigua sin elegir por orden o LIMIT', async () => {
  const { service, updateCount } = buildService({
    matches: [
      MW_PANEL_YEAR,
      { ...MW_PANEL_YEAR, id: '33333333-3333-4333-8333-333333333333' },
    ],
  });

  await assert.rejects(() => service.linkExact(SECRETARIA_YEAR.id), ConflictException);
  assert.equal(updateCount(), 0);
});

test('rechaza sobrescribir un enlace diferente aunque los datos actuales coincidan', async () => {
  const { service, updateCount } = buildService({
    secretariaYear: {
      ...SECRETARIA_YEAR,
      mwPanelAcademicYearId: '44444444-4444-4444-8444-444444444444',
    },
  });

  await assert.rejects(() => service.linkExact(SECRETARIA_YEAR.id), ConflictException);
  assert.equal(updateCount(), 0);
});

test('rechaza reutilizar el mismo curso MW Panel en otro curso de Secretaría', async () => {
  const { service, updateCount } = buildService({
    conflictingYears: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        label: 'Curso administrativo duplicado',
      },
    ],
  });

  await assert.rejects(() => service.linkExact(SECRETARIA_YEAR.id), ConflictException);
  assert.equal(updateCount(), 0);
});
