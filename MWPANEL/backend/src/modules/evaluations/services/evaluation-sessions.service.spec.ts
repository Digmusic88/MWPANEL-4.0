import { ForbiddenException } from '@nestjs/common';
import { EvaluationSessionStatus } from '../entities/evaluation-session.entity';
import { EvaluationSessionsService } from './evaluation-sessions.service';

describe('EvaluationSessionsService', () => {
  const base: any = { id: 'session-1', evaluationPeriodId: 'period-1', academicYearId: 'year-1', status: EvaluationSessionStatus.IN_PROGRESS, attendees: [{ userId: 'teacher-1', name: 'Docente Uno', role: 'docente', attended: true }], agreements: [], decisions: [], signatures: [], contributions: [], minutes: null };
  const repo: any = { findOne: jest.fn(), find: jest.fn(), save: jest.fn(async (x) => x), create: (x: any) => x };
  const governance: any = { assertPeriodWritable: jest.fn(), appendAudit: jest.fn() };
  const service = new EvaluationSessionsService(repo, governance);

  beforeEach(() => { jest.clearAllMocks(); repo.findOne.mockResolvedValue(structuredClone(base)); });

  it('deniega a un docente ajeno al equipo evaluador', async () => {
    await expect(service.get('session-1', { id: 'teacher-2', role: 'teacher' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('añade una aportación sin permitir sobrescribir el acta', async () => {
    const result = await service.updateWorkingData('session-1', { contribution: 'Necesita refuerzo lector.' }, { id: 'teacher-1', role: 'teacher' }, 'Aportación a la sesión');
    expect(result.contributions).toHaveLength(1);
    expect(result.contributions[0]).toMatchObject({ userId: 'teacher-1', body: 'Necesita refuerzo lector.' });
  });

  it('impide que el profesorado reescriba decisiones colegiadas', async () => {
    await expect(service.updateWorkingData('session-1', { decisions: [{ studentId: 's1', decision: 'repeat', motivation: 'x' }] as any }, { id: 'teacher-1', role: 'teacher' }, 'Intento')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
