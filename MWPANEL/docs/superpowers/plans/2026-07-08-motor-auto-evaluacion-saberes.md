# Motor de auto-evaluación de saberes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Calificar un trabajo (tarea o actividad, numérica/rúbrica/emoji) marca automáticamente los saberes ya etiquetados a él, sin sobreescribir nunca una corrección manual previa.

**Architecture:** Nuevo `SaberAutoEvaluationService` (módulo `criterion-assessment`) con un único punto de entrada fail-soft `autoEvaluateForWork(...)`. Se engancha en 7 métodos de calificación (4 en `TasksService`, 2 en `ActivitiesService`, 1 en `RubricsService`) justo al lado de los hooks fail-soft ya existentes. Escribe en `WorkBasicKnowledgeAssessment` vía un nuevo método `autoUpsert` (paralelo al `bulkUpsert` manual ya existente), que respeta una nueva columna `source` ('manual' | 'auto') para no pisar jamás una marca puesta a mano.

**Tech Stack:** NestJS, TypeORM, PostgreSQL (SQL idempotente directo, NO `migration:run` — ver CLAUDE.md), Jest.

## Global Constraints

- Reutilizar `NUMERIC_TO_STATE_THRESHOLDS` (50/80) y `numericToStateValue`/`rollUpCriterionState` de `saber-rollup.util.ts` tal cual — NO nuevos umbrales.
- Una marca con `source='manual'` NUNCA se sobreescribe por una recalificación automática posterior.
- Sin interruptor global de activación — el motor está siempre activo.
- Mapeo de emoji de Actividades (`EmojiValue`): HAPPY→ACHIEVED, NEUTRAL→IN_PROGRESS, SAD→NOT_ACHIEVED, directo (sin pasar por porcentaje).
- El enlace granular por criterio de rúbrica (`RubricCriterionKnowledgeService.getConfirmedForCriterion`, Sub-proyecto 1) manda para los saberes que cubre; el % global del trabajo solo rellena los saberes etiquetados a nivel de trabajo completo (mecanismo `CriterionBasicKnowledge`) que NO tengan cobertura granular.
- Todo el motor (`SaberAutoEvaluationService.autoEvaluateForWork`) es fail-soft: nunca lanza, solo `logger.warn` en fallo — la calificación del profesor nunca debe verse afectada por un fallo de este motor.
- Producción: aplicar la migración SQL directamente con `docker exec mw-panel-db-prod psql ...` + `INSERT INTO migrations` (NUNCA `npm run migration:run`, ver CLAUDE.md).
- Deploy backend: `/opt/mw-panel/ultra-fast-rebuild.sh`, y verificar SIEMPRE tras el deploy con `docker exec mw-panel-backend-prod ls /app/dist/modules/<mod>/` + rutas `Mapped` en logs (puede reportar éxito con build fallado).

---

### Task 1: Migración `source` en `work_basic_knowledge_assessments` + entidad

**Files:**
- Create: `backend/src/database/migrations-sql/2026-07-08-work-basic-knowledge-assessment-source.sql`
- Modify: `backend/src/modules/criterion-assessment/entities/work-basic-knowledge-assessment.entity.ts`

**Interfaces:**
- Produces: columna `source varchar(16) NOT NULL DEFAULT 'manual'` en `work_basic_knowledge_assessments`; campo `source: string` en la entidad `WorkBasicKnowledgeAssessment`.

- [ ] **Step 1: Crear el SQL de migración idempotente**

```sql
-- backend/src/database/migrations-sql/2026-07-08-work-basic-knowledge-assessment-source.sql
ALTER TABLE work_basic_knowledge_assessments
  ADD COLUMN IF NOT EXISTS source varchar(16) NOT NULL DEFAULT 'manual';
```

- [ ] **Step 2: Añadir el campo a la entidad**

En `backend/src/modules/criterion-assessment/entities/work-basic-knowledge-assessment.entity.ts`, añadir la columna justo después de `levelValue`:

```typescript
  @Column({ type: 'varchar', length: 16 }) levelValue: string; // NOT_ACHIEVED | IN_PROGRESS | ACHIEVED
  @Column({ type: 'varchar', length: 16, default: 'manual' }) source: string; // 'manual' | 'auto'
```

- [ ] **Step 3: Aplicar la migración en producción (backup obligatorio antes)**

```bash
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
docker exec mw-panel-db-prod pg_dump -U mwpanel -d mwpanel | gzip > /opt/mw-panel/backups/pre-saber-auto-eval-${TIMESTAMP}.sql.gz
docker exec -i mw-panel-db-prod psql -U mwpanel -d mwpanel < backend/src/database/migrations-sql/2026-07-08-work-basic-knowledge-assessment-source.sql
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c '\d work_basic_knowledge_assessments'
```

Expected: la salida de `\d` incluye la columna `source | character varying(16) | not null | default 'manual'::character varying`.

- [ ] **Step 4: Commit**

```bash
git add backend/src/database/migrations-sql/2026-07-08-work-basic-knowledge-assessment-source.sql backend/src/modules/criterion-assessment/entities/work-basic-knowledge-assessment.entity.ts
git commit -m "feat(saberes): columna source (manual/auto) en work_basic_knowledge_assessments"
```

---

### Task 2: `autoUpsert` + `getWorkCriterionIds` en `WorkBasicKnowledgeAssessmentService`

**Files:**
- Modify: `backend/src/modules/criterion-assessment/services/work-basic-knowledge-assessment.service.ts`
- Test: `backend/src/modules/criterion-assessment/services/work-basic-knowledge-assessment.service.spec.ts`

**Interfaces:**
- Consumes: `WorkBasicKnowledgeAssessment.source` (Task 1).
- Produces: `WorkBasicKnowledgeAssessmentService.autoUpsert(input: { workId: string; workType: string; studentId: string; marks: { basicKnowledgeId: string; levelValue: string }[] }): Promise<{ saved: number }>`; `WorkBasicKnowledgeAssessmentService.getWorkCriterionIds(workId: string, workType: string): Promise<string[]>`. `bulkUpsert`'s firma y comportamiento público NO cambian (mismos tests existentes deben seguir en verde sin tocarlos).

- [ ] **Step 1: Refactorizar `bulkUpsert` para delegar en un método privado compartido `applyMarks`, y añadir `autoUpsert` + `getWorkCriterionIds`**

En `backend/src/modules/criterion-assessment/services/work-basic-knowledge-assessment.service.ts`, sustituir el método `bulkUpsert` completo (líneas 146-171) por:

