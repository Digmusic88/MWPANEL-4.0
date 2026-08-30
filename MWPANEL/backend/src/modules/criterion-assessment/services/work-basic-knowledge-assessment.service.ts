import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { WorkBasicKnowledgeAssessment } from '../entities/work-basic-knowledge-assessment.entity';
import { BasicKnowledgeAssessment } from '../entities/basic-knowledge-assessment.entity';
import { EvaluationPeriod, PeriodType } from '../../evaluations/entities/evaluation-period.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { Task } from '../../tasks/entities/task.entity';
import { Activity } from '../../activities/entities/activity.entity';
import { CriterionBasicKnowledge, CriterionKnowledgeStatus } from '../../criterion-knowledge/entities/criterion-basic-knowledge.entity';
import { BasicKnowledge } from '../../competencies/entities/basic-knowledge.entity';
import { STATE_TO_VALUE, ThreeState, rollUpCriterionState, proportionalMean } from './saber-rollup.util';
import { BulkWorkSaberDto } from '../dto/work-saber.dto';
import { CriterionAssessmentService } from './criterion-assessment.service';
import { EvaluationGovernanceService } from '../../evaluations/services/evaluation-governance.service';

// Índice = valor de estado (STATE_TO_VALUE: 0/1/2) → equivalente proporcional 0/50/100
// (retrocompat para saberes sin numericScore: manuales o filas legacy anteriores a Q7).
const STATE_VALUE_TO_NORMALIZED = [0, 50, 100];

@Injectable()
export class WorkBasicKnowledgeAssessmentService {
  private readonly logger = new Logger(WorkBasicKnowledgeAssessmentService.name);

  constructor(
    @InjectRepository(WorkBasicKnowledgeAssessment) private readonly wbkaRepo: Repository<WorkBasicKnowledgeAssessment>,
    @InjectRepository(BasicKnowledgeAssessment) private readonly bkaRepo: Repository<BasicKnowledgeAssessment>,
    @InjectRepository(EvaluationPeriod) private readonly epRepo: Repository<EvaluationPeriod>,
    @InjectRepository(SubjectAssignment) private readonly saRepo: Repository<SubjectAssignment>,
    @InjectRepository(Task) private readonly taskRepo: Repository<Task>,
    @InjectRepository(Activity) private readonly actRepo: Repository<Activity>,
    @InjectRepository(CriterionBasicKnowledge) private readonly linkRepo: Repository<CriterionBasicKnowledge>,
    @InjectRepository(BasicKnowledge) private readonly bkRepo: Repository<BasicKnowledge>,
    private readonly criterionService: CriterionAssessmentService,
    private readonly governance: EvaluationGovernanceService = null as any,
  ) {}

  /** Trimestre que contiene referenceDate para la asignatura (mismo criterio que D3b). */
  async resolvePeriodId(subjectAssignmentId: string, referenceDate: Date): Promise<string | null> {
    const assignment = await this.saRepo.findOne({ where: { id: subjectAssignmentId }, relations: ['academicYear'] });
    const academicYearId = (assignment as any)?.academicYear?.id;
    if (!academicYearId) {
      this.logger.warn(`Sin año académico para la asignatura ${subjectAssignmentId}; no se resuelve el periodo WBKA`);
      return null;
    }
    const ref = referenceDate ?? new Date();
    const period = await this.epRepo.createQueryBuilder('ep')
      .leftJoin('ep.academicYear', 'ay')
      .where('ay.id = :ay', { ay: academicYearId })
      .andWhere('ep.type IN (:...types)', { types: [PeriodType.TRIMESTER_1, PeriodType.TRIMESTER_2, PeriodType.TRIMESTER_3] })
      .andWhere('ep.startDate <= :ref AND ep.endDate >= :ref', { ref })
      .getOne();
    if (!period) {
      this.logger.warn(`Sin trimestre para la fecha ${ref.toISOString()} en la asignatura ${subjectAssignmentId}; no se resuelve el periodo WBKA`);
      return null;
    }
    return period.id;
  }

