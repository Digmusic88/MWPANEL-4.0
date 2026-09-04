import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as PDFKit from 'pdfkit';
import { Repository } from 'typeorm';
import { EvaluationSession, EvaluationSessionStatus, SessionAgreement, SessionAttendee, SessionDecision } from '../entities/evaluation-session.entity';
import { EvaluationGovernanceService } from './evaluation-governance.service';

@Injectable()
export class EvaluationSessionsService {
  private readonly minutesOutputDir = path.join(process.cwd(), 'reports', 'evaluation-minutes');

  constructor(
    @InjectRepository(EvaluationSession) private readonly sessions: Repository<EvaluationSession>,
    private readonly governance: EvaluationGovernanceService,
  ) { fs.mkdirSync(this.minutesOutputDir, { recursive: true }); }

  async list(actor: any, evaluationPeriodId?: string) {
    const rows = await this.sessions.find({ where: evaluationPeriodId ? { evaluationPeriodId } : {}, order: { scheduledAt: 'DESC' } });
    return actor?.role === 'admin' ? rows : rows.filter((session) => this.isAttendee(session, actor?.id));
  }

  async get(id: string, actor?: any) {
    const session = await this.sessions.findOne({ where: { id } });
    if (!session) throw new NotFoundException('Sesión de evaluación no encontrada');
    if (actor && actor.role !== 'admin' && !this.isAttendee(session, actor.id)) {
      throw new ForbiddenException('No forma parte del equipo evaluador de esta sesión');
    }
    return session;
  }

  async create(data: { evaluationPeriodId: string; academicYearId: string; classGroupId: string; title: string; scheduledAt?: string; attendees?: SessionAttendee[] }, actor: any) {
    await this.governance.assertPeriodWritable(data.evaluationPeriodId);
    const existing = await this.sessions.findOne({ where: { evaluationPeriodId: data.evaluationPeriodId, classGroupId: data.classGroupId } });
    if (existing) throw new BadRequestException('Ya existe una sesión para este grupo y período');
    const saved = await this.sessions.save(this.sessions.create({ ...data, scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null, attendees: data.attendees || [], agreements: [], decisions: [], signatures: [], contributions: [], status: EvaluationSessionStatus.DRAFT }));
    await this.governance.appendAudit({ entityType: 'evaluation_session', entityId: saved.id, action: 'created', actorUserId: actor.id, academicYearId: data.academicYearId, evaluationPeriodId: data.evaluationPeriodId, reason: 'Creación de sesión de evaluación', newValue: { title: saved.title, classGroupId: saved.classGroupId } });
    return saved;
  }

  async updateWorkingData(id: string, data: { attendees?: SessionAttendee[]; agreements?: Omit<SessionAgreement, 'id'>[]; decisions?: SessionDecision[]; minutes?: string; contribution?: string }, actor: any, reason: string) {
    const session = await this.get(id, actor);
    await this.governance.assertPeriodWritable(session.evaluationPeriodId);
    if ([EvaluationSessionStatus.PENDING_SIGNATURES, EvaluationSessionStatus.CLOSED].includes(session.status)) throw new BadRequestException('El acta ya no admite cambios de contenido');
    if (!reason?.trim()) throw new BadRequestException('Debe indicar el motivo del cambio');
    const previous = { attendees: session.attendees, agreements: session.agreements, decisions: session.decisions, minutes: session.minutes, contributions: session.contributions };
    const isAdmin = actor?.role === 'admin';
    if (!isAdmin && (data.attendees || data.decisions || data.minutes !== undefined || data.agreements)) {
      throw new ForbiddenException('El profesorado puede añadir aportaciones, pero no sobrescribir el acta, asistentes, acuerdos o decisiones');
    }
    if (!isAdmin && !data.contribution?.trim()) throw new BadRequestException('La aportación no puede estar vacía');
    if (data.contribution?.trim()) {
      const attendee = session.attendees.find((item) => item.userId === actor.id);
      session.contributions = [...(session.contributions || []), { id: randomUUID(), userId: actor.id, name: attendee?.name || actor.email || 'Docente', body: data.contribution.trim(), createdAt: new Date().toISOString() }];
    }
    if (data.attendees) session.attendees = data.attendees;
    if (data.agreements) session.agreements = data.agreements.map((item: any) => ({ ...item, id: item.id || randomUUID() }));
    if (data.decisions) {
      for (const decision of data.decisions) if (!decision.motivation?.trim()) throw new BadRequestException('Toda decisión debe estar motivada');
      session.decisions = data.decisions;
    }
    if (data.minutes !== undefined) session.minutes = data.minutes;
    const saved = await this.sessions.save(session);
    await this.governance.appendAudit({ entityType: 'evaluation_session', entityId: id, action: 'content_updated', actorUserId: actor.id, academicYearId: session.academicYearId, evaluationPeriodId: session.evaluationPeriodId, reason, previousValue: previous, newValue: data });
    return saved;
  }

