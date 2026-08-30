// backend/src/modules/activities/activities.service.hook-order.spec.ts
//
// Bug confirmado: deriveActivityCriteriaSafe lee de basic_knowledge_assessments (via
// CriterionRollupService.rollupForWork → WorkBasicKnowledgeAssessmentService), que
// autoEvaluateSaberesSafe acaba de escribir. Si derive corre ANTES de autoEvaluateSaberesSafe,
// siempre ve datos stale/ausentes. Estos tests fijan el orden correcto: autoEvaluateSaberesSafe
// SIEMPRE antes de deriveActivityCriteriaSafe, tanto en assessStudentByUserId como en bulkAssess.
import { ActivitiesService } from './activities.service';
import { ActivityValuationType } from './entities/activity.entity';

describe('ActivitiesService — orden de hooks: autoEvaluateSaberesSafe ANTES de deriveActivityCriteriaSafe', () => {
  function makeService(): ActivitiesService {
    const service = Object.create(ActivitiesService.prototype) as ActivitiesService;
    (service as any).logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
    return service;
  }

  it('assessStudentByUserId: autoEvaluateSaberesSafe se invoca antes que deriveActivityCriteriaSafe', async () => {
    const service = makeService();
    jest.spyOn(service as any, 'getTeacherIdFromUserId').mockResolvedValue('tea-1');
    const assessResult = { value: '8', studentId: 'stu-1' };
    jest.spyOn(service, 'assessStudent').mockResolvedValue(assessResult as any);

    const recalc = jest.spyOn(service as any, 'recalcActivityGradeSafe').mockResolvedValue(undefined);
    const derive = jest.spyOn(service as any, 'deriveActivityCriteriaSafe').mockResolvedValue(undefined);
    const autoEvaluate = jest.spyOn(service as any, 'autoEvaluateSaberesSafe').mockResolvedValue(undefined);

    const result = await service.assessStudentByUserId('act-1', 'stu-1', { value: '8' } as any, 'user-1');

    expect(result).toBe(assessResult);
    expect(recalc).toHaveBeenCalledWith('act-1', 'stu-1');
    expect(derive).toHaveBeenCalledWith('act-1', 'stu-1');
    expect(autoEvaluate).toHaveBeenCalledWith('act-1', 'stu-1', '8');
    expect(autoEvaluate.mock.invocationCallOrder[0]).toBeLessThan(derive.mock.invocationCallOrder[0]);
  });

  it('bulkAssess: autoEvaluateSaberesSafe se invoca antes que deriveActivityCriteriaSafe para cada alumno', async () => {
    const service = makeService();
    const activity = {
      id: 'act-1',
      teacherId: 'tea-1',
      classGroupId: 'cls-1',
      valuationType: ActivityValuationType.SCORE,
      maxScore: 10,
      notifyFamilies: false,
    };
    jest.spyOn(service, 'findOne').mockResolvedValue(activity as any);

    const assessment1 = { id: 'as-1', studentId: 'stu-1', value: null };
    const assessment2 = { id: 'as-2', studentId: 'stu-2', value: null };
    (service as any).assessmentsRepository = {
      find: jest.fn().mockResolvedValue([assessment1, assessment2]),
      save: jest.fn(async (a: any) => ({ ...a })),
    };

    const recalc = jest.spyOn(service as any, 'recalcActivityGradeSafe').mockResolvedValue(undefined);
    const derive = jest.spyOn(service as any, 'deriveActivityCriteriaSafe').mockResolvedValue(undefined);
    const autoEvaluate = jest.spyOn(service as any, 'autoEvaluateSaberesSafe').mockResolvedValue(undefined);

    const result = await service.bulkAssess(
      'act-1',
      { value: '8', studentIds: ['stu-1', 'stu-2'] } as any,
      'tea-1',
      'user-1',
    );

    expect(result).toHaveLength(2);
    expect(recalc).toHaveBeenCalledTimes(2);
    expect(derive).toHaveBeenCalledTimes(2);
    expect(autoEvaluate).toHaveBeenCalledTimes(2);

    // Para cada alumno, autoEvaluateSaberesSafe debe ir antes que deriveActivityCriteriaSafe.
    for (let i = 0; i < 2; i++) {
      expect(autoEvaluate.mock.invocationCallOrder[i]).toBeLessThan(derive.mock.invocationCallOrder[i]);
    }
  });
});
