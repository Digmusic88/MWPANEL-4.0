import { TasksService } from './tasks.service';

describe('TasksService — alumnos inactivos', () => {
  const active = (id: string) => ({ id, user: { isActive: true } });
  const inactive = (id: string) => ({ id, user: { isActive: false } });

  it('getTaskSubmissionAnalytics cuenta totalStudents solo con alumnos activos', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.tasksRepository = {
      findOne: jest.fn().mockResolvedValue({
        submissions: [],
        subjectAssignment: {
          classGroup: { students: [active('a1'), inactive('a2')] },
        },
      }),
    };

    const result = await service.getTaskSubmissionAnalytics('task-1', 'teacher-1');

    expect(result.taskInfo.totalStudents).toBe(1);
  });

  it('getOverdueTasks cuenta totalStudents solo con alumnos activos', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.tasksRepository = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'task-1',
          title: 'T1',
          dueDate: new Date(),
          submissions: [],
          subjectAssignment: {
            subject: { name: 'Mates' },
            classGroup: { students: [active('a1'), inactive('a2')] },
          },
        },
      ]),
    };

    const [result] = await service.getOverdueTasks('teacher-1');

    expect(result.totalStudents).toBe(1);
  });

  it('getTaskSubmissionAnalytics no deja notSubmitted en negativo cuando un alumno inactivo entregó', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.tasksRepository = {
      findOne: jest.fn().mockResolvedValue({
        // 2 entregas (una de un alumno ya dado de baja) pero solo 1 alumno activo
        submissions: [{ id: 's1' }, { id: 's2' }],
        subjectAssignment: {
          classGroup: { students: [active('a1'), inactive('a2')] },
        },
      }),
    };

    const result = await service.getTaskSubmissionAnalytics('task-1', 'teacher-1');

    expect(result.taskInfo.totalStudents).toBe(1);
    expect(result.submissionAnalysis.notSubmitted).toBe(0);
  });

  it('getOverdueTasks no deja missingSubmissions en negativo cuando un alumno inactivo entregó', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.tasksRepository = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'task-1',
          title: 'T1',
          dueDate: new Date(),
          // 2 entregas (una de un alumno ya dado de baja) pero solo 1 alumno activo
          submissions: [{ id: 's1' }, { id: 's2' }],
          subjectAssignment: {
            subject: { name: 'Mates' },
            classGroup: { students: [active('a1'), inactive('a2')] },
          },
        },
      ]),
    };

    const [result] = await service.getOverdueTasks('teacher-1');

    expect(result.totalStudents).toBe(1);
    expect(result.missingSubmissions).toBe(0);
  });

  it('sendBulkReminders no cuenta recordatorios para alumnos inactivos', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.tasksRepository = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'task-1',
          submissions: [],
          subjectAssignment: {
            classGroup: { students: [active('a1'), inactive('a2')] },
          },
        },
      ]),
    };

    const result = await service.sendBulkReminders(['task-1'], 'teacher-1');

    expect(result.reminderCount).toBe(1);
  });
});
