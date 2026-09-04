# Backfill retroactivo del motor de auto-evaluación de saberes — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un endpoint admin que reproduce el motor de auto-evaluación ya desplegado sobre TODAS las calificaciones ya existentes, poblando saberes y criterios de forma retroactiva.

**Architecture:** Nuevo `SaberBackfillService` (módulo `criterion-assessment`) con un único método `backfillAll()` que recorre 3 fuentes ya calificadas (tareas, exámenes, actividades), y por cada fila llama al MISMO `SaberAutoEvaluationService.autoEvaluateForWork(...)` que usan los hooks en vivo, seguido de `CriterionRollupService.rollupForWork(...)`. Expuesto vía `POST /work-basic-knowledge-assessment/backfill` (`@Roles(ADMIN)`).

**Tech Stack:** NestJS, TypeORM, PostgreSQL, Jest.

## Global Constraints

- NO se añade lógica de negocio de auto-evaluación nueva: el backfill solo reúne parámetros y llama a `SaberAutoEvaluationService.autoEvaluateForWork` (ya desplegado, fail-soft) + `CriterionRollupService.rollupForWork` (ya desplegado).
- Orden crítico por fila: `autoEvaluateForWork` PRIMERO (escribe saberes), `rollupForWork` DESPUÉS (deriva criterios de esos saberes) — igual que los hooks en vivo tras el fix de orden (commit 455596b).
- Cada fila en su propio `try/catch`: una fila histórica mala incrementa `errors` pero NUNCA aborta el recorrido completo.
- Idempotente: seguro re-ejecutar. `autoUpsert` (dentro del motor) nunca pisa `source='manual'`.
- `POST /work-basic-knowledge-assessment/backfill` restringido a `@Roles(UserRole.ADMIN)`.
- Firma exacta de `AutoEvaluateForWorkParams`: `{ workId: string; workType: string; studentId: string; overallPercentage: number | null; overallLevelValue?: 'NOT_ACHIEVED'|'IN_PROGRESS'|'ACHIEVED'; rubricCriteriaScores?: Array<{criterionId: string; score: number}>; maxLevelScoreValue?: number }`.
- Firma exacta de `rollupForWork`: `{ studentId: string; subjectAssignmentId: string; criterionIds: string[]; referenceDate: Date }`.
- Escala emoji de exámenes: `numeric_grade` en exam_grades ya está normalizado 0-100 al calificar (sad=33/neutral=66/happy=90) → pasar `overallPercentage: numeric_grade` (los umbrales 50/80 reproducen NOT_ACHIEVED/IN_PROGRESS/ACHIEVED). Para Actividades emoji, en cambio, usar `overallLevelValue` directo (HAPPY→ACHIEVED, NEUTRAL→IN_PROGRESS, SAD→NOT_ACHIEVED) — el `value` de ActivityAssessment guarda el emoji crudo ('happy'|'neutral'|'sad'), no un número.
- Deploy backend: `/opt/mw-panel/ultra-fast-rebuild.sh`. Verificar SIEMPRE no-stale (`docker exec mw-panel-backend-prod ls /app/dist/modules/...` + rutas `Mapped` + RestartCount=0).

---

### Task 1: `SaberBackfillService` + tests

**Files:**
- Create: `backend/src/modules/criterion-assessment/services/saber-backfill.service.ts`
- Create: `backend/src/modules/criterion-assessment/services/saber-backfill.service.spec.ts`

**Interfaces:**
- Consumes: `SaberAutoEvaluationService.autoEvaluateForWork` (ya desplegado); `CriterionRollupService.rollupForWork` (ya desplegado); entidades `TaskSubmission`, `Task`, `TaskRubricAssessment`, `TaskRubricAssessmentCriterion`, `ActivityAssessment`, `Activity`, `Rubric` (`levels`), `RubricAssessment`, `RubricAssessmentCriterion`; tabla `exam_grades`/`exam_grade_rubric_scores`/`rubric_levels` vía `DataSource`.
- Produces: `SaberBackfillService.backfillAll(): Promise<{ processed: number; skipped: number; errors: number }>`.

