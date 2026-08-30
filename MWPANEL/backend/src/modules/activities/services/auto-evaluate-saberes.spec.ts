// backend/src/modules/activities/services/auto-evaluate-saberes.spec.ts
import { ActivitiesService } from '../activities.service';
import { ActivityValuationType } from '../entities/activity.entity';
import { EmojiValue } from '../entities/activity-assessment.entity';

describe('ActivitiesService — autoEvaluateSaberesSafe (vía reflection, método privado)', () => {
  function buildServiceWithActivity(activity: any) {
    const saberAutoEvaluationService = { autoEvaluateForWork: jest.fn() };
    const activitiesRepository = { findOne: jest.fn(async () => activity) };
    // Instancia mínima: solo se necesitan las 2 dependencias que usa autoEvaluateSaberesSafe.
    const svc = Object.create(ActivitiesService.prototype);
    (svc as any).activitiesRepository = activitiesRepository;
    (svc as any).saberAutoEvaluationService = saberAutoEvaluationService;
    (svc as any).logger = { warn: jest.fn() };
    return { svc, saberAutoEvaluationService, activitiesRepository };
  }

  it('actividad EMOJI: mapea happy→ACHIEVED directamente, sin overallPercentage', async () => {
    const { svc, saberAutoEvaluationService } = buildServiceWithActivity({ valuationType: ActivityValuationType.EMOJI });
    await (svc as any).autoEvaluateSaberesSafe('a1', 'S1', EmojiValue.HAPPY);
    expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalledWith({
      workId: 'a1', workType: 'activity', studentId: 'S1', overallPercentage: null, overallLevelValue: 'ACHIEVED',
    });
  });

  it('actividad EMOJI: mapea sad→NOT_ACHIEVED', async () => {
    const { svc, saberAutoEvaluationService } = buildServiceWithActivity({ valuationType: ActivityValuationType.EMOJI });
    await (svc as any).autoEvaluateSaberesSafe('a1', 'S1', EmojiValue.SAD);
    expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({ overallLevelValue: 'NOT_ACHIEVED' }));
  });

  it('actividad SCORE: calcula overallPercentage = value/maxScore*100', async () => {
    const { svc, saberAutoEvaluationService } = buildServiceWithActivity({ valuationType: ActivityValuationType.SCORE, maxScore: 10 });
    await (svc as any).autoEvaluateSaberesSafe('a1', 'S1', '8');
    expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({ overallPercentage: 80 }));
  });

  it('actividad RUBRIC (no debería pasar por aquí): no llama al motor', async () => {
    const { svc, saberAutoEvaluationService } = buildServiceWithActivity({ valuationType: ActivityValuationType.RUBRIC });
    await (svc as any).autoEvaluateSaberesSafe('a1', 'S1', 'x');
    expect(saberAutoEvaluationService.autoEvaluateForWork).not.toHaveBeenCalled();
  });

  it('fail-soft: si activitiesRepository.findOne lanza, no propaga', async () => {
    const saberAutoEvaluationService = { autoEvaluateForWork: jest.fn() };
    const svc = Object.create(ActivitiesService.prototype);
    (svc as any).activitiesRepository = { findOne: jest.fn(async () => { throw new Error('boom'); }) };
    (svc as any).saberAutoEvaluationService = saberAutoEvaluationService;
    (svc as any).logger = { warn: jest.fn() };
    await expect((svc as any).autoEvaluateSaberesSafe('a1', 'S1', 'x')).resolves.toBeUndefined();
  });
});
