import { weightedAverage, GradebookRollupService } from '../gradebook-rollup.service';

describe('weightedAverage', () => {
  it('sin pesos: media simple (retrocompatible)', () => {
    expect(weightedAverage([{ score: 80 }, { score: 60 }])).toBeCloseTo(70, 5);
  });

  it('con algún peso: media ponderada, los sin-peso cuentan como 1', () => {
    // 80 con peso 3, 60 con peso 1 (implícito) -> (80*3 + 60*1) / 4 = 75
    expect(
      weightedAverage([{ score: 80, weight: 3 }, { score: 60 }]),
    ).toBeCloseTo(75, 5);
  });

  it('lista vacía -> 0', () => {
    expect(weightedAverage([])).toBe(0);
  });

  it('peso 0 en todos -> 0 (sin división por cero)', () => {
    expect(weightedAverage([{ score: 80, weight: 0 }, { score: 60, weight: 0 }])).toBe(0);
  });
});

describe('GradebookRollupService.computeCuadernoScore', () => {
  const makeService = (categories: any[], tabs: any[]) => {
    const categoryRepo: any = { find: jest.fn().mockResolvedValue(categories) };
    const tabRepo: any = {
      find: jest.fn().mockImplementation(async ({ where }: any) =>
        tabs.filter((t) => t.subjectAssignmentId === where.subjectAssignmentId && t.type === where.type),
      ),
    };
    return new GradebookRollupService(categoryRepo, tabRepo);
  };

  it('sin ítems calificados -> score 0, itemCount 0 (sin consultar categorías/pestañas)', async () => {
    const svc = makeService([], []);
    const r = await svc.computeCuadernoScore('sa-1', []);
    expect(r).toEqual({ score: 0, itemCount: 0 });
  });

  it('1 sola categoría, sin pesos en ningún nivel -> media simple de los ítems (no-regresión)', async () => {
    const tabs = [{ id: 'tab-1', subjectAssignmentId: 'sa-1', type: 'evaluation', weight: null }];
    const categories = [{ id: 'cat-1', tabId: 'tab-1', weight: null }];
    const svc = makeService(categories, tabs);
    const r = await svc.computeCuadernoScore('sa-1', [
      { score: 80, categoryId: 'cat-1' },
      { score: 60, categoryId: 'cat-1' },
    ]);
    expect(r.score).toBeCloseTo(70, 5);
    expect(r.itemCount).toBe(2);
  });

  it('2 categorías con peso de categoría -> media ponderada entre categorías', async () => {
    const tabs = [{ id: 'tab-1', subjectAssignmentId: 'sa-1', type: 'evaluation', weight: null }];
    const categories = [
      { id: 'cat-1', tabId: 'tab-1', weight: '70' },
      { id: 'cat-2', tabId: 'tab-1', weight: '30' },
    ];
    const svc = makeService(categories, tabs);
    // cat-1 promedia a 100 (1 ítem), cat-2 promedia a 0 (1 ítem) -> (100*70 + 0*30)/100 = 70
    const r = await svc.computeCuadernoScore('sa-1', [
      { score: 100, categoryId: 'cat-1' },
      { score: 0, categoryId: 'cat-2' },
    ]);
    expect(r.score).toBeCloseTo(70, 5);
    expect(r.itemCount).toBe(2);
  });

  it('categoría sin datos para el alumno queda excluida (renormaliza, no diluye a 0)', async () => {
    const tabs = [{ id: 'tab-1', subjectAssignmentId: 'sa-1', type: 'evaluation', weight: null }];
    // cat-2 existe en la estructura pero el alumno no tiene NINGÚN ítem en ella.
    const categories = [
      { id: 'cat-1', tabId: 'tab-1', weight: '70' },
      { id: 'cat-2', tabId: 'tab-1', weight: '30' },
    ];
    const svc = makeService(categories, tabs);
    const r = await svc.computeCuadernoScore('sa-1', [{ score: 100, categoryId: 'cat-1' }]);
    // Sin cat-2 presente, la nota es 100 (la de cat-1 sola), no (100*70)/100=70.
    expect(r.score).toBeCloseTo(100, 5);
    expect(r.itemCount).toBe(1);
  });

  it('2 pestañas de evaluación con peso de pestaña -> media ponderada entre pestañas', async () => {
    const tabs = [
      { id: 'tab-1', subjectAssignmentId: 'sa-1', type: 'evaluation', weight: '80' },
      { id: 'tab-2', subjectAssignmentId: 'sa-1', type: 'evaluation', weight: '20' },
    ];
    const categories = [
      { id: 'cat-1', tabId: 'tab-1', weight: null },
      { id: 'cat-2', tabId: 'tab-2', weight: null },
    ];
    const svc = makeService(categories, tabs);
    // pestaña 1 = 100, pestaña 2 = 0 -> (100*80 + 0*20)/100 = 80
    const r = await svc.computeCuadernoScore('sa-1', [
      { score: 100, categoryId: 'cat-1' },
      { score: 0, categoryId: 'cat-2' },
    ]);
    expect(r.score).toBeCloseTo(80, 5);
  });

  it('ignora categorías de pestañas NO evaluation (attendance/afternoon_tasks) — el repo de tabs ya las filtra', async () => {
    // La query real filtra type:'evaluation'; una categoría de una pestaña de asistencia
    // nunca aparecerá en `categories` para este subjectAssignmentId+type. Si por error un
    // ítem llegara con un categoryId de una pestaña no-evaluation, se ignora (no está en el mapa).
    const tabs = [{ id: 'tab-eval', subjectAssignmentId: 'sa-1', type: 'evaluation', weight: null }];
    const categories = [{ id: 'cat-eval', tabId: 'tab-eval', weight: null }];
    const svc = makeService(categories, tabs);
    const r = await svc.computeCuadernoScore('sa-1', [
      { score: 100, categoryId: 'cat-eval' },
      { score: 0, categoryId: 'cat-asistencia-fuera-de-alcance' },
    ]);
    expect(r.score).toBeCloseTo(100, 5);
    expect(r.itemCount).toBe(2); // itemCount cuenta TODOS los ítems calificados, incluido el ignorado
  });

  it('peso individual > peso de columna > 1 (mismo orden que weightedByColumn)', async () => {
    const tabs = [{ id: 'tab-1', subjectAssignmentId: 'sa-1', type: 'evaluation', weight: null }];
    const categories = [{ id: 'cat-1', tabId: 'tab-1', weight: null }];
    const svc = makeService(categories, tabs);
    // 2 ítems en la misma categoría: uno con columnWeight 1, otro con individualWeight 3
    // (que sustituye a su propio columnWeight, aunque no tenga). (80*1 + 60*3)/4 = 65
    const r = await svc.computeCuadernoScore('sa-1', [
      { score: 80, categoryId: 'cat-1', columnWeight: 1 },
      { score: 60, categoryId: 'cat-1', individualWeight: 3 },
    ]);
    expect(r.score).toBeCloseTo(65, 5);
  });
});