  /** Recalcula (o borra) la fila BKA agregada del saber desde sus WBKA en el periodo. */
  async recomputeBkaAggregate(
    studentId: string, basicKnowledgeId: string, evaluationPeriodId: string,
    subjectAssignmentId: string, teacherId: string,
  ): Promise<void> {
    const marks = await this.wbkaRepo.find({ where: { studentId, basicKnowledgeId, evaluationPeriodId } });
    const existing = await this.bkaRepo.findOne({ where: { studentId, basicKnowledgeId, evaluationPeriodId } });

    if (marks.length === 0) {
      if (existing) await this.bkaRepo.delete({ id: existing.id });
      return;
    }
    const values = marks.map((m) => STATE_TO_VALUE[m.levelValue as ThreeState] ?? 0);
    const state = rollUpCriterionState(values);
    if (!state) { if (existing) await this.bkaRepo.delete({ id: existing.id }); return; }

    const row = existing || this.bkaRepo.create({ studentId, basicKnowledgeId, evaluationPeriodId, subjectAssignmentId });
    row.levelValue = state;
    row.subjectAssignmentId = subjectAssignmentId;
    row.teacherId = teacherId;
    row.assessedAt = new Date();
    await this.bkaRepo.save(row);
  }

  /** Por criterio, valores de estado (0/1/2) de sus saberes que tengan BKA para el alumno/periodo. */
  async saberStateValuesForCriteria(
    studentId: string, saberIdsByCriterion: Map<string, string[]>, evaluationPeriodId: string,
  ): Promise<Map<string, number[]>> {
    const allSaberIds = Array.from(new Set(Array.from(saberIdsByCriterion.values()).flat()));
    const out = new Map<string, number[]>();
    if (allSaberIds.length === 0) return out;
    const rows = await this.bkaRepo.find({ where: { studentId, basicKnowledgeId: In(allSaberIds), evaluationPeriodId } });
    const byId = new Map(rows.map((r) => [r.basicKnowledgeId, STATE_TO_VALUE[r.levelValue as ThreeState] ?? 0]));
    for (const [criterionId, saberIds] of saberIdsByCriterion) {
      out.set(criterionId, saberIds.filter((s) => byId.has(s)).map((s) => byId.get(s)!));
    }
    return out;
  }

  /**
   * Q7 (proporcional): por criterio, valores YA en escala 0–100 de sus saberes. Si el saber
   * tiene `numericScore` (motor auto, WBKA `source='auto'`) se usa la MEDIA de sus numericScore
   * (banda real de rúbrica); si no (marcado manual o fila legacy sin numericScore) se usa el
   * equivalente 0/50/100 de su estado agregado (BKA), igual que `saberStateValuesForCriteria`.
   * No sustituye a ese método (se deja intacto): esta es la variante numeric-aware que alimenta
   * el rollup proporcional.
   */
  async saberNumericScoresForCriteria(
    studentId: string, saberIdsByCriterion: Map<string, string[]>, evaluationPeriodId: string,
  ): Promise<Map<string, number[]>> {
    const allSaberIds = Array.from(new Set(Array.from(saberIdsByCriterion.values()).flat()));
    const out = new Map<string, number[]>();
    if (allSaberIds.length === 0) return out;

    // Media de numericScore por saber, SOLO de marcas auto con numericScore real (WBKA crudo).
    const numericRows = await this.wbkaRepo.find({
      where: {
        studentId, basicKnowledgeId: In(allSaberIds), evaluationPeriodId,
        source: 'auto', numericScore: Not(IsNull()),
      },
    });
    const numericBySaber = new Map<string, number[]>();
    for (const r of numericRows) {
      const arr = numericBySaber.get(r.basicKnowledgeId) ?? [];
      arr.push(Number(r.numericScore));
      numericBySaber.set(r.basicKnowledgeId, arr);
    }
    const numericMeanBySaber = new Map<string, number>();
    for (const [saberId, vals] of numericBySaber) {
      const mean = proportionalMean(vals);
      if (mean !== null) numericMeanBySaber.set(saberId, mean);
    }

    // Fallback estado (BKA agregado) SOLO para los saberes sin numericScore.
    const remainingIds = allSaberIds.filter((id) => !numericMeanBySaber.has(id));
    const stateBySaber = new Map<string, number>();
    if (remainingIds.length) {
      const bkaRows = await this.bkaRepo.find({ where: { studentId, basicKnowledgeId: In(remainingIds), evaluationPeriodId } });
      for (const r of bkaRows) stateBySaber.set(r.basicKnowledgeId, STATE_TO_VALUE[r.levelValue as ThreeState] ?? 0);
    }

    for (const [criterionId, saberIds] of saberIdsByCriterion) {
      const values: number[] = [];
      for (const saberId of saberIds) {
        if (numericMeanBySaber.has(saberId)) values.push(numericMeanBySaber.get(saberId)!);
        else if (stateBySaber.has(saberId)) values.push(STATE_VALUE_TO_NORMALIZED[stateBySaber.get(saberId)!]);
      }
      out.set(criterionId, values);
    }
    return out;
  }

