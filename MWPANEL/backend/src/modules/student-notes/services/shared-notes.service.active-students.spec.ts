import { SharedNotesService } from './shared-notes.service';

describe('SharedNotesService — alumnos inactivos', () => {
  it('getClassmates excluye compañeros de clase dados de baja', async () => {
    const service = Object.create(SharedNotesService.prototype) as any;
    service.studentRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'me',
        classGroups: [
          {
            students: [
              { id: 'me', user: { id: 'u-me', isActive: true } },
              { id: 'c1', user: { id: 'u-c1', isActive: true, email: 'c1@x.com', profile: {} } },
              { id: 'c2', user: { id: 'u-c2', isActive: false, email: 'c2@x.com', profile: {} } },
            ],
          },
        ],
      }),
    };

    const classmates = await service.getClassmates('u-me');

    expect(classmates.map((c: any) => c.id)).toEqual(['u-c1']);
  });
});