```typescript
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
    let saved = 0;
    for (const m of dto.marks) {
      const existing = await this.wbkaRepo.findOne({ where: { studentId: dto.studentId, basicKnowledgeId: m.basicKnowledgeId, workId: dto.workId, evaluationPeriodId: periodId } });
      if (existing && source === 'auto' && existing.source === 'manual') continue;
      const row = existing || this.wbkaRepo.create({
        studentId: dto.studentId, basicKnowledgeId: m.basicKnowledgeId, workId: dto.workId, workType: dto.workType,
        subjectAssignmentId: work.subjectAssignmentId, evaluationPeriodId: periodId, teacherId,
      });
      row.levelValue = m.levelValue; row.teacherId = teacherId; row.assessedAt = new Date(); row.source = source;
      await this.wbkaRepo.save(row); saved++;
      await this.recomputeBkaAggregate(dto.studentId, m.basicKnowledgeId, periodId, work.subjectAssignmentId, teacherId);
    }
    const markedSaberIds = [...new Set(dto.marks.map((m) => m.basicKnowledgeId))];
    const reverseCriterionIds = await this.criteriaConfirmedForSaberes(markedSaberIds);
    const criterionIds = [...new Set([...work.criterionIds, ...reverseCriterionIds])];
    return { saved, subjectAssignmentId: work.subjectAssignmentId, evaluationPeriodId: periodId, teacherId, criterionIds };
  }
```

- [ ] **Step 2: Escribir los tests que fallan primero**

Añadir al final de `backend/src/modules/criterion-assessment/services/work-basic-knowledge-assessment.service.spec.ts` (reutiliza `makeRepo`/`makeEpRepo`/`makeCriterionService` ya definidos arriba en el mismo fichero):

```typescript
describe('autoUpsert', () => {
  function makeDto(marks: Array<{ basicKnowledgeId: string; levelValue: string }>): BulkWorkSaberDto {
    return { workId: 't1', workType: 'task', studentId: 'S1', marks } as BulkWorkSaberDto;
  }
  function baseRepos(existingWbka: any[] = []) {
    const wbkaRepo = makeRepo(existingWbka);
    const bkaRepo = makeRepo();
    const period = { id: 'P1' };
    const epRepo = makeEpRepo(period);
    const saRepo = makeRepo([{ id: 'SA3', academicYear: { id: 'AY1' }, teacherId: 'TEACHER-1' }]);
    const linkRepo = makeRepo();
    const bkRepo = makeRepo();
    const taskRepo = { findOne: jest.fn(async () => ({
      id: 't1', subjectAssignment: { id: 'SA3' }, assignedDate: '2026-01-10', evaluationCriteria: [{ id: 'C1' }],
    })) } as any;
    const actRepo = { findOne: jest.fn() } as any;
    return { wbkaRepo, bkaRepo, epRepo, saRepo, linkRepo, bkRepo, taskRepo, actRepo };
  }

  it('crea filas nuevas marcadas como source=auto, sin comprobar autorización de usuario', async () => {
    const { wbkaRepo, bkaRepo, epRepo, saRepo, linkRepo, bkRepo, taskRepo, actRepo } = baseRepos();
    const criterionService = makeCriterionService();
    const svc = new WorkBasicKnowledgeAssessmentService(
      wbkaRepo, bkaRepo, epRepo, saRepo, taskRepo, actRepo, linkRepo, bkRepo, criterionService,
    );
    const result = await svc.autoUpsert(makeDto([{ basicKnowledgeId: 'K1', levelValue: 'ACHIEVED' }]));
    expect(result.saved).toBe(1);
    expect(criterionService.assertTeacherAssignment).not.toHaveBeenCalled();
    expect(wbkaRepo.save).toHaveBeenCalledWith(expect.objectContaining({ source: 'auto', levelValue: 'ACHIEVED', teacherId: 'TEACHER-1' }));
  });

  it('NUNCA sobreescribe una fila existente con source=manual', async () => {
    const existing = { id: 'w1', studentId: 'S1', basicKnowledgeId: 'K1', workId: 't1', evaluationPeriodId: 'P1', levelValue: 'NOT_ACHIEVED', source: 'manual' };
    const { wbkaRepo, bkaRepo, epRepo, saRepo, linkRepo, bkRepo, taskRepo, actRepo } = baseRepos([existing]);
    const svc = new WorkBasicKnowledgeAssessmentService(
      wbkaRepo, bkaRepo, epRepo, saRepo, taskRepo, actRepo, linkRepo, bkRepo, makeCriterionService(),
    );
    const result = await svc.autoUpsert(makeDto([{ basicKnowledgeId: 'K1', levelValue: 'ACHIEVED' }]));
    expect(result.saved).toBe(0);
    expect(wbkaRepo.save).not.toHaveBeenCalled();
    expect(existing.levelValue).toBe('NOT_ACHIEVED');
  });

  it('SÍ sobreescribe una fila existente con source=auto (recalificación)', async () => {
    const existing = { id: 'w1', studentId: 'S1', basicKnowledgeId: 'K1', workId: 't1', evaluationPeriodId: 'P1', levelValue: 'NOT_ACHIEVED', source: 'auto' };
    const { wbkaRepo, bkaRepo, epRepo, saRepo, linkRepo, bkRepo, taskRepo, actRepo } = baseRepos([existing]);
    const svc = new WorkBasicKnowledgeAssessmentService(
      wbkaRepo, bkaRepo, epRepo, saRepo, taskRepo, actRepo, linkRepo, bkRepo, makeCriterionService(),
    );
    const result = await svc.autoUpsert(makeDto([{ basicKnowledgeId: 'K1', levelValue: 'ACHIEVED' }]));
    expect(result.saved).toBe(1);
    expect(wbkaRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'w1', source: 'auto', levelValue: 'ACHIEVED' }));
  });

  it('bulkUpsert (manual) sigue etiquetando source=manual como antes (no-regresión)', async () => {
    const { wbkaRepo, bkaRepo, epRepo, saRepo, linkRepo, bkRepo, taskRepo, actRepo } = baseRepos();
    const svc = new WorkBasicKnowledgeAssessmentService(
      wbkaRepo, bkaRepo, epRepo, saRepo, taskRepo, actRepo, linkRepo, bkRepo, makeCriterionService({ teacherId: 'TEACHER-1' }),
    );
    await svc.bulkUpsert('T1', 'teacher', makeDto([{ basicKnowledgeId: 'K1', levelValue: 'ACHIEVED' }]));
    expect(wbkaRepo.save).toHaveBeenCalledWith(expect.objectContaining({ source: 'manual' }));
  });
});

describe('getWorkCriterionIds', () => {
  it('devuelve los criterionIds del trabajo resuelto', async () => {
    const wbkaRepo = makeRepo();
    const bkaRepo = makeRepo();
    const epRepo = {} as any;
    const saRepo = makeRepo();
    const linkRepo = makeRepo();
    const bkRepo = makeRepo();
    const taskRepo = { findOne: jest.fn(async () => ({
      id: 't1', subjectAssignment: { id: 'SA1' }, assignedDate: '2026-01-10', evaluationCriteria: [{ id: 'C1' }, { id: 'C2' }],
    })) } as any;
    const actRepo = { findOne: jest.fn() } as any;
    const svc = new WorkBasicKnowledgeAssessmentService(
      wbkaRepo, bkaRepo, epRepo, saRepo, taskRepo, actRepo, linkRepo, bkRepo, makeCriterionService(),
    );
    const ids = await svc.getWorkCriterionIds('t1', 'task');
    expect(ids.sort()).toEqual(['C1', 'C2']);
  });

  it('devuelve [] si el trabajo no existe', async () => {
    const wbkaRepo = makeRepo();
    const bkaRepo = makeRepo();
    const epRepo = {} as any;
    const saRepo = makeRepo();
    const linkRepo = makeRepo();
    const bkRepo = makeRepo();
    const taskRepo = { findOne: jest.fn(async () => null) } as any;
    const actRepo = { findOne: jest.fn() } as any;
    const svc = new WorkBasicKnowledgeAssessmentService(
      wbkaRepo, bkaRepo, epRepo, saRepo, taskRepo, actRepo, linkRepo, bkRepo, makeCriterionService(),
    );
    expect(await svc.getWorkCriterionIds('missing', 'task')).toEqual([]);
  });
});
```