  private async resolveWork(workId: string, workType: string): Promise<{ subjectAssignmentId: string; referenceDate: Date; criterionIds: string[] } | null> {
    if (workType === 'activity') {
      const a = await this.actRepo.findOne({ where: { id: workId }, relations: ['evaluationCriteria', 'subjectAssignment'] });
      if (!a) return null;
      return {
        subjectAssignmentId: (a as any).subjectAssignment?.id ?? (a as any).subjectAssignmentId,
        referenceDate: (a as any).assignedDate ? new Date((a as any).assignedDate) : new Date(),
        criterionIds: ((a as any).evaluationCriteria || []).map((c: any) => c.id),
      };
    }
    // 'task' | 'test' → Task
    const t = await this.taskRepo.findOne({ where: { id: workId }, relations: ['evaluationCriteria', 'subjectAssignment'] });
    if (!t) return null;
    return {
      subjectAssignmentId: (t as any).subjectAssignment?.id ?? (t as any).subjectAssignmentId,
      referenceDate: (t as any).assignedDate ? new Date((t as any).assignedDate) : ((t as any).dueDate ? new Date((t as any).dueDate) : new Date()),
      criterionIds: ((t as any).evaluationCriteria || []).map((c: any) => c.id),
    };
  }

  /** saberIds de los criterios recibidos, y viceversa: todos los criterios (CONFIRMED) que
   *  cuelgan de esos mismos saberIds, aunque estén taguedos a OTRO trabajo (SP-B2 Fase 2, I3). */
  private async criteriaConfirmedForSaberes(saberIds: string[]): Promise<string[]> {
    if (saberIds.length === 0) return [];
    const links = await this.linkRepo.find({
      where: { basicKnowledgeId: In(saberIds), status: CriterionKnowledgeStatus.CONFIRMED },
    });
    return [...new Set(links.map((l) => l.evaluationCriterionId))];
  }

  async getCell(userId: string, role: string, workId: string, workType: string, studentId: string): Promise<any> {
    const work = await this.resolveWork(workId, workType);
    if (!work) return { subjectAssignmentId: null, evaluationPeriodId: null, saberes: [], marks: {} };
    await this.criterionService.assertTeacherAssignment(userId, role, work.subjectAssignmentId);
    const periodId = await this.resolvePeriodId(work.subjectAssignmentId, work.referenceDate);
    // saberes confirmados de los criterios del trabajo
    const links = await this.linkRepo.find({ where: { evaluationCriterionId: In(work.criterionIds), status: CriterionKnowledgeStatus.CONFIRMED } });
    const saberIds = Array.from(new Set(links.map((l) => l.basicKnowledgeId)));
    const saberes = saberIds.length ? await this.bkRepo.find({ where: { id: In(saberIds) } }) : [];
    const marks: Record<string, string> = {};
    if (periodId && saberIds.length) {
      const wbka = await this.wbkaRepo.find({ where: { studentId, workId, evaluationPeriodId: periodId, basicKnowledgeId: In(saberIds) } });
      for (const m of wbka) marks[m.basicKnowledgeId] = m.levelValue;
    }
    const critBySaber = new Map<string, string>();
    for (const l of links) if (!critBySaber.has(l.basicKnowledgeId)) critBySaber.set(l.basicKnowledgeId, l.evaluationCriterionId);
    return {
      subjectAssignmentId: work.subjectAssignmentId, evaluationPeriodId: periodId,
      saberes: saberes.map((s) => ({ id: s.id, code: s.code, name: s.title ?? s.description, criterionId: critBySaber.get(s.id) })),
      marks,
    };
  }

  /** Devuelve solo los criterionIds propios del trabajo (mecanismo de etiquetado a nivel de trabajo completo). */
  async getWorkCriterionIds(workId: string, workType: string): Promise<string[]> {
    const work = await this.resolveWork(workId, workType);
    return work?.criterionIds ?? [];
  }

  /** Guarda marcas por trabajo, recalcula BKA por saber. Devuelve {saved, work, periodId, teacherId, criterionIds}.
   *  `criterionIds` va EXPANDIDO (I3): unión de los criterios del propio trabajo + todo criterio
   *  CONFIRMED enlazado a cualquiera de los saberes recién marcados (aunque cuelgue de otro trabajo). */
  async bulkUpsert(userId: string, role: string, dto: BulkWorkSaberDto): Promise<{ saved: number; subjectAssignmentId: string; evaluationPeriodId: string; teacherId: string; criterionIds: string[] }> {
    const work = await this.resolveWork(dto.workId, dto.workType);
    if (!work) return { saved: 0, subjectAssignmentId: '', evaluationPeriodId: '', teacherId: '', criterionIds: [] };
    const assignment = await this.criterionService.assertTeacherAssignment(userId, role, work.subjectAssignmentId);
    const teacherId = (assignment as any).teacherId;
    return this.applyMarks(dto, work, teacherId, 'manual');
  }

