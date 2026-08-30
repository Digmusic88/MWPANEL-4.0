import { SubjectTasksService } from './subject-tasks.service';

function makeService(overrides: any = {}) {
  const repo: any = {
    findOne: jest.fn().mockResolvedValue(null),
    update: jest.fn(),
    create: jest.fn((x: any) => x),
    save: jest.fn(),
    ...overrides.repo,
  };
  const assignmentRepo: any = {
    findOne: jest.fn().mockResolvedValue({ id: 'sa-1', subject: { name: 'Lengua' } }),
    ...overrides.assignmentRepo,
  };
  const studentsRepo: any = {
    findOne: jest.fn().mockResolvedValue({
      id: 'stu-1',
      user: { profile: { firstName: 'Ana', lastName: 'García' } },
    }),
    ...overrides.studentsRepo,
  };
  const familyStudentsRepo: any = {
    find: jest.fn().mockResolvedValue([
      {
        family: {
          primaryContact: { id: 'user-fam-1', email: 'familia@test.com' },
          secondaryContact: null,
        },
      },
    ]),
    ...overrides.familyStudentsRepo,
  };
  const notificationsRepo: any = {
    create: jest.fn((x: any) => x),
    save: jest.fn(),
    ...overrides.notificationsRepo,
  };
  const emailService: any = {
    sendEmail: jest.fn().mockResolvedValue(undefined),
    ...overrides.emailService,
  };
  const dataSource: any = { query: jest.fn() };
  const svc = new SubjectTasksService(
    repo,
    assignmentRepo,
    studentsRepo,
    familyStudentsRepo,
    notificationsRepo,
    emailService,
    dataSource,
    undefined as any, // familyAccessService — no usado en estos tests
  );
  return { svc, repo, assignmentRepo, studentsRepo, familyStudentsRepo, notificationsRepo, emailService, dataSource };
}

describe('SubjectTasksService — notificación por debounce', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('NO programa notificación cuando el nivel es verde o naranja', async () => {
    const { svc, emailService } = makeService();

    await svc.saveDay('sa-1', { date: '2026-07-07', records: [{ studentId: 'stu-1', level: 'verde' }] });
    await svc.saveDay('sa-1', { date: '2026-07-07', records: [{ studentId: 'stu-1', level: 'naranja' }] });
    await jest.advanceTimersByTimeAsync(5 * 60 * 1000);

    expect(emailService.sendEmail).not.toHaveBeenCalled();
  });

  it('notifica tras 5 minutos cuando el nivel es rojo y sigue siéndolo', async () => {
    const { svc, repo, emailService, notificationsRepo } = makeService({
      repo: { findOne: jest.fn().mockResolvedValue({ subjectAssignmentId: 'sa-1', studentId: 'stu-1', date: '2026-07-07', level: 'roja' }) },
    });

    await svc.saveDay('sa-1', { date: '2026-07-07', records: [{ studentId: 'stu-1', level: 'roja' }] });
    await jest.advanceTimersByTimeAsync(5 * 60 * 1000);

    expect(emailService.sendEmail).toHaveBeenCalledTimes(1);
    expect(emailService.sendEmail.mock.calls[0][0].to).toBe('familia@test.com');
    expect(notificationsRepo.save).toHaveBeenCalledTimes(1);
  });

  it('cancela el timer si se reguarda a verde antes de que pasen 5 minutos', async () => {
    const { svc, emailService } = makeService();

    await svc.saveDay('sa-1', { date: '2026-07-07', records: [{ studentId: 'stu-1', level: 'roja' }] });
    await jest.advanceTimersByTimeAsync(2 * 60 * 1000);
    await svc.saveDay('sa-1', { date: '2026-07-07', records: [{ studentId: 'stu-1', level: 'verde' }] });
    await jest.advanceTimersByTimeAsync(5 * 60 * 1000);

    expect(emailService.sendEmail).not.toHaveBeenCalled();
  });

  it('reinicia el debounce si se reguarda rojo antes de que pasen 5 minutos (no duplica el envío)', async () => {
    const { svc, emailService } = makeService({
      repo: { findOne: jest.fn().mockResolvedValue({ subjectAssignmentId: 'sa-1', studentId: 'stu-1', date: '2026-07-07', level: 'roja' }) },
    });

    await svc.saveDay('sa-1', { date: '2026-07-07', records: [{ studentId: 'stu-1', level: 'roja' }] });
    await jest.advanceTimersByTimeAsync(3 * 60 * 1000);
    await svc.saveDay('sa-1', { date: '2026-07-07', records: [{ studentId: 'stu-1', level: 'roja' }] }); // reguardado, reinicia el timer
    await jest.advanceTimersByTimeAsync(3 * 60 * 1000); // total 6 min desde el 1er guardado, pero solo 3 min desde el 2º

    expect(emailService.sendEmail).not.toHaveBeenCalled(); // aún no han pasado 5 min desde el reguardado

    await jest.advanceTimersByTimeAsync(2 * 60 * 1000); // ahora sí, 5 min desde el reguardado

    expect(emailService.sendEmail).toHaveBeenCalledTimes(1); // solo UNA vez en total
  });

  it('no notifica si al cumplirse los 5 minutos el registro en BD ya no es rojo (condición de carrera)', async () => {
    const { svc, emailService } = makeService({
      repo: { findOne: jest.fn().mockResolvedValue({ subjectAssignmentId: 'sa-1', studentId: 'stu-1', date: '2026-07-07', level: 'verde' }) },
    });

    await svc.saveDay('sa-1', { date: '2026-07-07', records: [{ studentId: 'stu-1', level: 'roja' }] });
    await jest.advanceTimersByTimeAsync(5 * 60 * 1000);

    expect(emailService.sendEmail).not.toHaveBeenCalled();
  });
});
