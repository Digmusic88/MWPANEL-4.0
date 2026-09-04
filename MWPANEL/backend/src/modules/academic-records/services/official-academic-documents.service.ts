import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as PDFKit from 'pdfkit';
import { Repository } from 'typeorm';
import { EvaluationSession, EvaluationSessionStatus } from '../../evaluations/entities/evaluation-session.entity';
import { AcademicDocument, AcademicDocumentStatus, AcademicDocumentType, OfficialGradeProjectionRule } from '../entities/academic-document.entity';
import { AcademicRecord } from '../entities/academic-record.entity';
import { RecordStatus } from '../entities/academic-record.types';
import { EvaluationGovernanceService } from '../../evaluations/services/evaluation-governance.service';

@Injectable()
export class OfficialAcademicDocumentsService {
  private readonly outputDir = path.join(process.cwd(), 'reports', 'official');
  constructor(
    @InjectRepository(AcademicDocument) private readonly documents: Repository<AcademicDocument>,
    @InjectRepository(AcademicRecord) private readonly records: Repository<AcademicRecord>,
    @InjectRepository(EvaluationSession) private readonly sessions: Repository<EvaluationSession>,
    @InjectRepository(OfficialGradeProjectionRule) private readonly projectionRules: Repository<OfficialGradeProjectionRule>,
    private readonly governance: EvaluationGovernanceService,
  ) { fs.mkdirSync(this.outputDir, { recursive: true }); }

  list(studentId?: string) { return this.documents.find({ where: studentId ? { studentId } : {}, order: { createdAt: 'DESC' } }); }

  async get(id: string) {
    const document = await this.documents.findOne({ where: { id } });
    if (!document) throw new NotFoundException('Documento académico no encontrado');
    return document;
  }

  async create(input: { academicRecordId: string; type: AcademicDocumentType; curricularRegulation: string; templateVersion?: string; transfer?: { originCenter?: string; destinationCenter?: string; transferDate?: string; receiptReference?: string } }, actor: any) {
    if (!input.curricularRegulation?.trim()) throw new BadRequestException('Debe indicar la norma curricular aplicable');
    if (input.type === AcademicDocumentType.EVALUATION_MINUTES) throw new BadRequestException('Las actas de evaluación son documentos colegiados de grupo y deben generarse desde Sesiones de evaluación');
    if (input.type === AcademicDocumentType.TRANSFER_REPORT && (!input.transfer?.destinationCenter?.trim() || !input.transfer?.transferDate)) throw new BadRequestException('El informe de traslado requiere centro de destino y fecha');
    const record = await this.records.findOne({ where: { id: input.academicRecordId }, relations: ['student', 'student.user', 'student.user.profile', 'student.course', 'student.educationalLevel', 'entries', 'entries.subjectAssignment', 'entries.subjectAssignment.subject', 'entries.grades'] });
    if (!record) throw new NotFoundException('Expediente académico no encontrado');
    const closedSessions = await this.sessions.find({ where: { academicYearId: record.academicYearId || undefined as any, status: EvaluationSessionStatus.CLOSED } });
    const snapshot = await this.makeSnapshot(record, closedSessions, input);
    const snapshotHash = this.hash(snapshot);
    const saved = await this.documents.save(this.documents.create({ type: input.type, status: AcademicDocumentStatus.DRAFT, studentId: record.studentId, academicRecordId: record.id, academicYearId: record.academicYearId, schemaVersion: 'mw-academic-document/1.0', templateVersion: input.templateVersion || 'navarra-2026.1', curricularRegulation: input.curricularRegulation.trim(), snapshot, snapshotHash, signatures: [] }));
    await this.governance.appendAudit({ entityType: 'academic_document', entityId: saved.id, action: 'created', actorUserId: actor.id, academicYearId: record.academicYearId, reason: `Generación de ${input.type}`, newValue: { type: input.type, snapshotHash } });
    return saved;
  }

