import { ConflictException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { AcademicTransferService } from './academic-transfer.service';

describe('AcademicTransferService effective authorization scope', () => {
  it('autoriza al profesor contra la fecha efectiva solicitada', async () => {
    const executor = { query: jest.fn() } as any;
    const organization = {
      canManageGroup: jest.fn().mockResolvedValue(false),
    } as any;
    const schedules = { getGroup: jest.fn() } as any;
    const service = new AcademicTransferService(
      { manager: executor } as any,
      schedules,
      organization,
      {} as any
    );
    const actor = { id: 'teacher-user', role: UserRole.TEACHER };

    await expect(
      service.preview(
        actor,
        'target-group',
        { studentId: 'student-1', effectiveFrom: '2027-05-01' },
        executor
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(organization.canManageGroup).toHaveBeenCalledWith(
      actor,
      'target-group',
      executor,
      '2027-05-01'
    );
    expect(schedules.getGroup).not.toHaveBeenCalled();
  });

  it('impide previsualizar y por herencia confirmar lotes en un curso archivado', async () => {
    const executor = { query: jest.fn() } as any;
    const service = new AcademicTransferService(
      { manager: executor } as any,
      {
        getGroup: jest.fn().mockResolvedValue({
          id: 'target-group',
          academicYearId: 'year-1',
          yearArchived: true,
          organizationStatus: 'active',
        }),
      } as any,
      { canManageGroup: jest.fn().mockResolvedValue(true) } as any,
      {} as any
    );

    await expect(
      service.preview(
        { id: 'admin-user', role: UserRole.ADMIN },
        'target-group',
        { studentId: 'student-1', effectiveFrom: '2026-09-02' },
        executor
      )
    ).rejects.toBeInstanceOf(ConflictException);
    expect(executor.query).not.toHaveBeenCalled();
  });
});