  /** Como bulkUpsert, pero para el motor de auto-evaluación: SIN comprobación de autorización de usuario
   *  (la calificación que lo dispara ya fue autorizada), y NUNCA pisa una fila existente source='manual'. */
  async autoUpsert(dto: BulkWorkSaberDto): Promise<{ saved: number }> {
    const work = await this.resolveWork(dto.workId, dto.workType);
    if (!work) return { saved: 0 };
    const assignment = await this.saRepo.findOne({ where: { id: work.subjectAssignmentId } });
    if (!assignment) return { saved: 0 };
    const teacherId = (assignment as any).teacherId;
    const result = await this.applyMarks(dto, work, teacherId, 'auto');
    return { saved: result.saved };
  }

  private async applyMarks(
    dto: BulkWorkSaberDto,
    work: { subjectAssignmentId: string; referenceDate: Date; criterionIds: string[] },
    teacherId: string,
    source: 'manual' | 'auto',
  ): Promise<{ saved: number; subjectAssignmentId: string; evaluationPeriodId: string; teacherId: string; criterionIds: string[] }> {
    const periodId = await this.resolvePeriodId(work.subjectAssignmentId, work.referenceDate);
    if (!periodId) return { saved: 0, subjectAssignmentId: work.subjectAssignmentId, evaluationPeriodId: '', teacherId, criterionIds: work.criterionIds };
    await this.governance?.assertPeriodWritable(periodId);
    let saved = 0;
    for (const m of dto.marks) {
      const existing = await this.wbkaRepo.findOne({ where: { studentId: dto.studentId, basicKnowledgeId: m.basicKnowledgeId, workId: dto.workId, evaluationPeriodId: periodId } });
      if (existing && source === 'auto' && existing.source === 'manual') continue;
      const row = existing || this.wbkaRepo.create({
        studentId: dto.studentId, basicKnowledgeId: m.basicKnowledgeId, workId: dto.workId, workType: dto.workType,
        subjectAssignmentId: work.subjectAssignmentId, evaluationPeriodId: periodId, teacherId,
      });
      row.levelValue = m.levelValue; row.teacherId = teacherId; row.assessedAt = new Date(); row.source = source;
      // numericScore (Q7 proporcional): solo el motor auto lo aporta; una marca manual sin él
      // limpia cualquier valor previo (una vez el profe marca a mano, deja de ser proporcional).
      row.numericScore = m.numericScore ?? null;
      await this.wbkaRepo.save(row); saved++;
      await this.recomputeBkaAggregate(dto.studentId, m.basicKnowledgeId, periodId, work.subjectAssignmentId, teacherId);
    }
    const markedSaberIds = [...new Set(dto.marks.map((m) => m.basicKnowledgeId))];
    const reverseCriterionIds = await this.criteriaConfirmedForSaberes(markedSaberIds);
    const criterionIds = [...new Set([...work.criterionIds, ...reverseCriterionIds])];
    return { saved, subjectAssignmentId: work.subjectAssignmentId, evaluationPeriodId: periodId, teacherId, criterionIds };
  }

