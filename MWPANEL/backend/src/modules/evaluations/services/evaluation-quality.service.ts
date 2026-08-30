import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { EvaluationPeriod } from '../entities/evaluation-period.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Injectable()
export class EvaluationQualityService {
  constructor(@InjectRepository(EvaluationPeriod) private periods: Repository<EvaluationPeriod>, private dataSource: DataSource) {}
  async report(periodId: string) {
    const period = await this.periods.findOne({ where: { id: periodId }, relations: ['academicYear'] });
    if (!period) throw new NotFoundException('Período de evaluación no encontrado');
    const yearId = period.academicYear?.id;
    const [assignments, grades, activities, tasks, sessions, invalidWeights, moderation] = await Promise.all([
      this.dataSource.query(`SELECT sa.id, s.name AS subject, COUNT(DISTINCT a.id)::int AS activities, COUNT(DISTINCT t.id)::int AS tasks FROM subject_assignments sa JOIN subjects s ON s.id=sa."subjectId" LEFT JOIN activities a ON a.subject_assignment_id=sa.id AND a."assignedDate" BETWEEN $2 AND $3 AND a."isActive"=true LEFT JOIN tasks t ON t."subjectAssignmentId"=sa.id AND t."assignedDate" BETWEEN $2 AND $3 WHERE sa."academicYearId"=$1 GROUP BY sa.id,s.name ORDER BY s.name`, [yearId, period.startDate, period.endDate]),
      this.dataSource.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE final_grade IS NULL)::int AS missing, COUNT(*) FILTER (WHERE status::text='draft')::int AS drafts FROM centralized_grades WHERE "academicYearId"=$1 AND period::text=$2`, [yearId, this.gradePeriod(period.type)]),
      this.dataSource.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM activity_evaluation_criteria c WHERE c.activity_id=a.id))::int AS without_criteria, COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM activity_assessments aa WHERE aa.activity_id=a.id))::int AS without_assessments FROM activities a WHERE a."academicYearId"=$1 AND a."assignedDate" BETWEEN $2 AND $3 AND a."isActive"=true`, [yearId, period.startDate, period.endDate]),
      this.dataSource.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM task_evaluation_criteria c WHERE c.task_id=t.id))::int AS without_criteria, COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM task_submissions ts WHERE ts."taskId"=t.id AND ts."isGraded"=true))::int AS without_assessments FROM tasks t WHERE t."academicYearId"=$1 AND t."assignedDate" BETWEEN $2 AND $3`, [yearId, period.startDate, period.endDate]),
      this.dataSource.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status <> 'closed')::int AS pending FROM evaluation_sessions WHERE "evaluationPeriodId"=$1`, [period.id]),
      this.dataSource.query(`SELECT gc.id, s.name AS subject, COALESCE(SUM(CASE WHEN (part.value->>'enabled')::boolean THEN (part.value->>'weight')::numeric ELSE 0 END),0)::numeric AS total_weight FROM grade_configurations gc JOIN subjects s ON s.id=gc.subject_id CROSS JOIN LATERAL jsonb_each(gc.weight_configuration) part WHERE gc.is_active=true AND EXISTS (SELECT 1 FROM subject_assignments sa WHERE sa."academicYearId"=$1 AND sa."subjectId"=gc.subject_id) GROUP BY gc.id,s.name HAVING COALESCE(SUM(CASE WHEN (part.value->>'enabled')::boolean THEN (part.value->>'weight')::numeric ELSE 0 END),0) <> 100`, [yearId]),
      this.dataSource.query(`WITH grouped AS (SELECT cg.subject_assignment_id AS assignment_id, cg.subject_id, s.name AS subject, AVG(cg.final_grade)::numeric AS average, COUNT(*)::int AS students FROM centralized_grades cg JOIN subjects s ON s.id=cg.subject_id WHERE cg."academicYearId"=$1 AND cg.period::text=$2 AND cg.final_grade IS NOT NULL GROUP BY cg.subject_assignment_id,cg.subject_id,s.name), baseline AS (SELECT subject_id, AVG(final_grade)::numeric AS average FROM centralized_grades WHERE "academicYearId"=$1 AND period::text=$2 AND final_grade IS NOT NULL GROUP BY subject_id) SELECT g.*, b.average AS center_average, (g.average-b.average)::numeric AS deviation FROM grouped g JOIN baseline b ON b.subject_id=g.subject_id WHERE g.students>=3 ORDER BY ABS(g.average-b.average) DESC`, [yearId, this.gradePeriod(period.type)]),
    ]);
    const g = grades[0] || { total: 0, missing: 0, drafts: 0 }; const a = activities[0] || {}; const t = tasks[0] || {};
    const sessionStats = sessions[0] || { total: 0, pending: 0 };
    const noEvidence = assignments.filter((row: any) => Number(row.activities) + Number(row.tasks) === 0);
    const issues = [
      ...(Number(g.missing) ? [{ severity: 'error', code: 'MISSING_GRADES', count: Number(g.missing), message: 'Alumnado sin calificación final' }] : []),
      ...(Number(g.drafts) ? [{ severity: 'error', code: 'DRAFT_GRADES', count: Number(g.drafts), message: 'Calificaciones todavía en borrador' }] : []),
      ...(noEvidence.length ? [{ severity: 'warning', code: 'SUBJECT_WITHOUT_EVIDENCE', count: noEvidence.length, message: 'Asignaturas sin evidencias en el período', items: noEvidence.map((x: any) => x.subject) }] : []),
      ...(Number(a.without_criteria) + Number(t.without_criteria) ? [{ severity: 'warning', code: 'EVIDENCE_WITHOUT_CRITERIA', count: Number(a.without_criteria) + Number(t.without_criteria), message: 'Instrumentos sin criterios asociados' }] : []),
      ...(Number(a.without_assessments) + Number(t.without_assessments) ? [{ severity: 'warning', code: 'UNEVALUATED_EVIDENCE', count: Number(a.without_assessments) + Number(t.without_assessments), message: 'Instrumentos sin ninguna valoración' }] : []),
      ...(Number(sessionStats.pending) ? [{ severity: 'error', code: 'PENDING_EVALUATION_SESSIONS', count: Number(sessionStats.pending), message: 'Sesiones o actas sin cerrar' }] : []),
      ...(invalidWeights.length ? [{ severity: 'error', code: 'INVALID_WEIGHTS', count: invalidWeights.length, message: 'Configuraciones cuyos pesos activos no suman 100', items: invalidWeights.map((x: any) => `${x.subject}: ${x.total_weight}%`) }] : []),
    ];
    const moderationSignals = moderation.filter((row: any) => Math.abs(Number(row.deviation)) >= 15).map((row: any) => ({ assignmentId: row.assignment_id, subject: row.subject, students: Number(row.students), average: Number(Number(row.average).toFixed(2)), centerAverage: Number(Number(row.center_average).toFixed(2)), deviation: Number(Number(row.deviation).toFixed(2)), explanation: 'Diferencia descriptiva respecto de otros grupos de la misma materia; requiere revisión humana del contexto, instrumentos y grupo.' }));
    return { period: { id: period.id, name: period.name, state: period.workflowState }, readyToClose: !issues.some((x) => x.severity === 'error'), summary: { assignments: assignments.length, grades: Number(g.total), activities: Number(a.total || 0), tasks: Number(t.total || 0) }, issues, assignments, moderationSignals };
  }
  private gradePeriod(type: string) { return ({ trimester_1: 'first_trimester', trimester_2: 'second_trimester', trimester_3: 'third_trimester', final: 'annual', extraordinary: 'extraordinary', continuous: 'continuous' } as any)[type] || 'continuous'; }
}