  async setStatus(id: string, status: EvaluationSessionStatus, actor: any, reason: string) {
    const session = await this.get(id, actor);
    await this.governance.assertPeriodWritable(session.evaluationPeriodId);
    if (!reason?.trim()) throw new BadRequestException('Debe indicar el motivo');
    const allowed: Record<EvaluationSessionStatus, EvaluationSessionStatus[]> = {
      draft: [EvaluationSessionStatus.CONVENED], convened: [EvaluationSessionStatus.IN_PROGRESS],
      in_progress: [EvaluationSessionStatus.PENDING_SIGNATURES], pending_signatures: [], closed: [],
    };
    if (!allowed[session.status].includes(status)) throw new BadRequestException(`Transición de sesión no permitida: ${session.status} → ${status}`);
    if (status === EvaluationSessionStatus.PENDING_SIGNATURES && (!session.minutes?.trim() || !session.decisions.length)) throw new BadRequestException('El acta necesita texto y decisiones antes de pasar a firma');
    if (status === EvaluationSessionStatus.PENDING_SIGNATURES && !session.attendees.some((item) => item.attended)) throw new BadRequestException('Debe constar al menos una persona asistente antes de pasar a firma');
    if (status === EvaluationSessionStatus.PENDING_SIGNATURES) await this.assertCompleteEvaluationTeam(session);
    const previous = session.status;
    session.status = status;
    if (status === EvaluationSessionStatus.PENDING_SIGNATURES) session.minutesHash = this.contentHash(session);
    const saved = await this.sessions.save(session);
    await this.governance.appendAudit({ entityType: 'evaluation_session', entityId: id, action: 'status_changed', actorUserId: actor.id, academicYearId: session.academicYearId, evaluationPeriodId: session.evaluationPeriodId, reason, previousValue: { status: previous }, newValue: { status, minutesHash: session.minutesHash } });
    return saved;
  }

  async sign(id: string, actor: any) {
    const session = await this.get(id, actor);
    if (session.status !== EvaluationSessionStatus.PENDING_SIGNATURES) throw new BadRequestException('El acta no está pendiente de firmas');
    const attendee = session.attendees.find((item) => item.userId === actor.id && item.attended);
    if (!attendee && actor.role !== 'admin') throw new ForbiddenException('Solo pueden firmar las personas asistentes');
    const signerName = attendee?.name || actor.email || 'Dirección';
    const signerRole = attendee?.role || 'dirección';
    const currentHash = this.contentHash(session);
    if (currentHash !== session.minutesHash) throw new BadRequestException('El contenido ha cambiado desde que se abrió la firma');
    session.signatures = [...session.signatures.filter((item) => item.userId !== actor.id), { userId: actor.id, name: signerName, role: signerRole, signedAt: new Date().toISOString(), documentHash: currentHash }];
    const saved = await this.sessions.save(session);
    await this.governance.appendAudit({ entityType: 'evaluation_session', entityId: id, action: 'signed', actorUserId: actor.id, academicYearId: session.academicYearId, evaluationPeriodId: session.evaluationPeriodId, reason: `Firma del acta como ${signerRole}`, newValue: { signerName, signerRole, documentHash: currentHash } });
    return saved;
  }

  async approveAndClose(id: string, actor: any, reason: string) {
    const session = await this.get(id, actor);
    await this.governance.assertPeriodWritable(session.evaluationPeriodId);
    if (session.status !== EvaluationSessionStatus.PENDING_SIGNATURES) throw new BadRequestException('El acta no está pendiente de aprobación');
    const required = session.attendees.filter((item) => item.attended).map((item) => item.userId);
    const signed = new Set(session.signatures.map((item) => item.userId));
    const missing = required.filter((userId) => !signed.has(userId));
    if (missing.length) throw new BadRequestException(`Faltan ${missing.length} firmas de asistentes`);
    const currentHash = this.contentHash(session);
    if (!session.minutesHash || currentHash !== session.minutesHash) throw new BadRequestException('El contenido del acta no coincide con la versión enviada a firma');
    if (session.signatures.some((signature) => signature.documentHash !== session.minutesHash)) throw new BadRequestException('Hay firmas que no corresponden a la versión actual del acta');
    if (!reason?.trim()) throw new BadRequestException('Debe indicar el acuerdo de aprobación');
    session.directorApprovedByUserId = actor.id;
    session.directorApprovedAt = new Date();
    session.closedAt = new Date();
    session.closureReason = reason.trim();
    session.status = EvaluationSessionStatus.CLOSED;
    const saved = await this.sessions.save(session);
    await this.governance.appendAudit({ entityType: 'evaluation_session', entityId: id, action: 'closed', actorUserId: actor.id, academicYearId: session.academicYearId, evaluationPeriodId: session.evaluationPeriodId, reason, newValue: { minutesHash: session.minutesHash, signatures: session.signatures.length } });
    return saved;
  }

  async getSignedMinutesPdfPath(id: string, actor: any) {
    const session = await this.get(id, actor);
    if (session.status !== EvaluationSessionStatus.CLOSED || !session.minutesHash) {
      throw new BadRequestException('El acta debe estar firmada, aprobada y cerrada antes de descargarse');
    }
    const fileName = `acta-evaluacion-${session.id}-${session.minutesHash.slice(0, 12)}.pdf`;
    const fullPath = path.join(this.minutesOutputDir, fileName);
    if (!fs.existsSync(fullPath)) await this.renderSignedMinutesPdf(session, fullPath);
    return { fullPath, fileName };
  }

