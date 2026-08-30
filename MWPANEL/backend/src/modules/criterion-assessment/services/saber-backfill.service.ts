import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { TaskSubmission } from '../../tasks/entities/task-submission.entity';
import { TaskRubricAssessment } from '../../tasks/entities/task-rubric-assessment.entity';
import { TaskRubricAssessmentCriterion } from '../../tasks/entities/task-rubric-assessment-criterion.entity';
import { ActivityAssessment } from '../../activities/entities/activity-assessment.entity';
import { RubricAssessment } from '../../activities/entities/rubric-assessment.entity';
import { RubricAssessmentCriterion } from '../../activities/entities/rubric-assessment-criterion.entity';
import { Rubric } from '../../activities/entities/rubric.entity';
import { SaberAutoEvaluationService } from './saber-auto-evaluation.service';
import { CriterionRollupService } from './criterion-rollup.service';

type Counters = { processed: number; skipped: number; errors: number };

@Injectable()
export class SaberBackfillService {
  private readonly logger = new Logger(SaberBackfillService.name);

  constructor(
    @InjectRepository(TaskSubmission) private readonly submissionsRepo: Repository<TaskSubmission>,
    @InjectRepository(TaskRubricAssessment) private readonly taskRubricAssessmentsRepo: Repository<TaskRubricAssessment>,
    @InjectRepository(TaskRubricAssessmentCriterion) private readonly taskRubricCriteriaRepo: Repository<TaskRubricAssessmentCriterion>,
    @InjectRepository(ActivityAssessment) private readonly activityAssessmentsRepo: Repository<ActivityAssessment>,
    @InjectRepository(RubricAssessment) private readonly rubricAssessmentsRepo: Repository<RubricAssessment>,
    @InjectRepository(RubricAssessmentCriterion) private readonly rubricAssessmentCriteriaRepo: Repository<RubricAssessmentCriterion>,
    @InjectRepository(Rubric) private readonly rubricsRepo: Repository<Rubric>,
    private readonly dataSource: DataSource,
    private readonly saberAutoEvaluationService: SaberAutoEvaluationService,
    private readonly criterionRollupService: CriterionRollupService,
  ) {}

  async backfillAll(): Promise<Counters> {
    const c: Counters = { processed: 0, skipped: 0, errors: 0 };
    await this.backfillTasks(c);
    await this.backfillExams(c);
    await this.backfillActivities(c);
    this.logger.log(`Backfill saberes completo: processed=${c.processed} skipped=${c.skipped} errors=${c.errors}`);
    return c;
  }

  /** Escribe saberes (motor) y luego deriva criterios, en ese orden. Fail-soft por fila. */
  private async runOne(
    c: Counters,
    params: Parameters<SaberAutoEvaluationService['autoEvaluateForWork']>[0],
    derive: { studentId: string; subjectAssignmentId: string; criterionIds: string[]; referenceDate: Date },
  ): Promise<void> {
    try {
      await this.saberAutoEvaluationService.autoEvaluateForWork(params);
      if (derive.criterionIds.length) await this.criterionRollupService.rollupForWork(derive);
      c.processed++;
    } catch (e) {
      c.errors++;
      this.logger.warn(`Backfill fila falló (work=${params.workId}, student=${params.studentId}): ${(e as any)?.message}`);
    }
  }

  private async backfillTasks(c: Counters): Promise<void> {
    const submissions = await this.submissionsRepo.find({
      where: { isGraded: true } as any,
      relations: ['task', 'task.evaluationCriteria'],
    });
    for (const sub of submissions) {
      const task: any = (sub as any).task;
      if (!task || !(sub as any).studentId) { c.skipped++; continue; }
      const studentId = (sub as any).studentId;
      const criterionIds = (task.evaluationCriteria || []).map((cr: any) => cr.id);
      const referenceDate = task.assignedDate ? new Date(task.assignedDate) : (task.dueDate ? new Date(task.dueDate) : new Date());
      const derive = { studentId, subjectAssignmentId: task.subjectAssignmentId, criterionIds, referenceDate };

      const tra = await this.taskRubricAssessmentsRepo.findOne({ where: { taskSubmissionId: (sub as any).id, studentId } as any });
      if (tra && task.rubricId) {
        const critRows = await this.taskRubricCriteriaRepo.find({ where: { taskRubricAssessmentId: (tra as any).id } as any });
        const rubric = await this.rubricsRepo.findOne({ where: { id: task.rubricId }, relations: ['levels'] });
        const maxLevel = rubric?.levels?.length ? Math.max(...rubric.levels.map((l: any) => Number(l.scoreValue))) : undefined;
        await this.runOne(c, {
          workId: task.id, workType: 'task', studentId,
          overallPercentage: (tra as any).percentage != null ? Number((tra as any).percentage) : null,
          rubricCriteriaScores: critRows.map((r: any) => ({ criterionId: r.criterionId, score: Number(r.score) })),
          maxLevelScoreValue: maxLevel,
        }, derive);
      } else {
        if (!task.maxPoints) { c.skipped++; continue; }
        await this.runOne(c, {
          workId: task.id, workType: 'task', studentId,
          overallPercentage: (Number((sub as any).finalGrade) / Number(task.maxPoints)) * 100,
        }, derive);
      }
    }
  }

