import { BadRequestException, ConflictException } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { MembershipDecision } from '../dto/academic-organization.dto';
import { AcademicTransferService } from './academic-transfer.service';

describe('AcademicTransferService concurrency', () => {
  it.each([
    ['antes del inicio', '2026-09-14'],
    ['después del final', '2027-06-16'],
  ])(
    'rechaza una fecha efectiva %s de la vigencia combinada del grupo y el curso',
    async (_caseName, effectiveFrom) => {
      const dataSource = {
        manager: { query: jest.fn() },
      } as any;
      const schedules = {
        getGroup: jest.fn().mockResolvedValue({
          id: 'target-group',
          academicYearId: 'year-1',
          organizationStatus: 'active',
          validFrom: '2026-09-15',
          validTo: '2027-06-15',
          yearStartDate: '2026-09-01',
          yearEndDate: '2027-06-30',
        }),
      } as any;
      const organization = {
        canManageGroup: jest.fn().mockResolvedValue(true),
      } as any;
      const service = new AcademicTransferService(
        dataSource,
        schedules,
        organization,
        {} as any
      );

      await expect(
        service.preview(
          { id: 'admin-user', role: UserRole.ADMIN },
          'target-group',
          { studentId: 'student-1', effectiveFrom }
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dataSource.manager.query).not.toHaveBeenCalled();
    }
  );

  it('devuelve el contexto de los grupos de origen sin exponer solo UUIDs', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([]) } as any;
    const service = new AcademicTransferService(
      dataSource,
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      service.listRequests(
        { id: 'admin-user', role: UserRole.ADMIN },
        { academicYearId: 'year-1' }
      )
    ).resolves.toEqual({ items: [], total: 0, limit: 50, offset: 0 });

    const sql = dataSource.query.mock.calls
      .map(call => call[0] as string)
      .find(statement =>
        statement.includes('unnest(tr."sourceSubjectAssignmentIds")')
      ) as string;
    expect(sql).toContain('unnest(tr."sourceSubjectAssignmentIds")');
    expect(sql).toContain('AS "sourceGroups"');
    expect(sql).toContain("'teacherName'");
  });

  it('bloquea el contexto del alumno y repite la previsualización dentro de la transacción', async () => {
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT DISTINCT "subjectAssignmentId"'))
          return [{ id: 'source-group' }];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      manager: { query: jest.fn() },
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const commands = {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicTransferService(
      dataSource,
      {} as any,
      {} as any,
      commands
    );
    const initial: any = {
      previewHash: 'client-hash',
      targetGroup: { academicYearId: 'year-1', version: 2 },
      sourceGroupIds: ['source-group'],
    };
    const fresh = { ...initial, previewHash: 'new-server-hash' };
    const previewSpy = jest
      .spyOn(service, 'preview')
      .mockImplementation(async (...args: any[]) =>
        args[3] === manager ? fresh : initial
      );

    await expect(
      service.confirm(
        { id: 'teacher-user', role: UserRole.TEACHER },
        'target-group',
        {
          studentId: 'student-1',
          effectiveFrom: '2026-09-07',
          previewHash: 'client-hash',
          expectedTargetVersion: 2,
          decision: MembershipDecision.TRANSFER,
          reason: 'Cambio solicitado por organización académica',
        },
        'idempotency-transfer-1'
      )
    ).rejects.toBeInstanceOf(ConflictException);
    expect(commands.lockResources).toHaveBeenCalledWith(
      manager,
      expect.arrayContaining([
        'student:student-1',
        'group:target-group',
        'group:source-group',
      ])
    );
    expect(previewSpy).toHaveBeenLastCalledWith(
      expect.anything(),
      'target-group',
      expect.anything(),
      manager
    );
  });

  it('no permite a un profesor transferir desde todos los grupos si no gestiona cada origen', async () => {
    const organization = {
      getTeacherId: jest.fn().mockResolvedValue('teacher-1'),
    } as any;
    const service = new AcademicTransferService(
      {} as any,
      {} as any,
      organization,
      {} as any
    );
    const executor = {
      query: jest.fn().mockResolvedValue([{ id: 'source-a' }]),
    } as any;
    await expect(
      (service as any).canDirectlyTransfer(
        { id: 'teacher-user', role: UserRole.TEACHER },
        ['source-a', 'source-b'],
        executor
      )
    ).resolves.toBe(false);
  });

  it('recorta intervalos históricos solapados al aplicar una transferencia retroactiva', async () => {
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('Corrección retroactiva por transferencia')) {
          return [
            [{ id: 'target-history', subjectAssignmentId: 'target-group' }],
            1,
          ];
        }
        if (sql.includes('AND "subjectAssignmentId" = ANY($8::uuid[])')) {
          return [
            [{ id: 'source-history', subjectAssignmentId: 'source-group' }],
            1,
          ];
        }
        if (sql.includes('INSERT INTO subject_group_memberships')) {
          return [
            { id: 'new-membership', academicYearId: 'year-1', version: 1 },
          ];
        }
        if (sql.includes('UPDATE subject_assignments')) {
          return [
            [
              { id: 'target-group', organizationVersion: 5 },
              { id: 'source-group', organizationVersion: 3 },
            ],
            2,
          ];
        }
        if (sql.includes('SELECT id FROM (')) return [];
        if (sql.includes('subject_assignment_students')) return [];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const commands = {
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue('audit-1'),
      enqueue: jest.fn().mockResolvedValue('event-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicTransferService(
      {} as any,
      {} as any,
      {} as any,
      commands
    );
    const response = await (service as any).applyTransfer(
      manager,
      { id: 'admin-user', role: UserRole.ADMIN },
      'target-group',
      {
        studentId: 'student-1',
        effectiveFrom: '2026-09-01',
        reason: 'Corrección retroactiva autorizada por administración',
      },
      {
        sourceGroupIds: ['source-group'],
        targetGroup: { academicYearId: 'year-1' },
      },
      { id: 'idem-1', requestHash: 'hash' }
    );
    expect(response).toEqual(
      expect.objectContaining({
        closedMembershipIds: ['source-history'],
        correctedTargetMembershipIds: ['target-history'],
      })
    );
    const sourceSql = manager.query.mock.calls
      .map(call => call[0] as string)
      .find(sql => sql.includes('ANY($8::uuid[])')) as string;
    expect(sourceSql).toContain("status IN ('active','ended')");
    expect(sourceSql).toContain('"effectiveFrom" < $3::date');
  });
});