- [ ] **Step 1: Escribir el test que falla primero**

Crear `backend/src/modules/criterion-assessment/services/saber-backfill.service.spec.ts`:

```typescript
import { SaberBackfillService } from './saber-backfill.service';

function makeRepo(rows: any[] = []) {
  return { find: jest.fn(async () => rows), findOne: jest.fn(async () => rows[0] ?? null) } as any;
}

describe('SaberBackfillService.backfillAll', () => {
  function build(opts: {
    submissions?: any[]; taskRubricAssessment?: any; activityAssessments?: any[];
    examRows?: any[]; examRubricRows?: any[];
    autoThrowsOnWorkId?: string;
  }) {
    const autoEvaluateForWork = jest.fn(async (p: any) => {
      if (opts.autoThrowsOnWorkId && p.workId === opts.autoThrowsOnWorkId) throw new Error('boom-fila');
    });
    const rollupForWork = jest.fn(async () => {});
    const saberAutoEvaluationService = { autoEvaluateForWork } as any;
    const criterionRollupService = { rollupForWork } as any;

    // repos
    const submissionsRepo = makeRepo(opts.submissions ?? []);
    const taskRubricAssessmentsRepo = { findOne: jest.fn(async () => opts.taskRubricAssessment ?? null) } as any;
    const taskRubricCriteriaRepo = makeRepo(opts.taskRubricAssessment?.criteria ?? []);
    const activityAssessmentsRepo = makeRepo(opts.activityAssessments ?? []);
    const rubricAssessmentsRepo = makeRepo([]);
    const rubricAssessmentCriteriaRepo = makeRepo([]);
    const rubricsRepo = { findOne: jest.fn(async () => ({ levels: [{ scoreValue: 4 }, { scoreValue: 0 }] })) } as any;

    // dataSource.query: primera llamada = exam_grades, luego por-examen las rubric scores/levels
    const query = jest.fn(async (sql: string) => {
      if (/from exam_grades/i.test(sql)) return opts.examRows ?? [];
      if (/exam_grade_rubric_scores/i.test(sql)) return opts.examRubricRows ?? [];
      if (/rubric_levels/i.test(sql)) return [{ scoreValue: 4 }, { scoreValue: 0 }];
      return [];
    });
    const dataSource = { query } as any;

    const svc = new SaberBackfillService(
      submissionsRepo, taskRubricAssessmentsRepo, taskRubricCriteriaRepo,
      activityAssessmentsRepo, rubricAssessmentsRepo, rubricAssessmentCriteriaRepo,
      rubricsRepo, dataSource, saberAutoEvaluationService, criterionRollupService,
    );
    return { svc, autoEvaluateForWork, rollupForWork };
  }

  it('tarea numérica: llama a autoEvaluateForWork con overallPercentage=finalGrade/maxPoints*100', async () => {
    const { svc, autoEvaluateForWork, rollupForWork } = build({
      submissions: [{
        studentId: 'S1', finalGrade: 8,
        task: { id: 'T1', maxPoints: 10, subjectAssignmentId: 'SA1', assignedDate: new Date('2025-10-16'),
                evaluationCriteria: [{ id: 'C1' }] },
      }],
    });
    const res = await svc.backfillAll();
    expect(autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'T1', workType: 'task', studentId: 'S1', overallPercentage: 80,
    }));
    // rollup DESPUÉS del motor
    expect(autoEvaluateForWork.mock.invocationCallOrder[0]).toBeLessThan(rollupForWork.mock.invocationCallOrder[0]);
    expect(rollupForWork).toHaveBeenCalledWith(expect.objectContaining({
      studentId: 'S1', subjectAssignmentId: 'SA1', criterionIds: ['C1'],
    }));
    expect(res.processed).toBe(1);
    expect(res.errors).toBe(0);
  });

  it('tarea con rúbrica: pasa rubricCriteriaScores y maxLevelScoreValue', async () => {
    const { svc, autoEvaluateForWork } = build({
      submissions: [{
        id: 'SUB1', studentId: 'S1', finalGrade: 8,
        task: { id: 'T1', rubricId: 'R1', maxPoints: 10, subjectAssignmentId: 'SA1',
                assignedDate: new Date('2025-10-16'), evaluationCriteria: [{ id: 'C1' }] },
      }],
      taskRubricAssessment: { id: 'TRA1', percentage: 82.5, criteria: [{ criterionId: 'RC1', score: 3 }] },
    });
    await svc.backfillAll();
    expect(autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'T1', overallPercentage: 82.5,
      rubricCriteriaScores: [{ criterionId: 'RC1', score: 3 }], maxLevelScoreValue: 4,
    }));
  });

  it('examen numérico (exam_grades sin rubric scores): overallPercentage=numeric_grade', async () => {
    const { svc, autoEvaluateForWork } = build({
      examRows: [{ id: 'EG1', task_id: 'T9', student_id: 'S9', numeric_grade: 43.75,
                   subject_assignment_id: 'SA9', assigned_date: '2025-10-16', rubric_id: null }],
    });
    await svc.backfillAll();
    expect(autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'T9', workType: 'task', studentId: 'S9', overallPercentage: 43.75,
    }));
  });

  it('actividad emoji: usa overallLevelValue directo (happy→ACHIEVED)', async () => {
    const { svc, autoEvaluateForWork } = build({
      activityAssessments: [{
        activityId: 'A1', studentId: 'S1', value: 'happy',
        activity: { id: 'A1', valuationType: 'emoji', subjectAssignmentId: 'SA1',
                    assignedDate: new Date('2025-10-16'), evaluationCriteria: [{ id: 'C1' }] },
      }],
    });
    await svc.backfillAll();
    expect(autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'A1', workType: 'activity', studentId: 'S1', overallLevelValue: 'ACHIEVED', overallPercentage: null,
    }));
  });

  it('una fila que lanza incrementa errors y NO aborta el resto', async () => {
    const { svc } = build({
      submissions: [
        { studentId: 'S1', finalGrade: 8, task: { id: 'T-BAD', maxPoints: 10, subjectAssignmentId: 'SA1', assignedDate: new Date(), evaluationCriteria: [] } },
        { studentId: 'S2', finalGrade: 9, task: { id: 'T-OK', maxPoints: 10, subjectAssignmentId: 'SA1', assignedDate: new Date(), evaluationCriteria: [] } },
      ],
      autoThrowsOnWorkId: 'T-BAD',
    });
    const res = await svc.backfillAll();
    expect(res.errors).toBe(1);
    expect(res.processed).toBe(1); // la buena sí se procesó
  });
});
```