  private contentHash(session: EvaluationSession) {
    return createHash('sha256').update(JSON.stringify({ title: session.title, attendees: session.attendees, agreements: session.agreements, decisions: session.decisions, contributions: session.contributions, minutes: session.minutes })).digest('hex');
  }

  private isAttendee(session: EvaluationSession, userId?: string) {
    return !!userId && (session.attendees || []).some((item) => item.userId === userId);
  }

  /**
   * La lista de firmantes no puede depender de una selección manual incompleta.
   * Incluye tutoría y profesorado asignado al grupo en cualquiera de los dos
   * modelos que conviven durante la transición académica.
   */
  private async assertCompleteEvaluationTeam(session: EvaluationSession) {
    const manager = this.sessions.manager;
    if (!manager?.query) return;
    const required: Array<{ userId: string }> = await manager.query(`
      SELECT DISTINCT roster."userId"
      FROM (
        SELECT t."userId"
        FROM class_groups cg
        JOIN teachers t ON t.id = cg."tutorId"
        JOIN users u ON u.id = t."userId" AND u."isActive" = true
        WHERE cg.id = $1 AND cg."academicYearId" = $2
        UNION
        SELECT t."userId"
        FROM subject_assignments sa
        JOIN teachers t ON t.id = sa."teacherId"
        JOIN users u ON u.id = t."userId" AND u."isActive" = true
        WHERE sa."academicYearId" = $2
          AND sa."organizationStatus" NOT IN ('archived', 'finalized')
          AND (
            sa."classGroupId" = $1 OR EXISTS (
              SELECT 1 FROM subject_assignment_class_groups sacg
              WHERE sacg."subjectAssignmentId" = sa.id AND sacg."classGroupId" = $1
            )
          )
        UNION
        SELECT t."userId"
        FROM teaching_assignments ta
        JOIN teachers t ON t.id = ta."teacherId"
        JOIN users u ON u.id = t."userId" AND u."isActive" = true
        WHERE ta."academicYearId" = $2
          AND ta."classGroupId" = $1
          AND ta.status = 'active'
      ) roster
      WHERE roster."userId" IS NOT NULL
    `, [session.classGroupId, session.academicYearId]);
    const included = new Set((session.attendees || []).map((item) => item.userId));
    const missing = required.map((row) => row.userId).filter((userId) => !included.has(userId));
    if (missing.length) {
      throw new BadRequestException(
        `El equipo evaluador está incompleto: faltan ${missing.length} docente${missing.length === 1 ? '' : 's'} asignado${missing.length === 1 ? '' : 's'} al grupo`,
      );
    }
  }

  private renderSignedMinutesPdf(session: EvaluationSession, fullPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const pdf = new PDFKit({ size: 'A4', margin: 48, info: { Title: session.title, Subject: `Acta de evaluación ${session.minutesHash}` } });
      const stream = fs.createWriteStream(fullPath, { flags: 'wx' });
      pdf.pipe(stream);
      pdf.fontSize(16).text('ACTA DE SESIÓN DE EVALUACIÓN', { align: 'center' }).moveDown();
      pdf.fontSize(11).text(session.title).text(`Fecha de sesión: ${session.scheduledAt ? new Date(session.scheduledAt).toLocaleString('es-ES') : 'No indicada'}`).moveDown();
      pdf.fontSize(12).text('Desarrollo y conclusiones').moveDown(0.5);
      pdf.fontSize(10).text(session.minutes || '—').moveDown();
      pdf.fontSize(12).text('Acuerdos').moveDown(0.5);
      (session.agreements || []).forEach((agreement, index) => pdf.fontSize(10).text(`${index + 1}. ${agreement.text}`));
      pdf.moveDown().fontSize(12).text('Decisiones colegiadas').moveDown(0.5);
      (session.decisions || []).forEach((decision, index) => pdf.fontSize(10).text(`${index + 1}. Alumno ${decision.studentId}: ${decision.decision}. ${decision.motivation}`));
      pdf.moveDown().fontSize(12).text('Firmas del equipo evaluador').moveDown(0.5);
      (session.signatures || []).forEach((signature) => pdf.fontSize(9).text(`${signature.name} · ${signature.role} · ${new Date(signature.signedAt).toLocaleString('es-ES')}`));
      pdf.moveDown().fontSize(9).text(`V.º B.º de dirección: ${session.directorApprovedAt ? new Date(session.directorApprovedAt).toLocaleString('es-ES') : '—'}`);
      pdf.text(`Acuerdo de cierre: ${session.closureReason || '—'}`);
      pdf.moveDown().fontSize(7).text(`Huella SHA-256 del contenido: ${session.minutesHash}`);
      pdf.end();
      stream.on('finish', () => resolve());
      stream.on('error', reject);
    });
  }
}