- [ ] **Step 3: Ejecutar los tests**

```bash
cd backend && npx jest src/modules/criterion-assessment/services/work-basic-knowledge-assessment.service.spec.ts
```

Expected: todos los tests en verde, incluidos los ya existentes de `bulkUpsert`/`recomputeBkaAggregate`/`getCell` (no deben requerir ningún cambio).

- [ ] **Step 4: Commit**

```bash
git add backend/src/modules/criterion-assessment/services/work-basic-knowledge-assessment.service.ts backend/src/modules/criterion-assessment/services/work-basic-knowledge-assessment.service.spec.ts
git commit -m "feat(saberes): autoUpsert + getWorkCriterionIds en WorkBasicKnowledgeAssessmentService"
```

---

### Task 3: Nuevo `SaberAutoEvaluationService` + wiring de módulo

**Files:**
- Create: `backend/src/modules/criterion-assessment/services/saber-auto-evaluation.service.ts`
- Create: `backend/src/modules/criterion-assessment/services/saber-auto-evaluation.service.spec.ts`
- Modify: `backend/src/modules/criterion-assessment/criterion-assessment.module.ts`

**Interfaces:**
- Consumes: `WorkBasicKnowledgeAssessmentService.getWorkCriterionIds`/`autoUpsert` (Task 2); `RubricCriterionKnowledgeService.getConfirmedForCriterion` (Sub-proyecto 1, ya desplegado); `CriterionBasicKnowledge` entity; `numericToStateValue`/`rollUpCriterionState` de `saber-rollup.util.ts`.
- Produces: `SaberAutoEvaluationService.autoEvaluateForWork(params: { workId: string; workType: string; studentId: string; overallPercentage: number | null; overallLevelValue?: 'NOT_ACHIEVED' | 'IN_PROGRESS' | 'ACHIEVED'; rubricCriteriaScores?: Array<{ criterionId: string; score: number }>; maxLevelScoreValue?: number; }): Promise<void>` — exportado desde `CriterionAssessmentModule`, inyectable en `TasksService`, `ActivitiesService`, `RubricsService` (Tasks 4-6) sin más cambios de `imports:` en esos módulos (ya importan `CriterionAssessmentModule` vía `forwardRef`).

- [ ] **Step 1: Crear el servicio**

```typescript
// backend/src/modules/criterion-assessment/services/saber-auto-evaluation.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CriterionBasicKnowledge, CriterionKnowledgeStatus } from '../../criterion-knowledge/entities/criterion-basic-knowledge.entity';
import { WorkBasicKnowledgeAssessmentService } from './work-basic-knowledge-assessment.service';
import { RubricCriterionKnowledgeService } from '../../rubric-criterion-knowledge/services/rubric-criterion-knowledge.service';
import { ThreeState, numericToStateValue, rollUpCriterionState } from './saber-rollup.util';

export interface AutoEvaluateForWorkParams {
  workId: string;
  workType: string;
  studentId: string;
  overallPercentage: number | null;
  overallLevelValue?: ThreeState;
  rubricCriteriaScores?: Array<{ criterionId: string; score: number }>;
  maxLevelScoreValue?: number;
}

@Injectable()
export class SaberAutoEvaluationService {
  private readonly logger = new Logger(SaberAutoEvaluationService.name);

  constructor(
    @InjectRepository(CriterionBasicKnowledge) private readonly criterionLinkRepo: Repository<CriterionBasicKnowledge>,
    private readonly wbkaService: WorkBasicKnowledgeAssessmentService,
    private readonly rubricCriterionKnowledgeService: RubricCriterionKnowledgeService,
  ) {}

  /** Deriva y guarda automáticamente el nivel de logro de cada saber etiquetado a un trabajo,
   *  a partir de la puntuación obtenida. Fail-soft: nunca lanza, solo registra un warning. */
  async autoEvaluateForWork(params: AutoEvaluateForWorkParams): Promise<void> {
    try {
      const criterionIds = await this.wbkaService.getWorkCriterionIds(params.workId, params.workType);
      const coarseSaberIds = new Set<string>();
      if (criterionIds.length) {
        const links = await this.criterionLinkRepo.find({
          where: { evaluationCriterionId: In(criterionIds), status: CriterionKnowledgeStatus.CONFIRMED },
        });
        for (const l of links) coarseSaberIds.add(l.basicKnowledgeId);
      }

      const granular = new Map<string, number[]>();
      if (params.rubricCriteriaScores?.length && params.maxLevelScoreValue) {
        for (const { criterionId, score } of params.rubricCriteriaScores) {
          const saberes = await this.rubricCriterionKnowledgeService.getConfirmedForCriterion(criterionId);
          if (!saberes.length) continue;
          const pct = (score / params.maxLevelScoreValue) * 100;
          const value = numericToStateValue(pct);
          for (const s of saberes) {
            coarseSaberIds.delete(s.id);
            const arr = granular.get(s.id) ?? [];
            arr.push(value);
            granular.set(s.id, arr);
          }
        }
      }

      const marks: Array<{ basicKnowledgeId: string; levelValue: string }> = [];
      for (const [saberId, values] of granular) {
        const state = rollUpCriterionState(values);
        if (state) marks.push({ basicKnowledgeId: saberId, levelValue: state });
      }

      if (coarseSaberIds.size) {
        const fallbackLevel = params.overallLevelValue
          ?? (params.overallPercentage !== null ? rollUpCriterionState([numericToStateValue(params.overallPercentage)]) : null);
        if (fallbackLevel) {
          for (const saberId of coarseSaberIds) marks.push({ basicKnowledgeId: saberId, levelValue: fallbackLevel });
        }
      }

      if (!marks.length) return;

      await this.wbkaService.autoUpsert({
        workId: params.workId,
        workType: params.workType,
        studentId: params.studentId,
        marks,
      } as any);
    } catch (e) {
      this.logger.warn(`Auto-evaluación de saberes falló (work=${params.workId}, student=${params.studentId}): ${(e as any)?.message}`);
    }
  }
}
```

- [ ] **Step 2: Escribir los tests que fallan primero**