  async requestSignatures(id: string, actor: any, reason: string) {
    const doc = await this.get(id);
    if (doc.status !== AcademicDocumentStatus.DRAFT) throw new BadRequestException('Solo un borrador puede pasar a firma');
    if (!reason?.trim()) throw new BadRequestException('Debe indicar el motivo');
    const record = doc.academicRecordId ? await this.records.findOne({ where: { id: doc.academicRecordId } }) : null;
    if (doc.type !== AcademicDocumentType.TRANSFER_REPORT && record && ![RecordStatus.COMPLETED, RecordStatus.ARCHIVED].includes(record.status)) throw new BadRequestException('Debe cerrar el expediente anual antes de enviar este documento oficial a firma');
    this.assertSnapshot(doc);
    doc.status = AcademicDocumentStatus.PENDING_SIGNATURES;
    const saved = await this.documents.save(doc);
    await this.audit(saved, actor, 'pending_signatures', reason);
    return saved;
  }

  async sign(id: string, actor: any, signerName?: string) {
    const doc = await this.get(id);
    if (doc.status !== AcademicDocumentStatus.PENDING_SIGNATURES) throw new BadRequestException('El documento no está pendiente de firma');
    this.assertSnapshot(doc);
    const signature = { userId: actor.id, name: signerName?.trim() || actor.email || 'Usuario autorizado', role: actor.role, signedAt: new Date().toISOString(), documentHash: doc.snapshotHash };
    doc.signatures = [...(doc.signatures || []).filter((item) => item.userId !== actor.id), signature];
    const saved = await this.documents.save(doc);
    await this.audit(saved, actor, 'signed', `Firma como ${actor.role}`);
    return saved;
  }

  async finalize(id: string, actor: any, reason: string) {
    const doc = await this.get(id);
    if (doc.status !== AcademicDocumentStatus.PENDING_SIGNATURES || !(doc.signatures || []).length) throw new BadRequestException('El documento debe estar pendiente de firma y contener al menos una firma');
    if (!reason?.trim()) throw new BadRequestException('Debe indicar el acuerdo de aprobación');
    this.assertSnapshot(doc);
    doc.pdfFileName = await this.renderPdf(doc);
    doc.status = AcademicDocumentStatus.FINAL;
    doc.finalizedAt = new Date(); doc.finalizedByUserId = actor.id;
    const saved = await this.documents.save(doc);
    await this.audit(saved, actor, 'finalized', reason);
    return saved;
  }

  async deliver(id: string, actor: any, input: { deliveredTo: string; acknowledgement: string }) {
    const doc = await this.get(id);
    if (![AcademicDocumentStatus.FINAL, AcademicDocumentStatus.DELIVERED].includes(doc.status)) throw new BadRequestException('Solo puede entregarse un documento final');
    if (!input.deliveredTo?.trim() || !input.acknowledgement?.trim()) throw new BadRequestException('Destinatario y acuse son obligatorios');
    doc.status = AcademicDocumentStatus.DELIVERED; doc.deliveredAt = new Date(); doc.deliveredByUserId = actor.id; doc.deliveredTo = input.deliveredTo.trim(); doc.deliveryAcknowledgement = input.acknowledgement.trim();
    const saved = await this.documents.save(doc);
    await this.audit(saved, actor, 'delivered', `Entrega registrada a ${doc.deliveredTo}`);
    return saved;
  }

  async revoke(id: string, actor: any, reason: string) {
    const doc = await this.get(id);
    if (![AcademicDocumentStatus.FINAL, AcademicDocumentStatus.DELIVERED].includes(doc.status)) throw new BadRequestException('Solo puede revocarse un documento emitido');
    if (!reason?.trim() || reason.trim().length < 10) throw new BadRequestException('La revocación requiere un motivo de al menos 10 caracteres');
    doc.status = AcademicDocumentStatus.REVOKED; doc.revocationReason = reason.trim();
    const saved = await this.documents.save(doc); await this.audit(saved, actor, 'revoked', reason); return saved;
  }

  getPdfPath(doc: AcademicDocument) {
    if (!doc.pdfFileName || ![AcademicDocumentStatus.FINAL, AcademicDocumentStatus.DELIVERED].includes(doc.status)) throw new BadRequestException('El documento todavía no tiene PDF final');
    const safe = path.basename(doc.pdfFileName); const full = path.join(this.outputDir, safe);
    if (!fs.existsSync(full)) throw new NotFoundException('PDF oficial no encontrado');
    return full;
  }

