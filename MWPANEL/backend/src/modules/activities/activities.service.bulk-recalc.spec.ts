import { ActivitiesService } from './activities.service';

function makeService(): ActivitiesService {
  const service = Object.create(ActivitiesService.prototype) as ActivitiesService;
  (service as any).logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  return service;
}

describe('ActivitiesService.bulkAssess — dispara recalculo por alumno (fix Magic Box)', () => {
  it('tras guardar N valoraciones, recalcula y deriva criterios UNA VEZ POR ALUMNO actualizado', async () => {
    const service = makeService();
    const activity = { id: 'act-1', teacherId: 'tea-1', classGroupId: 'cg-1', valuationType: 'score', maxScore: 10, notifyFamilies: false };
    jest.spyOn(service, 'findOne').mockResolvedValue(activity as any);
    jest.spyOn(service as any, 'validateAssessmentValue').mockReturnValue(undefined);
    (service as any).teachersRepository = { findOne: jest.fn() };
    (service as any).assessmentsRepository = {
      find: jest.fn().mockResolvedValue([
        { id: 'as-1', studentId: 'stu-1' },
        { id: 'as-2', studentId: 'stu-2' },
      ]),
      save: jest.fn(async (x: any) => x),
    };
    const recalc = jest.spyOn(service as any, 'recalcActivityGradeSafe').mockResolvedValue(undefined);
    const derive = jest.spyOn(service as any, 'deriveActivityCriteriaSafe').mockResolvedValue(undefined);

    await service.bulkAssess('act-1', { value: '8', studentIds: ['stu-1', 'stu-2'] } as any, 'tea-1', 'user-1');

    expect(recalc).toHaveBeenCalledTimes(2);
    expect(recalc).toHaveBeenCalledWith('act-1', 'stu-1');
    expect(recalc).toHaveBeenCalledWith('act-1', 'stu-2');
    expect(derive).toHaveBeenCalledTimes(2);
  });

  it('fail-soft: si el recalculo de un alumno falla, los demás igualmente se guardan y recalculan', async () => {
    const service = makeService();
    const activity = { id: 'act-1', teacherId: 'tea-1', classGroupId: 'cg-1', valuationType: 'score', maxScore: 10, notifyFamilies: false };
    jest.spyOn(service, 'findOne').mockResolvedValue(activity as any);
    jest.spyOn(service as any, 'validateAssessmentValue').mockReturnValue(undefined);
    (service as any).teachersRepository = { findOne: jest.fn() };
    (service as any).assessmentsRepository = {
      find: jest.fn().mockResolvedValue([{ id: 'as-1', studentId: 'stu-1' }, { id: 'as-2', studentId: 'stu-2' }]),
      save: jest.fn(async (x: any) => x),
    };
    jest.spyOn(service as any, 'recalcActivityGradeSafe').mockImplementation(async (_a: any, s: any) => {
      if (s === 'stu-1') throw new Error('boom');
    });
    jest.spyOn(service as any, 'deriveActivityCriteriaSafe').mockResolvedValue(undefined);

    const result = await service.bulkAssess('act-1', { value: '8', studentIds: ['stu-1', 'stu-2'] } as any, 'tea-1', 'user-1');
    expect(result).toHaveLength(2);
  });
});