```typescript
// backend/src/modules/criterion-assessment/services/saber-auto-evaluation.service.spec.ts
import { SaberAutoEvaluationService } from './saber-auto-evaluation.service';

function makeLinkRepo(rows: any[]) {
  return { find: jest.fn(async (q: any) => rows.filter((r) => q.where.evaluationCriterionId._value.includes(r.evaluationCriterionId) && r.status === q.where.status)) } as any;
}

describe('SaberAutoEvaluationService.autoEvaluateForWork', () => {
  it('solo mecanismo (a): aplica overallPercentage a todos los saberes del trabajo', async () => {
    const linkRepo = makeLinkRepo([{ evaluationCriterionId: 'C1', basicKnowledgeId: 'K1', status: 'confirmed' }]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => ['C1']), autoUpsert: jest.fn(async () => ({ saved: 1 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => []) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({ workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: 90 });
    expect(wbkaService.autoUpsert).toHaveBeenCalledWith(expect.objectContaining({
      workId: 't1', studentId: 'S1', marks: [{ basicKnowledgeId: 'K1', levelValue: 'ACHIEVED' }],
    }));
  });

  it('solo mecanismo (b): usa el enlace granular por criterio de rúbrica, ignora criterionIds vacíos', async () => {
    const linkRepo = makeLinkRepo([]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => []), autoUpsert: jest.fn(async () => ({ saved: 1 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async (critId: string) => (critId === 'RC1' ? [{ id: 'K2', code: 'K2', title: 'Saber 2' }] : [])) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({
      workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: null,
      rubricCriteriaScores: [{ criterionId: 'RC1', score: 8 }], maxLevelScoreValue: 10,
    });
    expect(wbkaService.autoUpsert).toHaveBeenCalledWith(expect.objectContaining({
      marks: [{ basicKnowledgeId: 'K2', levelValue: 'ACHIEVED' }], // 8/10=80% → achieved
    }));
  });

  it('ambos mecanismos: el granular manda, el % global rellena solo lo que quede sin cobertura', async () => {
    const linkRepo = makeLinkRepo([
      { evaluationCriterionId: 'C1', basicKnowledgeId: 'K1', status: 'confirmed' },
      { evaluationCriterionId: 'C1', basicKnowledgeId: 'K2', status: 'confirmed' },
    ]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => ['C1']), autoUpsert: jest.fn(async () => ({ saved: 2 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async (critId: string) => (critId === 'RC1' ? [{ id: 'K2', code: 'K2', title: 'Saber 2' }] : [])) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({
      workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: 40, // 40% → in_progress, para K1 (sin cobertura granular)
      rubricCriteriaScores: [{ criterionId: 'RC1', score: 10 }], maxLevelScoreValue: 10, // 100% → achieved, para K2
    });
    const call = wbkaService.autoUpsert.mock.calls[0][0];
    expect(call.marks).toEqual(expect.arrayContaining([
      { basicKnowledgeId: 'K1', levelValue: 'IN_PROGRESS' },
      { basicKnowledgeId: 'K2', levelValue: 'ACHIEVED' },
    ]));
    expect(call.marks).toHaveLength(2);
  });

  it('mismo saber en 2 criterios de rúbrica: combina con rollUpCriterionState (media redondeada)', async () => {
    const linkRepo = makeLinkRepo([]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => []), autoUpsert: jest.fn(async () => ({ saved: 1 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => [{ id: 'K3', code: 'K3', title: 'Saber 3' }]) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({
      workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: null,
      rubricCriteriaScores: [{ criterionId: 'RC1', score: 10 }, { criterionId: 'RC2', score: 4 }], maxLevelScoreValue: 10,
      // RC1: 100%→achieved(2), RC2: 40%→in_progress(1) → media (2+1)/2=1.5 → round 2 → achieved
    });
    expect(wbkaService.autoUpsert).toHaveBeenCalledWith(expect.objectContaining({
      marks: [{ basicKnowledgeId: 'K3', levelValue: 'ACHIEVED' }],
    }));
  });

  it('emoji mapeado directamente vía overallLevelValue, sin usar overallPercentage', async () => {
    const linkRepo = makeLinkRepo([{ evaluationCriterionId: 'C1', basicKnowledgeId: 'K1', status: 'confirmed' }]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => ['C1']), autoUpsert: jest.fn(async () => ({ saved: 1 })) } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => []) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({ workId: 'a1', workType: 'activity', studentId: 'S1', overallPercentage: null, overallLevelValue: 'NOT_ACHIEVED' });
    expect(wbkaService.autoUpsert).toHaveBeenCalledWith(expect.objectContaining({
      marks: [{ basicKnowledgeId: 'K1', levelValue: 'NOT_ACHIEVED' }],
    }));
  });

  it('sin ningún saber cubierto: no llama a autoUpsert', async () => {
    const linkRepo = makeLinkRepo([]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => []), autoUpsert: jest.fn() } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => []) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await svc.autoEvaluateForWork({ workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: 90 });
    expect(wbkaService.autoUpsert).not.toHaveBeenCalled();
  });

  it('fail-soft: si wbkaService.getWorkCriterionIds lanza, no propaga la excepción', async () => {
    const linkRepo = makeLinkRepo([]);
    const wbkaService = { getWorkCriterionIds: jest.fn(async () => { throw new Error('boom'); }), autoUpsert: jest.fn() } as any;
    const rubricSvc = { getConfirmedForCriterion: jest.fn(async () => []) } as any;
    const svc = new SaberAutoEvaluationService(linkRepo, wbkaService, rubricSvc);
    await expect(svc.autoEvaluateForWork({ workId: 't1', workType: 'task', studentId: 'S1', overallPercentage: 90 })).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 3: Ejecutar los tests (deben fallar: el servicio aún no existe hasta el Step 1 anterior — si ya se aplicó, deben pasar)**

```bash
cd backend && npx jest src/modules/criterion-assessment/services/saber-auto-evaluation.service.spec.ts
```

Expected: 7/7 tests en verde.

- [ ] **Step 4: Wiring del módulo — registrar el servicio y añadir `RubricCriterionKnowledgeModule` a los imports**

En `backend/src/modules/criterion-assessment/criterion-assessment.module.ts`, añadir el import y registrar el servicio:

```typescript
import { SaberAutoEvaluationService } from './services/saber-auto-evaluation.service';
import { RubricCriterionKnowledgeModule } from '../rubric-criterion-knowledge/rubric-criterion-knowledge.module';
```

Y en el decorador `@Module`:

```typescript
  imports: [
    TypeOrmModule.forFeature([CriterionAssessment, CriterionScaleConfig, SubjectAssignment, Subject, SpecificCompetency, EvaluationCriterion, EvaluationPeriod, Task, TaskSubmission, ExamGrade, Activity, ActivityAssessment, SubjectLomloeGradeMode, BasicKnowledgeAssessment, CriterionBasicKnowledge, BasicKnowledge, WorkBasicKnowledgeAssessment]),
    SettingsModule,
    TeacherAccessModule,
    FamilyAccessModule,
    RubricCriterionKnowledgeModule,
  ],
  providers: [CriterionNormalizationService, ApplicableCriteriaService, CriterionScaleConfigService, CriterionAssessmentService, CompetencyValuationService, CriterionDerivationService, LomloeGradeModeService, BasicKnowledgeAssessmentService, WorkBasicKnowledgeAssessmentService, CriterionRollupService, SaberAutoEvaluationService],
  controllers: [CriterionAssessmentController, BasicKnowledgeAssessmentController, WorkBasicKnowledgeAssessmentController],
  exports: [CriterionAssessmentService, ApplicableCriteriaService, CompetencyValuationService, CriterionDerivationService, LomloeGradeModeService, WorkBasicKnowledgeAssessmentService, CriterionRollupService, SaberAutoEvaluationService],
