import { UserRole } from '../../users/entities/user.entity';
import { AcademicBulkMembershipService } from './academic-bulk-membership.service';

const targetGroup = {
  id: 'target-group',
  version: 4,
  academicYearId: 'year-1',
};

const transferPreview = (studentId: string) => ({
  previewHash: `student-${studentId}`,
  targetGroup,
  student: { id: studentId, displayName: studentId },
  alreadyMember: false,
  conflicts: [],
  sourceGroupIds: [],
  sourceGroups: [],
  requiresApproval: false,
  directTransferAllowed: true,
  targetHistoryOverlaps: [],
  affected: { groups: 1, teachers: 1, students: 1, families: 0 },
});

describe('AcademicBulkMembershipService two-student acceptance', () => {
  it('confirma exactamente dos altas dentro de una única transacción', async () => {
    let inserted = 0;
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT id FROM subject_assignments')) return [];
        if (sql.includes('SELECT id FROM subject_group_memberships')) return [];
        if (sql.includes('UPDATE subject_group_memberships')) return [];
        if (sql.includes('INSERT INTO subject_group_memberships')) {
          inserted += 1;
          return [
            {
              id: `membership-${inserted}`,
              version: 1,
              academicYearId: 'year-1',
            },
          ];
        }
        if (sql.includes('subject_assignment_students')) return [];
        if (sql.includes('SELECT id FROM (')) return [];
        if (sql.includes('UPDATE subject_assignments')) {
          return [[{ id: 'target-group', organizationVersion: 5 }], 1];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      manager: { query: jest.fn() },
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const transfers = {
      preview: jest.fn(async (_actor: any, _groupId: string, dto: any) =>
        transferPreview(dto.studentId)
      ),
    } as any;
    const commands = {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue('audit-1'),
      enqueue: jest.fn().mockResolvedValue('event-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicBulkMembershipService(
      dataSource,
      transfers,
      commands
    );
    const actor = { id: 'admin-user', role: UserRole.ADMIN };
    const request = {
      studentIds: ['student-1', 'student-2'],
      effectiveFrom: '2026-09-02',
    };
    const preview = await service.preview(actor, 'target-group', request);

    await expect(
      service.confirm(
        actor,
        'target-group',
        {
          ...request,
          expectedTargetVersion: 4,
          previewHash: preview.previewHash,
          reason: 'Alta conjunta de los dos alumnos seleccionados',
        },
        'idem-two-students'
      )
    ).resolves.toEqual(
      expect.objectContaining({
        status: 'completed',
        membershipIds: ['membership-1', 'membership-2'],
        targetVersion: 5,
      })
    );

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(commands.lockResources).toHaveBeenCalledWith(
      manager,
      expect.arrayContaining(['student:student-1', 'student:student-2'])
    );
    expect(commands.appendAudit).toHaveBeenCalledTimes(2);
    expect(commands.enqueue).toHaveBeenCalledTimes(1);
    expect(commands.completeIdempotent).toHaveBeenCalledTimes(1);
    expect(
      manager.query.mock.calls.filter(([sql]: [string]) =>
        sql.includes('INSERT INTO subject_group_memberships')
      )
    ).toHaveLength(2);
  });

  it('reproduce una confirmación idempotente sin repetir escrituras', async () => {
    const replay = {
      status: 'completed',
      targetGroupId: 'target-group',
      membershipIds: ['membership-1', 'membership-2'],
      targetVersion: 5,
    };
    const manager = { query: jest.fn() } as any;
    const dataSource = {
      manager: { query: jest.fn() },
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const transfers = {
      preview: jest.fn(async (_actor: any, _groupId: string, dto: any) =>
        transferPreview(dto.studentId)
      ),
    } as any;
    const commands = {
      beginIdempotent: jest.fn().mockResolvedValue({
        id: 'idem-1',
        requestHash: 'hash',
        replay,
      }),
      lockResources: jest.fn(),
    } as any;
    const service = new AcademicBulkMembershipService(
      dataSource,
      transfers,
      commands
    );

    await expect(
      service.confirm(
        { id: 'admin-user', role: UserRole.ADMIN },
        'target-group',
        {
          studentIds: ['student-1', 'student-2'],
          effectiveFrom: '2026-09-02',
          expectedTargetVersion: 4,
          previewHash: 'a'.repeat(64),
          reason: 'Alta conjunta de los dos alumnos seleccionados',
        },
        'idem-two-students'
      )
    ).resolves.toEqual(replay);

    expect(manager.query).not.toHaveBeenCalled();
    expect(commands.lockResources).not.toHaveBeenCalled();
  });
});