  listProjectionRules() { return this.projectionRules.find({ order: { createdAt: 'DESC' } }); }
  async saveProjectionRule(data: { id?: string; academicYearId?: string; stagePattern: string; scaleType: 'qualitative' | 'numeric_0_10'; bands: Array<{ min: number; max: number; label: string }>; version: string; isActive?: boolean }, actor: any) {
    if (!data.stagePattern?.trim() || !data.version?.trim() || !Array.isArray(data.bands) || !data.bands.length) throw new BadRequestException('Etapa, versión y tramos son obligatorios');
    try { new RegExp(data.stagePattern, 'i'); } catch { throw new BadRequestException('El patrón de etapa no es válido'); }
    for (const band of data.bands) if (!Number.isFinite(band.min) || !Number.isFinite(band.max) || band.min < 0 || band.max > 100 || band.min > band.max || !band.label?.trim()) throw new BadRequestException('Los tramos de proyección no son válidos');
    const existing = data.id ? await this.projectionRules.findOne({ where: { id: data.id } }) : null;
    const saved = await this.projectionRules.save(this.projectionRules.create({ ...(existing || {}), ...data, academicYearId: data.academicYearId || null, isActive: data.isActive ?? true }));
    await this.governance.appendAudit({ entityType: 'official_grade_projection_rule', entityId: saved.id, action: existing ? 'updated' : 'created', actorUserId: actor.id, academicYearId: saved.academicYearId, reason: `Configuración de proyección oficial ${saved.version}`, newValue: saved }); return saved;
  }

  private async makeSnapshot(record: AcademicRecord, sessions: EvaluationSession[], input: any) {
    const profile = record.student?.user?.profile as any;
    const stage = (record.student as any)?.educationalLevel?.name || '';
    const projection = await this.resolveProjection(record.academicYearId, stage);
    return {
      identity: { studentId: record.studentId, enrollmentNumber: (record.student as any)?.enrollmentNumber, firstName: profile?.firstName, lastName: profile?.lastName, documentNumber: profile?.documentNumber, dateOfBirth: profile?.dateOfBirth },
      schooling: { academicYear: record.academicYear, academicYearId: record.academicYearId, stage, course: (record.student as any)?.course?.name, startDate: record.startDate, endDate: record.endDate },
      results: (record.entries || []).map((entry: any) => ({ subject: entry.subjectAssignment?.subject?.name || entry.title, subjectCode: entry.subjectAssignment?.subject?.code, period: entry.period, internalValue: entry.numericValue, officialValue: this.officialProjection(entry.numericValue, projection), conversionRule: projection.scaleType, conversionVersion: projection.version, exempt: entry.isExempt, passed: entry.isPassing, credits: entry.credits })),
      decisions: sessions.flatMap((session) => (session.decisions || []).filter((decision) => decision.studentId === record.studentId).map((decision) => ({ ...decision, sessionId: session.id, minutesHash: session.minutesHash, decidedAt: session.closedAt }))),
      attendance: { absences: record.absences, tardiness: record.tardiness },
      promotion: { promoted: record.isPromoted, notes: record.promotionNotes },
      competencies: record.competencies,
      observations: record.observations,
      transfer: input.transfer || null,
      regulation: input.curricularRegulation,
      generatedAt: new Date().toISOString(),
    };
  }