```

- [ ] **Step 5: Compilar para verificar que no hay ciclo ni error de tipos**

```bash
cd backend && npx tsc --noEmit
```

Expected: sin errores relacionados con `criterion-assessment` ni `rubric-criterion-knowledge`.

- [ ] **Step 6: Commit**

```bash
git add backend/src/modules/criterion-assessment/services/saber-auto-evaluation.service.ts backend/src/modules/criterion-assessment/services/saber-auto-evaluation.service.spec.ts backend/src/modules/criterion-assessment/criterion-assessment.module.ts
git commit -m "feat(saberes): SaberAutoEvaluationService + wiring en CriterionAssessmentModule"
```

---

### Task 4: Enganchar el motor en los 4 métodos de calificación de `TasksService`

**Files:**
- Modify: `backend/src/modules/tasks/tasks.service.ts`
- Test: `backend/src/modules/tasks/tasks.service.spec.ts` (si no existe un describe adecuado, crear uno nuevo específico — ver Step 2)

**Interfaces:**
- Consumes: `SaberAutoEvaluationService.autoEvaluateForWork` (Task 3).

- [ ] **Step 1: Inyectar `SaberAutoEvaluationService` en el constructor**

Añadir el import junto a los de `criterion-assessment` (cerca de la línea 127):

```typescript
import { SaberAutoEvaluationService } from '../criterion-assessment/services/saber-auto-evaluation.service';
```

Añadir el parámetro al constructor, justo después de `private readonly criterionRollupService: CriterionRollupService,` (línea 184):

```typescript
    private readonly criterionRollupService: CriterionRollupService,
    private readonly saberAutoEvaluationService: SaberAutoEvaluationService,
```

- [ ] **Step 2: Hook en `gradeSubmission`**

Sustituir (línea 1227-1229):

```typescript
    // SP-D2a: recálculo síncrono fail-soft de la nota ponderada centralizada.
    await this.recalcCentralizedGradeSafe(submission.studentId, submission.task.subjectAssignmentId);
    await this.deriveTaskCriteriaSafe(submission.task.id, submission.studentId);
```

por:

```typescript
    // SP-D2a: recálculo síncrono fail-soft de la nota ponderada centralizada.
    await this.recalcCentralizedGradeSafe(submission.studentId, submission.task.subjectAssignmentId);
    await this.deriveTaskCriteriaSafe(submission.task.id, submission.studentId);
    await this.saberAutoEvaluationService.autoEvaluateForWork({
      workId: submission.task.id,
      workType: 'task',
      studentId: submission.studentId,
      overallPercentage: (finalGrade / submission.task.maxPoints) * 100,
    });
```

- [ ] **Step 3: Hook en `gradeSubmissionWithRubric`**

Sustituir (línea 1505-1507):

```typescript
    // SP-D2a: recálculo síncrono fail-soft de la nota ponderada centralizada.
    await this.recalcCentralizedGradeSafe(submission.studentId, submission.task.subjectAssignmentId);
    await this.deriveTaskCriteriaSafe(submission.task.id, submission.studentId);
```

por:

```typescript
    // SP-D2a: recálculo síncrono fail-soft de la nota ponderada centralizada.
    await this.recalcCentralizedGradeSafe(submission.studentId, submission.task.subjectAssignmentId);
    await this.deriveTaskCriteriaSafe(submission.task.id, submission.studentId);
    await this.saberAutoEvaluationService.autoEvaluateForWork({
      workId: submission.task.id,
      workType: 'task',
      studentId: submission.studentId,
      overallPercentage: basePercentage,
      rubricCriteriaScores: gradeRubricDto.selectedCells.map((sc) => ({
        criterionId: sc.criterionId,
        score: rubric.levels.find((l) => l.id === sc.levelId)?.scoreValue ?? 0,
      })),
      maxLevelScoreValue: Math.max(...rubric.levels.map((l) => l.scoreValue)),
    });
```

- [ ] **Step 4: Hook en `gradeExamStudent`**

Sustituir (línea 4455-4457):

```typescript
      // SP-D2a: recálculo síncrono fail-soft (resuelve subjectAssignmentId por taskId).
      await this.recalcExamGradeByTaskSafe(taskId, studentId);
      await this.deriveTaskCriteriaSafe(taskId, studentId);
```

por:

```typescript
      // SP-D2a: recálculo síncrono fail-soft (resuelve subjectAssignmentId por taskId).
      await this.recalcExamGradeByTaskSafe(taskId, studentId);
      await this.deriveTaskCriteriaSafe(taskId, studentId);
      await this.saberAutoEvaluationService.autoEvaluateForWork({
        workId: taskId,
        workType: 'task',
        studentId,
        overallPercentage: normalizedGrade,
      });
```

Nota: `normalizedGrade` ya está en escala 0-100 tanto para la rama numérica (normalizada por `taskMaxPoints`) como para la rama emoji (mapeo fijo sad=33/neutral=66/happy=90) de este método — no hace falta un mapeo directo aparte aquí, los umbrales 50/80 ya producen el resultado equivalente (33→NOT_ACHIEVED, 66→IN_PROGRESS, 90→ACHIEVED).

- [ ] **Step 5: Hook en `gradeExamStudentWithRubric`**

Sustituir (línea 4706-4708):

```typescript
      // SP-D2a: recálculo síncrono fail-soft (resuelve subjectAssignmentId por taskId).
      await this.recalcExamGradeByTaskSafe(taskId, studentId);
      await this.deriveTaskCriteriaSafe(taskId, studentId);
```

por:

```typescript
      // SP-D2a: recálculo síncrono fail-soft (resuelve subjectAssignmentId por taskId).
      await this.recalcExamGradeByTaskSafe(taskId, studentId);
      await this.deriveTaskCriteriaSafe(taskId, studentId);
      const rubricScoreRows = await this.dataSource.query(`
        SELECT criterion_id, points FROM exam_grade_rubric_scores WHERE exam_grade_id = $1
      `, [gradeId]);
      const allLevels = await this.dataSource.query(`
        SELECT "scoreValue" FROM rubric_levels WHERE "rubricId" = $1
      `, [task.rubricId]);
      if (rubricScoreRows.length > 0 && allLevels.length > 0) {
        await this.saberAutoEvaluationService.autoEvaluateForWork({
          workId: taskId,
          workType: 'task',
          studentId,
          overallPercentage: normalizedGrade,
          rubricCriteriaScores: rubricScoreRows.map((r: any) => ({ criterionId: r.criterion_id, score: Number(r.points) })),
          maxLevelScoreValue: Math.max(...allLevels.map((l: any) => Number(l.scoreValue))),
        });
      }
