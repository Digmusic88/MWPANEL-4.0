import { AcademicProceduresService } from './academic-procedures.service';
import { AcademicProcedureStatus } from '../entities/academic-follow-up.entity';

describe('AcademicProceduresService', () => {
  const followUps: any = { findOne: jest.fn(), create: (x: any) => x, save: jest.fn(async (x) => x) };
  const procedures: any = { findOne: jest.fn(), create: (x: any) => x, save: jest.fn(async (x) => x) };
  const governance: any = { appendAudit: jest.fn().mockResolvedValue({}) };
  const service = new AcademicProceduresService(followUps, procedures, governance);

  it('no permite resolver una reclamación sin informe de revisión', async () => {
    procedures.findOne.mockResolvedValue({ id: 'p1', reviews: [], status: AcademicProcedureStatus.FILED, academicYearId: 'y1' });
    await expect(service.resolve('p1', { resolution: 'Se revisa', outcome: 'estimada', reason: 'Acuerdo motivado' }, { id: 'admin' })).rejects.toThrow('al menos un informe');
  });

  it('registra notificación solo tras una resolución', async () => {
    procedures.findOne.mockResolvedValue({ id: 'p1', status: AcademicProcedureStatus.RESOLVED, academicYearId: 'y1' });
    const saved = await service.notify('p1', 'acuse-123', { id: 'admin' });
    expect(saved.status).toBe(AcademicProcedureStatus.NOTIFIED);
    expect(saved.notificationAcknowledgement).toBe('acuse-123');
    expect(governance.appendAudit).toHaveBeenCalled();
  });

  it('cierra de forma explícita un procedimiento notificado', async () => {
    procedures.findOne.mockResolvedValue({
      id: 'p1',
      status: AcademicProcedureStatus.NOTIFIED,
      academicYearId: 'y1',
    });
    const saved = await service.close(
      'p1',
      'Finalizado tras notificación acreditada.',
      { id: 'admin-1', role: 'admin' },
    );
    expect(saved).toMatchObject({
      status: AcademicProcedureStatus.CLOSED,
      closedByUserId: 'admin-1',
      closureReason: 'Finalizado tras notificación acreditada.',
    });
    expect(saved.closedAt).toBeInstanceOf(Date);
  });
});
