import { UserRole } from '../../users/entities/user.entity';
import { AcademicBulkMembershipService } from './academic-bulk-membership.service';

describe('AcademicBulkMembershipService atomicity', () => {
  it('revierte todo el lote si falla cualquier alumno durante la confirmación', async () => {
    const committedMembershipIds: string[] = [];
    const manager = {
      query: jest.fn(),
    } as any;
    const dataSource = {
      manager: { query: jest.fn() },
      transaction: jest.fn(async (work: any) => {
        const pending: string[] = [];
        let inserted = 0;
        manager.query.mockImplementation(async (sql: string) => {
          if (sql.includes('SELECT id FROM subject_assignments'))
            return [{ id: 'target-group' }];
          if (sql.includes('SELECT id FROM subject_group_memberships'))
            return [];
          if (sql.includes('UPDATE subject_group_memberships')) return [];
          if (sql.includes('INSERT INTO subject_group_memberships')) {
            inserted += 1;
            if (inserted === 2)
              throw new Error('fallo simulado del segundo alumno');
            pending.push('membership-1');
            return [
              {
                id: 'membership-1',
                version: 1,
                academicYearId: 'year-1',
              },
            ];
          }
          if (sql.includes('INSERT INTO subject_assignment_students'))
            return [];
          if (sql.includes('SELECT id FROM (')) return [];
          throw new Error(`SQL inesperado: ${sql}`);
        });
        try {
          const result = await work(manager);
          committedMembershipIds.push(...pending);
          return result;
        } catch (error) {
          throw error;
        }
      }),
    } as any;
    const transferPreview = (studentId: string) => ({
      previewHash: `student-${studentId}`,
      targetGroup: {
        id: 'target-group',
        version: 4,
        academicYearId: 'year-1',
      },
      student: { id: studentId, displayName: studentId },
      alreadyMember: false,
      conflicts: [],
      sourceGroupIds: [],
      requiresApproval: false,
      directTransferAllowed: true,
      targetHistoryOverlaps: [],
      affected: { groups: 1, teachers: 1, students: 1, families: 0 },
    });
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
    } as any;
    const service = new AcademicBulkMembershipService(
      dataSource,
      transfers,
      commands
    );
    const preview = await service.preview(
      { id: 'admin-user', role: UserRole.ADMIN },
      'target-group',
      { studentIds: ['student-1', 'student-2'], effectiveFrom: '2026-09-01' }
    );

    await expect(
      service.confirm(
        { id: 'admin-user', role: UserRole.ADMIN },
        'target-group',
        {
          studentIds: ['student-1', 'student-2'],
          effectiveFrom: '2026-09-01',
          expectedTargetVersion: 4,
          previewHash: preview.previewHash,
          reason: 'Alta colectiva revisada por administración',
        },
        'idem-batch-1'
      )
    ).rejects.toThrow('fallo simulado del segundo alumno');
    expect(committedMembershipIds).toEqual([]);
    expect(commands.appendAudit).toHaveBeenCalledTimes(1);
  });
});