- [ ] **Step 2: Ejecutar el test (debe fallar: el servicio no existe)**

```bash
cd backend && npx jest src/modules/criterion-assessment/services/saber-backfill.service.spec.ts
```

Expected: FAIL ("Cannot find module './saber-backfill.service'").

- [ ] **Step 3: Escribir el servicio**

```typescript
// backend/src/modules/criterion-assessment/services/saber-backfill.service.ts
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
      where: { isGraded: true },
      relations: ['task', 'task.evaluationCriteria'],
    });
    for (const sub of submissions) {
      const task: any = (sub as any).task;
      if (!task || !(sub as any).studentId) { c.skipped++; continue; }
      const studentId = (sub as any).studentId;
      const criterionIds = (task.evaluationCriteria || []).map((cr: any) => cr.id);
      const referenceDate = task.assignedDate ? new Date(task.assignedDate) : (task.dueDate ? new Date(task.dueDate) : new Date());
      const derive = { studentId, subjectAssignmentId: task.subjectAssignmentId, criterionIds, referenceDate };

      const tra = await this.taskRubricAssessmentsRepo.findOne({ where: { taskSubmissionId: (sub as any).id, studentId } });
      if (tra && task.rubricId) {
        const critRows = await this.taskRubricCriteriaRepo.find({ where: { taskRubricAssessmentId: (tra as any).id } });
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
      where: { isAssessed: true },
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
```