```

- [ ] **Step 6: Escribir tests reales para los 2 hooks que sí se pueden aislar (`gradeSubmission`, `gradeExamStudent`)**

El fichero existente `backend/src/modules/tasks/tasks.service.recalc-hooks.spec.ts` ya prueba estos 2 métodos instanciando `TasksService` con `Object.create(TasksService.prototype)` y asignando a mano solo los campos que cada método toca (patrón establecido en este repo — ni `gradeSubmissionWithRubric` ni `gradeExamStudentWithRubric` tienen tests unitarios propios en ningún fichero existente, por su fuerte acoplamiento a `dataSource.query` crudo; su verificación es el Step 5 manual de Task 7). Añadir estos 2 tests al MISMO fichero, sin tocar los ya existentes:

```typescript
// Añadir dentro de tasks.service.recalc-hooks.spec.ts, en el describe('gradeSubmission', ...) existente:
  it('llama a saberAutoEvaluationService.autoEvaluateForWork con overallPercentage = finalGrade/maxPoints*100', async () => {
    const service = makeService();
    const submission = {
      id: 'sub-1', studentId: 'stu-1', status: SubmissionStatus.SUBMITTED, isLate: false,
      task: { id: 't-1', teacherId: 'tea-1', subjectAssignmentId: 'sa-1', latePenalty: 0, maxPoints: 10 },
    };
    const graded = { id: 'sub-1', isGraded: true };
    (service as any).submissionsRepository = {
      findOne: jest.fn().mockResolvedValueOnce(submission).mockResolvedValueOnce(graded),
      update: jest.fn().mockResolvedValue({}),
    };
    (service as any).teachersRepository = { findOne: jest.fn().mockResolvedValue({ id: 'tea-1' }) };
    jest.spyOn(service as any, 'recalcCentralizedGradeSafe').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'deriveTaskCriteriaSafe').mockResolvedValue(undefined);
    const saberAutoEvaluationService = { autoEvaluateForWork: jest.fn() };
    (service as any).saberAutoEvaluationService = saberAutoEvaluationService;

    await service.gradeSubmission('sub-1', { grade: 8 } as any, 'user-1');

    expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalledWith({
      workId: 't-1', workType: 'task', studentId: 'stu-1', overallPercentage: 80,
    });
  });

// Añadir dentro del describe('gradeExamStudent', ...) existente:
  it('recalcExamGradeByTaskSafe no invoca por sí mismo el motor de saberes (el hook vive en gradeExamStudent, se prueba con E2E manual — Task 7)', async () => {
    // Test de contención: confirma que este refactor NO movió el hook de saberes al helper de
    // recálculo compartido (que también usa gradeExamStudentWithRubric sin el hook de saberes
    // en ese punto) — el hook de saberes se añade en el cuerpo de gradeExamStudent, no aquí.
    const service = makeService();
    (service as any).tasksRepository = { findOne: jest.fn().mockResolvedValue({ id: 't-9', subjectAssignmentId: 'sa-9' }) };
    jest.spyOn(service as any, 'recalcCentralizedGradeSafe').mockResolvedValue(undefined);
    const saberAutoEvaluationService = { autoEvaluateForWork: jest.fn() };
    (service as any).saberAutoEvaluationService = saberAutoEvaluationService;
    await (service as any).recalcExamGradeByTaskSafe('t-9', 'stu-9');
    expect(saberAutoEvaluationService.autoEvaluateForWork).not.toHaveBeenCalled();
  });
```

- [ ] **Step 7: Compilar y ejecutar los tests de tasks**

```bash
cd backend && npx tsc --noEmit && npx jest src/modules/tasks/tasks.service.recalc-hooks.spec.ts
```

Expected: compila sin errores; todos los tests del fichero (los 4 ya existentes + los 2 nuevos) en verde.

- [ ] **Step 8: Commit**

```bash
git add backend/src/modules/tasks/tasks.service.ts backend/src/modules/tasks/services/saber-auto-evaluation-hooks.spec.ts
git commit -m "feat(saberes): enganchar auto-evaluación en los 4 métodos de calificación de TasksService"
```

---

### Task 5: Enganchar el motor en `ActivitiesService` (assessStudentByUserId + bulkAssess)

**Files:**
- Modify: `backend/src/modules/activities/activities.service.ts`

**Interfaces:**
- Consumes: `SaberAutoEvaluationService.autoEvaluateForWork` (Task 3).
- Produces: método privado `autoEvaluateSaberesSafe(activityId: string, studentId: string, value: string): Promise<void>` reutilizado por ambos hooks.

- [ ] **Step 1: Inyectar `SaberAutoEvaluationService` en el constructor**

Añadir el import junto al de `CriterionRollupService` (línea 24):

```typescript
import { SaberAutoEvaluationService } from '../criterion-assessment/services/saber-auto-evaluation.service';
```

Añadir el parámetro al constructor, justo después de `private readonly criterionRollupService: CriterionRollupService,` (línea 57):

```typescript
    private readonly criterionRollupService: CriterionRollupService,
    private readonly saberAutoEvaluationService: SaberAutoEvaluationService,
```

- [ ] **Step 2: Añadir el helper fail-soft `autoEvaluateSaberesSafe`**

Añadirlo justo después de `deriveActivityCriteriaSafe` (tras la línea 962):

```typescript
  // Motor de auto-evaluación de saberes: deriva el nivel de logro de los saberes
  // etiquetados a la actividad a partir del valor de la valoración (emoji o score).
  private async autoEvaluateSaberesSafe(activityId: string, studentId: string, value: string): Promise<void> {
    try {
      const activity = await this.activitiesRepository.findOne({ where: { id: activityId } });
      if (!activity) return;
      let overallPercentage: number | null = null;
      let overallLevelValue: 'NOT_ACHIEVED' | 'IN_PROGRESS' | 'ACHIEVED' | undefined;
      if (activity.valuationType === ActivityValuationType.EMOJI) {
        overallLevelValue = value === EmojiValue.HAPPY ? 'ACHIEVED' : value === EmojiValue.NEUTRAL ? 'IN_PROGRESS' : 'NOT_ACHIEVED';
      } else if (activity.valuationType === ActivityValuationType.SCORE && activity.maxScore) {
        overallPercentage = (Number(value) / activity.maxScore) * 100;
      } else {
        return;
      }
      await this.saberAutoEvaluationService.autoEvaluateForWork({
        workId: activityId,
        workType: 'activity',
        studentId,
        overallPercentage,
        overallLevelValue,
      });
    } catch (e) {
      this.logger.warn(`Auto-evaluación de saberes (activity=${activityId}, student=${studentId}) falló: ${(e as any)?.message}`);
    }
  }
```

- [ ] **Step 3: Hook en `assessStudentByUserId`**

Sustituir (línea 923-927):

```typescript
    // SP-D2a: recálculo síncrono fail-soft de la nota ponderada centralizada.
    await this.recalcActivityGradeSafe(activityId, studentId);
    await this.deriveActivityCriteriaSafe(activityId, studentId);

    return result;
