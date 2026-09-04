import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { todayAtSchool } from '../academic-date.util';
import { AcademicOrganizationService } from './academic-organization.service';

function dayBefore(value: string): string {
  const date = new Date(`${value}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function buildService(group: Record<string, unknown>) {
  const dataSource = {
    manager: {
      query: jest
        .fn()
        .mockResolvedValueOnce([{ allowed: 1 }])
        .mockResolvedValueOnce([{ id: 'teacher-1' }]),
    },
    query: jest
      .fn()
      .mockResolvedValueOnce([{ total: 0 }])
      .mockResolvedValueOnce([]),
  } as any;
  const schedules = {
    getGroup: jest.fn().mockResolvedValue(group),
    previewStudentMembership: jest.fn(),
  } as any;
  const service = new AcademicOrganizationService(
    dataSource,
    {} as any,
    schedules,
    {} as any
  );
  return { service, dataSource, schedules };
}

const activeGroup = (overrides: Record<string, unknown> = {}) => ({
  id: 'group-1',
  academicYearId: 'year-1',
  organizationStatus: 'active',
  yearArchived: false,
  yearStartDate: '2026-09-01',
  yearEndDate: '2027-06-30',
  validFrom: '2026-09-15',
  validTo: '2027-06-15',
  ...overrides,
});

describe('AcademicOrganizationService student-pool effective scope', () => {
  it('usa hoy al omitir la fecha docente en vez de convertir el inicio del grupo en una consulta retroactiva', async () => {
    const { service, dataSource } = buildService(
      activeGroup({
        yearStartDate: '2000-01-01',
        yearEndDate: '2099-12-31',
        validFrom: '2000-01-01',
        validTo: '2099-12-31',
      })
    );

    await expect(
      service.getStudentPool(
        { id: 'teacher-user', role: UserRole.TEACHER },
        'group-1',
        {}
      )
    ).resolves.toEqual({ items: [], total: 0, limit: 30, offset: 0 });

    expect(dataSource.manager.query.mock.calls[0][1][2]).toBe(todayAtSchool());
  });

  it('evalúa el permiso docente en la fecha futura solicitada', async () => {
    const { service, dataSource, schedules } = buildService(activeGroup());
    dataSource.manager.query.mockReset().mockResolvedValueOnce([]);

    await expect(
      service.getStudentPool(
        { id: 'teacher-user', role: UserRole.TEACHER },
        'group-1',
        { effectiveFrom: '2027-05-01' }
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(dataSource.manager.query.mock.calls[0][1]).toEqual([
      'group-1',
      'teacher-user',
      '2027-05-01',
    ]);
    expect(schedules.getGroup).not.toHaveBeenCalled();
  });

  it('impide que un profesor consulte una bolsa con fecha retroactiva', async () => {
    const today = todayAtSchool();
    const { service, dataSource, schedules } = buildService(
      activeGroup({
        yearStartDate: '2000-01-01',
        yearEndDate: '2099-12-31',
        validFrom: '2000-01-01',
        validTo: '2099-12-31',
      })
    );

    await expect(
      service.getStudentPool(
        { id: 'teacher-user', role: UserRole.TEACHER },
        'group-1',
        { effectiveFrom: dayBefore(today) }
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(dataSource.query).not.toHaveBeenCalled();
    expect(schedules.previewStudentMembership).not.toHaveBeenCalled();
  });

  it.each(['2026-09-14', '2027-06-16'])(
    'rechaza para administración la fecha %s fuera de la intersección grupo/curso',
    async effectiveFrom => {
      const { service, dataSource, schedules } = buildService(activeGroup());

      await expect(
        service.getStudentPool(
          { id: 'admin-user', role: UserRole.ADMIN },
          'group-1',
          { effectiveFrom }
        )
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(dataSource.query).not.toHaveBeenCalled();
      expect(schedules.previewStudentMembership).not.toHaveBeenCalled();
    }
  );

  it('transforma una fecha civil imposible en un error de petición comprensible', async () => {
    const { service, dataSource } = buildService(activeGroup());

    await expect(
      service.getStudentPool(
        { id: 'admin-user', role: UserRole.ADMIN },
        'group-1',
        { effectiveFrom: '2026-02-31' }
      )
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        message: 'La fecha efectiva de la bolsa no es una fecha válida',
      }),
    });
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it.each([
    [activeGroup({ yearArchived: true }), 'El curso académico está archivado'],
    [
      activeGroup({ organizationStatus: 'finalized' }),
      'El grupo está finalizado o archivado y es de solo lectura',
    ],
  ])(
    'no expone una bolsa mutable para un contexto de solo lectura',
    async (group, message) => {
      const { service, dataSource } = buildService(group);

      await expect(
        service.getStudentPool(
          { id: 'admin-user', role: UserRole.ADMIN },
          'group-1',
          { effectiveFrom: '2026-10-01' }
        )
      ).rejects.toMatchObject({
        response: expect.objectContaining({ message }),
      });
      expect(dataSource.query).not.toHaveBeenCalled();
    }
  );
});
