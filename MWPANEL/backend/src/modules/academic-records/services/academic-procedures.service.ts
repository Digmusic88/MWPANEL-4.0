import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { EvaluationGovernanceService } from '../../evaluations/services/evaluation-governance.service';
import { AcademicFollowUp, AcademicFollowUpStatus, AcademicFollowUpType, AcademicProcedure, AcademicProcedureStatus, AcademicProcedureType } from '../entities/academic-follow-up.entity';

@Injectable()
export class AcademicProceduresService {
  constructor(@InjectRepository(AcademicFollowUp) private followUps: Repository<AcademicFollowUp>, @InjectRepository(AcademicProcedure) private procedures: Repository<AcademicProcedure>, private governance: EvaluationGovernanceService) {}
  listFollowUps(studentId?: string) { return this.followUps.find({ where: studentId ? { studentId } : {}, order: { updatedAt: 'DESC' } }); }
  listProcedures(studentId?: string) { return this.procedures.find({ where: studentId ? { studentId } : {}, order: { filedAt: 'DESC' } }); }
  async createFollowUp(data: { studentId: string; academicYearId: string; subjectAssignmentId?: string; subjectName: string; type: AcademicFollowUpType; dueDate?: string; plan?: any; notes?: string }, actor: any) {
    if (!data.subjectName?.trim()) throw new BadRequestException('Debe indicar la materia');
    const saved = await this.followUps.save(this.followUps.create({ ...data, dueDate: data.dueDate ? new Date(data.dueDate) : null, subjectAssignmentId: data.subjectAssignmentId || null, status: AcademicFollowUpStatus.OPEN }));
    await this.governance.appendAudit({ entityType: 'academic_follow_up', entityId: saved.id, action: 'created', actorUserId: actor.id, academicYearId: data.academicYearId, reason: `Alta de ${data.type}`, newValue: data }); return saved;
  }
  async assessFollowUp(id: string, data: { internalResult?: number; officialResult?: string; notPresented?: boolean; notes?: string; reason: string }, actor: any) {
    const row = await this.getFollowUp(id);
    if (!data.reason?.trim()) throw new BadRequestException('Debe indicar el motivo de la evaluación');
    if (!data.notPresented && (data.internalResult === undefined || !data.officialResult?.trim())) throw new BadRequestException('Debe registrar resultado interno y oficial, o marcar NP');
    const previous = { status: row.status, internalResult: row.internalResult, officialResult: row.officialResult, notPresented: row.notPresented };
    row.notPresented = !!data.notPresented; row.internalResult = data.notPresented ? null : data.internalResult ?? null; row.officialResult = data.notPresented ? 'NP' : data.officialResult!; row.notes = data.notes ?? row.notes; row.assessedAt = new Date(); row.status = data.notPresented ? AcademicFollowUpStatus.NOT_PASSED : (Number(data.internalResult) >= 50 ? AcademicFollowUpStatus.PASSED : AcademicFollowUpStatus.NOT_PASSED);
    const saved = await this.followUps.save(row); await this.governance.appendAudit({ entityType: 'academic_follow_up', entityId: id, action: 'assessed', actorUserId: actor.id, academicYearId: row.academicYearId, reason: data.reason, previousValue: previous, newValue: { status: row.status, internalResult: row.internalResult, officialResult: row.officialResult } }); return saved;
  }
  async createProcedure(data: { studentId: string; academicYearId?: string; academicRecordId?: string; type: AcademicProcedureType; request: string; deadlineAt?: string }, actor: any) {
    if (!data.request?.trim()) throw new BadRequestException('La solicitud es obligatoria'); const now = new Date();
    const saved = await this.procedures.save(this.procedures.create({ ...data, academicYearId: data.academicYearId || null, academicRecordId: data.academicRecordId || null, request: data.request.trim(), filedAt: now, deadlineAt: data.deadlineAt ? new Date(data.deadlineAt) : null, reference: `ACA-${now.getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`, status: AcademicProcedureStatus.FILED, evidence: [], reviews: [] }));
    await this.governance.appendAudit({ entityType: 'academic_procedure', entityId: saved.id, action: 'filed', actorUserId: actor.id, academicYearId: saved.academicYearId, reason: `Registro de ${data.type}`, newValue: { reference: saved.reference, request: saved.request } }); return saved;
  }
  async addEvidence(id: string, data: { title: string; url?: string }, actor: any) { const row = await this.getProcedure(id); if (!data.title?.trim()) throw new BadRequestException('El título de evidencia es obligatorio'); row.evidence = [...row.evidence, { id: randomUUID(), title: data.title.trim(), url: data.url, addedAt: new Date().toISOString(), addedByUserId: actor.id }]; row.status = AcademicProcedureStatus.EVIDENCE; const saved = await this.procedures.save(row); await this.audit(row, actor, 'evidence_added', `Evidencia: ${data.title}`); return saved; }
  async addReview(id: string, body: string, actor: any) { const row = await this.getProcedure(id); if (!body?.trim()) throw new BadRequestException('El informe de revisión es obligatorio'); row.reviews = [...row.reviews, { body: body.trim(), authorUserId: actor.id, role: actor.role, createdAt: new Date().toISOString() }]; row.status = AcademicProcedureStatus.UNDER_REVIEW; const saved = await this.procedures.save(row); await this.audit(row, actor, 'review_added', 'Informe de revisión incorporado'); return saved; }
  async resolve(id: string, data: { resolution: string; outcome: string; diligence?: string; reason: string }, actor: any) { const row = await this.getProcedure(id); if (!data.resolution?.trim() || !data.outcome?.trim() || !data.reason?.trim()) throw new BadRequestException('Resolución, resultado y motivo son obligatorios'); if (!row.reviews.length) throw new BadRequestException('Debe existir al menos un informe de revisión'); row.resolution = data.resolution.trim(); row.outcome = data.outcome.trim(); row.diligence = data.diligence?.trim() || null; row.resolvedAt = new Date(); row.resolvedByUserId = actor.id; row.status = AcademicProcedureStatus.RESOLVED; const saved = await this.procedures.save(row); await this.audit(row, actor, 'resolved', data.reason); return saved; }
  async notify(id: string, acknowledgement: string, actor: any) { const row = await this.getProcedure(id); if (row.status !== AcademicProcedureStatus.RESOLVED || !acknowledgement?.trim()) throw new BadRequestException('La resolución debe existir y el acuse es obligatorio'); row.status = AcademicProcedureStatus.NOTIFIED; row.notifiedAt = new Date(); row.notificationAcknowledgement = acknowledgement.trim(); const saved = await this.procedures.save(row); await this.audit(row, actor, 'notified', `Notificación acreditada: ${acknowledgement}`); return saved; }
  async getFollowUp(id: string) { const row = await this.followUps.findOne({ where: { id } }); if (!row) throw new NotFoundException('Seguimiento académico no encontrado'); return row; }
  async getProcedure(id: string) { const row = await this.procedures.findOne({ where: { id } }); if (!row) throw new NotFoundException('Procedimiento académico no encontrado'); return row; }
  private audit(row: AcademicProcedure, actor: any, action: string, reason: string) { return this.governance.appendAudit({ entityType: 'academic_procedure', entityId: row.id, action, actorUserId: actor.id, academicYearId: row.academicYearId, reason, newValue: { status: row.status, reference: row.reference } }); }
}
