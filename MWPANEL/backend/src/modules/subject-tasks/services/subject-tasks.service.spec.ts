import { SubjectTasksService } from './subject-tasks.service';

describe('SubjectTasksService', () => {
  it('getDay devuelve un mapa studentId -> {level, notes} a partir de las filas de ese día', async () => {
    const repo: any = {
      find: jest.fn().mockResolvedValue([
        { studentId: 'stu-1', level: 'verde', notes: null },
        { studentId: 'stu-2', level: 'roja', notes: 'no trajo el material' },
      ]),
    };
    const svc = new SubjectTasksService(repo, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any);

    const result = await svc.getDay('sa-1', '2026-07-07');

    expect(repo.find).toHaveBeenCalledWith({ where: { subjectAssignmentId: 'sa-1', date: '2026-07-07' } });
    expect(result).toEqual({
      'stu-1': { level: 'verde', notes: null },
      'stu-2': { level: 'roja', notes: 'no trajo el material' },
    });
  });

  it('saveDay actualiza un registro existente y crea uno nuevo si no existía', async () => {
    const repo: any = {
      findOne: jest.fn()
        .mockResolvedValueOnce({ id: 'rec-1' }) // stu-1 ya tiene registro ese día
        .mockResolvedValueOnce(null),           // stu-2 no tiene
      update: jest.fn(),
      create: jest.fn((x: any) => x),
      save: jest.fn(),
    };
    const svc = new SubjectTasksService(repo, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any);

    await svc.saveDay('sa-1', {
      date: '2026-07-07',
      records: [
        { studentId: 'stu-1', level: 'naranja' },
        { studentId: 'stu-2', level: 'verde', notes: 'bien hoy' },
      ],
    });

    expect(repo.update).toHaveBeenCalledWith('rec-1', { level: 'naranja', notes: null });
    expect(repo.save).toHaveBeenCalledWith({
      subjectAssignmentId: 'sa-1', studentId: 'stu-2', date: '2026-07-07', level: 'verde', notes: 'bien hoy',
    });
  });
});
