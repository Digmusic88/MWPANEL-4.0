import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TasksService } from './tasks.service';

const buildService = (rubric: any, targetAssignment: any, rubricAssignment?: any) => {
  const service = Object.create(TasksService.prototype) as TasksService;
  (service as any).rubricsRepository = {
    findOne: jest.fn().mockResolvedValue(rubric),
  };
  (service as any).subjectAssignmentsRepository = {
    findOne: jest.fn().mockImplementation(({ where: { id } }) => {
      if (id === targetAssignment?.id) return Promise.resolve(targetAssignment);
      if (id === rubricAssignment?.id) return Promise.resolve(rubricAssignment);
      return Promise.resolve(null);
    }),
  };
  return service;
};

describe('TasksService rubric subject integrity', () => {
  it('permite la rúbrica propia vinculada a la misma asignatura', async () => {
    const service = buildService(
      {
        id: 'rubric-1',
        status: 'active',
        isActive: true,
        teacherId: 'teacher-1',
        subjectAssignmentId: 'rubric-assignment',
      },
      { id: 'target-assignment', subjectId: 'subject-math' },
      { id: 'rubric-assignment', subjectId: 'subject-math' },
    );

    await expect(
      (service as any).assertRubricAvailableForSubject(
        'rubric-1',
        'target-assignment',
        'teacher-1',
      ),
    ).resolves.toMatchObject({ id: 'rubric-1' });
  });

  it('rechaza una rúbrica vinculada a otra materia', async () => {
    const service = buildService(
      {
        id: 'rubric-1',
        status: 'active',
        isActive: true,
        teacherId: 'teacher-1',
        subjectAssignmentId: 'rubric-assignment',
      },
      { id: 'target-assignment', subjectId: 'subject-math' },
      { id: 'rubric-assignment', subjectId: 'subject-language' },
    );

    await expect(
      (service as any).assertRubricAvailableForSubject(
        'rubric-1',
        'target-assignment',
        'teacher-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza una rúbrica que no es propia ni está compartida', async () => {
    const service = buildService(
      {
        id: 'rubric-1',
        status: 'active',
        isActive: true,
        teacherId: 'teacher-2',
        sharedWith: [],
      },
      { id: 'target-assignment', subjectId: 'subject-math' },
    );

    await expect(
      (service as any).assertRubricAvailableForSubject(
        'rubric-1',
        'target-assignment',
        'teacher-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
