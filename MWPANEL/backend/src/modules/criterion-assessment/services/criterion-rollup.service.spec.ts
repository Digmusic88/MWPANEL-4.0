import { CriterionRollupService } from './criterion-rollup.service';

function caRepoMock(existing: any[] = []) {
  const store = [...existing];
  return {
    find: jest.fn(async () => [...store]),
    save: jest.fn(async (r: any) => r),
    delete: jest.fn(async () => ({ affected: 1 })),
    create: jest.fn((r: any) => ({ ...r })),
  } as any;
}

describe('rollupForStudentCriteria', () => {
  const linkRepo = { find: jest.fn(async () => [{ evaluationCriterionId: 'C1', basicKnowledgeId: 'K1' }]) } as any;
  // Q7 proporcional: saberNumericScoresForCriteria ya devuelve valores 0-100 resueltos (aquí K1
  // sin numericScore propio → su equivalente colapsado 0/50/100, ACHIEVED=100).
  const wbkaSvc = { saberNumericScoresForCriteria: jest.fn(async () => new Map([['C1', [100]]])) } as any;
  const derivation = { gatherScores: jest.fn(async () => [40]) } as any;                                   // nota 40 (0-100, ya proporcional)
  const saRepo = { findOne: jest.fn(async () => ({ id: 'SA', teacherId: 'T' })) } as any;
  const applicable = { getForAssignment: jest.fn(async () => ({ groups: [] })) } as any;

  it('escribe derived_saber con la media proporcional de saberes+notas', async () => {
    const caRepo = caRepoMock([]);
    const svc = new CriterionRollupService(caRepo, linkRepo, saRepo, wbkaSvc, derivation, applicable);
    const writes = await svc.rollupForStudentCriteria('S', 'SA', ['C1'], 'P', 'T');
    // saber 100 + nota 40 → media 70 → IN_PROGRESS (umbral achieved=80), normalizedScore=70 (proporcional, no 50)
    expect(caRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      evaluationCriterionId: 'C1', source: 'derived_saber', levelValue: 'IN_PROGRESS', normalizedScore: 70,
    }));
    expect(writes).toBe(1);
  });

  it('respeta una fila manual (no la pisa)', async () => {
    const caRepo = caRepoMock([{ id: 'x', studentId: 'S', evaluationCriterionId: 'C1', evaluationPeriodId: 'P', source: 'manual' }]);
    const svc = new CriterionRollupService(caRepo, linkRepo, saRepo, wbkaSvc, derivation, applicable);
    await svc.rollupForStudentCriteria('S', 'SA', ['C1'], 'P', 'T');
    expect(caRepo.save).not.toHaveBeenCalled();
    expect(caRepo.delete).not.toHaveBeenCalled();
  });

  it('proporcional real: banda de rúbrica al 75% se refleja tal cual, no colapsada a 50/100', async () => {
    const caRepo = caRepoMock([]);
    const numericWbkaSvc = { saberNumericScoresForCriteria: jest.fn(async () => new Map([['C1', [75]]])) } as any;
    const noWorkDerivation = { gatherScores: jest.fn(async () => []) } as any;
    const svc = new CriterionRollupService(caRepo, linkRepo, saRepo, numericWbkaSvc, noWorkDerivation, applicable);
    await svc.rollupForStudentCriteria('S', 'SA', ['C1'], 'P', 'T');
    // 75% → ACHIEVED es a partir de 80, así que 75 → IN_PROGRESS, pero normalizedScore=75 (proporcional)
    expect(caRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      evaluationCriterionId: 'C1', levelValue: 'IN_PROGRESS', normalizedScore: 75,
    }));
  });
});

