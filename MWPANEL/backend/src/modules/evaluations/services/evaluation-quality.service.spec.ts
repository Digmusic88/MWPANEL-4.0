import { EvaluationQualityService } from './evaluation-quality.service';

describe('EvaluationQualityService', () => {
  const periodRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'p1', name: 'Final', type: 'final', startDate: '2026-06-01', endDate: '2026-06-30', workflowState: 'published', academicYear: { id: 'y1' } }) };
  it('bloquea el cierre con borradores, sesiones pendientes o pesos inválidos', async () => {
    const responses = [
      [{ id: 'sa1', subject: 'Lengua', activities: 1, tasks: 0 }],
      [{ total: 20, missing: 1, drafts: 2 }],
      [{ total: 1, without_criteria: 0, without_assessments: 0 }],
      [{ total: 0, without_criteria: 0, without_assessments: 0 }],
      [{ total: 1, pending: 1 }],
      [{ id: 'cfg1', subject: 'Lengua', total_weight: 80 }],
      [],
    ];
    const dataSource: any = { query: jest.fn().mockImplementation(() => Promise.resolve(responses.shift())) };
    const report = await new EvaluationQualityService(periodRepo, dataSource).report('p1');
    expect(report.readyToClose).toBe(false);
    expect(report.issues.map((x: any) => x.code)).toEqual(expect.arrayContaining(['MISSING_GRADES', 'DRAFT_GRADES', 'PENDING_EVALUATION_SESSIONS', 'INVALID_WEIGHTS']));
  });

  it('marca como apto cuando no existen incidencias críticas', async () => {
    const responses = [[{ id: 'sa1', subject: 'Lengua', activities: 1, tasks: 0 }], [{ total: 20, missing: 0, drafts: 0 }], [{ total: 1, without_criteria: 0, without_assessments: 0 }], [{ total: 0, without_criteria: 0, without_assessments: 0 }], [{ total: 1, pending: 0 }], [], []];
    const dataSource: any = { query: jest.fn().mockImplementation(() => Promise.resolve(responses.shift())) };
    const report = await new EvaluationQualityService(periodRepo, dataSource).report('p1');
    expect(report.readyToClose).toBe(true);
  });
});
