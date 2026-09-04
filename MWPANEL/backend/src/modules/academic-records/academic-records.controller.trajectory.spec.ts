import { ForbiddenException } from '@nestjs/common';
import { AcademicRecordsController } from './academic-records.controller';
import { UserRole } from '../users/entities/user.entity';

const createController = (options: { familyCanAccess?: boolean } = {}) => {
  const records = {
    findStudentRecords: jest.fn().mockResolvedValue({ records: [], total: 0 }),
  };
  const trajectory = {
    findForStudent: jest
      .fn()
      .mockResolvedValue([{ membershipId: 'membership-1' }]),
  };
  const familyAccess = {
    canFamilyAccessStudent: jest
      .fn()
      .mockResolvedValue(options.familyCanAccess ?? true),
  };
  const controller = new AcademicRecordsController(
    records as any,
    {} as any,
    { canTeacherAccessStudent: jest.fn().mockResolvedValue(true) } as any,
    familyAccess as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    trajectory as any
  );
  return { controller, records, trajectory, familyAccess };
};

describe('AcademicRecordsController.getStudentRecords trajectory', () => {
  it('extiende el expediente autorizado con la trayectoria canónica', async () => {
    const { controller, records, trajectory } = createController();

    const result = await controller.getStudentRecords(
      'student-1',
      { academicYear: '2026-2027' } as any,
      { id: 'student-user-1', studentId: 'student-1', role: UserRole.STUDENT }
    );

    expect(records.findStudentRecords).toHaveBeenCalledWith(
      'student-1',
      { academicYear: '2026-2027' },
      { userId: 'student-user-1', role: UserRole.STUDENT }
    );
    expect(trajectory.findForStudent).toHaveBeenCalledWith(
      'student-1',
      '2026-2027'
    );
    expect(result).toEqual({
      records: [],
      total: 0,
      trajectory: [{ membershipId: 'membership-1' }],
    });
  });

  it('no consulta ni expone la trayectoria si la familia no está vinculada al alumno', async () => {
    const { controller, records, trajectory } = createController({
      familyCanAccess: false,
    });

    await expect(
      controller.getStudentRecords(
        'student-2',
        { academicYear: '2026-2027' } as any,
        { id: 'family-user-1', role: UserRole.FAMILY }
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(records.findStudentRecords).not.toHaveBeenCalled();
    expect(trajectory.findForStudent).not.toHaveBeenCalled();
  });
});