describe('rollupForWork', () => {
  const linkRepo = { find: jest.fn(async () => [{ evaluationCriterionId: 'C1', basicKnowledgeId: 'K1' }]) } as any;
  const derivation = { gatherScores: jest.fn(async () => [40]) } as any;
  const applicable = { getForAssignment: jest.fn(async () => ({ groups: [] })) } as any;

  it('resuelve periodo y teacherId y delega en rollupForStudentCriteria (nota entra vía saberNumericScoresForCriteria/gatherScores)', async () => {
    const caRepo = caRepoMock([]);
    const wbkaSvc = {
      resolvePeriodId: jest.fn(async () => 'P'),
      saberNumericScoresForCriteria: jest.fn(async () => new Map([['C1', [100]]])),
    } as any;
    const saRepo = { findOne: jest.fn(async () => ({ id: 'SA', teacherId: 'T' })) } as any;
    const svc = new CriterionRollupService(caRepo, linkRepo, saRepo, wbkaSvc, derivation, applicable);

    await svc.rollupForWork({ studentId: 'S', subjectAssignmentId: 'SA', criterionIds: ['C1'], referenceDate: new Date() });

    expect(wbkaSvc.resolvePeriodId).toHaveBeenCalledWith('SA', expect.any(Date));
    expect(caRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      evaluationCriterionId: 'C1', source: 'derived_saber',
    }));
  });

  it('no escribe nada si no puede resolver el periodo (fail-soft)', async () => {
    const caRepo = caRepoMock([]);
    const wbkaSvc = { resolvePeriodId: jest.fn(async () => null), saberNumericScoresForCriteria: jest.fn() } as any;
    const saRepo = { findOne: jest.fn(async () => ({ id: 'SA', teacherId: 'T' })) } as any;
    const svc = new CriterionRollupService(caRepo, linkRepo, saRepo, wbkaSvc, derivation, applicable);

    await svc.rollupForWork({ studentId: 'S', subjectAssignmentId: 'SA', criterionIds: ['C1'], referenceDate: new Date() });

    expect(caRepo.save).not.toHaveBeenCalled();
  });

  it('no escribe nada si la asignatura no tiene teacherId (fail-soft)', async () => {
    const caRepo = caRepoMock([]);
    const wbkaSvc = { resolvePeriodId: jest.fn(async () => 'P'), saberNumericScoresForCriteria: jest.fn() } as any;
    const saRepo = { findOne: jest.fn(async () => ({ id: 'SA' })) } as any; // sin teacherId
    const svc = new CriterionRollupService(caRepo, linkRepo, saRepo, wbkaSvc, derivation, applicable);

    await svc.rollupForWork({ studentId: 'S', subjectAssignmentId: 'SA', criterionIds: ['C1'], referenceDate: new Date() });

    expect(caRepo.save).not.toHaveBeenCalled();
  });
});

describe('rollupForAssignment', () => {
  const linkRepo = { find: jest.fn(async () => [{ evaluationCriterionId: 'C1', basicKnowledgeId: 'K1' }]) } as any;
  const wbkaSvc = { saberNumericScoresForCriteria: jest.fn(async () => new Map([['C1', [100]]])) } as any;
  const derivation = { gatherScores: jest.fn(async () => [40]) } as any;
  const saRepo = { findOne: jest.fn(async () => ({ id: 'SA', teacherId: 'T' })) } as any;
  // Mismo shape que consume rollupForAssignment: groups[].criteria[].id
  const applicable = { getForAssignment: jest.fn(async () => ({ groups: [{ criteria: [{ id: 'C1' }] }] })) } as any;

  it('resuelve los criterios aplicables via ApplicableCriteriaService y procesa a TODOS los alumnos', async () => {
    const caRepo = caRepoMock([]);
    const svc = new CriterionRollupService(caRepo, linkRepo, saRepo, wbkaSvc, derivation, applicable);
    const spy = jest.spyOn(svc, 'rollupForStudentCriteria');

    const writes = await svc.rollupForAssignment('SA', 'P', 'T', ['studentA', 'studentB']);

    expect(applicable.getForAssignment).toHaveBeenCalledWith('SA');
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenNthCalledWith(1, 'studentA', 'SA', ['C1'], 'P', 'T');
    expect(spy).toHaveBeenNthCalledWith(2, 'studentB', 'SA', ['C1'], 'P', 'T');
    // Cada alumno escribe su propia fila derived_saber → 2 saves totales, writes=2
    expect(caRepo.save).toHaveBeenCalledTimes(2);
    expect(writes).toBe(2);
  });
});
