import { RubricCriterionKnowledgeService } from '../rubric-criterion-knowledge.service';

describe('RubricCriterionKnowledgeService.suggestForRubric', () => {
  function build(opts: {
    criteria: any[];
    suggestImpl?: (subjectId: string, description?: string) => Promise<any>;
    confirmedImpl?: (id: string) => Promise<any>;
  }) {
    const criteriaRepo = { find: jest.fn(async () => opts.criteria) } as any;
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.criteriaRepo = criteriaRepo;
    svc.suggestForCriterion = jest.fn(opts.suggestImpl ?? (async () => ({ suggestions: [{ basicKnowledgeId: 'K1', name: 'Saber 1', confidence: 0.9 }] })));
    svc.getConfirmedForCriterion = jest.fn(opts.confirmedImpl ?? (async () => []));
    return svc as RubricCriterionKnowledgeService;
  }

  it('agrega sugerencias + alreadyLinked de todos los criterios de la rúbrica', async () => {
    const svc = build({
      criteria: [
        { id: 'RC1', name: 'Ortografía', description: 'Acentuación' },
        { id: 'RC2', name: 'Gramática', description: 'Sintagma nominal' },
      ],
      confirmedImpl: async (id) => (id === 'RC1' ? [{ id: 'KX', code: 'D.1', title: 'Ya enlazado' }] : []),
    });
    const res = await svc.suggestForRubric('RUB1', 'SUBJ1');
    expect(res.criteria).toHaveLength(2);
    const rc1 = res.criteria.find((c) => c.rubricCriterionId === 'RC1')!;
    expect(rc1.name).toBe('Ortografía');
    expect(rc1.alreadyLinked).toEqual([{ id: 'KX', code: 'D.1', title: 'Ya enlazado' }]);
    expect(rc1.suggestions[0].basicKnowledgeId).toBe('K1');
  });

  it('fail-soft por criterio: si la IA lanza para uno, ese vuelve con suggestions vacías y NO aborta el resto', async () => {
    const svc = build({
      criteria: [
        { id: 'RC1', name: 'Ortografía', description: 'Acentuación' },
        { id: 'RC2', name: 'Gramática', description: 'Sintagma' },
      ],
      suggestImpl: async (_s, description) => {
        if (description === 'Acentuación') throw new Error('IA timeout');
        return { suggestions: [{ basicKnowledgeId: 'K2', name: 'Saber 2', confidence: 0.8 }] };
      },
    });
    const res = await svc.suggestForRubric('RUB1', 'SUBJ1');
    const rc1 = res.criteria.find((c) => c.rubricCriterionId === 'RC1')!;
    const rc2 = res.criteria.find((c) => c.rubricCriterionId === 'RC2')!;
    expect(rc1.suggestions).toEqual([]);
    expect(rc2.suggestions[0].basicKnowledgeId).toBe('K2');
  });

  it('pasa description||name como texto a suggestForCriterion, junto con el rubricId para el filtrado por curso', async () => {
    const svc = build({ criteria: [{ id: 'RC1', name: 'Ortografía', description: '' }] });
    await svc.suggestForRubric('RUB1', 'SUBJ1');
    expect((svc as any).suggestForCriterion).toHaveBeenCalledWith('SUBJ1', 'Ortografía', 'RUB1');
  });
});

describe('RubricCriterionKnowledgeService.listSubjectsWithKnowledge', () => {
  function buildWithRawRows(rows: any[]) {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      addGroupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn(async () => rows),
    };
    const bkRepo = { createQueryBuilder: jest.fn(() => qb) } as any;
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.bkRepo = bkRepo;
    return { svc: svc as RubricCriterionKnowledgeService, qb };
  }

  it('mapea count a número y respeta el orden desc devuelto por la query', async () => {
    const { svc, qb } = buildWithRawRows([
      { id: 'SUBJ1', name: 'Lengua', count: '90' },
      { id: 'SUBJ2', name: 'Mates', count: '12' },
    ]);
    const res = await svc.listSubjectsWithKnowledge();
    expect(res).toEqual([
      { id: 'SUBJ1', name: 'Lengua', count: 90 },
      { id: 'SUBJ2', name: 'Mates', count: 12 },
    ]);
    expect(qb.orderBy).toHaveBeenCalledWith('COUNT(bk.id)', 'DESC');
    expect(typeof res[0].count).toBe('number');
  });

  it('devuelve lista vacía si no hay filas', async () => {
    const { svc } = buildWithRawRows([]);
    const res = await svc.listSubjectsWithKnowledge();
    expect(res).toEqual([]);
  });
});

describe('RubricCriterionKnowledgeService.replaceLinksForRubric', () => {
  it('llama a replaceLinks una vez por entrada y cuenta saved', async () => {
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.replaceLinks = jest.fn(async () => {});
    const res = await svc.replaceLinksForRubric('RUB1', [
      { rubricCriterionId: 'RC1', basicKnowledgeIds: ['K1', 'K2'] },
      { rubricCriterionId: 'RC2', basicKnowledgeIds: [] },
    ], 'USER1');
    expect(svc.replaceLinks).toHaveBeenCalledTimes(2);
    expect(svc.replaceLinks).toHaveBeenCalledWith('RC1', ['K1', 'K2'], 'USER1');
    expect(res.saved).toBe(2);
  });
});