Nota para quien ejecute: verifica los nombres reales de campo antes de dar por buenos los del snippet — en particular `TaskRubricAssessment.taskSubmissionId`/`studentId`/`percentage`, `TaskRubricAssessmentCriterion.taskRubricAssessmentId`/`criterionId`/`score`, `RubricAssessment.activityAssessmentId`/`rubricId`/`percentage`/`isActive`, `RubricAssessmentCriterion.rubricAssessmentId`/`criterionId`/`score`, y `Activity.valuationType`/`maxScore`/`assignedDate`/`subjectAssignmentId`. Si alguno difiere, ajusta el `where`/acceso correspondiente (el spec del Step 1 mockea por forma, no por nombre exacto de columna, así que seguirá pasando; el ajuste es para que compile y funcione en runtime). Corre `npx tsc --noEmit` para confirmarlo.

- [ ] **Step 4: Ejecutar el test (debe pasar)**

```bash
cd backend && npx jest src/modules/criterion-assessment/services/saber-backfill.service.spec.ts && npx tsc --noEmit
```

Expected: 5/5 en verde; tsc sin errores.

- [ ] **Step 5: Commit**

```bash
git add backend/src/modules/criterion-assessment/services/saber-backfill.service.ts backend/src/modules/criterion-assessment/services/saber-backfill.service.spec.ts
git commit -m "feat(saberes): SaberBackfillService para poblar saberes/criterios retroactivamente"
```

---

### Task 2: Endpoint admin + wiring de módulo

**Files:**
- Modify: `backend/src/modules/criterion-assessment/work-basic-knowledge-assessment.controller.ts`
- Modify: `backend/src/modules/criterion-assessment/criterion-assessment.module.ts`

**Interfaces:**
- Consumes: `SaberBackfillService.backfillAll` (Task 1).
- Produces: `POST /work-basic-knowledge-assessment/backfill` (`@Roles(ADMIN)`) → `{ processed, skipped, errors }`.

- [ ] **Step 1: Registrar entidades + servicio en el módulo**

En `backend/src/modules/criterion-assessment/criterion-assessment.module.ts`:
- Añadir a los imports de arriba: `SaberBackfillService` (`./services/saber-backfill.service`), y las entidades que aún no estén en el `forFeature`: `TaskSubmission`, `TaskRubricAssessment`, `TaskRubricAssessmentCriterion`, `ActivityAssessment`, `RubricAssessment`, `RubricAssessmentCriterion`, `Rubric` (comprobar cuáles ya están — `Task`, `TaskSubmission`, `ExamGrade`, `Activity`, `ActivityAssessment` puede que ya estén; añadir solo las que falten). Importar cada entidad desde su ruta real (`../tasks/entities/...`, `../activities/entities/...`).
- Añadir esas entidades al array de `TypeOrmModule.forFeature([...])`.
- Añadir `SaberBackfillService` a `providers` (no hace falta exportarlo — solo lo usa su propio controller).

- [ ] **Step 2: Añadir el endpoint al controller**

En `backend/src/modules/criterion-assessment/work-basic-knowledge-assessment.controller.ts`, inyectar `SaberBackfillService` en el constructor y añadir:

```typescript
  @Post('backfill')
  @Roles(UserRole.ADMIN)
  backfill() {
    return this.backfillService.backfillAll();
  }
```

(añadir el import de `SaberBackfillService` y el parámetro `private readonly backfillService: SaberBackfillService` al constructor existente; `@Post`, `@Roles`, `UserRole` ya están importados en ese fichero).

- [ ] **Step 3: Compilar y arrancar en dev para confirmar que Nest resuelve la DI**

```bash
cd backend && npx tsc --noEmit
```

Expected: sin errores. (La verificación de arranque real de Nest es el deploy de Task 3 — un fallo de DI circular no lo detecta tsc.)

- [ ] **Step 4: Commit**

