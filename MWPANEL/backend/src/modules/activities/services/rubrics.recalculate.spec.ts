import { ForbiddenException } from '@nestjs/common';
import { RubricsService } from './rubrics.service';

describe('RubricsService.recalculateMaxScore', () => {
  const rubric = {
    id: 'rubric-1',
    teacherId: 'teacher-1',
    maxScore: 20,
  };

  function createService(role: string, teacherId = 'teacher-1') {
    const service = Object.create(RubricsService.prototype) as any;
    service.rubricsRepository = {
      findOne: jest.fn().mockResolvedValue({ ...rubric }),
      update: jest.fn().mockResolvedValue(undefined),
    };
    service.usersRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 'user-1', role }),
    };
    service.getTeacherByUserId = jest.fn().mockResolvedValue({ id: teacherId });
    service.findOne = jest.fn().mockResolvedValue({ ...rubric, maxScore: 100 });
    return service;
  }

  it('devuelve la puntuación anterior y normaliza el máximo interno a 100', async () => {
    const service = createService('teacher');

    const result = await service.recalculateMaxScore('rubric-1', 'user-1');

    expect(result.previousMaxScore).toBe(20);
    expect(result.rubric.maxScore).toBe(100);
    expect(service.rubricsRepository.update).toHaveBeenCalledWith('rubric-1', { maxScore: 100 });
  });

  it('rechaza a un profesor que no sea propietario', async () => {
    const service = createService('teacher', 'teacher-2');

    await expect(service.recalculateMaxScore('rubric-1', 'user-1'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(service.rubricsRepository.update).not.toHaveBeenCalled();
  });
});
