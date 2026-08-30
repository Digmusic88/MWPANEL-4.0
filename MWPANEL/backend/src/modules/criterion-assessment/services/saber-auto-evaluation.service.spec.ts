import { SaberAutoEvaluationService } from './saber-auto-evaluation.service';

function makeLinkRepo(rows: any[]) {
  return { find: jest.fn(async (q: any) => rows.filter((r) => q.where.evaluationCriterionId._value.includes(r.evaluationCriterionId) && r.status === q.where.status)) } as any;
}

describe('SaberAutoEvaluationService.autoEvaluateForWork', () => {
  it('solo mecanismo (a): aplica overallPercentage a todos los saberes del trabajo', async () => {
    const linkRepo = makeLinkRepo([{ evaluationCriterionId: 'C1', basicKnowledgeId: 'K1', status: 'confirmed' }]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => ['C1']), autoUpsert: jest.fn(async () => ({ saved: 1 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => []) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({ workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: 90 });
    expect(wbkaService.autoUpsert).toHaveBeenCalledWith(expect.objectContaining({
      workId: 't1', studentId: 'S1', marks: [{ basicKnowledgeId: 'K1', levelValue: 'ACHIEVED', numericScore: 90 }],
    }));
  });

  it('solo mecanismo (b): usa el enlace granular por criterio de rúbrica, ignora criterionIds vacíos', async () => {
    const linkRepo = makeLinkRepo([]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => []), autoUpsert: jest.fn(async () => ({ saved: 1 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async (critId: string) => (critId === 'RC1' ? [{ id: 'K2', code: 'K2', title: 'Saber 2' }] : [])) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({
      workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: null,
      rubricCriteriaScores: [{ criterionId: 'RC1', score: 8 }], maxLevelScoreValue: 10,
    });
    expect(wbkaService.autoUpsert).toHaveBeenCalledWith(expect.objectContaining({
      marks: [{ basicKnowledgeId: 'K2', levelValue: 'ACHIEVED', numericScore: 80 }], // 8/10=80% → achieved, numericScore=banda real
    }));
  });

  it('ambos mecanismos: el granular manda, el % global rellena solo lo que quede sin cobertura', async () => {
    const linkRepo = makeLinkRepo([
      { evaluationCriterionId: 'C1', basicKnowledgeId: 'K1', status: 'confirmed' },
      { evaluationCriterionId: 'C1', basicKnowledgeId: 'K2', status: 'confirmed' },
    ]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => ['C1']), autoUpsert: jest.fn(async () => ({ saved: 2 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async (critId: string) => (critId === 'RC1' ? [{ id: 'K2', code: 'K2', title: 'Saber 2' }] : [])) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({
      workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: 40, // 40% → not_achieved (umbral in_progress real es 50), para K1 (sin cobertura granular)
      rubricCriteriaScores: [{ criterionId: 'RC1', score: 10 }], maxLevelScoreValue: 10, // 100% → achieved, para K2
    });
    const call = wbkaService.autoUpsert.mock.calls[0][0];
    expect(call.marks).toEqual(expect.arrayContaining([
      { basicKnowledgeId: 'K1', levelValue: 'NOT_ACHIEVED', numericScore: 40 }, // fallback: % real del trabajo
      { basicKnowledgeId: 'K2', levelValue: 'ACHIEVED', numericScore: 100 },    // granular: banda real 10/10
    ]));
    expect(call.marks).toHaveLength(2);
  });

  it('mismo saber en 2 criterios de rúbrica: combina con rollUpCriterionState (media redondeada)', async () => {
    const linkRepo = makeLinkRepo([]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => []), autoUpsert: jest.fn(async () => ({ saved: 1 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => [{ id: 'K3', code: 'K3', title: 'Saber 3' }]) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({
      workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: null,
      rubricCriteriaScores: [{ criterionId: 'RC1', score: 10 }, { criterionId: 'RC2', score: 4 }], maxLevelScoreValue: 10,
      // Q7 proporcional: numericScore = media de % reales (100+40)/2=70 → IN_PROGRESS (umbral achieved=80)
    });
    expect(wbkaService.autoUpsert).toHaveBeenCalledWith(expect.objectContaining({
      marks: [{ basicKnowledgeId: 'K3', levelValue: 'IN_PROGRESS', numericScore: 70 }],
    }));
  });

  it('emoji mapeado directamente vía overallLevelValue, sin usar overallPercentage', async () => {
    const linkRepo = makeLinkRepo([{ evaluationCriterionId: 'C1', basicKnowledgeId: 'K1', status: 'confirmed' }]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => ['C1']), autoUpsert: jest.fn(async () => ({ saved: 1 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => []) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({ workId: 'a1', workType: 'activity', studentId: 'S1', overallPercentage: null, overallLevelValue: 'NOT_ACHIEVED' });
    expect(wbkaService.autoUpsert).toHaveBeenCalledWith(expect.objectContaining({
      // sin overallPercentage real, numericScore cae al equivalente 0/50/100 del estado (retrocompat)
      marks: [{ basicKnowledgeId: 'K1', levelValue: 'NOT_ACHIEVED', numericScore: 0 }],
    }));
  });

  it('sin ningún saber cubierto: no llama a autoUpsert', async () => {
    const linkRepo = makeLinkRepo([]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => []), autoUpsert: jest.fn() } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => []) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({ workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: 90 });
    expect(wbkaService.autoUpsert).not.toHaveBeenCalled();
  });

  it('fail-soft: si wbkaService.getWorkCriterionIds lanza, no propaga la excepción', async () => {
    const linkRepo = makeLinkRepo([]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => { throw new Error('boom'); }), autoUpsert: jest.fn() } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => []) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await expect(svc.autoEvaluateForWork({ workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: 90 })).resolves.toBeUndefined();
  });
});
