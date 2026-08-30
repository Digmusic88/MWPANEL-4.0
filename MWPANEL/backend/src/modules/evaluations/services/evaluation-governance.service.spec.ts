import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EvaluationGovernanceService } from './evaluation-governance.service';
import { EvaluationPeriodState } from '../entities/evaluation-period.entity';

describe('EvaluationGovernanceService', () => {
  const period: any = {
    id: 'period-1', workflowState: EvaluationPeriodState.PUBLISHED, isActive: true,
    academicYear: { id: 'year-1' },
  };
  const periods: any = {
    findOne: jest.fn(async () => period),
    save: jest.fn(async (value) => value),
  };
  const evaluations: any = { count: jest.fn(async () => 0) };
  const audits: any = {
    findOne: jest.fn(async () => null),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => ({ id: 'audit-1', ...value })),
    find: jest.fn(async () => []),
  };
  let service: EvaluationGovernanceService;

  beforeEach(() => {
    jest.clearAllMocks();
    period.workflowState = EvaluationPeriodState.PUBLISHED;
    period.isActive = true;
    service = new EvaluationGovernanceService(periods, evaluations, audits);
  });

  it('cierra un período publicado y registra auditoría encadenada', async () => {
    const result = await service.transition('period-1', EvaluationPeriodState.CLOSED, 'user-1', 'Cierre aprobado en sesión final');
    expect(result.workflowState).toBe(EvaluationPeriodState.CLOSED);
    expect(result.isActive).toBe(false);
    expect(audits.save).toHaveBeenCalledWith(expect.objectContaining({ action: 'state_changed', hash: expect.stringMatching(/^[a-f0-9]{64}$/) }));
  });

  it('impide cerrar mientras queden evaluaciones en borrador', async () => {
    evaluations.count.mockResolvedValueOnce(2);
    await expect(service.transition('period-1', EvaluationPeriodState.CLOSED, 'user-1', 'Intento de cierre final')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('impide escribir en un período cerrado', async () => {
    period.workflowState = EvaluationPeriodState.CLOSED;
    await expect(service.assertPeriodWritable('period-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('exige motivación suficiente para reabrir', async () => {
    period.workflowState = EvaluationPeriodState.CLOSED;
    await expect(service.reopen('period-1', 'admin-1', 'error')).rejects.toBeInstanceOf(BadRequestException);
  });
});