```

por:

```typescript
    // SP-D2a: recálculo síncrono fail-soft de la nota ponderada centralizada.
    await this.recalcActivityGradeSafe(activityId, studentId);
    await this.deriveActivityCriteriaSafe(activityId, studentId);
    await this.autoEvaluateSaberesSafe(activityId, studentId, result.value);

    return result;
```

- [ ] **Step 4: Hook en `bulkAssess`**

Sustituir el bloque try/catch (línea 410-417):

```typescript
      // Mismo recálculo que assessStudentByUserId (fila a fila) — sin esto, el
      // Magic Box dejaba centralized_grades/criterios LOMLOE desincronizados.
      try {
        await this.recalcActivityGradeSafe(activityId, assessment.studentId);
        await this.deriveActivityCriteriaSafe(activityId, assessment.studentId);
      } catch (e) {
        this.logger.warn(`Recalculo bulk falló (activity=${activityId}, student=${assessment.studentId}): ${(e as any)?.message}`);
      }
```

por:

```typescript
      // Mismo recálculo que assessStudentByUserId (fila a fila) — sin esto, el
      // Magic Box dejaba centralized_grades/criterios LOMLOE desincronizados.
      try {
        await this.recalcActivityGradeSafe(activityId, assessment.studentId);
        await this.deriveActivityCriteriaSafe(activityId, assessment.studentId);
        await this.autoEvaluateSaberesSafe(activityId, assessment.studentId, saved.value);
      } catch (e) {
        this.logger.warn(`Recalculo bulk falló (activity=${activityId}, student=${assessment.studentId}): ${(e as any)?.message}`);
      }
```

- [ ] **Step 5: Escribir un test unitario de `autoEvaluateSaberesSafe`**

Crear `backend/src/modules/activities/services/auto-evaluate-saberes.spec.ts`:

```typescript
// backend/src/modules/activities/services/auto-evaluate-saberes.spec.ts
import { ActivitiesService } from '../activities.service';
import { ActivityValuationType } from '../entities/activity.entity';
import { EmojiValue } from '../entities/activity-assessment.entity';

