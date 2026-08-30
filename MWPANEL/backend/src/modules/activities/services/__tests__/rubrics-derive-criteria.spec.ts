// backend/src/modules/activities/services/__tests__/rubrics-derive-criteria.spec.ts
import { RubricsService } from '../rubrics.service';

describe('RubricsService — deriveActivityCriteriaSafe (vía reflection, método privado)', () => {
  function buildServiceWithActivity(activity: any) {
    const criterionRollupService = { rollupForWork: jest.fn() };
    const activitiesRepository = { findOne: jest.fn(async () => activity) };
    // Instancia mínima: solo se necesitan las 2 dependencias que usa deriveActivityCriteriaSafe.
    const svc = Object.create(RubricsService.prototype);
    (svc as any).activitiesRepository = activitiesRepository;
    (svc as any).criterionRollupService = criterionRollupService;
    (svc as any).logger = { warn: jest.fn() };
    return { svc, criterionRollupService, activitiesRepository };
  }

  it('resuelve criterionIds desde evaluationCriteria y llama a rollupForWork con los parámetros correctos', async () => {
    const referenceDate = new Date('2026-01-15T00:00:00.000Z');
    const activity = {
      subjectAssignmentId: 'sa-1',
      assignedDate: referenceDate,
      evaluationCriteria: [{ id: 'crit-1' }, { id: 'crit-2' }],
    };
    const { svc, criterionRollupService, activitiesRepository } = buildServiceWithActivity(activity);

    await (svc as any).deriveActivityCriteriaSafe('a1', 'S1');

    expect(activitiesRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'a1' },
      relations: ['evaluationCriteria'],
    });
    expect(criterionRollupService.rollupForWork).toHaveBeenCalledWith({
      studentId: 'S1',
      subjectAssignmentId: 'sa-1',
      criterionIds: ['crit-1', 'crit-2'],
      referenceDate,
    });
  });

  it('es no-op (no llama a rollupForWork) cuando la actividad no tiene evaluationCriteria', async () => {
    const activity = { subjectAssignmentId: 'sa-1', assignedDate: new Date(), evaluationCriteria: [] };
    const { svc, criterionRollupService } = buildServiceWithActivity(activity);

    await (svc as any).deriveActivityCriteriaSafe('a1', 'S1');

    expect(criterionRollupService.rollupForWork).not.toHaveBeenCalled();
  });

  it('fail-soft: si activitiesRepository.findOne lanza, no propaga', async () => {
    const criterionRollupService = { rollupForWork: jest.fn() };
    const svc = Object.create(RubricsService.prototype);
    (svc as any).activitiesRepository = { findOne: jest.fn(async () => { throw new Error('boom'); }) };
    (svc as any).criterionRollupService = criterionRollupService;
    (svc as any).logger = { warn: jest.fn() };

    await expect((svc as any).deriveActivityCriteriaSafe('a1', 'S1')).resolves.toBeUndefined();
    expect(criterionRollupService.rollupForWork).not.toHaveBeenCalled();
  });
});