  private async backfillExams(c: Counters): Promise<void> {
    const rows = await this.dataSource.query(`
      SELECT eg.id, eg.task_id, eg.student_id, eg.numeric_grade,
             t."subjectAssignmentId" as subject_assignment_id, t."assignedDate" as assigned_date,
             t."dueDate" as due_date, t."rubricId" as rubric_id
      FROM exam_grades eg
      JOIN tasks t ON t.id = eg.task_id
      WHERE eg.numeric_grade IS NOT NULL
    `);
    for (const r of rows) {
      if (!r.student_id || !r.task_id) { c.skipped++; continue; }
      const critIdRows = await this.dataSource.query(`
        SELECT ec.id FROM task_evaluation_criteria tec
        JOIN evaluation_criteria ec ON ec.id = tec.evaluation_criterion_id
        WHERE tec.task_id = $1
      `, [r.task_id]);
      const criterionIds = critIdRows.map((x: any) => x.id);
      const referenceDate = r.assigned_date ? new Date(r.assigned_date) : (r.due_date ? new Date(r.due_date) : new Date());
      const derive = { studentId: r.student_id, subjectAssignmentId: r.subject_assignment_id, criterionIds, referenceDate };

      const rubricScoreRows = await this.dataSource.query(`
        SELECT criterion_id, points FROM exam_grade_rubric_scores WHERE exam_grade_id = $1
      `, [r.id]);
      if (rubricScoreRows.length > 0 && r.rubric_id) {
        const levels = await this.dataSource.query(`SELECT "scoreValue" FROM rubric_levels WHERE "rubricId" = $1`, [r.rubric_id]);
        const maxLevel = levels.length ? Math.max(...levels.map((l: any) => Number(l.scoreValue))) : undefined;
        await this.runOne(c, {
          workId: r.task_id, workType: 'task', studentId: r.student_id,
          overallPercentage: Number(r.numeric_grade),
          rubricCriteriaScores: rubricScoreRows.map((x: any) => ({ criterionId: x.criterion_id, score: Number(x.points) })),
          maxLevelScoreValue: maxLevel,
        }, derive);
      } else {
        await this.runOne(c, {
          workId: r.task_id, workType: 'task', studentId: r.student_id,
          overallPercentage: Number(r.numeric_grade),
        }, derive);
      }
    }
  }

  private async backfillActivities(c: Counters): Promise<void> {
    const assessments = await this.activityAssessmentsRepo.find({
      where: { isAssessed: true } as any,
      relations: ['activity', 'activity.evaluationCriteria'],
    });
    for (const a of assessments) {
      const act: any = (a as any).activity;
      if (!act || !(a as any).studentId) { c.skipped++; continue; }
      const studentId = (a as any).studentId;
      const criterionIds = (act.evaluationCriteria || []).map((cr: any) => cr.id);
      const referenceDate = act.assignedDate ? new Date(act.assignedDate) : new Date();
      const derive = { studentId, subjectAssignmentId: act.subjectAssignmentId, criterionIds, referenceDate };
      const value = (a as any).value;

      if (act.valuationType === 'emoji') {
        const overallLevelValue = value === 'happy' ? 'ACHIEVED' : value === 'neutral' ? 'IN_PROGRESS' : 'NOT_ACHIEVED';
        await this.runOne(c, {
          workId: act.id, workType: 'activity', studentId,
          overallPercentage: null, overallLevelValue: overallLevelValue as any,
        }, derive);
      } else if (act.valuationType === 'score' && act.maxScore) {
        await this.runOne(c, {
          workId: act.id, workType: 'activity', studentId,
          overallPercentage: (Number(value) / Number(act.maxScore)) * 100,
        }, derive);
      } else if (act.valuationType === 'rubric') {
        const ra = await this.rubricAssessmentsRepo.findOne({ where: { activityAssessmentId: (a as any).id, isActive: true } as any });
        if (!ra) { c.skipped++; continue; }
        const critRows = await this.rubricAssessmentCriteriaRepo.find({ where: { rubricAssessmentId: (ra as any).id } as any });
        const rubric = await this.rubricsRepo.findOne({ where: { id: (ra as any).rubricId }, relations: ['levels'] });
        const maxLevel = rubric?.levels?.length ? Math.max(...rubric.levels.map((l: any) => Number(l.scoreValue))) : undefined;
        await this.runOne(c, {
          workId: act.id, workType: 'activity', studentId,
          overallPercentage: (ra as any).percentage != null ? Number((ra as any).percentage) : null,
          rubricCriteriaScores: critRows.map((r: any) => ({ criterionId: r.criterionId, score: Number(r.score) })),
          maxLevelScoreValue: maxLevel,
        }, derive);
      } else {
        c.skipped++;
      }
    }
  }
}