describe('ActivitiesService — autoEvaluateSaberesSafe (vía reflection, método privado)', () => {
  function buildServiceWithActivity(activity: any) {
    const saberAutoEvaluationService = { autoEvaluateForWork: jest.fn() };
    const activitiesRepository = { findOne: jest.fn(async () => activity) };
    // Instancia mínima: solo se necesitan las 2 dependencias que usa autoEvaluateSaberesSafe.
    const svc = Object.create(ActivitiesService.prototype);
    (svc as any).activitiesRepository = activitiesRepository;
    (svc as any).saberAutoEvaluationService = saberAutoEvaluationService;
    (svc as any).logger = { warn: jest.fn() };
    return { svc, saberAutoEvaluationService, activitiesRepository };
  }

  it('actividad EMOJI: mapea happy→ACHIEVED directamente, sin overallPercentage', async () => {
    const { svc, saberAutoEvaluationService } = buildServiceWithActivity({ valuationType: ActivityValuationType.EMOJI });
    await (svc as any).autoEvaluateSaberesSafe('a1', 'S1', EmojiValue.HAPPY);
    expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalledWith({
      workId: 'a1', workType: 'activity', studentId: 'S1', overallPercentage: null, overallLevelValue: 'ACHIEVED',
    });
  });

  it('actividad EMOJI: mapea sad→NOT_ACHIEVED', async () => {
    const { svc, saberAutoEvaluationService } = buildServiceWithActivity({ valuationType: ActivityValuationType.EMOJI });
    await (svc as any).autoEvaluateSaberesSafe('a1', 'S1', EmojiValue.SAD);
    expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({ overallLevelValue: 'NOT_ACHIEVED' }));
  });

  it('actividad SCORE: calcula overallPercentage = value/maxScore*100', async () => {
    const { svc, saberAutoEvaluationService } = buildServiceWithActivity({ valuationType: ActivityValuationType.SCORE, maxScore: 10 });
    await (svc as any).autoEvaluateSaberesSafe('a1', 'S1', '8');
    expect(saberAutoEvaluationService.autoEvaluateForWork).toHaveBeenCalledWith(expect.objectContaining({ overallPercentage: 80 }));
  });

  it('actividad RUBRIC (no debería pasar por aquí): no llama al motor', async () => {
    const { svc, saberAutoEvaluationService } = buildServiceWithActivity({ valuationType: ActivityValuationType.RUBRIC });
    await (svc as any).autoEvaluateSaberesSafe('a1', 'S1', 'x');
    expect(saberAutoEvaluationService.autoEvaluateForWork).not.toHaveBeenCalled();
  });

  it('fail-soft: si activitiesRepository.findOne lanza, no propaga', async () => {
    const saberAutoEvaluationService = { autoEvaluateForWork: jest.fn() };
    const svc = Object.create(ActivitiesService.prototype);
    (svc as any).activitiesRepository = { findOne: jest.fn(async () => { throw new Error('boom'); }) };
    (svc as any).saberAutoEvaluationService = saberAutoEvaluationService;
    (svc as any).logger = { warn: jest.fn() };
    await expect((svc as any).autoEvaluateSaberesSafe('a1', 'S1', 'x')).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 6: Compilar y ejecutar los tests**

```bash
cd backend && npx tsc --noEmit && npx jest src/modules/activities/services/auto-evaluate-saberes.spec.ts
```

Expected: compila sin errores; 5/5 tests en verde.

- [ ] **Step 7: Commit**

```bash
git add backend/src/modules/activities/activities.service.ts backend/src/modules/activities/services/auto-evaluate-saberes.spec.ts
git commit -m "feat(saberes): enganchar auto-evaluación en assessStudentByUserId y bulkAssess de ActivitiesService"
```

---

### Task 6: Enganchar el motor en `RubricsService.createAssessment` (rúbrica de Actividades)

**Files:**
- Modify: `backend/src/modules/activities/services/rubrics.service.ts`

**Interfaces:**
- Consumes: `SaberAutoEvaluationService.autoEvaluateForWork` (Task 3).

- [ ] **Step 1: Inyectar las dependencias que faltan en el constructor**

Añadir los imports al principio del fichero, junto a los ya existentes:

```typescript
import { Injectable, Logger, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { Activity } from '../entities/activity.entity';
import { ActivityAssessment } from '../entities/activity-assessment.entity';
import { SaberAutoEvaluationService } from '../../criterion-assessment/services/saber-auto-evaluation.service';
```

(Nota: cambia el import existente de `Injectable, NotFoundException, BadRequestException, ForbiddenException` de `@nestjs/common` en la línea 1 para incluir también `Logger` — no lo dupliques.)

Añadir el campo `logger` y los nuevos parámetros al constructor:

```typescript
@Injectable()
export class RubricsService {
  private readonly logger = new Logger(RubricsService.name);

  constructor(
    @InjectRepository(Rubric)
    private rubricsRepository: Repository<Rubric>,
    @InjectRepository(RubricCriterion)
    private criteriaRepository: Repository<RubricCriterion>,
    @InjectRepository(RubricLevel)
    private levelsRepository: Repository<RubricLevel>,
    @InjectRepository(RubricCell)
    private cellsRepository: Repository<RubricCell>,
    @InjectRepository(RubricAssessment)
    private assessmentsRepository: Repository<RubricAssessment>,
    @InjectRepository(RubricAssessmentCriterion)
    private assessmentCriteriaRepository: Repository<RubricAssessmentCriterion>,
    @InjectRepository(Teacher)
    private teachersRepository: Repository<Teacher>,
    @InjectRepository(SubjectAssignment)
    private subjectAssignmentsRepository: Repository<SubjectAssignment>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Activity)
    private activitiesRepository: Repository<Activity>,
    @InjectRepository(ActivityAssessment)
    private activityAssessmentsRepository: Repository<ActivityAssessment>,
    private rubricUtilsService: RubricUtilsService,
    private gradeNotificationsService: GradeNotificationsService,
    private dataSource: DataSource,
    private saberAutoEvaluationService: SaberAutoEvaluationService,
  ) {}
```

- [ ] **Step 2: Hook al final de `createAssessment`**

`Activity`/`ActivityAssessment` ya están registrados en `TypeOrmModule.forFeature` de `ActivitiesModule` (ver `activities.module.ts`), así que no hace falta ningún cambio de módulo para estos 2 repos nuevos. `SaberAutoEvaluationService` ya es inyectable porque `ActivitiesModule` importa `CriterionAssessmentModule` vía `forwardRef` (sin cambios de módulo tampoco).

Sustituir (línea 755-763):

```typescript
    // Actualizar puntuaciones
    await this.assessmentsRepository.update(savedAssessment.id, {
      totalScore: scoreCalculation.totalScore,
      maxPossibleScore: scoreCalculation.maxPossibleScore,
      percentage: scoreCalculation.percentage,
    });

    // Obtener la evaluación completa con todas las relaciones
    const fullAssessment = await this.getAssessment(savedAssessment.id);
```

por:

```typescript
    // Actualizar puntuaciones
    await this.assessmentsRepository.update(savedAssessment.id, {
      totalScore: scoreCalculation.totalScore,
      maxPossibleScore: scoreCalculation.maxPossibleScore,
      percentage: scoreCalculation.percentage,
    });

    // Motor de auto-evaluación de saberes (nuevo hook — esta vía de calificación no tenía
    // ninguno hasta ahora, a diferencia de las de Tareas y de assessStudent/bulkAssess).
    try {
      const activityAssessment = await this.activityAssessmentsRepository.findOne({ where: { id: createDto.activityAssessmentId } });
      if (activityAssessment) {
        await this.saberAutoEvaluationService.autoEvaluateForWork({
          workId: activityAssessment.activityId,
          workType: 'activity',
          studentId: createDto.studentId,
          overallPercentage: scoreCalculation.percentage,
          rubricCriteriaScores: criterionAssessments.map((ca) => ({ criterionId: ca.criterionId, score: ca.score })),
          maxLevelScoreValue: maxPossibleLevelValue,
        });
      }
    } catch (e) {
      this.logger.warn(`Auto-evaluación de saberes (rubrica actividad, activityAssessmentId=${createDto.activityAssessmentId}) falló: ${(e as any)?.message}`);
    }

    // Obtener la evaluación completa con todas las relaciones
    const fullAssessment = await this.getAssessment(savedAssessment.id);
```

- [ ] **Step 3: Compilar**

No existe ningún test unitario de `createAssessment` en este repo (ningún fichero lo cubre hoy — confirmado por búsqueda), y su orquestación completa (validación de criterios, cálculo de puntuación vía `rubricUtilsService`, notificaciones a familias) requiere mockear más de 10 repos para instanciar el servicio de forma aislada. Escribir un test que reimplemente el fragmento del hook SIN llamar al método real daría una falsa sensación de cobertura (pasaría aunque el cableado real estuviera mal hecho). Por eso, igual que con `gradeSubmissionWithRubric`/`gradeExamStudentWithRubric` en Task 4, la verificación de este hook es el compilador + el Step 5 manual de Task 7 (que califica una actividad con rúbrica y comprueba que los saberes quedan marcados).

```bash
cd backend && npx tsc --noEmit
```

Expected: compila sin errores.

- [ ] **Step 4: Commit**

```bash
git add backend/src/modules/activities/services/rubrics.service.ts
git commit -m "feat(saberes): enganchar auto-evaluación en RubricsService.createAssessment (rúbrica de Actividades)"
```

---

### Task 7: Deploy backend + verificación end-to-end (FASE D / no-regresión)

**Files:**
- Ninguno (solo deploy y verificación).

**Interfaces:**
- Consumes: Tasks 1-6 completas y desplegadas.

- [ ] **Step 1: Ejecutar toda la suite de backend antes de desplegar**

```bash
cd backend && npm run test 2>&1 | tail -60
```

Expected: 0 tests fallidos (los nuevos de las Tasks 2-6 y todos los preexistentes).

- [ ] **Step 2: Deploy backend**

```bash
cd /opt/mw-panel && ./ultra-fast-rebuild.sh
```

- [ ] **Step 3: Verificar que el build realmente contiene los cambios (el script puede reportar éxito con build fallado)**

```bash
docker exec mw-panel-backend-prod ls /app/dist/modules/criterion-assessment/services/ | grep -i saber-auto-evaluation
docker exec mw-panel-backend-prod ls /app/dist/modules/criterion-assessment/services/ | grep -i work-basic-knowledge-assessment
docker logs mw-panel-backend-prod --tail 200 | grep -i "Mapped\|Nest application successfully started\|Error"
```

Expected: ambos ficheros `.js` compilados presentes; logs sin errores de arranque; rutas mapeadas normalmente.

- [ ] **Step 4: Health check**

```bash
curl -s https://plataforma.mundoworld.school/api/health/status
```

Expected: `{"status":"OK",...}`.

- [ ] **Step 5: Verificación manual end-to-end (calificar un trabajo real)**

1. Como profesor, entrar en el Cuaderno, abrir un trabajo (tarea o actividad) con rúbrica y con saberes ya etiquetados (tanto a nivel de trabajo completo como, si existe, a nivel de algún criterio de la rúbrica — Sub-proyecto 1).
2. Calificar al alumno con la rúbrica.
3. Abrir la celda de saberes de ese alumno para ese trabajo (`WorkSaberDrawer`) y confirmar que los saberes aparecen YA marcados automáticamente, sin haber tocado nada a mano.
4. Marcar uno de esos saberes a mano con un valor distinto y guardar.
5. Volver a calificar el mismo trabajo (cambiando la nota) y confirmar que la marca manual del paso 4 NO cambia, mientras que los demás saberes (sin marca manual) SÍ se actualizan según la nueva calificación.
6. Repetir un ciclo básico (calificar → comprobar saberes marcados) con una tarea numérica simple (sin rúbrica) y con una actividad de tipo emoji, para cubrir los 7 puntos de enganche.

- [ ] **Step 6: Actualizar la memoria del proyecto**

Actualizar `project_saberes_auto_evaluacion_futuro.md` en el sistema de memoria: marcar el Sub-proyecto 2 como completo y desplegado, con la fecha y el build.
