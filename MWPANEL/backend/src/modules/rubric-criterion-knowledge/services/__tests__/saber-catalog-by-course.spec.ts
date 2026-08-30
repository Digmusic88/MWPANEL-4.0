import { RubricCriterionKnowledgeService } from '../rubric-criterion-knowledge.service';

function bkRow(id: string, subjectId: string, courseId: string | null, cycleId: string | null, code = id) {
  return { id, subjectId, courseId, cycleId, code, title: `T-${id}`, order: 0 };
}

describe('listBasicKnowledgeForSubject — filtrado por curso', () => {
  function build(opts: { pickedSubjectName: string; sameNameSubjectIds: string[]; allSaberes: any[]; context: { courseIds: string[]; cycleIds: string[] } }) {
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.subjectRepo = {
      findOne: jest.fn(async (q: any) => ({ id: q.where.id, name: opts.pickedSubjectName })),
      find: jest.fn(async () => opts.sameNameSubjectIds.map((id) => ({ id, name: opts.pickedSubjectName }))),
    };
    svc.bkRepo = { find: jest.fn(async (q: any) => {
      // emula where: { subjectId In(...) } sin filtro de curso; el servicio filtra en memoria O en query.
      return opts.allSaberes.filter((s) => opts.sameNameSubjectIds.includes(s.subjectId));
    }) };
    svc.resolveCourseContext = jest.fn(async () => opts.context);
    return svc as RubricCriterionKnowledgeService;
  }

  it('CON contexto de curso: agrega por nombre y filtra por courseId/cycleId', async () => {
    // Canónica MAT-1ESO con saberes de 3 cursos; contexto = curso C3.
    const svc = build({
      pickedSubjectName: 'Matemáticas',
      sameNameSubjectIds: ['MAT-1ESO'],
      allSaberes: [
        bkRow('K1', 'MAT-1ESO', 'C1', null),
        bkRow('K2', 'MAT-1ESO', 'C3', null),
        bkRow('K3', 'MAT-1ESO', 'C3', null),
      ],
      context: { courseIds: ['C3'], cycleIds: [] },
    });
    const res = await svc.listBasicKnowledgeForSubject('MAT-1ESO', 'RUB1');
    expect(res.map((r) => r.id).sort()).toEqual(['K2', 'K3']);
  });

  it('DEDUP por identidad (code+cycleId+courseId): copias por-curso del mismo saber de Primaria colapsan a una', async () => {
    // Tras la siembra por ciclo, el saber A1.1 de PRIMER ciclo existe en 1º Primaria Y 2º Primaria
    // (mismo code+cycleId, distinto subjectId). Agregando por nombre + filtrando por el ciclo,
    // deben colapsar a UNA entrada, no dos.
    const svc = build({
      pickedSubjectName: 'Matemáticas',
      sameNameSubjectIds: ['MAT-1P', 'MAT-2P'],
      allSaberes: [
        bkRow('row1P', 'MAT-1P', null, 'CICP', 'A1.1'),
        bkRow('row2P', 'MAT-2P', null, 'CICP', 'A1.1'),
        bkRow('row1Pb', 'MAT-1P', null, 'CICP', 'A2.1'),
        bkRow('row2Pb', 'MAT-2P', null, 'CICP', 'A2.1'),
      ],
      context: { courseIds: [], cycleIds: ['CICP'] },
    });
    const res = await svc.listBasicKnowledgeForSubject('MAT-1P', 'RUB1');
    expect(res.map((r) => r.code).sort()).toEqual(['A1.1', 'A2.1']); // 2 distintos, no 4
  });

  it('SIN contexto (rubric sin curso): devuelve solo los saberes del subject pedido (fallback)', async () => {
    const svc = build({
      pickedSubjectName: 'Matemáticas',
      sameNameSubjectIds: ['MAT-1ESO', 'MAT-2ESO'],
      allSaberes: [bkRow('K1', 'MAT-1ESO', 'C1', null), bkRow('K9', 'MAT-2ESO', 'C2', null)],
      context: { courseIds: [], cycleIds: [] },
    });
    // Fallback: sólo subjectId pedido → K1 (de MAT-1ESO), no K9.
    (svc as any).bkRepo.find = jest.fn(async (q: any) => [bkRow('K1', 'MAT-1ESO', 'C1', null)]);
    const res = await svc.listBasicKnowledgeForSubject('MAT-1ESO');
    expect(res.map((r) => r.id)).toEqual(['K1']);
  });

  it('filtra también por cycleId (Primaria): un saber de otro ciclo se excluye', async () => {
    const svc = build({
      pickedSubjectName: 'Matemáticas',
      sameNameSubjectIds: ['MAT-6P'],
      allSaberes: [bkRow('KA', 'MAT-6P', null, 'CIC3'), bkRow('KB', 'MAT-6P', null, 'CIC1')],
      context: { courseIds: [], cycleIds: ['CIC3'] },
    });
    const res = await svc.listBasicKnowledgeForSubject('MAT-6P', 'RUB1');
    expect(res.map((r) => r.id)).toEqual(['KA']);
  });
});

describe('resolveCourseContext', () => {
  it('junta courseIds y cycleIds de classGroups.courses del assignment del rubric', async () => {
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.rubricRepo = { findOne: jest.fn(async () => ({ id: 'RUB1', subjectAssignmentId: 'SA1' })) };
    svc.assignmentRepo = { findOne: jest.fn(async () => ({
      id: 'SA1',
      classGroups: [{ courses: [{ id: 'C3', cycle: { id: 'CIC2' } }] }],
    })) };
    const ctx = await svc.resolveCourseContext('RUB1');
    expect(ctx.courseIds).toEqual(['C3']);
    expect(ctx.cycleIds).toEqual(['CIC2']);
  });

  it('fail-soft: sin rubricId devuelve contexto vacío sin lanzar', async () => {
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    const ctx = await svc.resolveCourseContext(undefined);
    expect(ctx).toEqual({ courseIds: [], cycleIds: [] });
  });
});
