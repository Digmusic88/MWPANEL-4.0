import { CommunicationsService } from './communications.service';

describe('CommunicationsService — alumnos inactivos', () => {
  it('getGroupUsers excluye alumnos dados de baja del broadcast al grupo', async () => {
    const service = Object.create(CommunicationsService.prototype) as any;
    service.userRepository = { findOne: jest.fn().mockResolvedValue(null) };
    service.familyStudentRepository = { find: jest.fn().mockResolvedValue([]) };

    const users = await service.getGroupUsers({
      tutor: null,
      students: [
        { id: 's1', user: { id: 'u1', isActive: true } },
        { id: 's2', user: { id: 'u2', isActive: false } },
      ],
    });

    expect(users.map((u: any) => u.id)).toEqual(['u1']);
  });
});
