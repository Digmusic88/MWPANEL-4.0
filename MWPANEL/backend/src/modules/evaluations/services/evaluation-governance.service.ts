import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { Evaluation, EvaluationStatus } from '../entities/evaluation.entity';
import { AcademicAuditLog } from '../entities/academic-audit-log.entity';
import { EvaluationPeriod, EvaluationPeriodState } from '../entities/evaluation-period.entity';
import { PeriodType } from '../entities/evaluation-period.entity';

export interface AuditChange {
  entityType: string;
  entityId: string;
  action: string;
  actorUserId?: string | null;
  academicYearId?: string | null;
  evaluationPeriodId?: string | null;
  reason: string;
  previousValue?: unknown;
  newValue?: unknown;
}

@Injectable()
export class EvaluationGovernanceService {
  constructor(
    @InjectRepository(EvaluationPeriod) private readonly periods: Repository<EvaluationPeriod>,
    @InjectRepository(Evaluation) private readonly evaluations: Repository<Evaluation>,
    @InjectRepository(AcademicAuditLog) private readonly audits: Repository<AcademicAuditLog>,
    private readonly dataSource: DataSource = null as any,
  ) {}

  async assertPeriodWritable(periodId: string): Promise<EvaluationPeriod> {
    const period = await this.periods.findOne({ where: { id: periodId }, relations: ['academicYear'] });
    if (!period) throw new NotFoundException('Período de evaluación no encontrado');
    if (period.workflowState === EvaluationPeriodState.CLOSED) {
      throw new ForbiddenException('El período está cerrado. Solo puede modificarse tras una reapertura administrativa motivada.');
    }
    return period;
  }

  async assertGradeWritable(academicYearId: string | null | undefined, gradePeriod: string): Promise<EvaluationPeriod | null> {
    if (!academicYearId || gradePeriod === 'continuous') return null;
    const typesByGradePeriod: Record<string, PeriodType[]> = {
      first_trimester: [PeriodType.TRIMESTER_1], second_trimester: [PeriodType.TRIMESTER_2],
      third_trimester: [PeriodType.TRIMESTER_3], annual: [PeriodType.FINAL],
      extraordinary: [PeriodType.EXTRAORDINARY],
    };
    const types = typesByGradePeriod[gradePeriod] || [];
    if (!types.length) return null;
    const period = await this.periods.createQueryBuilder('period')
      .leftJoinAndSelect('period.academicYear', 'academicYear')
      .where('academicYear.id = :academicYearId', { academicYearId })
      .andWhere('period.type IN (:...types)', { types })
      .orderBy('period.startDate', 'DESC')
      .getOne();
    if (period?.workflowState === EvaluationPeriodState.CLOSED) {
      throw new ForbiddenException('Las calificaciones de este período están cerradas');
    }
    return period || null;
  }

  async assertDateWritable(academicYearId: string | null | undefined, referenceDate: Date | string | null | undefined): Promise<EvaluationPeriod | null> {
    if (!academicYearId || !referenceDate) return null;
    const date = new Date(referenceDate);
    if (Number.isNaN(date.getTime())) return null;
    const period = await this.periods.createQueryBuilder('period')
      .leftJoinAndSelect('period.academicYear', 'academicYear')
      .where('academicYear.id = :academicYearId', { academicYearId })
      .andWhere(':date BETWEEN period.startDate AND period.endDate', { date: date.toISOString().slice(0, 10) })
      .andWhere('period.type <> :continuous', { continuous: PeriodType.CONTINUOUS })
      .orderBy('period.startDate', 'DESC')
      .getOne();
    if (period?.workflowState === EvaluationPeriodState.CLOSED) throw new ForbiddenException('La evaluación asociada a esta fecha está cerrada');
    return period || null;
  }

  async transition(periodId: string, state: EvaluationPeriodState, actorUserId: string, reason: string): Promise<EvaluationPeriod> {
    const period = await this.periods.findOne({ where: { id: periodId }, relations: ['academicYear'] });
    if (!period) throw new NotFoundException('Período de evaluación no encontrado');
    if (!reason?.trim()) throw new BadRequestException('Debe indicar el motivo del cambio de estado');
    const previous = period.workflowState || EvaluationPeriodState.DRAFT;
    const allowed: Record<EvaluationPeriodState, EvaluationPeriodState[]> = {
      [EvaluationPeriodState.DRAFT]: [EvaluationPeriodState.REVIEW],
      [EvaluationPeriodState.REVIEW]: [EvaluationPeriodState.DRAFT, EvaluationPeriodState.PUBLISHED],
      [EvaluationPeriodState.PUBLISHED]: [EvaluationPeriodState.REVIEW, EvaluationPeriodState.CLOSED],
      [EvaluationPeriodState.CLOSED]: [],
    };
    if (!allowed[previous].includes(state)) throw new BadRequestException(`Transición no permitida: ${previous} → ${state}`);
    if (state === EvaluationPeriodState.CLOSED) {
      const drafts = await this.evaluations.count({ where: { period: { id: periodId }, status: EvaluationStatus.DRAFT } });
      if (drafts > 0) throw new BadRequestException(`No puede cerrarse: quedan ${drafts} evaluaciones en borrador`);
      period.closedAt = new Date();
      period.closedByUserId = actorUserId;
      period.isActive = false;
    }
    period.workflowState = state;
    const saved = await this.periods.save(period);
    await this.appendAudit({ entityType: 'evaluation_period', entityId: period.id, action: 'state_changed', actorUserId, academicYearId: period.academicYear?.id, evaluationPeriodId: period.id, reason, previousValue: { workflowState: previous }, newValue: { workflowState: state } });
    return saved;
  }