  /** SP-1: agrega los saberes básicos de un alumno para una asignatura (+periodo opcional),
   *  agrupados por bloque, con la media de puntuación 0–100 y las evaluaciones subyacentes.
   *  Fail-soft: cualquier excepción devuelve { blocks: [] } (nunca debe romper la pestaña). */
  async getStudentSaberes(
    userId: string,
    role: string,
    studentId: string,
    subjectAssignmentId: string,
    evaluationPeriodId?: string,
  ): Promise<{ blocks: { block: string; saberes: any[] }[] }> {
    // Propiedad: fuera del try/catch para que 403/404 propaguen (no se traguen como { blocks: [] }).
    await this.criterionService.assertTeacherAssignment(userId, role, subjectAssignmentId);
    try {
      // 1. Resolver asignatura con grupos/cursos/ciclos
      const assignment = await this.saRepo.findOne({
        where: { id: subjectAssignmentId },
        relations: ['subject', 'classGroups', 'classGroups.courses', 'classGroups.courses.cycle'],
      });
      if (!assignment || !(assignment as any).subject) return { blocks: [] };
      const subjectId = (assignment as any).subject.id;

      const courseIds = new Set<string>();
      const cycleIds = new Set<string>();
      for (const group of ((assignment as any).classGroups || [])) {
        for (const course of (group.courses || [])) {
          if (course.id) courseIds.add(course.id);
          if (course.cycle?.id) cycleIds.add(course.cycle.id);
        }
      }

      // 2. Catálogo de saberes del área aplicables al curso/ciclo del grupo
      const qb = this.bkRepo.createQueryBuilder('bk').where('bk.subjectId = :subjectId', { subjectId });
      const courseArr = [...courseIds];
      const cycleArr = [...cycleIds];
      if (courseArr.length && cycleArr.length) {
        qb.andWhere(
          '(bk.courseId IN (:...courseArr) OR bk.cycleId IN (:...cycleArr))',
          { courseArr, cycleArr },
        );
      } else if (courseArr.length) {
        qb.andWhere('bk.courseId IN (:...courseArr)', { courseArr });
      } else if (cycleArr.length) {
        qb.andWhere('bk.cycleId IN (:...cycleArr)', { cycleArr });
      }
      const saberes = await qb
        .orderBy('bk.block', 'ASC').addOrderBy('bk.order', 'ASC').addOrderBy('bk.code', 'ASC')
        .getMany();
      if (!saberes.length) return { blocks: [] };
      const saberIds = saberes.map((s) => s.id);

      // 3. Todas las WBKA del alumno para esos saberes (filtro opcional de periodo)
      const where: any = { studentId, basicKnowledgeId: In(saberIds) };
      if (evaluationPeriodId) where.evaluationPeriodId = evaluationPeriodId;
      const marks = await this.wbkaRepo.find({ where });

      // 4. Resolver títulos de trabajos en lote
      const activityIds = [...new Set(marks.filter((m) => m.workType === 'activity').map((m) => m.workId))];
      const taskIds = [...new Set(marks.filter((m) => m.workType !== 'activity').map((m) => m.workId))];
      const titleById = new Map<string, string>();
      if (activityIds.length) {
        const acts = await this.actRepo.find({ where: { id: In(activityIds) } });
        acts.forEach((a: any) => titleById.set(a.id, a.name || 'Actividad'));
      }
      if (taskIds.length) {
        const tks = await this.taskRepo.find({ where: { id: In(taskIds) } });
        tks.forEach((t: any) => titleById.set(t.id, t.title || 'Tarea'));
      }
      const genericTitle = (wt: string) => (wt === 'activity' ? 'Actividad' : wt === 'test' ? 'Prueba' : 'Tarea');

      // 5. Agrupar marcas por saber
      const marksBySaber = new Map<string, typeof marks>();
      for (const m of marks) {
        if (!marksBySaber.has(m.basicKnowledgeId)) marksBySaber.set(m.basicKnowledgeId, [] as any);
        (marksBySaber.get(m.basicKnowledgeId) as any).push(m);
      }

      const STATE_VALUE_TO_NORMALIZED_LOCAL = [0, 50, 100];
      const blocksMap = new Map<string, any[]>();
      for (const s of saberes) {
        const rows = marksBySaber.get(s.id) || [];
        const values = rows.map((r) =>
          r.numericScore !== null && r.numericScore !== undefined
            ? Number(r.numericScore)
            : STATE_VALUE_TO_NORMALIZED_LOCAL[STATE_TO_VALUE[r.levelValue as ThreeState] ?? 0],
        );
        const average = proportionalMean(values);
        const evaluations = rows
          .slice()
          .sort((a, b) => new Date(b.assessedAt).getTime() - new Date(a.assessedAt).getTime())
          .map((r) => ({
            workId: r.workId,
            workType: r.workType,
            workTitle: titleById.get(r.workId) || genericTitle(r.workType),
            assessedAt: r.assessedAt,
            levelValue: r.levelValue,
            numericScore: r.numericScore !== null && r.numericScore !== undefined ? Number(r.numericScore) : null,
            source: r.source,
          }));
        const block = s.block || 'General';
        if (!blocksMap.has(block)) blocksMap.set(block, []);
        blocksMap.get(block)!.push({
          id: s.id, code: s.code, title: s.title, description: s.description,
          average, count: rows.length, evaluations,
        });
      }

      return { blocks: [...blocksMap.entries()].map(([block, saberesArr]) => ({ block, saberes: saberesArr })) };
    } catch (e) {
      this.logger.warn(`getStudentSaberes fallo: ${(e as Error)?.message}`);
      return { blocks: [] };
    }
  }
}
