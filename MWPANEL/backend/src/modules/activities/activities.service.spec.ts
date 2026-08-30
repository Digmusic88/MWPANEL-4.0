import { NotFoundException } from '@nestjs/common';
import { ActivitiesService } from './activities.service';

describe('ActivitiesService (consultas y aislamiento)', () => {
  const build = () => {
    const qb: any = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    const activitiesRepository: any = {
      createQueryBuilder: jest.fn(() => qb),
      findOne: jest.fn(),
    };
    const assessmentsRepository: any = { find: jest.fn() };
    const emptyRepo: any = {};
    const service = new ActivitiesService(
      activitiesRepository,
      assessmentsRepository,
      emptyRepo,
      emptyRepo,
      emptyRepo,
      emptyRepo,
      emptyRepo,
      emptyRepo,
      emptyRepo,
      emptyRepo,
      emptyRepo,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    return { service, activitiesRepository, assessmentsRepository, qb };
  };

  it('limita findAll al profesor y a actividades activas', async () => {
    const { service, qb } = build();
    await service.findAll('teacher-1');

    expect(qb.where).toHaveBeenCalledWith('activity.teacherId = :teacherId', {
      teacherId: 'teacher-1',
    });
    expect(qb.andWhere).toHaveBeenCalledWith('activity.isActive = :isActive', {
      isActive: true,
    });
    expect(qb.getMany).toHaveBeenCalled();
  });

  it('aplica los filtros opcionales de grupo y fechas', async () => {
    const { service, qb } = build();
    await service.findAll('teacher-1', 'group-1', '2026-09-01', '2026-09-30');

    expect(qb.andWhere).toHaveBeenCalledWith('activity.classGroupId = :classGroupId', {
      classGroupId: 'group-1',
    });
    expect(qb.andWhere).toHaveBeenCalledWith('activity.assignedDate BETWEEN :startDate AND :endDate', {
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-09-30'),
    });
  });

  it('no devuelve actividades inactivas o inexistentes por id', async () => {
    const { service, activitiesRepository } = build();
    activitiesRepository.findOne.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
    expect(activitiesRepository.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'missing', isActive: true } }),
    );
  });

  it('incluye el cero al calcular estadísticas numéricas', async () => {
    const { service, activitiesRepository } = build();
    activitiesRepository.findOne.mockResolvedValue({
      id: 'activity-1',
      name: 'Actividad',
      teacherId: 'teacher-1',
      valuationType: 'score',
      maxScore: 10,
      assessments: [
        { isAssessed: true, value: '0' },
        { isAssessed: true, value: '10' },
        { isAssessed: false, value: null },
      ],
    });

    const result = await service.getActivityStatistics('activity-1', 'teacher-1');
    expect(result.scoreStatistics).toEqual({ average: 5, min: 0, max: 10, maxPossible: 10 });
  });
});