```bash
git add backend/src/modules/criterion-assessment/work-basic-knowledge-assessment.controller.ts backend/src/modules/criterion-assessment/criterion-assessment.module.ts
git commit -m "feat(saberes): endpoint admin POST /work-basic-knowledge-assessment/backfill"
```

---

### Task 3: Deploy + ejecución del backfill + verificación

**Files:** Ninguno (deploy + ejecución).

- [ ] **Step 1: Backup de BD antes de la mutación masiva**

```bash
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
docker exec mw-panel-db-prod pg_dump -U mwpanel -d mwpanel | gzip > /opt/mw-panel/backups/pre-saber-backfill-${TIMESTAMP}.sql.gz
ls -la /opt/mw-panel/backups/pre-saber-backfill-${TIMESTAMP}.sql.gz
```

- [ ] **Step 2: Deploy backend**

```bash
cd /opt/mw-panel && ./ultra-fast-rebuild.sh
```

- [ ] **Step 3: Verificar build no-stale y arranque limpio**

```bash
docker exec mw-panel-backend-prod ls /app/dist/modules/criterion-assessment/services/ | grep -i saber-backfill
docker logs mw-panel-backend-prod --tail 200 | grep -iE "Mapped.*backfill|Nest application successfully started|Cannot resolve|circular"
docker inspect mw-panel-backend-prod --format 'RestartCount={{.RestartCount}}'
```

Expected: `saber-backfill.service.js` presente; ruta `POST /api/work-basic-knowledge-assessment/backfill` mapeada; "Nest application successfully started"; RestartCount=0; sin error de dependencia circular.

- [ ] **Step 4: Ejecutar el backfill (JWT admin firmado dentro del contenedor)**

```bash
# Firmar un JWT admin de prueba (patrón ya usado esta sesión). Sustituir <ADMIN_USER_ID> por el id real del admin.
ADMIN_ID=$(docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -t -c "SELECT id FROM users WHERE role='admin' AND \"isActive\"=true LIMIT 1;" | tr -d ' ')
TOKEN=$(docker exec mw-panel-backend-prod node -e "const jwt=require('jsonwebtoken');require('dotenv').config();console.log(jwt.sign({sub:'$ADMIN_ID',role:'admin'},process.env.JWT_SECRET,{expiresIn:'10m'}));" 2>&1 | tail -1)
curl -s -X POST "http://localhost:3000/api/work-basic-knowledge-assessment/backfill" -H "Authorization: Bearer $TOKEN"
```

Expected: `{"processed":N,"skipped":M,"errors":K}` con `processed` acorde al volumen (~118 filas calificadas hoy; el número exacto puede variar).

- [ ] **Step 5: Verificar en BD que un alumno histórico ya tiene saberes y criterios**

```bash
# Alumno real de "Lengua tema 1" con nota alta (9e3df700... = 82,5%). subjectAssignmentId de esa tarea = 0b043991...
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
SELECT count(*) FROM work_basic_knowledge_assessments WHERE \"studentId\"='9e3df700-2586-4dec-9361-08e2bff92604' AND source='auto';
"
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
SELECT count(*) FROM criterion_assessments WHERE \"studentId\"='9e3df700-2586-4dec-9361-08e2bff92604' AND \"subjectAssignmentId\"='0b043991-a16e-4826-97c1-0ce3b08fab5c' AND source='derived_saber';
"
```

Expected: ambos counts > 0.

- [ ] **Step 6: Verificar idempotencia (re-ejecutar y confirmar que no rompe ni pisa manuales)**

```bash
curl -s -X POST "http://localhost:3000/api/work-basic-knowledge-assessment/backfill" -H "Authorization: Bearer $TOKEN"
```

Expected: mismo `{processed}` aproximado, `errors` no crece; ninguna fila `source='manual'` existente cambia (el motor las salta por diseño).

- [ ] **Step 7: Actualizar memoria**

Actualizar `project_saberes_auto_evaluacion_futuro.md`: backfill retroactivo desplegado y ejecutado, con la fecha y los contadores obtenidos.
