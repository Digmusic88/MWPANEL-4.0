import { SaberesCycleReseedService } from '../saberes-cycle-reseed.service';

// Helper: repo mock con find/findOne/save/update y un store en memoria.
function repo(rows: any[] = []) {
  const store = [...rows];
  return {
    _store: store,
    find: jest.fn(async () => store),
    findOne: jest.fn(async (q: any) => store.find((r) => Object.entries(q.where).every(([k, v]) => r[k] === v)) || null),
    save: jest.fn(async (r: any) => { store.push({ id: r.id || `new-${store.length}`, ...r }); return r; }),
    update: jest.fn(async (id: any, patch: any) => { const r = store.find((x) => x.id === id); if (r) Object.assign(r, patch); return { affected: 1 }; }),
    createQueryBuilder: jest.fn(),
  } as any;
}

describe('SaberesCycleReseedService — re-anclaje', () => {
  it('mueve una fila cuyo cycleId no coincide con el ciclo de su subject.course al curso correcto (menor order), sin borrar', async () => {
    // subject A = curso ciclo1; subject B = curso ciclo2 (menor order del ciclo2). bk está en A pero es cycle2.
    const svc: any = Object.create(SaberesCycleReseedService.prototype);
    // Inyecta el mínimo que usa reanchorMisplaced (ver implementación): un método interno
    // resolveCorrectSubjectForCycle(areaName, cycleId) y el bkRepo.
    svc.bkRepo = repo([{ id: 'BK1', code: 'A1.1', cycleId: 'CYC2', subjectId: 'SA', subjectName: 'Matemáticas' }]);
    svc.resolveCorrectSubjectForCycle = jest.fn(async (areaName: string, cycleId: string) =>
      (areaName === 'Matemáticas' && cycleId === 'CYC2') ? { id: 'SB' } : null);
    svc.getSubjectCycleMismatchRows = jest.fn(async () => [
      { id: 'BK1', code: 'A1.1', cycleId: 'CYC2', currentSubjectId: 'SA', areaName: 'Matemáticas' },
    ]);
    const n = await svc.reanchorMisplaced();
    expect(n).toBe(1);
    expect(svc.bkRepo.update).toHaveBeenCalledWith('BK1', { subjectId: 'SB' } );
  });

  it('no toca una fila ya coherente (cycleId == ciclo del subject.course)', async () => {
    const svc: any = Object.create(SaberesCycleReseedService.prototype);
    svc.bkRepo = repo();
    svc.getSubjectCycleMismatchRows = jest.fn(async () => []); // ninguna incoherente
    const n = await svc.reanchorMisplaced();
    expect(n).toBe(0);
    expect(svc.bkRepo.update).not.toHaveBeenCalled();
  });
});

describe('SaberesCycleReseedService — upsert additivo', () => {
  it('crea una fila por cada curso del ciclo que aún no la tenga; no duplica el existente', async () => {
    const svc: any = Object.create(SaberesCycleReseedService.prototype);
    // El curso SB ya tiene A1.1/CYC2; el curso SC no.
    svc.bkRepo = repo([{ id: 'BK1', code: 'A1.1', cycleId: 'CYC2', subjectId: 'SB' }]);
    const created = await svc.upsertSaberForCourses(
      { code: 'A1.1', description: 'desc', cycleId: 'CYC2' },
      [{ id: 'SB' }, { id: 'SC' }],
    );
    expect(created).toBe(1); // solo SC
    expect(svc.bkRepo.save).toHaveBeenCalledTimes(1);
    expect(svc.bkRepo.save).toHaveBeenCalledWith(expect.objectContaining({ subjectId: 'SC', code: 'A1.1', cycleId: 'CYC2' }));
  });
});
