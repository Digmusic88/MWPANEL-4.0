import { NotificationService } from './notification.service';
import { UserRole } from '../../users/entities/user.entity';

describe('NotificationService family access', () => {
  const buildService = (exists: boolean) => {
    const familyStudentRepository = {
      exists: jest.fn().mockResolvedValue(exists),
    };
    const service = new NotificationService(
      {} as any,
      {} as any,
      familyStudentRepository as any,
      {} as any,
      {} as any,
    );
    return { service, familyStudentRepository };
  };

  it('solo relaciona al alumno con contactos presentes en family_students', async () => {
    const { service, familyStudentRepository } = buildService(true);

    await expect((service as any).isFamilyRelatedToStudent('family-user-1', 'student-1'))
      .resolves.toBe(true);
    expect(familyStudentRepository.exists).toHaveBeenCalledWith({
      where: [
        { studentId: 'student-1', family: { primaryContactId: 'family-user-1' } },
        { studentId: 'student-1', family: { secondaryContactId: 'family-user-1' } },
      ],
      relations: ['family'],
    });
  });

  it('rechaza cuentas de familia sin relación con el alumno', async () => {
    const { service } = buildService(false);

    await expect((service as any).isFamilyRelatedToStudent('unrelated-family', 'student-1'))
      .resolves.toBe(false);
  });

  it('no intenta enviar emails a cuentas internas de alumnado', async () => {
    const userRepository = {
      find: jest.fn().mockResolvedValue([
        { id: 'student-user', role: UserRole.STUDENT, email: 'student@internal.local', isActive: true },
        { id: 'family-user', role: UserRole.FAMILY, email: 'family@example.com', isActive: true },
      ]),
    };
    const service = new NotificationService(
      userRepository as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const recipients = await (service as any).getEventRecipients({
      type: 'message_sent',
      recipientIds: ['student-user', 'family-user'],
      data: {},
    });

    expect(recipients).toEqual([
      expect.objectContaining({ id: 'family-user' }),
    ]);
  });
});
