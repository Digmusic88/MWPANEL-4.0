import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '../users/entities/user.entity';
import { AcademicOrganizationController } from './academic-organization.controller';
import { SessionAttendanceStatus } from './dto/academic-session-attendance.dto';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const FAMILY_USER_ID = '33333333-3333-4333-8333-333333333333';
const TEACHER_USER_ID = '44444444-4444-4444-8444-444444444444';

function harness(familyAllowed = true) {
  const familyAccess = {
    canFamilyAccessStudent: jest.fn().mockResolvedValue(familyAllowed),
  };
  const sessionAttendance = {
    getRoster: jest.fn().mockResolvedValue({ records: [] }),
    save: jest.fn().mockResolvedValue({ records: [] }),
  };
  const controller = new AcademicOrganizationController(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    familyAccess as any,
    sessionAttendance as any,
    {} as any
  );
  return { controller, familyAccess, sessionAttendance };
}

describe('AcademicOrganizationController session attendance access', () => {
  it('publica lectura solo para los cuatro perfiles académicos y escritura solo para admin/docente', () => {
    const readRoles = Reflect.getMetadata(
      'roles',
      AcademicOrganizationController.prototype.getSessionAttendance
    );
    const writeRoles = Reflect.getMetadata(
      'roles',
      AcademicOrganizationController.prototype.saveSessionAttendance
    );

    expect(readRoles).toEqual([
      UserRole.ADMIN,
      UserRole.TEACHER,
      UserRole.STUDENT,
      UserRole.FAMILY,
    ]);
    expect(writeRoles).toEqual([UserRole.ADMIN, UserRole.TEACHER]);
  });

  it('valida en HTTP el vínculo familiar antes de delegar la lectura', async () => {
    const { controller, familyAccess, sessionAttendance } = harness(true);

    await controller.getSessionAttendance(
      { user: { id: FAMILY_USER_ID, role: UserRole.FAMILY } },
      SESSION_ID,
      { occurrenceDate: '2026-09-01', studentId: STUDENT_ID }
    );

    expect(familyAccess.canFamilyAccessStudent).toHaveBeenCalledWith(
      FAMILY_USER_ID,
      STUDENT_ID
    );
    expect(sessionAttendance.getRoster).toHaveBeenCalledWith(
      { id: FAMILY_USER_ID, role: UserRole.FAMILY },
      SESSION_ID,
      '2026-09-01',
      STUDENT_ID
    );
  });

  it('bloquea un studentId manipulado por familia sin alcanzar el servicio', async () => {
    const { controller, sessionAttendance } = harness(false);

    await expect(
      controller.getSessionAttendance(
        { user: { id: FAMILY_USER_ID, role: UserRole.FAMILY } },
        SESSION_ID,
        { occurrenceDate: '2026-09-01', studentId: STUDENT_ID }
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(sessionAttendance.getRoster).not.toHaveBeenCalled();
  });

  it('deriva siempre el actor docente del JWT y no de parámetros del cliente', async () => {
    const { controller, sessionAttendance } = harness();
    const dto = {
      occurrenceDate: '2026-09-01',
      expectedSessionVersion: 1,
      expectedGroupVersion: 1,
      reason: 'Registro ordinario de asistencia',
      records: [
        { studentId: STUDENT_ID, status: SessionAttendanceStatus.PRESENT },
      ],
    };

    await controller.saveSessionAttendance(
      { user: { id: TEACHER_USER_ID, role: UserRole.TEACHER } },
      SESSION_ID,
      dto,
      'idempotency-from-header'
    );

    expect(sessionAttendance.save).toHaveBeenCalledWith(
      { id: TEACHER_USER_ID, role: UserRole.TEACHER },
      SESSION_ID,
      dto,
      'idempotency-from-header'
    );
  });
});