  private hash(value: unknown) { return createHash('sha256').update(JSON.stringify(value)).digest('hex'); }
  private async resolveProjection(academicYearId: string | null, stage: string): Promise<Pick<OfficialGradeProjectionRule, 'scaleType' | 'bands' | 'version'>> {
    const rows = await this.projectionRules.find({ where: { isActive: true }, order: { createdAt: 'DESC' } });
    const match = rows.find((row) => { try { return (!row.academicYearId || row.academicYearId === academicYearId) && new RegExp(row.stagePattern, 'i').test(stage); } catch { return false; } });
    if (match) return match;
    return /bachiller/i.test(stage) ? { scaleType: 'numeric_0_10', version: 'navarra-default-2026.1', bands: Array.from({ length: 11 }, (_, n) => ({ min: n === 0 ? 0 : n * 10 - 5, max: n === 10 ? 100 : n * 10 + 4.999, label: String(n) })) } : { scaleType: 'qualitative', version: 'navarra-default-2026.1', bands: [{ min: 0, max: 49.999, label: 'IN' }, { min: 50, max: 59.999, label: 'SU' }, { min: 60, max: 69.999, label: 'BI' }, { min: 70, max: 89.999, label: 'NT' }, { min: 90, max: 100, label: 'SB' }] };
  }
  private officialProjection(value: number | string | null | undefined, rule: Pick<OfficialGradeProjectionRule, 'bands'>) {
    if (value === null || value === undefined || value === '') return 'NP';
    const score = Number(value); if (!Number.isFinite(score)) return 'NP';
    return rule.bands.find((band) => score >= Number(band.min) && score <= Number(band.max))?.label || 'NP';
  }
  private assertSnapshot(doc: AcademicDocument) { if (this.hash(doc.snapshot) !== doc.snapshotHash) throw new BadRequestException('La instantánea del documento no supera la verificación de integridad'); }
  private audit(doc: AcademicDocument, actor: any, action: string, reason: string) { return this.governance.appendAudit({ entityType: 'academic_document', entityId: doc.id, action, actorUserId: actor.id, academicYearId: doc.academicYearId, reason, newValue: { status: doc.status, snapshotHash: doc.snapshotHash, signatures: doc.signatures?.length || 0 } }); }

  private renderPdf(doc: AcademicDocument): Promise<string> {
    const fileName = `${doc.type}_${doc.studentId}_${doc.id}.pdf`; const full = path.join(this.outputDir, fileName);
    return new Promise((resolve, reject) => {
      const pdf = new PDFKit({ size: 'A4', margin: 48, info: { Title: doc.type, Subject: `Hash ${doc.snapshotHash}` } }); const stream = fs.createWriteStream(full);
      pdf.pipe(stream); pdf.fontSize(16).text(this.title(doc.type), { align: 'center' }).moveDown();
      const s: any = doc.snapshot; pdf.fontSize(10).text(`Alumno/a: ${s.identity.firstName || ''} ${s.identity.lastName || ''}`).text(`Matrícula: ${s.identity.enrollmentNumber || '—'}`).text(`Curso académico: ${s.schooling.academicYear || '—'}`).text(`Etapa / curso: ${s.schooling.stage || '—'} / ${s.schooling.course || '—'}`).text(`Normativa: ${s.regulation}`).moveDown();
      pdf.fontSize(12).text('Resultados académicos').moveDown(.5); (s.results || []).forEach((r: any) => pdf.fontSize(9).text(`${r.subject}: ${r.officialValue ?? r.internalValue ?? 'NP'}${r.internalValue != null ? ` (interno ${r.internalValue}/100)` : ''}`));
      pdf.moveDown().fontSize(10).text(`Decisión: ${s.promotion.promoted ? 'Promociona' : 'No consta promoción'}${s.promotion.notes ? ` — ${s.promotion.notes}` : ''}`);
      pdf.moveDown().fontSize(7).text(`Versión de esquema: ${doc.schemaVersion} · Plantilla: ${doc.templateVersion}`).text(`Hash SHA-256: ${doc.snapshotHash}`); (doc.signatures || []).forEach((sig) => pdf.text(`Firmado por ${sig.name} (${sig.role}) el ${sig.signedAt}`));
      pdf.end(); stream.on('finish', () => resolve(fileName)); stream.on('error', reject);
    });
  }
  private title(type: AcademicDocumentType) { return ({ official_record: 'EXPEDIENTE ACADÉMICO', academic_history: 'HISTORIAL ACADÉMICO', academic_certificate: 'CERTIFICACIÓN ACADÉMICA', final_stage_report: 'INFORME FINAL DE ETAPA', transfer_report: 'INFORME PERSONAL POR TRASLADO', evaluation_minutes: 'ACTA DE EVALUACIÓN' } as Record<string, string>)[type] || type; }
}