  async reopen(periodId: string, actorUserId: string, reason: string): Promise<EvaluationPeriod> {
    const period = await this.periods.findOne({ where: { id: periodId }, relations: ['academicYear'] });
    if (!period) throw new NotFoundException('Período de evaluación no encontrado');
    if (period.workflowState !== EvaluationPeriodState.CLOSED) throw new BadRequestException('Solo puede reabrirse un período cerrado');
    if (!reason?.trim() || reason.trim().length < 10) throw new BadRequestException('La reapertura requiere un motivo de al menos 10 caracteres');
    period.workflowState = EvaluationPeriodState.REVIEW;
    period.reopenedAt = new Date();
    period.reopenedByUserId = actorUserId;
    period.reopenReason = reason.trim();
    period.isActive = true;
    const saved = await this.periods.save(period);
    await this.appendAudit({ entityType: 'evaluation_period', entityId: period.id, action: 'reopened', actorUserId, academicYearId: period.academicYear?.id, evaluationPeriodId: period.id, reason, previousValue: { workflowState: EvaluationPeriodState.CLOSED }, newValue: { workflowState: EvaluationPeriodState.REVIEW } });
    return saved;
  }

  async appendAudit(change: AuditChange): Promise<AcademicAuditLog> {
    if (!change.reason?.trim()) throw new BadRequestException('Todo cambio académico requiere un motivo');
    const write = async (repository: Repository<AcademicAuditLog>) => {
      const previous = await repository.findOne({ where: {}, order: { sequence: 'DESC' } });
      const createdAt = new Date();
      const normalized = {
        entityType: change.entityType, entityId: change.entityId, action: change.action,
        actorUserId: change.actorUserId ?? null, academicYearId: change.academicYearId ?? null,
        evaluationPeriodId: change.evaluationPeriodId ?? null, reason: change.reason.trim(),
        previousValue: change.previousValue ?? null, newValue: change.newValue ?? null,
      };
      const payload = JSON.stringify({ ...normalized, previousHash: previous?.hash || null, createdAt: createdAt.toISOString() });
      const hash = createHash('sha256').update(payload).digest('hex');
      return repository.save(repository.create({ ...normalized, previousHash: previous?.hash || null, hash, createdAt }));
    };
    if (!this.dataSource) return write(this.audits);
    return this.dataSource.transaction(async (manager) => {
      // Serializa todas las escrituras de la cadena: dos cambios simultáneos no pueden
      // apuntar al mismo hash anterior. La clave es estable y exclusiva de este libro.
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext('mw_academic_audit_chain'))`);
      return write(manager.getRepository(AcademicAuditLog));
    });
  }

  async listAudit(entityType?: string, entityId?: string): Promise<AcademicAuditLog[]> {
    const where: Record<string, string> = {};
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;
    return this.audits.find({ where, order: { createdAt: 'DESC' }, take: 500 });
  }

  async verifyAuditIntegrity(): Promise<{ valid: boolean; total: number; brokenAt?: string }> {
    const rows = await this.audits.find({ order: { sequence: 'ASC' } });
    let previousHash: string | null = null;
    for (const row of rows) {
      if (row.previousHash !== previousHash) return { valid: false, total: rows.length, brokenAt: row.id };
      const payload = JSON.stringify({ entityType: row.entityType, entityId: row.entityId, action: row.action, actorUserId: row.actorUserId ?? null, academicYearId: row.academicYearId ?? null, evaluationPeriodId: row.evaluationPeriodId ?? null, reason: row.reason, previousValue: row.previousValue ?? null, newValue: row.newValue ?? null, previousHash, createdAt: row.createdAt.toISOString() });
      const expected = createHash('sha256').update(payload).digest('hex');
      if (expected !== row.hash) return { valid: false, total: rows.length, brokenAt: row.id };
      previousHash = row.hash;
    }
    return { valid: true, total: rows.length };
  }
}
