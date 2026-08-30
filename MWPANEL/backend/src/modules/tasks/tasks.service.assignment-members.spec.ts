import { BadRequestException } from '@nestjs/common';
import { TasksService } from './tasks.service';

describe('TasksService assignment membership expansion', () => {
  const active = (id: string) => ({ id, user: { isActive: true } });

  it('une grupo legacy, grupos múltiples y alumnos explícitos sin duplicados', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.subjectAssignmentsRepository = {
      findOne: jest.fn().mockResolvedValue({
        classGroup: { students: [active('legacy'), active('shared')] },
        classGroups: [{ students: [active('modern'), active('shared')] }],
        students: [active('explicit')],
      }),
    };

    const students = await service.getActiveStudentsForAssignment('assignment-1');

    expect(students.map((student: { id: string }) => student.id).sort()).toEqual([
      'explicit',
      'legacy',
      'modern',
      'shared',
    ]);
  });

  it('rechaza objetivos ajenos o inactivos en lugar de crear entregas huérfanas', async () => {
    const service = Object.create(TasksService.prototype) as any;
    service.subjectAssignmentsRepository = {
      findOne: jest.fn().mockResolvedValue({
        classGroup: null,
        classGroups: [],
        students: [active('valid')],
      }),
    };

    await expect(service.getActiveStudentsForAssignment('assignment-1', ['outside']))
      .rejects.toBeInstanceOf(BadRequestException);
  });
});
