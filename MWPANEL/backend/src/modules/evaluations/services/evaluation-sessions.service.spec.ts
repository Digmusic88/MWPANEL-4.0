import { ForbiddenException } from '@nestjs/common';
import { EvaluationSessionStatus } from '../entities/evaluation-session.entity';
import { EvaluationSessionsService } from './evaluation-sessions.service';

describe('EvaluationSessionsService', () => {
  const base: any = { id: 'session-1', evaluationPeriodId: 'period-1', academicYearId: 'year-1', status: EvaluationSessionStatus.IN_PROGRESS, attendees: [{ userId: 'teacher-1', name: 'Docente Uno', role: 'docente', attended: true }], agreements: [], decisions: [], signatures: [], contributions: [], minutes: null };
  const repo: any = { findOne: jest.fn(), find: jest.fn(), save: jest.fn(async (x) => x), create: (x: any) => x, manager: { query: jest.fn().mockResolvedValue([{ userId: 'teacher-1' }]) } };
  const governance: any = { assertPeriodWritable: jest.fn(), appendAudit: jest.fn() };
  const service = new EvaluationSessionsService(repo, governance);

  beforeEach(() => { jest.clearAllMocks(); repo.findOne.mockResolvedValue(structuredClone(base)); repo.manager.query.mockResolvedValue([{ userId: 'teacher-1' }]); });

  it('impide enviar a firma un acta que omite miembros del equipo evaluador', async () => {
    const session = { ...structuredClone(base), minutes: 'Acta completa', decisions: [{ studentId: 's1', decision: 'promote', motivation: 'Objetivos alcanzados' }] };
    repo.findOne.mockResolvedValue(session);
    repo.manager.query.mockResolvedValue([{ userId: 'teacher-1' }, { userId: 'teacher-2' }]);
    await expect(service.setStatus('session-1', EvaluationSessionStatus.PENDING_SIGNATURES, { id: 'admin-1', role: 'admin' }, 'Enviar a firma')).rejects.toThrow('equipo evaluador está incompleto');
  });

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

  it('registra el acuerdo de cierre junto al visto bueno de dirección', async () => {
    const session = {
      ...structuredClone(base),
      status: EvaluationSessionStatus.PENDING_SIGNATURES,
      minutes: 'Acta completa',
      minutesHash: null,
      signatures: [],
    };
    session.minutesHash = (service as any).contentHash(session);
    session.signatures = [{ userId: 'teacher-1', documentHash: session.minutesHash }];
    repo.findOne.mockResolvedValue(session);
    const result = await service.approveAndClose(
      'session-1',
      { id: 'director-1', role: 'admin' },
      'Aprobada por dirección tras comprobar las firmas.',
    );
    expect(result).toMatchObject({
      status: EvaluationSessionStatus.CLOSED,
      directorApprovedByUserId: 'director-1',
      closureReason: 'Aprobada por dirección tras comprobar las firmas.',
    });
    expect(result.closedAt).toBeInstanceOf(Date);
  });
});
