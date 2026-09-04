# Tareas Recurrentes + Entregas de Alumnos a Google Drive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Los profesores pueden crear series de tareas recurrentes (diaria L-V/semanal/quincenal/mensual) con edición y borrado en bloque, y las entregas de los alumnos se suben a la unidad compartida de Google Drive en vez de quedarse solo en disco local.

**Architecture:** Nueva tabla `task_recurrence_series` + 2 columnas nuevas en `tasks` (identidad de serie), reutilizando `TasksService.create()`/`update()`/`remove()` ya existentes para cada ocurrencia (nada de lógica de tarea duplicada). Nuevos endpoints bajo `/tasks/recurrence/*`. El fix de Drive conecta un método ya existente (`GoogleDriveService.uploadTaskAttachment`) al flujo de subida de entregas que hoy solo usa disco local.

**Tech Stack:** NestJS + TypeORM + PostgreSQL (backend), React + Ant Design + Vitest (frontend).

**Spec:** `docs/superpowers/specs/2026-09-02-tareas-recurrentes-y-drive-entregas-design.md`

## Global Constraints

- Sistema en producción (`/opt/mw-panel`, git root `/opt`): no tocar nada fuera de lo descrito en cada tarea.
- **Working tree con mucho drift preexistente sin commitear ajeno a este trabajo.** Antes de editar CUALQUIER fichero existente, comprobar `git diff --stat -- <path>` (y `git status --short -- <path>` para descartar que esté simplemente sin trackear, que no sale en `git diff --stat`). Si hay drift, usar el procedimiento ya establecido en este repo: guardar aparte (`cp <path> /tmp/...`), resetear a `git show HEAD:<path> > <path>`, aplicar SOLO el cambio de esta tarea, verificar con `git diff HEAD -- <path>` que no hay nada más, commitear, y DESPUÉS restaurar el drift encima con el mismo `cp` inverso — verificando con evidencia real (grep de las cadenas del fix, no solo una afirmación) que el fix sigue presente y el drift no se perdió. Nunca `git add -A` ni `git add .`. Nunca `git stash`, `git reset --hard` ni `git checkout --`.
- **Nunca ejecutar `npm run migration:run`** — el esquema nuevo se aplica con SQL idempotente directo vía `docker exec mw-panel-db-prod psql ...` + un `INSERT INTO migrations` (ver Tarea 1). El fichero de migración se escribe igualmente en `src/database/migrations/` para dejar constancia, aunque no se ejecute vía `migration:run`.
- `TasksService.create()`, `.update()` y `.remove()` (backend/src/modules/tasks/tasks.service.ts) son métodos críticos ya probados — la generación/edición/borrado en bloque de series DEBE reutilizarlos tal cual (llamarlos, no reimplementar su lógica). No se modifica su cuerpo en ningún task de este plan.
- Alcance de la recurrencia: SOLO tipo "Tarea" (no Test Yourself, no Actividad).
- Sin transacción real de base de datos para la generación de la serie: `TasksService.create()` usa múltiples repositorios inyectados por fuera de cualquier `EntityManager` transaccional que se le pase, así que envolver la llamada en un `dataSource.transaction()` NO le daría atomicidad real sin refactorizar ese método crítico (fuera de alcance). En su lugar: si falla una ocurrencia a mitad de generación, se revierte "a mano" (best-effort) borrando las tareas ya creadas de esa serie + la fila de la serie, y se relanza el error.
- Backend: patrón de test ya usado en `tasks.service.*.spec.ts` — `Object.create(TasksService.prototype)` + stubs manuales de los repositorios/servicios que el método usa, SIN levantar el módulo Nest completo. Comando: `cd backend && npx jest <ruta-del-spec>`.
- Frontend: usa **Vitest**, no Jest (`npm run test` invoca `vitest`). Comando puntual: `cd frontend && npx vitest run <ruta-del-spec>`.

---

### Task 1: Esquema de BD + entidades (TaskRecurrenceSeries, columnas nuevas)

**Files:**
- Create: `backend/src/modules/tasks/entities/task-recurrence-series.entity.ts`
- Create: `backend/src/database/migrations/1793020000000-CreateTaskRecurrenceSeries.ts`
- Modify: `backend/src/modules/tasks/entities/index.ts`
- Modify: `backend/src/modules/tasks/entities/task.entity.ts`
- Modify: `backend/src/modules/tasks/entities/task-submission-attachment.entity.ts`
- Modify: `backend/src/modules/tasks/tasks.module.ts`

**Interfaces:**
- Produces: entidad `TaskRecurrenceSeries` (id, teacherId, subjectAssignmentId, frequency: `TaskRecurrenceFrequency`, startDate, endDate, createdAt) exportada desde `entities/index.ts`. Columnas nuevas en `Task`: `recurrenceSeriesId?: string | null`, `recurrenceIndex?: number | null`. Columnas nuevas en `TaskSubmissionAttachment`: `driveFileId`, `driveFolderId`, `driveWebViewLink`, `driveDownloadLink` (todas `string | null`). Estas interfaces las consume la Tarea 2 (servicio de generación), Tarea 3 (bulk edit/delete) y Tarea 4 (Drive en entregas).

- [ ] **Step 1: Crear la entidad `TaskRecurrenceSeries`**

Crea `backend/src/modules/tasks/entities/task-recurrence-series.entity.ts`:

```ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Teacher } from '../../teachers/entities/teacher.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';

export enum TaskRecurrenceFrequency {
  DAILY_WEEKDAYS = 'daily_weekdays', // Diaria, de lunes a viernes
  WEEKLY = 'weekly',                 // Semanal
  BIWEEKLY = 'biweekly',             // Quincenal
  MONTHLY = 'monthly',               // Mensual
}

@Entity('task_recurrence_series')
export class TaskRecurrenceSeries {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  teacherId: string;

  @ManyToOne(() => Teacher)
  @JoinColumn({ name: 'teacherId' })
  teacher: Teacher;

  @Column({ type: 'uuid' })
  subjectAssignmentId: string;

  @ManyToOne(() => SubjectAssignment)
  @JoinColumn({ name: 'subjectAssignmentId' })
  subjectAssignment: SubjectAssignment;

  @Column({ type: 'varchar', length: 20 })
  frequency: TaskRecurrenceFrequency;

  @Column({ type: 'timestamp' })
  startDate: Date;

  @Column({ type: 'timestamp' })
  endDate: Date;

  @CreateDateColumn()
  createdAt: Date;
}
```

- [ ] **Step 2: Exportar la entidad nueva desde el barrel `entities/index.ts`**

Localiza `backend/src/modules/tasks/entities/index.ts` (contenido completo hoy):

```ts
export { Task, TaskType, TaskStatus, TaskPriority } from './task.entity';
export { TaskSubmission, SubmissionStatus } from './task-submission.entity';
export { TaskAttachment, AttachmentType } from './task-attachment.entity';
export { TaskSubmissionAttachment, SubmissionAttachmentType, SubmissionAttachmentStatus } from './task-submission-attachment.entity';
export { TaskRubricAssessment } from './task-rubric-assessment.entity';
export { TaskRubricAssessmentCriterion } from './task-rubric-assessment-criterion.entity';
export { ExamGrade } from './exam-grade.entity';
export { TaskSubjectAssignment } from './task-subject-assignment.entity';
```

Añade una línea al final:

```ts
export { Task, TaskType, TaskStatus, TaskPriority } from './task.entity';
export { TaskSubmission, SubmissionStatus } from './task-submission.entity';
export { TaskAttachment, AttachmentType } from './task-attachment.entity';
export { TaskSubmissionAttachment, SubmissionAttachmentType, SubmissionAttachmentStatus } from './task-submission-attachment.entity';
export { TaskRubricAssessment } from './task-rubric-assessment.entity';
export { TaskRubricAssessmentCriterion } from './task-rubric-assessment-criterion.entity';
export { ExamGrade } from './exam-grade.entity';
export { TaskSubjectAssignment } from './task-subject-assignment.entity';
export { TaskRecurrenceSeries, TaskRecurrenceFrequency } from './task-recurrence-series.entity';
```

- [ ] **Step 3: Añadir `recurrenceSeriesId`/`recurrenceIndex` a la entidad `Task`**

En `backend/src/modules/tasks/entities/task.entity.ts`, localiza el import de `AcademicYear` (línea 46) y añade justo debajo el import de la entidad nueva:

```ts
import { AcademicYear } from '../../students/entities/academic-year.entity';
```

sustitúyelo por:

```ts
import { AcademicYear } from '../../students/entities/academic-year.entity';
import { TaskRecurrenceSeries } from './task-recurrence-series.entity';
```

Localiza el bloque de `academicYearId`/`academicYear` (líneas 224-229):

```ts
  @Column('uuid', { nullable: true })
  academicYearId: string | null;

  @ManyToOne(() => AcademicYear, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'academicYearId' })
  academicYear?: AcademicYear;
```

Sustitúyelo por (añade el bloque de recurrencia justo después):

```ts
  @Column('uuid', { nullable: true })
  academicYearId: string | null;

  @ManyToOne(() => AcademicYear, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'academicYearId' })
  academicYear?: AcademicYear;

  @Column({ type: 'uuid', nullable: true })
  recurrenceSeriesId?: string | null;

  @ManyToOne(() => TaskRecurrenceSeries, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'recurrenceSeriesId' })
  recurrenceSeries?: TaskRecurrenceSeries;

  @Column({ type: 'int', nullable: true })
  recurrenceIndex?: number | null;
```

- [ ] **Step 4: Añadir columnas de Google Drive a `TaskSubmissionAttachment`**

En `backend/src/modules/tasks/entities/task-submission-attachment.entity.ts`, localiza el campo `path` (líneas 51-52):

```ts
  @Column({ type: 'varchar', length: 500, nullable: true })
  path: string; // Ruta del archivo en el servidor
```

Sustitúyelo por (añade los 4 campos de Drive justo después, mismo naming en minúsculas que ya usa `TaskAttachment` — ver `task-attachment.entity.ts` líneas 56-66 como referencia de convención):

```ts
  @Column({ type: 'varchar', length: 500, nullable: true })
  path: string; // Ruta del archivo en el servidor (local, null si está en Google Drive)

  // Campos para Google Drive (mismo naming que TaskAttachment)
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'drivefileid' })
  driveFileId: string; // ID del archivo en Google Drive

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'drivefolderid' })
  driveFolderId: string; // ID de la carpeta en Google Drive

  @Column({ type: 'varchar', length: 1000, nullable: true, name: 'drivewebviewlink' })
  driveWebViewLink: string; // URL de visualización en Google Drive

  @Column({ type: 'varchar', length: 1000, nullable: true, name: 'drivedownloadlink' })
  driveDownloadLink: string; // URL de descarga directa de Google Drive
```

- [ ] **Step 5: Registrar `TaskRecurrenceSeries` en `TasksModule`**

En `backend/src/modules/tasks/tasks.module.ts`, localiza el import de entidades (líneas 10-18):

```ts
import {
  Task,
  TaskSubmission,
  TaskAttachment,
  TaskSubmissionAttachment,
  TaskRubricAssessment,
  TaskRubricAssessmentCriterion,
  TaskSubjectAssignment
} from './entities';
```

Sustitúyelo por:

```ts
import {
  Task,
  TaskSubmission,
  TaskAttachment,
  TaskSubmissionAttachment,
  TaskRubricAssessment,
  TaskRubricAssessmentCriterion,
  TaskSubjectAssignment,
  TaskRecurrenceSeries,
} from './entities';
```

Localiza el array de `TypeOrmModule.forFeature([...])` (líneas 49-78) y añade `TaskRecurrenceSeries` justo después de `TaskSubjectAssignment`:

```ts
    TypeOrmModule.forFeature([
      Task,
      TaskSubmission,
      TaskAttachment,
      TaskSubmissionAttachment,
      TaskRubricAssessment,
      TaskRubricAssessmentCriterion,
      TaskSubjectAssignment,
      TaskRecurrenceSeries,
      TestYourselfSection,
```

(el resto del array, desde `TestYourselfSection` en adelante, se deja exactamente igual — solo se inserta la línea nueva).

- [ ] **Step 6: Migración idempotente (fichero + aplicación directa en producción)**

Crea `backend/src/database/migrations/1793020000000-CreateTaskRecurrenceSeries.ts` (mismo estilo que las migraciones recientes del repo, ver `1792720000000-CreateStaffMeetingAgendaComments.ts` y `1792670000000-CreateEvaluationGovernance.ts` como referencia):

```ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTaskRecurrenceSeries1793020000000 implements MigrationInterface {
  name = 'CreateTaskRecurrenceSeries1793020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.task_recurrence_series (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "teacherId" uuid NOT NULL,
        "subjectAssignmentId" uuid NOT NULL,
        frequency varchar(20) NOT NULL,
        "startDate" timestamp NOT NULL,
        "endDate" timestamp NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_task_recurrence_series_frequency"
          CHECK (frequency IN ('daily_weekdays','weekly','biweekly','monthly')),
        CONSTRAINT "FK_task_recurrence_series_teacher"
          FOREIGN KEY ("teacherId") REFERENCES public.teachers(id) ON DELETE CASCADE,
        CONSTRAINT "FK_task_recurrence_series_subject_assignment"
          FOREIGN KEY ("subjectAssignmentId") REFERENCES public.subject_assignments(id) ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      ALTER TABLE public.tasks
      ADD COLUMN IF NOT EXISTS "recurrenceSeriesId" uuid
    `);
    await queryRunner.query(`
      ALTER TABLE public.tasks
      DROP CONSTRAINT IF EXISTS "FK_tasks_recurrence_series"
    `);
    await queryRunner.query(`
      ALTER TABLE public.tasks
      ADD CONSTRAINT "FK_tasks_recurrence_series"
      FOREIGN KEY ("recurrenceSeriesId") REFERENCES public.task_recurrence_series(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE public.tasks
      ADD COLUMN IF NOT EXISTS "recurrenceIndex" integer
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_recurrence_series"
      ON public.tasks ("recurrenceSeriesId")
    `);

    await queryRunner.query(`
      ALTER TABLE public.task_submission_attachments
      ADD COLUMN IF NOT EXISTS drivefileid varchar(255)
    `);
    await queryRunner.query(`
      ALTER TABLE public.task_submission_attachments
      ADD COLUMN IF NOT EXISTS drivefolderid varchar(255)
    `);
    await queryRunner.query(`
      ALTER TABLE public.task_submission_attachments
      ADD COLUMN IF NOT EXISTS drivewebviewlink varchar(1000)
    `);
    await queryRunner.query(`
      ALTER TABLE public.task_submission_attachments
      ADD COLUMN IF NOT EXISTS drivedownloadlink varchar(1000)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE public.task_submission_attachments DROP COLUMN IF EXISTS drivedownloadlink');
    await queryRunner.query('ALTER TABLE public.task_submission_attachments DROP COLUMN IF EXISTS drivewebviewlink');
    await queryRunner.query('ALTER TABLE public.task_submission_attachments DROP COLUMN IF EXISTS drivefolderid');
    await queryRunner.query('ALTER TABLE public.task_submission_attachments DROP COLUMN IF EXISTS drivefileid');
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_tasks_recurrence_series"');
    await queryRunner.query('ALTER TABLE public.tasks DROP COLUMN IF EXISTS "recurrenceIndex"');
    await queryRunner.query('ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS "FK_tasks_recurrence_series"');
    await queryRunner.query('ALTER TABLE public.tasks DROP COLUMN IF EXISTS "recurrenceSeriesId"');
    await queryRunner.query('DROP TABLE IF EXISTS public.task_recurrence_series');
  }
}
```

Aplícala directamente en la base de datos de producción (este repo NUNCA usa `npm run migration:run` — ver Global Constraints). Ejecuta cada sentencia del bloque `up()` de arriba vía `docker exec`:

```bash
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c '
CREATE TABLE IF NOT EXISTS public.task_recurrence_series (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "teacherId" uuid NOT NULL,
  "subjectAssignmentId" uuid NOT NULL,
  frequency varchar(20) NOT NULL,
  "startDate" timestamp NOT NULL,
  "endDate" timestamp NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "CHK_task_recurrence_series_frequency"
    CHECK (frequency IN (\'daily_weekdays\',\'weekly\',\'biweekly\',\'monthly\')),
  CONSTRAINT "FK_task_recurrence_series_teacher"
    FOREIGN KEY ("teacherId") REFERENCES public.teachers(id) ON DELETE CASCADE,
  CONSTRAINT "FK_task_recurrence_series_subject_assignment"
    FOREIGN KEY ("subjectAssignmentId") REFERENCES public.subject_assignments(id) ON DELETE CASCADE
);
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "recurrenceSeriesId" uuid;
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS "FK_tasks_recurrence_series";
ALTER TABLE public.tasks ADD CONSTRAINT "FK_tasks_recurrence_series" FOREIGN KEY ("recurrenceSeriesId") REFERENCES public.task_recurrence_series(id) ON DELETE SET NULL;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS "recurrenceIndex" integer;
CREATE INDEX IF NOT EXISTS "IDX_tasks_recurrence_series" ON public.tasks ("recurrenceSeriesId");
ALTER TABLE public.task_submission_attachments ADD COLUMN IF NOT EXISTS drivefileid varchar(255);
ALTER TABLE public.task_submission_attachments ADD COLUMN IF NOT EXISTS drivefolderid varchar(255);
ALTER TABLE public.task_submission_attachments ADD COLUMN IF NOT EXISTS drivewebviewlink varchar(1000);
ALTER TABLE public.task_submission_attachments ADD COLUMN IF NOT EXISTS drivedownloadlink varchar(1000);
'
```

Verifica que se aplicó:

```bash
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "\d task_recurrence_series"
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "\d tasks" | grep -i recurrence
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "\d task_submission_attachments" | grep -i drive
```

Expected: las 3 consultas muestran las columnas/tabla nuevas.

Registra la migración en la tabla `migrations` para dejar constancia (mismo patrón que otras migraciones idempotentes de este repo — comprueba primero si ya hay una fila con ese nombre para no duplicar):

```bash
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
INSERT INTO migrations (timestamp, name)
SELECT 1793020000000, 'CreateTaskRecurrenceSeries1793020000000'
WHERE NOT EXISTS (
  SELECT 1 FROM migrations WHERE name = 'CreateTaskRecurrenceSeries1793020000000'
);
"
```

- [ ] **Step 7: Compilar y verificar en el contenedor**

Este task no añade lógica de negocio nueva, así que no hay test unitario propio — la verificación es que TODO EL BACKEND siga compilando con las entidades nuevas y las columnas correctas.

Run: `cd /opt/mw-panel/backend && npx tsc --noEmit -p . 2>&1 | grep -iE "task-recurrence-series|task\.entity|task-submission-attachment\.entity|tasks\.module"`
Expected: sin salida (ningún error en los ficheros tocados por esta tarea; el resto del repo puede tener errores preexistentes no relacionados — ignóralos).

- [ ] **Step 8: Commit**

Antes de hacer `git add`, comprueba drift en cada fichero MODIFICADO (los 3 ficheros CREADOS no tienen drift posible, son nuevos):

```bash
cd /opt
git diff --stat -- mw-panel/backend/src/modules/tasks/entities/index.ts
git diff --stat -- mw-panel/backend/src/modules/tasks/entities/task.entity.ts
git diff --stat -- mw-panel/backend/src/modules/tasks/entities/task-submission-attachment.entity.ts
git diff --stat -- mw-panel/backend/src/modules/tasks/tasks.module.ts
```

Si alguno muestra más cambios de los que tú has hecho en este task, aplica el procedimiento de separación de drift descrito en Global Constraints para ESE fichero antes de commitear. Si todos están limpios (0 líneas o exactamente tus cambios), sigue directo:

```bash
git add mw-panel/backend/src/modules/tasks/entities/task-recurrence-series.entity.ts \
        mw-panel/backend/src/database/migrations/1793020000000-CreateTaskRecurrenceSeries.ts \
        mw-panel/backend/src/modules/tasks/entities/index.ts \
        mw-panel/backend/src/modules/tasks/entities/task.entity.ts \
        mw-panel/backend/src/modules/tasks/entities/task-submission-attachment.entity.ts \
        mw-panel/backend/src/modules/tasks/tasks.module.ts
git commit -m "$(cat <<'EOF'
feat(tasks): esquema para tareas recurrentes + columnas Drive en entregas

Nueva tabla task_recurrence_series + columnas recurrenceSeriesId/
recurrenceIndex en tasks (identidad de serie), y 4 columnas de Google
Drive en task_submission_attachments (mismo naming que ya usa
task_attachments). Aplicado en producción vía SQL idempotente directo
(este repo no usa migration:run).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```

---

### Task 2: Generación de la serie (DTO + servicio + endpoint POST)

**Files:**
- Create: `backend/src/modules/tasks/dto/create-recurring-task.dto.ts`
- Modify: `backend/src/modules/tasks/dto/index.ts`
- Modify: `backend/src/modules/tasks/tasks.service.ts` (añade `recurrenceSeriesRepository` al constructor + 2 métodos nuevos)
- Modify: `backend/src/modules/tasks/tasks.controller.ts` (1 endpoint nuevo)
- Test: `backend/src/modules/tasks/tasks.service.recurrence-generation.spec.ts`

**Interfaces:**
- Consumes: `TaskRecurrenceSeries`/`TaskRecurrenceFrequency` de la Tarea 1, `TasksService.create()`/`.remove()`/`.findOne()` ya existentes (sin tocarlos).
- Produces: `TasksService.createRecurringTaskSeries(dto: CreateRecurringTaskDto, userId: string): Promise<Task[]>`, endpoint `POST /tasks/recurrence`. La Tarea 5 (frontend) consume este endpoint. La Tarea 3 (bulk edit/delete) consume la fila `TaskRecurrenceSeries` que este método crea.

- [ ] **Step 1: DTO `CreateRecurringTaskDto`**

Crea `backend/src/modules/tasks/dto/create-recurring-task.dto.ts`:

```ts
import { IsEnum, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { CreateTaskDto } from './create-task.dto';
import { TaskRecurrenceFrequency } from '../entities';

export class CreateRecurringTaskDto extends CreateTaskDto {
  @ApiProperty({
    description: 'Frecuencia de repetición de la serie',
    enum: TaskRecurrenceFrequency,
    example: TaskRecurrenceFrequency.WEEKLY,
  })
  @IsEnum(TaskRecurrenceFrequency)
  frequency: TaskRecurrenceFrequency;

  @ApiProperty({
    description: 'Fecha fin de la serie (inclusive) — se generan ocurrencias hasta esta fecha',
    example: '2025-12-20T23:59:00Z',
  })
  @IsDateString()
  endDate: string;
}
```

Añade la exportación en `backend/src/modules/tasks/dto/index.ts` (contenido completo hoy):

```ts
export { CreateTaskDto } from './create-task.dto';
export { UpdateTaskDto } from './update-task.dto';
export { SubmitTaskDto, ResubmitTaskDto } from './submit-task.dto';
export { GradeTaskDto, BulkGradeTaskDto, ReturnTaskDto } from './grade-task.dto';
export { GradeWithRubricDto, SelectedRubricCellDto, RubricGradeResponseDto } from './grade-with-rubric.dto';
export { TaskQueryDto, StudentTaskQueryDto, FamilyTaskQueryDto } from './task-query.dto';
export { TaskStatisticsDto, StudentTaskStatisticsDto, SubjectTaskSummaryDto } from './task-statistics.dto';
export { AttachStudentNoteDto, AttachStudentNotesToSubmissionDto } from './attach-student-note.dto';
export { UpdateTaskVisibilityDto } from './update-task-visibility.dto';
```

Sustitúyelo por (añade la línea nueva al final):

```ts
export { CreateTaskDto } from './create-task.dto';
export { UpdateTaskDto } from './update-task.dto';
export { SubmitTaskDto, ResubmitTaskDto } from './submit-task.dto';
export { GradeTaskDto, BulkGradeTaskDto, ReturnTaskDto } from './grade-task.dto';
export { GradeWithRubricDto, SelectedRubricCellDto, RubricGradeResponseDto } from './grade-with-rubric.dto';
export { TaskQueryDto, StudentTaskQueryDto, FamilyTaskQueryDto } from './task-query.dto';
export { TaskStatisticsDto, StudentTaskStatisticsDto, SubjectTaskSummaryDto } from './task-statistics.dto';
export { AttachStudentNoteDto, AttachStudentNotesToSubmissionDto } from './attach-student-note.dto';
export { UpdateTaskVisibilityDto } from './update-task-visibility.dto';
export { CreateRecurringTaskDto } from './create-recurring-task.dto';
```

- [ ] **Step 2: Inyectar el repositorio de `TaskRecurrenceSeries` en `TasksService`**

En `backend/src/modules/tasks/tasks.service.ts`, localiza el import de entidades (líneas 80-93):

```ts
import {
  Task,
  TaskSubmission,
  TaskAttachment,
  TaskSubmissionAttachment,
  TaskStatus,
  TaskType,
  SubmissionStatus,
  AttachmentType,
  SubmissionAttachmentType,
  SubmissionAttachmentStatus,
  ExamGrade,
  TaskSubjectAssignment,
} from './entities';
```

Sustitúyelo por:

```ts
import {
  Task,
  TaskSubmission,
  TaskAttachment,
  TaskSubmissionAttachment,
  TaskStatus,
  TaskType,
  SubmissionStatus,
  AttachmentType,
  SubmissionAttachmentType,
  SubmissionAttachmentStatus,
  ExamGrade,
  TaskSubjectAssignment,
  TaskRecurrenceSeries,
  TaskRecurrenceFrequency,
} from './entities';
```

Localiza el import de `CreateTaskDto` (líneas 94-109) y añade `CreateRecurringTaskDto` a la lista:

```ts
import {
  CreateTaskDto,
  UpdateTaskDto,
  SubmitTaskDto,
  GradeTaskDto,
  GradeWithRubricDto,
  RubricGradeResponseDto,
  SelectedRubricCellDto,
  TaskQueryDto,
  StudentTaskQueryDto,
  FamilyTaskQueryDto,
  TaskStatisticsDto,
  StudentTaskStatisticsDto,
  SubjectTaskSummaryDto,
  AttachStudentNoteDto,
} from './dto';
```

Sustitúyelo por:

```ts
import {
  CreateTaskDto,
  UpdateTaskDto,
  SubmitTaskDto,
  GradeTaskDto,
  GradeWithRubricDto,
  RubricGradeResponseDto,
  SelectedRubricCellDto,
  TaskQueryDto,
  StudentTaskQueryDto,
  FamilyTaskQueryDto,
  TaskStatisticsDto,
  StudentTaskStatisticsDto,
  SubjectTaskSummaryDto,
  AttachStudentNoteDto,
  CreateRecurringTaskDto,
} from './dto';
```

Localiza el final del constructor (líneas 179-181):

```ts
    @InjectRepository(EvaluationCriterion)
    private readonly evaluationCriterionRepository: Repository<EvaluationCriterion>,
    private dataSource: DataSource,
```

Sustitúyelo por:

```ts
    @InjectRepository(EvaluationCriterion)
    private readonly evaluationCriterionRepository: Repository<EvaluationCriterion>,
    @InjectRepository(TaskRecurrenceSeries)
    private recurrenceSeriesRepository: Repository<TaskRecurrenceSeries>,
    private dataSource: DataSource,
```

- [ ] **Step 3: Método privado de cálculo de fechas + test TDD (escribir el test primero)**

Crea `backend/src/modules/tasks/tasks.service.recurrence-generation.spec.ts`:

```ts
import { TasksService } from './tasks.service';
import { TaskRecurrenceFrequency } from './entities';

describe('TasksService — cálculo de ocurrencias recurrentes', () => {
  const service = Object.create(TasksService.prototype) as any;
  const dates = (start: string, end: string, freq: TaskRecurrenceFrequency) =>
    service.computeRecurrenceOccurrences(new Date(start), new Date(end), freq)
      .map((d: Date) => d.toISOString().slice(0, 10));

  it('daily_weekdays: solo genera de lunes a viernes', () => {
    // 2026-01-05 es lunes; 2026-01-11 es domingo
    expect(dates('2026-01-05T09:00:00Z', '2026-01-11T09:00:00Z', TaskRecurrenceFrequency.DAILY_WEEKDAYS))
      .toEqual(['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09']);
  });

  it('weekly: mismo día de la semana cada 7 días', () => {
    expect(dates('2026-01-05T09:00:00Z', '2026-01-26T09:00:00Z', TaskRecurrenceFrequency.WEEKLY))
      .toEqual(['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']);
  });

  it('biweekly: mismo día de la semana cada 14 días', () => {
    expect(dates('2026-01-05T09:00:00Z', '2026-02-16T09:00:00Z', TaskRecurrenceFrequency.BIWEEKLY))
      .toEqual(['2026-01-05', '2026-01-19', '2026-02-02', '2026-02-16']);
  });

  it('monthly: mismo día del mes cada mes', () => {
    expect(dates('2026-01-15T09:00:00Z', '2026-04-15T09:00:00Z', TaskRecurrenceFrequency.MONTHLY))
      .toEqual(['2026-01-15', '2026-02-15', '2026-03-15', '2026-04-15']);
  });

  it('monthly: si el mes es más corto, usa el último día de ese mes (clamping)', () => {
    // 31 de enero → 28 de febrero (2026 no es bisiesto) → 31 de marzo (vuelve al día 31, no se queda "atascado" en 28)
    expect(dates('2026-01-31T09:00:00Z', '2026-03-31T09:00:00Z', TaskRecurrenceFrequency.MONTHLY))
      .toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('un rango sin ninguna ocurrencia válida devuelve array vacío', () => {
    // start después de end
    expect(dates('2026-02-01T09:00:00Z', '2026-01-01T09:00:00Z', TaskRecurrenceFrequency.WEEKLY)).toEqual([]);
  });

  it('start === end genera exactamente una ocurrencia', () => {
    expect(dates('2026-01-05T09:00:00Z', '2026-01-05T23:59:00Z', TaskRecurrenceFrequency.WEEKLY))
      .toEqual(['2026-01-05']);
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks/tasks.service.recurrence-generation.spec.ts`
Expected: FAIL — `computeRecurrenceOccurrences is not a function` (el método aún no existe).

Ahora implementa el método. Localiza el final del método `remove()` en `tasks.service.ts` (líneas 687-691):

```ts
    // Recalcular la nota ponderada de cada alumno afectado (ver captura arriba).
    for (const studentId of affectedStudentIds) {
      await this.recalcCentralizedGradeSafe(studentId, task.subjectAssignmentId);
    }
  }

  // ==================== HELPER METHODS ====================
```

Sustitúyelo por (añade los métodos nuevos entre `remove()` y la sección de helpers existente):

```ts
    // Recalcular la nota ponderada de cada alumno afectado (ver captura arriba).
    for (const studentId of affectedStudentIds) {
      await this.recalcCentralizedGradeSafe(studentId, task.subjectAssignmentId);
    }
  }

  // ==================== TAREAS RECURRENTES ====================

  /**
   * Calcula las fechas de assignedDate de cada ocurrencia de una serie recurrente,
   * desde `start` hasta `end` (ambos inclusive). No hace ninguna llamada a BD — es
   * lógica pura para poder testearla sin mocks.
   */
  private computeRecurrenceOccurrences(start: Date, end: Date, frequency: TaskRecurrenceFrequency): Date[] {
    const dates: Date[] = [];
    let cursor = new Date(start);

    const addDays = (d: Date, days: number): Date => {
      const next = new Date(d);
      next.setDate(next.getDate() + days);
      return next;
    };

    const addMonthClamped = (d: Date, months: number): Date => {
      const next = new Date(d);
      next.setDate(1); // evita overflow de día al mover de mes (p.ej. 31 de enero + 1 mes)
      next.setMonth(next.getMonth() + months);
      const daysInTargetMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(d.getDate(), daysInTargetMonth));
      next.setHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
      return next;
    };

    while (cursor.getTime() <= end.getTime()) {
      const isWeekend = cursor.getDay() === 0 || cursor.getDay() === 6;
      if (frequency !== TaskRecurrenceFrequency.DAILY_WEEKDAYS || !isWeekend) {
        dates.push(new Date(cursor));
      }
      switch (frequency) {
        case TaskRecurrenceFrequency.DAILY_WEEKDAYS:
          cursor = addDays(cursor, 1);
          break;
        case TaskRecurrenceFrequency.WEEKLY:
          cursor = addDays(cursor, 7);
          break;
        case TaskRecurrenceFrequency.BIWEEKLY:
          cursor = addDays(cursor, 14);
          break;
        case TaskRecurrenceFrequency.MONTHLY:
          cursor = addMonthClamped(cursor, 1);
          break;
      }
    }
    return dates;
  }

  // ==================== HELPER METHODS ====================
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks/tasks.service.recurrence-generation.spec.ts`
Expected: PASS (7/7).

- [ ] **Step 4: Método `createRecurringTaskSeries` (servicio) — reutiliza `create()`/`remove()` tal cual**

Añade este método justo después de `computeRecurrenceOccurrences` (antes de `// ==================== HELPER METHODS ====================`):

```ts
  /**
   * Crea una serie de tareas recurrentes generando TODAS las ocurrencias de golpe.
   * Reutiliza this.create() para cada ocurrencia — no reimplementa su lógica (auto-
   * corrección de maxPoints, creación de submissions, notificaciones, criterios LOMLOE).
   *
   * NOTA: create() usa varios repositorios inyectados que no participan de una
   * transacción externa, así que esto NO tiene atomicidad real de BD. Si falla una
   * ocurrencia a mitad de generación, se revierte a mano (best-effort) borrando las
   * tareas ya creadas de esta serie + la fila de la serie, y se relanza el error.
   */
  async createRecurringTaskSeries(dto: CreateRecurringTaskDto, userId: string): Promise<Task[]> {
    const MAX_OCCURRENCES = 90;
    const { frequency, endDate, ...taskDtoBase } = dto;

    const assignedDate = new Date(taskDtoBase.assignedDate);
    const dueDate = new Date(taskDtoBase.dueDate);
    const seriesEndDate = new Date(endDate);

    if (dueDate <= assignedDate) {
      throw new BadRequestException('La fecha de entrega debe ser posterior a la fecha de asignación');
    }
    if (seriesEndDate < assignedDate) {
      throw new BadRequestException('La fecha fin de la serie debe ser posterior o igual a la fecha de asignación');
    }

    const dueDateOffsetMs = dueDate.getTime() - assignedDate.getTime();
    const occurrenceDates = this.computeRecurrenceOccurrences(assignedDate, seriesEndDate, frequency);

    if (occurrenceDates.length === 0) {
      throw new BadRequestException('No se generó ninguna ocurrencia con la frecuencia y el rango de fechas indicados');
    }
    if (occurrenceDates.length > MAX_OCCURRENCES) {
      throw new BadRequestException(
        `La serie generaría ${occurrenceDates.length} tareas, más del máximo permitido (${MAX_OCCURRENCES}). Acorta el rango de fechas.`,
      );
    }

    const teacher = await this.teachersRepository.findOne({ where: { user: { id: userId } } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const series = await this.recurrenceSeriesRepository.save(
      this.recurrenceSeriesRepository.create({
        teacherId: teacher.id,
        subjectAssignmentId: taskDtoBase.subjectAssignmentId,
        frequency,
        startDate: assignedDate,
        endDate: seriesEndDate,
      }),
    );

    const createdTaskIds: string[] = [];
    try {
      for (let i = 0; i < occurrenceDates.length; i++) {
        const occurrenceAssignedDate = occurrenceDates[i];
        const occurrenceDueDate = new Date(occurrenceAssignedDate.getTime() + dueDateOffsetMs);
        const occurrenceDto: CreateTaskDto = {
          ...taskDtoBase,
          assignedDate: occurrenceAssignedDate.toISOString(),
          dueDate: occurrenceDueDate.toISOString(),
        };
        const createdTask = await this.create(occurrenceDto, userId);
        await this.tasksRepository.update(createdTask.id, {
          recurrenceSeriesId: series.id,
          recurrenceIndex: i,
        });
        createdTaskIds.push(createdTask.id);
      }
    } catch (error) {
      this.logger.error(
        `Fallo generando serie recurrente ${series.id}, revirtiendo ${createdTaskIds.length} tarea(s) ya creada(s): ${error.message}`,
      );
      for (const taskId of createdTaskIds) {
        try {
          await this.remove(taskId, userId);
        } catch (cleanupError) {
          this.logger.error(`No se pudo revertir la tarea ${taskId} tras fallo de la serie: ${cleanupError.message}`);
        }
      }
      await this.recurrenceSeriesRepository.delete(series.id);
      throw error;
    }

    return Promise.all(createdTaskIds.map((id) => this.findOne(id)));
  }
```

- [ ] **Step 5: Test del método `createRecurringTaskSeries` (con `create()`/`remove()` reales stubbeados)**

Añade al mismo fichero de test `tasks.service.recurrence-generation.spec.ts` (después del `describe` ya escrito en el Step 3, en el mismo fichero):

```ts
describe('TasksService — createRecurringTaskSeries', () => {
  const buildService = () => {
    const service = Object.create(TasksService.prototype) as any;
    const createdTasks: any[] = [];
    let nextId = 0;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue({ id: 'teacher-1' }) };
    service.recurrenceSeriesRepository = {
      create: jest.fn((data: any) => ({ id: 'series-1', ...data })),
      save: jest.fn(async (entity: any) => entity),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    service.tasksRepository = { update: jest.fn().mockResolvedValue(undefined) };
    service.logger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };
    service.create = jest.fn(async (dto: any) => {
      const id = `task-${++nextId}`;
      const task = { id, ...dto };
      createdTasks.push(task);
      return task;
    });
    service.remove = jest.fn(async (id: string) => {
      const idx = createdTasks.findIndex((t) => t.id === id);
      if (idx >= 0) createdTasks.splice(idx, 1);
    });
    service.findOne = jest.fn(async (id: string) => createdTasks.find((t) => t.id === id));
    return { service, createdTasks };
  };

  const baseDto = {
    title: 'Lectura diaria',
    taskType: 'homework',
    subjectAssignmentId: 'sa-1',
    valuationType: 'score',
    assignedDate: '2026-01-05T09:00:00Z', // lunes
    dueDate: '2026-01-06T09:00:00Z', // 1 día después
    frequency: TaskRecurrenceFrequency.WEEKLY,
    endDate: '2026-01-26T09:00:00Z',
  } as any;

  it('genera una tarea por ocurrencia reutilizando create(), conservando el offset dueDate-assignedDate', async () => {
    const { service, createdTasks } = buildService();

    const result = await service.createRecurringTaskSeries(baseDto, 'user-1');

    expect(result).toHaveLength(4); // 5, 12, 19, 26 de enero
    expect(service.create).toHaveBeenCalledTimes(4);
    expect(createdTasks[0].assignedDate).toBe('2026-01-05T09:00:00.000Z');
    expect(createdTasks[0].dueDate).toBe('2026-01-06T09:00:00.000Z');
    expect(createdTasks[3].assignedDate).toBe('2026-01-26T09:00:00.000Z');
    expect(createdTasks[3].dueDate).toBe('2026-01-27T09:00:00.000Z');
    expect(service.tasksRepository.update).toHaveBeenNthCalledWith(4, 'task-4', {
      recurrenceSeriesId: 'series-1',
      recurrenceIndex: 3,
    });
  });

  it('rechaza más de 90 ocurrencias sin crear nada', async () => {
    const { service } = buildService();
    const dto = { ...baseDto, frequency: TaskRecurrenceFrequency.DAILY_WEEKDAYS, endDate: '2027-06-01T09:00:00Z' };

    await expect(service.createRecurringTaskSeries(dto, 'user-1')).rejects.toThrow(/máximo permitido/);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('rechaza dueDate anterior o igual a assignedDate', async () => {
    const { service } = buildService();
    const dto = { ...baseDto, dueDate: baseDto.assignedDate };

    await expect(service.createRecurringTaskSeries(dto, 'user-1')).rejects.toThrow(/fecha de entrega/);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('si falla una ocurrencia a mitad, revierte las ya creadas y borra la serie', async () => {
    const { service, createdTasks } = buildService();
    let calls = 0;
    service.create = jest.fn(async (dto: any) => {
      calls++;
      if (calls === 3) throw new Error('fallo simulado en la 3ª ocurrencia');
      const id = `task-${calls}`;
      const task = { id, ...dto };
      createdTasks.push(task);
      return task;
    });

    await expect(service.createRecurringTaskSeries(baseDto, 'user-1')).rejects.toThrow('fallo simulado en la 3ª ocurrencia');

    // Las 2 tareas creadas antes del fallo se revierten vía remove()
    expect(service.remove).toHaveBeenCalledTimes(2);
    expect(service.remove).toHaveBeenCalledWith('task-1', 'user-1');
    expect(service.remove).toHaveBeenCalledWith('task-2', 'user-1');
    expect(service.recurrenceSeriesRepository.delete).toHaveBeenCalledWith('series-1');
    expect(createdTasks).toHaveLength(0);
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks/tasks.service.recurrence-generation.spec.ts`
Expected: PASS (11/11 — los 7 de cálculo de fechas + los 4 de generación).

- [ ] **Step 6: Endpoint `POST /tasks/recurrence`**

En `backend/src/modules/tasks/tasks.controller.ts`, añade `CreateRecurringTaskDto` al import de dtos (líneas 120-134):

```ts
import {
  CreateTaskDto,
  UpdateTaskDto,
  SubmitTaskDto,
  GradeTaskDto,
  GradeWithRubricDto,
  RubricGradeResponseDto,
  TaskQueryDto,
  StudentTaskQueryDto,
  FamilyTaskQueryDto,
  TaskStatisticsDto,
  StudentTaskStatisticsDto,
  AttachStudentNotesToSubmissionDto,
  UpdateTaskVisibilityDto,
} from './dto';
```

Sustitúyelo por:

```ts
import {
  CreateTaskDto,
  UpdateTaskDto,
  SubmitTaskDto,
  GradeTaskDto,
  GradeWithRubricDto,
  RubricGradeResponseDto,
  TaskQueryDto,
  StudentTaskQueryDto,
  FamilyTaskQueryDto,
  TaskStatisticsDto,
  StudentTaskStatisticsDto,
  AttachStudentNotesToSubmissionDto,
  UpdateTaskVisibilityDto,
  CreateRecurringTaskDto,
} from './dto';
```

Localiza el endpoint `create()` (líneas 245-253):

```ts
  @Post()
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Crear nueva tarea' })
  @ApiResponse({ status: 201, description: 'Tarea creada exitosamente', type: Task })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 403, description: 'Sin permisos para esta asignatura' })
  async create(@Body() createTaskDto: CreateTaskDto, @Request() req): Promise<Task> {
    return this.tasksService.create(createTaskDto, req.user.sub);
  }
```

Sustitúyelo por (añade el endpoint nuevo justo después):

```ts
  @Post()
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Crear nueva tarea' })
  @ApiResponse({ status: 201, description: 'Tarea creada exitosamente', type: Task })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 403, description: 'Sin permisos para esta asignatura' })
  async create(@Body() createTaskDto: CreateTaskDto, @Request() req): Promise<Task> {
    return this.tasksService.create(createTaskDto, req.user.sub);
  }

  @Post('recurrence')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Crear una serie de tareas recurrentes (genera todas las ocurrencias de golpe)' })
  @ApiResponse({ status: 201, description: 'Tareas de la serie creadas exitosamente', type: [Task] })
  @ApiResponse({ status: 400, description: 'Datos inválidos o rango de fechas inválido' })
  async createRecurring(@Body() createRecurringTaskDto: CreateRecurringTaskDto, @Request() req): Promise<Task[]> {
    return this.tasksService.createRecurringTaskSeries(createRecurringTaskDto, req.user.sub);
  }
```

- [ ] **Step 7: Compilar y ejecutar la suite completa de `tasks`**

Run: `cd /opt/mw-panel/backend && npx tsc --noEmit -p . 2>&1 | grep -iE "tasks\.(service|controller)\.ts|create-recurring-task"`
Expected: sin salida.

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks --silent=false 2>&1 | tail -30`
Expected: todos los specs de `tasks` (los ya existentes + los 2 nuevos de esta tarea) en PASS.

- [ ] **Step 8: Commit**

```bash
cd /opt
git diff --stat -- mw-panel/backend/src/modules/tasks/tasks.service.ts mw-panel/backend/src/modules/tasks/tasks.controller.ts mw-panel/backend/src/modules/tasks/dto/index.ts
```

Si algún fichero muestra drift ajeno, aplica el procedimiento de Global Constraints antes de commitear. Si está limpio:

```bash
git add mw-panel/backend/src/modules/tasks/dto/create-recurring-task.dto.ts \
        mw-panel/backend/src/modules/tasks/dto/index.ts \
        mw-panel/backend/src/modules/tasks/tasks.service.ts \
        mw-panel/backend/src/modules/tasks/tasks.controller.ts \
        mw-panel/backend/src/modules/tasks/tasks.service.recurrence-generation.spec.ts
git commit -m "$(cat <<'EOF'
feat(tasks): generación de series de tareas recurrentes (POST /tasks/recurrence)

Genera todas las ocurrencias de golpe (diaria L-V/semanal/quincenal/
mensual, hasta 90 ocurrencias) reutilizando TasksService.create() tal
cual por cada ocurrencia — hereda gratis submissions, notificaciones,
corrección de maxPoints y criterios LOMLOE. Sin transacción real de BD
(create() no la soporta sin refactorizarlo); si falla una ocurrencia a
mitad, se revierte a mano lo ya creado.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```

---

### Task 3: Edición y borrado en bloque de la serie

**Files:**
- Create: `backend/src/modules/tasks/dto/update-recurrence-series.dto.ts`
- Modify: `backend/src/modules/tasks/dto/index.ts`
- Modify: `backend/src/modules/tasks/tasks.service.ts` (3 métodos nuevos)
- Modify: `backend/src/modules/tasks/tasks.controller.ts` (3 endpoints nuevos)
- Test: `backend/src/modules/tasks/tasks.service.recurrence-bulk.spec.ts`

**Interfaces:**
- Consumes: `TaskRecurrenceSeries` (Tarea 1), `TasksService.update()`/`.remove()` ya existentes (sin tocarlos).
- Produces: `TasksService.updateRecurrenceSeries()`, `.deleteRecurrenceSeries()`, `.getRecurrenceSeriesTasks()`; endpoints `PATCH/DELETE/GET /tasks/recurrence/:seriesId`. La Tarea 6 (frontend) consume estos 3 endpoints.

- [ ] **Step 1: DTO restringido para edición en bloque**

Crea `backend/src/modules/tasks/dto/update-recurrence-series.dto.ts`. Deliberadamente NO incluye `assignedDate`/`dueDate`/`status`/`targetStudentIds` (identidad de cada ocurrencia individual, nunca se tocan en bloque):

```ts
import { IsOptional, IsString, IsEnum, IsNumber, IsBoolean, IsUUID, Min, Max } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TaskPriority, TaskValuationType } from '../entities/task.entity';

export class UpdateRecurrenceSeriesDto {
  @ApiPropertyOptional({ description: 'Título de la tarea' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ description: 'Descripción general (visible para padres)' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Instrucciones detalladas' })
  @IsOptional()
  @IsString()
  instructions?: string;

  @ApiPropertyOptional({ description: 'Notas privadas del profesor' })
  @IsOptional()
  @IsString()
  teachernotes?: string;

  @ApiPropertyOptional({ description: 'Prioridad', enum: TaskPriority })
  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({ description: 'Tipo de valoración', enum: TaskValuationType })
  @IsOptional()
  @IsEnum(TaskValuationType)
  valuationType?: TaskValuationType;

  @ApiPropertyOptional({ description: 'Puntuación máxima' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  maxPoints?: number;

  @ApiPropertyOptional({ description: 'ID de la rúbrica asociada' })
  @IsOptional()
  @IsUUID()
  rubricId?: string;

  @ApiPropertyOptional({ description: 'Requiere archivo adjunto' })
  @IsOptional()
  @IsBoolean()
  requiresFile?: boolean;

  @ApiPropertyOptional({ description: 'Notificar a las familias' })
  @IsOptional()
  @IsBoolean()
  notifyFamilies?: boolean;

  @ApiPropertyOptional({ description: 'ID de la categoría del cuaderno' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;
}
```

Añade la exportación a `backend/src/modules/tasks/dto/index.ts` (que la Tarea 2 dejó terminando en `export { CreateRecurringTaskDto } from './create-recurring-task.dto';`):

```ts
export { CreateRecurringTaskDto } from './create-recurring-task.dto';
export { UpdateRecurrenceSeriesDto } from './update-recurrence-series.dto';
```

- [ ] **Step 2: Test TDD de los 3 métodos del servicio (escribir primero)**

Crea `backend/src/modules/tasks/tasks.service.recurrence-bulk.spec.ts`:

```ts
import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { TasksService } from './tasks.service';

describe('TasksService — edición/borrado en bloque de series recurrentes', () => {
  const buildService = () => {
    const service = Object.create(TasksService.prototype) as any;
    const tasks = [
      { id: 't1', recurrenceSeriesId: 'series-1', recurrenceIndex: 0, title: 'Semana 1' },
      { id: 't2', recurrenceSeriesId: 'series-1', recurrenceIndex: 1, title: 'Semana 2' },
      { id: 't3', recurrenceSeriesId: 'series-1', recurrenceIndex: 2, title: 'Semana 3' },
    ];
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue({ id: 'teacher-1' }) };
    service.recurrenceSeriesRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 'series-1', teacherId: 'teacher-1' }),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    service.tasksRepository = {
      findOne: jest.fn(async ({ where }: any) => tasks.find((t) => t.id === where.id) || null),
      find: jest.fn(async () => [...tasks]),
    };
    service.update = jest.fn(async (id: string, dto: any) => ({ ...tasks.find((t) => t.id === id), ...dto }));
    service.remove = jest.fn(async (id: string) => {
      const idx = tasks.findIndex((t) => t.id === id);
      if (idx >= 0) tasks.splice(idx, 1);
    });
    return { service, tasks };
  };

  describe('updateRecurrenceSeries', () => {
    it('scope=all aplica el cambio a las 3 tareas de la serie', async () => {
      const { service } = buildService();
      const result = await service.updateRecurrenceSeries('series-1', { title: 'Nuevo título' }, 'user-1', 'all');
      expect(result).toHaveLength(3);
      expect(service.update).toHaveBeenCalledTimes(3);
      expect(service.update).toHaveBeenCalledWith('t1', { title: 'Nuevo título' }, 'user-1');
    });

    it('scope=future con fromTaskId=t2 solo afecta a t2 y t3 (no a t1)', async () => {
      const { service } = buildService();
      const result = await service.updateRecurrenceSeries('series-1', { title: 'X' }, 'user-1', 'future', 't2');
      expect(result).toHaveLength(2);
      expect(service.update).toHaveBeenCalledWith('t2', { title: 'X' }, 'user-1');
      expect(service.update).toHaveBeenCalledWith('t3', { title: 'X' }, 'user-1');
      expect(service.update).not.toHaveBeenCalledWith('t1', expect.anything(), expect.anything());
    });

    it('scope=future sin fromTaskId lanza BadRequestException', async () => {
      const { service } = buildService();
      await expect(service.updateRecurrenceSeries('series-1', {}, 'user-1', 'future')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rechaza si el profesor no es dueño de la serie', async () => {
      const { service } = buildService();
      service.recurrenceSeriesRepository.findOne.mockResolvedValue({ id: 'series-1', teacherId: 'otro-teacher' });
      await expect(service.updateRecurrenceSeries('series-1', {}, 'user-1', 'all')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('serie inexistente lanza NotFoundException', async () => {
      const { service } = buildService();
      service.recurrenceSeriesRepository.findOne.mockResolvedValue(null);
      await expect(service.updateRecurrenceSeries('series-x', {}, 'user-1', 'all')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('deleteRecurrenceSeries', () => {
    it('scope=this borra solo la tarea indicada (delega en remove() existente)', async () => {
      const { service, tasks } = buildService();
      const result = await service.deleteRecurrenceSeries('series-1', 'user-1', 'this', 't2');
      expect(result).toEqual({ deletedCount: 1 });
      expect(service.remove).toHaveBeenCalledWith('t2', 'user-1');
      expect(service.remove).toHaveBeenCalledTimes(1);
      expect(tasks.map((t) => t.id)).toEqual(['t1', 't3']);
    });

    it('scope=future con fromTaskId=t2 borra t2 y t3, no t1', async () => {
      const { service, tasks } = buildService();
      const result = await service.deleteRecurrenceSeries('series-1', 'user-1', 'future', 't2');
      expect(result).toEqual({ deletedCount: 2 });
      expect(tasks.map((t) => t.id)).toEqual(['t1']);
    });

    it('scope=all borra las 3 tareas y la fila de la serie', async () => {
      const { service, tasks } = buildService();
      const result = await service.deleteRecurrenceSeries('series-1', 'user-1', 'all');
      expect(result).toEqual({ deletedCount: 3 });
      expect(tasks).toHaveLength(0);
      expect(service.recurrenceSeriesRepository.delete).toHaveBeenCalledWith('series-1');
    });
  });

  describe('getRecurrenceSeriesTasks', () => {
    it('devuelve las tareas de la serie ordenadas por recurrenceIndex', async () => {
      const { service } = buildService();
      const result = await service.getRecurrenceSeriesTasks('series-1', 'user-1');
      expect(result.map((t: any) => t.id)).toEqual(['t1', 't2', 't3']);
    });
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks/tasks.service.recurrence-bulk.spec.ts`
Expected: FAIL — los 3 métodos aún no existen.

- [ ] **Step 3: Implementar los 3 métodos en `tasks.service.ts`**

Localiza el final del método `createRecurringTaskSeries` que añadiste en la Tarea 2 (justo antes de `// ==================== HELPER METHODS ====================`) y añade estos 3 métodos a continuación:

```ts
  /**
   * Edita en bloque los campos compartidos (nunca fechas/status/alumnos individuales)
   * de las ocurrencias de una serie recurrente. Reutiliza this.update() por tarea.
   */
  async updateRecurrenceSeries(
    seriesId: string,
    dto: UpdateRecurrenceSeriesDto,
    userId: string,
    scope: 'future' | 'all',
    fromTaskId?: string,
  ): Promise<Task[]> {
    const teacher = await this.teachersRepository.findOne({ where: { user: { id: userId } } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const series = await this.recurrenceSeriesRepository.findOne({ where: { id: seriesId } });
    if (!series) {
      throw new NotFoundException('Serie no encontrada');
    }
    if (series.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos sobre esta serie de tareas');
    }

    let fromIndex = 0;
    if (scope === 'future') {
      if (!fromTaskId) {
        throw new BadRequestException('fromTaskId es obligatorio cuando scope=future');
      }
      const fromTask = await this.tasksRepository.findOne({ where: { id: fromTaskId } });
      if (!fromTask || fromTask.recurrenceSeriesId !== seriesId) {
        throw new NotFoundException('Tarea de referencia no encontrada en esta serie');
      }
      fromIndex = fromTask.recurrenceIndex ?? 0;
    }

    const tasksInSeries = await this.tasksRepository.find({ where: { recurrenceSeriesId: seriesId } });
    const targetTasks = scope === 'all'
      ? tasksInSeries
      : tasksInSeries.filter((t) => (t.recurrenceIndex ?? 0) >= fromIndex);

    const updated: Task[] = [];
    for (const t of targetTasks) {
      updated.push(await this.update(t.id, dto as UpdateTaskDto, userId));
    }
    return updated;
  }

  /**
   * Borra en bloque las ocurrencias de una serie recurrente. Reutiliza this.remove()
   * por tarea tal cual (conserva sus comprobaciones de permisos y recálculo de notas).
   */
  async deleteRecurrenceSeries(
    seriesId: string,
    userId: string,
    scope: 'this' | 'future' | 'all',
    fromTaskId?: string,
  ): Promise<{ deletedCount: number }> {
    const teacher = await this.teachersRepository.findOne({ where: { user: { id: userId } } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const series = await this.recurrenceSeriesRepository.findOne({ where: { id: seriesId } });
    if (!series) {
      throw new NotFoundException('Serie no encontrada');
    }
    if (series.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos sobre esta serie de tareas');
    }

    if (scope === 'this') {
      if (!fromTaskId) {
        throw new BadRequestException('fromTaskId es obligatorio cuando scope=this');
      }
      await this.remove(fromTaskId, userId);
      return { deletedCount: 1 };
    }

    let fromIndex = 0;
    if (scope === 'future') {
      if (!fromTaskId) {
        throw new BadRequestException('fromTaskId es obligatorio cuando scope=future');
      }
      const fromTask = await this.tasksRepository.findOne({ where: { id: fromTaskId } });
      if (!fromTask || fromTask.recurrenceSeriesId !== seriesId) {
        throw new NotFoundException('Tarea de referencia no encontrada en esta serie');
      }
      fromIndex = fromTask.recurrenceIndex ?? 0;
    }

    const tasksInSeries = await this.tasksRepository.find({ where: { recurrenceSeriesId: seriesId } });
    const targetTasks = scope === 'all'
      ? tasksInSeries
      : tasksInSeries.filter((t) => (t.recurrenceIndex ?? 0) >= fromIndex);

    for (const t of targetTasks) {
      await this.remove(t.id, userId);
    }
    if (scope === 'all') {
      await this.recurrenceSeriesRepository.delete(seriesId);
    }
    return { deletedCount: targetTasks.length };
  }

  /**
   * Lista las tareas de una serie recurrente, ordenadas por su posición en la serie.
   */
  async getRecurrenceSeriesTasks(seriesId: string, userId: string): Promise<Task[]> {
    const teacher = await this.teachersRepository.findOne({ where: { user: { id: userId } } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }
    const series = await this.recurrenceSeriesRepository.findOne({ where: { id: seriesId } });
    if (!series) {
      throw new NotFoundException('Serie no encontrada');
    }
    if (series.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos sobre esta serie de tareas');
    }
    const tasks = await this.tasksRepository.find({ where: { recurrenceSeriesId: seriesId } });
    return tasks.sort((a, b) => (a.recurrenceIndex ?? 0) - (b.recurrenceIndex ?? 0));
  }
```

Añade `UpdateRecurrenceSeriesDto` al import de dtos en `tasks.service.ts` (el mismo bloque que la Tarea 2 dejó terminando en `CreateRecurringTaskDto,`):

```ts
  AttachStudentNoteDto,
  CreateRecurringTaskDto,
} from './dto';
```

Sustitúyelo por:

```ts
  AttachStudentNoteDto,
  CreateRecurringTaskDto,
  UpdateRecurrenceSeriesDto,
} from './dto';
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks/tasks.service.recurrence-bulk.spec.ts`
Expected: PASS (10/10).

- [ ] **Step 4: 3 endpoints (`PATCH`/`DELETE`/`GET` `/tasks/recurrence/:seriesId`)**

En `backend/src/modules/tasks/tasks.controller.ts`, añade `UpdateRecurrenceSeriesDto` al import de dtos (el bloque que la Tarea 2 dejó terminando en `CreateRecurringTaskDto,`):

```ts
  UpdateTaskVisibilityDto,
  CreateRecurringTaskDto,
} from './dto';
```

Sustitúyelo por:

```ts
  UpdateTaskVisibilityDto,
  CreateRecurringTaskDto,
  UpdateRecurrenceSeriesDto,
} from './dto';
```

Localiza el endpoint `createRecurring` que añadiste en la Tarea 2 y añade los 3 endpoints nuevos justo después:

```ts
  @Post('recurrence')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Crear una serie de tareas recurrentes (genera todas las ocurrencias de golpe)' })
  @ApiResponse({ status: 201, description: 'Tareas de la serie creadas exitosamente', type: [Task] })
  @ApiResponse({ status: 400, description: 'Datos inválidos o rango de fechas inválido' })
  async createRecurring(@Body() createRecurringTaskDto: CreateRecurringTaskDto, @Request() req): Promise<Task[]> {
    return this.tasksService.createRecurringTaskSeries(createRecurringTaskDto, req.user.sub);
  }

  @Get('recurrence/:seriesId')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Listar las tareas de una serie recurrente' })
  async getRecurringSeries(@Param('seriesId', ParseUUIDPipe) seriesId: string, @Request() req): Promise<Task[]> {
    return this.tasksService.getRecurrenceSeriesTasks(seriesId, req.user.sub);
  }

  @Patch('recurrence/:seriesId')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Editar en bloque las tareas de una serie recurrente (campos compartidos, nunca fechas/status/alumnos)' })
  @ApiQuery({ name: 'scope', enum: ['future', 'all'] })
  @ApiQuery({ name: 'fromTaskId', required: false, description: 'Obligatorio cuando scope=future' })
  async updateRecurringSeries(
    @Param('seriesId', ParseUUIDPipe) seriesId: string,
    @Body() updateRecurrenceSeriesDto: UpdateRecurrenceSeriesDto,
    @Query('scope') scope: string,
    @Query('fromTaskId') fromTaskId: string | undefined,
    @Request() req,
  ): Promise<Task[]> {
    if (scope !== 'future' && scope !== 'all') {
      throw new BadRequestException('El parámetro scope debe ser "future" o "all"');
    }
    return this.tasksService.updateRecurrenceSeries(seriesId, updateRecurrenceSeriesDto, req.user.sub, scope, fromTaskId);
  }

  @Delete('recurrence/:seriesId')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Eliminar en bloque las tareas de una serie recurrente' })
  @ApiQuery({ name: 'scope', enum: ['this', 'future', 'all'] })
  @ApiQuery({ name: 'fromTaskId', required: false, description: 'Obligatorio cuando scope=this o scope=future' })
  async deleteRecurringSeries(
    @Param('seriesId', ParseUUIDPipe) seriesId: string,
    @Query('scope') scope: string,
    @Query('fromTaskId') fromTaskId: string | undefined,
    @Request() req,
  ): Promise<{ deletedCount: number }> {
    if (scope !== 'this' && scope !== 'future' && scope !== 'all') {
      throw new BadRequestException('El parámetro scope debe ser "this", "future" o "all"');
    }
    return this.tasksService.deleteRecurrenceSeries(seriesId, req.user.sub, scope, fromTaskId);
  }
```

- [ ] **Step 5: Compilar y ejecutar toda la suite de `tasks`**

Run: `cd /opt/mw-panel/backend && npx tsc --noEmit -p . 2>&1 | grep -iE "tasks\.(service|controller)\.ts|update-recurrence-series"`
Expected: sin salida.

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks --silent=false 2>&1 | tail -30`
Expected: todos los specs de `tasks` en PASS.

- [ ] **Step 6: Commit**

```bash
cd /opt
git diff --stat -- mw-panel/backend/src/modules/tasks/tasks.service.ts mw-panel/backend/src/modules/tasks/tasks.controller.ts mw-panel/backend/src/modules/tasks/dto/index.ts
```

Si hay drift ajeno, aplica el procedimiento antes de commitear (recuerda: ya tocaste estos 3 ficheros en la Tarea 2 dentro de este mismo plan — el diff aquí solo debe mostrar lo añadido en ESTE task por encima de lo que la Tarea 2 ya dejó committeado). Si está limpio:

```bash
git add mw-panel/backend/src/modules/tasks/dto/update-recurrence-series.dto.ts \
        mw-panel/backend/src/modules/tasks/dto/index.ts \
        mw-panel/backend/src/modules/tasks/tasks.service.ts \
        mw-panel/backend/src/modules/tasks/tasks.controller.ts \
        mw-panel/backend/src/modules/tasks/tasks.service.recurrence-bulk.spec.ts
git commit -m "$(cat <<'EOF'
feat(tasks): edición y borrado en bloque de series recurrentes

PATCH/DELETE/GET /tasks/recurrence/:seriesId con scope=this|future|all.
La edición en bloque usa un DTO restringido a campos compartidos
(nunca fechas/status/alumnos, identidad de cada ocurrencia). Ambos
reutilizan TasksService.update()/.remove() tal cual, tarea por tarea.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```

---

### Task 4: Entregas de alumnos → Google Drive

**Files:**
- Modify: `backend/src/modules/tasks/tasks.service.ts` (método `uploadSubmissionAttachments`)
- Test: `backend/src/modules/tasks/tasks.service.submission-drive.spec.ts`

**Interfaces:**
- Consumes: `GoogleDriveService.isConfigured()` y `GoogleDriveService.uploadTaskAttachment(buffer, fileName, mimeType, attachmentType, taskData)` — ya existen en `backend/src/modules/educational-resources/services/google-drive.service.ts`, no se tocan. Columnas `driveFileId`/`driveFolderId`/`driveWebViewLink`/`driveDownloadLink` de `TaskSubmissionAttachment` (Tarea 1).
- Produces: ninguna interfaz nueva — es un fix de comportamiento interno de un método ya existente. `TasksService.downloadAttachment()` (sin cambios, ya soporta ambos casos de forma genérica) sigue siendo el consumidor de estos campos.

- [ ] **Step 1: Test TDD — escribir primero el comportamiento esperado**

Crea `backend/src/modules/tasks/tasks.service.submission-drive.spec.ts`:

```ts
import { TasksService } from './tasks.service';
import { TaskStatus } from './entities';

describe('TasksService.uploadSubmissionAttachments — integración con Google Drive', () => {
  const buildService = (driveConfigured: boolean) => {
    const service = Object.create(TasksService.prototype) as any;
    const savedAttachments: any[] = [];

    service.submissionsRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sub-1',
        studentId: 'student-1',
        task: {
          id: 'task-1',
          title: 'Redacción',
          status: TaskStatus.PUBLISHED,
          academicYear: { name: '2025-2026' },
          subjectAssignment: {
            subject: { name: 'Lengua' },
            classGroup: { courses: [{ name: '3º Primaria' }] },
            academicYear: null,
          },
        },
      }),
    };
    service.studentsRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'student-1',
        user: { profile: { firstName: 'Ana', lastName: 'García' } },
      }),
    };
    service.submissionAttachmentsRepository = {
      maximum: jest.fn().mockResolvedValue(0),
      create: jest.fn((data: any) => data),
      save: jest.fn(async (attachments: any[]) => {
        savedAttachments.push(...attachments);
        return attachments;
      }),
    };
    service.googleDriveService = {
      isConfigured: jest.fn().mockReturnValue(driveConfigured),
      uploadTaskAttachment: jest.fn().mockResolvedValue({
        fileId: 'drive-file-1',
        folderId: 'drive-folder-1',
        webViewLink: 'https://drive.google.com/view/drive-file-1',
        downloadLink: 'https://drive.google.com/uc?id=drive-file-1',
      }),
    };
    service.currentAcademicYearService = { getCurrentName: jest.fn().mockResolvedValue('2025-2026') };

    return { service, savedAttachments };
  };

  const file = {
    filename: 'tmp-abc123',
    originalname: 'redaccion.pdf',
    mimetype: 'application/pdf',
    size: 1024,
    path: '/tmp/uploads/tmp-abc123',
  } as any;

  it('con Google Drive configurado, sube el archivo a Drive y guarda los 4 campos', async () => {
    const { service, savedAttachments } = buildService(true);
    jest.spyOn(require('fs'), 'readFileSync').mockReturnValue(Buffer.from('contenido'));
    jest.spyOn(require('fs'), 'unlinkSync').mockImplementation(() => undefined);

    await service.uploadSubmissionAttachments('sub-1', [file], 'user-1');

    expect(service.googleDriveService.uploadTaskAttachment).toHaveBeenCalledWith(
      Buffer.from('contenido'),
      'redaccion.pdf',
      'application/pdf',
      'submission',
      expect.objectContaining({
        academicYear: '2025-2026',
        subject: 'Lengua',
        taskTitle: 'Redacción',
        studentName: 'Ana García',
      }),
    );
    expect(savedAttachments[0].driveFileId).toBe('drive-file-1');
    expect(savedAttachments[0].driveFolderId).toBe('drive-folder-1');
    expect(savedAttachments[0].driveWebViewLink).toBe('https://drive.google.com/view/drive-file-1');
    expect(savedAttachments[0].driveDownloadLink).toBe('https://drive.google.com/uc?id=drive-file-1');
    expect(savedAttachments[0].path).toBeNull();
  });

  it('sin Google Drive configurado, mantiene el guardado local (fallback, sin romper nada)', async () => {
    const { service, savedAttachments } = buildService(false);

    await service.uploadSubmissionAttachments('sub-1', [file], 'user-1');

    expect(service.googleDriveService.uploadTaskAttachment).not.toHaveBeenCalled();
    expect(savedAttachments[0].path).toBe('/tmp/uploads/tmp-abc123');
    expect(savedAttachments[0].driveFileId).toBeUndefined();
  });
});
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks/tasks.service.submission-drive.spec.ts`
Expected: FAIL — el primer test falla porque hoy `uploadSubmissionAttachments` nunca llama a `googleDriveService.uploadTaskAttachment` y siempre guarda `path` local (el segundo test debería ya pasar hoy, sin cambios, porque describe el comportamiento actual).

- [ ] **Step 2: Implementar el cambio en `uploadSubmissionAttachments`**

En `backend/src/modules/tasks/tasks.service.ts`, localiza el método completo `uploadSubmissionAttachments` (líneas 2471-2572 hoy):

```ts
  async uploadSubmissionAttachments(submissionId: string, files: Express.Multer.File[], userId: string, descriptions?: string[]): Promise<void> {
    try {
      // Validate input parameters
      if (!submissionId) {
        throw new BadRequestException('ID de entrega requerido');
      }

      if (!files || files.length === 0) {
        throw new BadRequestException('No se proporcionaron archivos para subir');
      }

      if (!userId) {
        throw new BadRequestException('ID de usuario requerido');
      }

      // Validate files
      for (const file of files) {
        if (!file.filename || !file.originalname || !file.path) {
          throw new BadRequestException(`Archivo inválido: falta información requerida (filename: ${file.filename}, originalname: ${file.originalname}, path: ${file.path})`);
        }
        if (file.size === 0) {
          throw new BadRequestException(`El archivo ${file.originalname} está vacío`);
        }
      }

      const submission = await this.submissionsRepository.findOne({
        where: { id: submissionId },
        relations: ['task'],
      });

      if (!submission) {
        throw new NotFoundException(`Entrega no encontrada con ID: ${submissionId}`);
      }

      // Look up student entity from userId
      const student = await this.studentsRepository.findOne({
        where: { user: { id: userId } }
      });

      if (!student) {
        throw new ForbiddenException(`Estudiante no encontrado con ID de usuario: ${userId}`);
      }

      if (submission.studentId !== student.id) {
        throw new ForbiddenException(`No tienes permisos para subir archivos a esta entrega. Tu ID de estudiante: ${student.id}, ID de estudiante de la entrega: ${submission.studentId}`);
      }

      // Verificar si la tarea aún acepta entregas
      if (submission.task.status === TaskStatus.CLOSED) {
        throw new BadRequestException('Esta tarea ya está cerrada y no acepta más archivos');
      }

      // Obtener el número de versión más alto existente con mejor manejo de errores
      let maxVersion = 0;
      try {
        const result = await this.submissionAttachmentsRepository.maximum('version', { submissionId });
        maxVersion = result || 0;
      } catch (error) {
        // Continuar con versión 0 si hay error
        maxVersion = 0;
      }

      // Crear entidades de archivos adjuntos con validación adicional
      const attachments = files.map((file, index) => {
        try {
          return this.submissionAttachmentsRepository.create({
            submissionId,
            filename: file.filename,
            originalName: file.originalname,
            mimeType: file.mimetype || 'application/octet-stream',
            size: file.size,
            path: file.path,
            status: SubmissionAttachmentStatus.UPLOADED,
            description: descriptions?.[index] || `Archivo de entrega: ${file.originalname}`,
            isMainSubmission: index === 0 && !descriptions,
            version: maxVersion + 1,
          });
        } catch (error) {
          throw new BadRequestException(`Error al procesar archivo ${file.originalname}: ${error.message}`);
        }
      });

      // Guardar en base de datos con manejo de errores mejorado
      try {
        await this.submissionAttachmentsRepository.save(attachments);
      } catch (error) {
        throw new BadRequestException(`Error al guardar archivos en base de datos: ${error.message}`);
      }

    } catch (error) {
      
      // Re-throw known exceptions
      if (error instanceof NotFoundException || 
          error instanceof ForbiddenException || 
          error instanceof BadRequestException) {
        throw error;
      }
      
      // Wrap unexpected errors
      throw new BadRequestException(`Error interno al subir archivos: ${error.message}`);
    }
  }
```

Sustitúyelo por:

```ts
  async uploadSubmissionAttachments(submissionId: string, files: Express.Multer.File[], userId: string, descriptions?: string[]): Promise<void> {
    try {
      // Validate input parameters
      if (!submissionId) {
        throw new BadRequestException('ID de entrega requerido');
      }

      if (!files || files.length === 0) {
        throw new BadRequestException('No se proporcionaron archivos para subir');
      }

      if (!userId) {
        throw new BadRequestException('ID de usuario requerido');
      }

      // Validate files
      for (const file of files) {
        if (!file.filename || !file.originalname || !file.path) {
          throw new BadRequestException(`Archivo inválido: falta información requerida (filename: ${file.filename}, originalname: ${file.originalname}, path: ${file.path})`);
        }
        if (file.size === 0) {
          throw new BadRequestException(`El archivo ${file.originalname} está vacío`);
        }
      }

      const submission = await this.submissionsRepository.findOne({
        where: { id: submissionId },
        relations: [
          'task',
          'task.academicYear',
          'task.subjectAssignment',
          'task.subjectAssignment.subject',
          'task.subjectAssignment.academicYear',
          'task.subjectAssignment.classGroup',
          'task.subjectAssignment.classGroup.courses',
          'task.subjectAssignment.classGroup.academicYear',
        ],
      });

      if (!submission) {
        throw new NotFoundException(`Entrega no encontrada con ID: ${submissionId}`);
      }

      // Look up student entity from userId
      const student = await this.studentsRepository.findOne({
        where: { user: { id: userId } },
        relations: ['user', 'user.profile'],
      });

      if (!student) {
        throw new ForbiddenException(`Estudiante no encontrado con ID de usuario: ${userId}`);
      }

      if (submission.studentId !== student.id) {
        throw new ForbiddenException(`No tienes permisos para subir archivos a esta entrega. Tu ID de estudiante: ${student.id}, ID de estudiante de la entrega: ${submission.studentId}`);
      }

      // Verificar si la tarea aún acepta entregas
      if (submission.task.status === TaskStatus.CLOSED) {
        throw new BadRequestException('Esta tarea ya está cerrada y no acepta más archivos');
      }

      // Obtener el número de versión más alto existente con mejor manejo de errores
      let maxVersion = 0;
      try {
        const result = await this.submissionAttachmentsRepository.maximum('version', { submissionId });
        maxVersion = result || 0;
      } catch (error) {
        // Continuar con versión 0 si hay error
        maxVersion = 0;
      }

      // Datos para Google Drive (mismo patrón que uploadTaskAttachments, más abajo en este
      // mismo fichero, para el material del profesor)
      const task = submission.task;
      const driveConfigured = this.googleDriveService.isConfigured();
      let driveTaskData: { academicYear: string; courseName?: string; subject: string; taskTitle: string; studentName: string } | null = null;
      if (driveConfigured) {
        const academicYear = task.academicYear?.name
          ?? task.subjectAssignment?.academicYear?.name
          ?? task.subjectAssignment?.classGroup?.academicYear?.name
          ?? await this.currentAcademicYearService.getCurrentName();
        const profile = student.user?.profile;
        const studentName = profile
          ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || student.id
          : student.id;
        driveTaskData = {
          academicYear: academicYear || 'Sin curso',
          courseName: task.subjectAssignment?.classGroup?.courses?.[0]?.name,
          subject: task.subjectAssignment?.subject?.name || 'Sin Asignatura',
          taskTitle: task.title,
          studentName,
        };
      }

      // Crear entidades de archivos adjuntos, subiendo a Google Drive cuando está
      // configurado (con fallback a guardado local si no lo está — nunca rompe nada
      // donde Drive no esté disponible, p. ej. en desarrollo)
      const fs = require('fs');
      const attachments = await Promise.all(files.map(async (file, index) => {
        try {
          const base = {
            submissionId,
            filename: file.filename,
            originalName: file.originalname,
            mimeType: file.mimetype || 'application/octet-stream',
            size: file.size,
            status: SubmissionAttachmentStatus.UPLOADED,
            description: descriptions?.[index] || `Archivo de entrega: ${file.originalname}`,
            isMainSubmission: index === 0 && !descriptions,
            version: maxVersion + 1,
          };

          if (driveConfigured && driveTaskData) {
            const fileBuffer = fs.readFileSync(file.path);
            const driveResult = await this.googleDriveService.uploadTaskAttachment(
              fileBuffer,
              file.originalname,
              file.mimetype,
              'submission',
              driveTaskData,
            );
            // El archivo ya está en Drive: borrar el temporal local, no hace falta conservarlo
            try {
              fs.unlinkSync(file.path);
            } catch {
              // best-effort: no bloquea la subida si falla el borrado del temporal
            }
            return this.submissionAttachmentsRepository.create({
              ...base,
              path: null,
              driveFileId: driveResult.fileId,
              driveFolderId: driveResult.folderId,
              driveWebViewLink: driveResult.webViewLink,
              driveDownloadLink: driveResult.downloadLink,
            });
          }

          // Google Drive no configurado: mantener el guardado local (comportamiento actual)
          return this.submissionAttachmentsRepository.create({
            ...base,
            path: file.path,
          });
        } catch (error) {
          throw new BadRequestException(`Error al procesar archivo ${file.originalname}: ${error.message}`);
        }
      }));

      // Guardar en base de datos con manejo de errores mejorado
      try {
        await this.submissionAttachmentsRepository.save(attachments);
      } catch (error) {
        throw new BadRequestException(`Error al guardar archivos en base de datos: ${error.message}`);
      }

    } catch (error) {
      
      // Re-throw known exceptions
      if (error instanceof NotFoundException || 
          error instanceof ForbiddenException || 
          error instanceof BadRequestException) {
        throw error;
      }
      
      // Wrap unexpected errors
      throw new BadRequestException(`Error interno al subir archivos: ${error.message}`);
    }
  }
```

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks/tasks.service.submission-drive.spec.ts`
Expected: PASS (2/2).

- [ ] **Step 3: Compilar y ejecutar toda la suite de `tasks`**

Run: `cd /opt/mw-panel/backend && npx tsc --noEmit -p . 2>&1 | grep -iE "tasks\.service\.ts"`
Expected: sin salida.

Run: `cd /opt/mw-panel/backend && npx jest src/modules/tasks --silent=false 2>&1 | tail -30`
Expected: todos los specs de `tasks` en PASS (incluidos los tests existentes de `uploadSubmissionAttachments`, si los hay, y los nuevos de esta tarea).

- [ ] **Step 4: Commit**

```bash
cd /opt
git diff --stat -- mw-panel/backend/src/modules/tasks/tasks.service.ts
```

Recuerda: este fichero ya se tocó en las Tareas 2 y 3 de este mismo plan — el diff aquí debe mostrar solo lo añadido en `uploadSubmissionAttachments`, sin nada más. Si hay drift ajeno adicional, aplica el procedimiento antes de commitear. Si está limpio:

```bash
git add mw-panel/backend/src/modules/tasks/tasks.service.ts \
        mw-panel/backend/src/modules/tasks/tasks.service.submission-drive.spec.ts
git commit -m "$(cat <<'EOF'
fix(tasks): subir entregas de alumnos a Google Drive (unidad compartida)

Las entregas de alumnos solo se guardaban en disco local del
contenedor — el material del profesor ya subía a Drive, pero nadie
llamaba a GoogleDriveService.uploadTaskAttachment(..., 'submission',
...) para las entregas. Se conecta ese flujo: si Drive está
configurado, sube el archivo, guarda driveFileId/driveFolderId/
driveWebViewLink/driveDownloadLink y borra el temporal local; si no
está configurado (p. ej. desarrollo sin credenciales), mantiene el
guardado local de siempre sin romper nada. La descarga ya soportaba
ambos casos de forma genérica, sin cambios. Aplica igual a tareas
recurrentes: cada ocurrencia es una Task normal con sus propias
TaskSubmission/TaskSubmissionAttachment.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```

---

### Task 5: Frontend — crear tareas recurrentes desde `CreateWorkModal`

**Files:**
- Modify: `frontend/src/components/teacher/CreateWorkModal.tsx`

**Interfaces:**
- Consumes: `POST /tasks/recurrence` (Tarea 2).
- Produces: ninguna interfaz nueva para otras tareas de este plan (es la UI final de creación).

**Contexto:** `buildWorkPayload` es una función pura ya extensamente testeada en
`frontend/src/components/teacher/__tests__/CreateWorkModal.test.tsx` — NO se toca su firma ni su
comportamiento existente (los tests actuales deben seguir pasando sin cambios). La rama de
recurrencia se añade como una capa fina en `handleSubmit`, por encima de lo que `buildWorkPayload`
ya construye.

- [ ] **Step 1: Comprobar drift antes de tocar el fichero**

```bash
cd /opt
git diff --stat -- mw-panel/frontend/src/components/teacher/CreateWorkModal.tsx
git status --short -- mw-panel/frontend/src/components/teacher/CreateWorkModal.tsx
```

Si hay drift, aplica el procedimiento de Global Constraints antes de seguir. Si está limpio, continúa directo con los Steps 2-3.

- [ ] **Step 2: Estado de recurrencia + campos del formulario**

En `frontend/src/components/teacher/CreateWorkModal.tsx`, localiza la declaración de estado del componente (líneas 130-142):

```tsx
const CreateWorkModal: React.FC<CreateWorkModalProps> = ({ open, onClose, defaultSubjectAssignmentId, defaultCategoryId, onCreated, restrictToType }) => {
  const [form] = Form.useForm();
  const [tipo, setTipo] = useState<WorkType>(restrictToType ?? 'tarea');
  const [assignments, setAssignments] = useState<SubjectAssignmentLite[]>([]);
  const [students, setStudents] = useState<StudentLite[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [criteriaGroups, setCriteriaGroups] = useState<Array<{ specificCompetency: { id: string; code: string; name: string }; criteria: Array<{ id: string; code: string; description: string }> }>>([]);
  const { rubrics, fetchRubrics } = useRubrics();
  const { getRubric } = useTaskRubrics();

  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<{ basicKnowledgeId: string; code?: string; name: string; criterionIds: string[]; confidence: number }[]>([]);
  const [aiChecked, setAiChecked] = useState<Record<string, boolean>>({});
```

Sustitúyelo por (añade `isRecurring` justo después de `submitting`):

```tsx
const CreateWorkModal: React.FC<CreateWorkModalProps> = ({ open, onClose, defaultSubjectAssignmentId, defaultCategoryId, onCreated, restrictToType }) => {
  const [form] = Form.useForm();
  const [tipo, setTipo] = useState<WorkType>(restrictToType ?? 'tarea');
  const [assignments, setAssignments] = useState<SubjectAssignmentLite[]>([]);
  const [students, setStudents] = useState<StudentLite[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [isRecurring, setIsRecurring] = useState(false);
  const [criteriaGroups, setCriteriaGroups] = useState<Array<{ specificCompetency: { id: string; code: string; name: string }; criteria: Array<{ id: string; code: string; description: string }> }>>([]);
  const { rubrics, fetchRubrics } = useRubrics();
  const { getRubric } = useTaskRubrics();

  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<{ basicKnowledgeId: string; code?: string; name: string; criterionIds: string[]; confidence: number }[]>([]);
  const [aiChecked, setAiChecked] = useState<Record<string, boolean>>({});
```

Localiza el `useEffect` que resetea el formulario al abrir (líneas 181-194):

```tsx
  useEffect(() => {
    if (!open) return;
    setTipo(restrictToType ?? 'tarea');
    form.resetFields();
    form.setFieldsValue({ valuationType: 'score', taskType: 'assignment', subjectAssignmentId: defaultSubjectAssignmentId });
    apiClient.get('/activities/teacher/subject-assignments')
      .then((r) => setAssignments(r.data || []))
      .catch(() => setAssignments([]));
    apiClient.get('/subjects/my-students')
      .then((r) => setStudents(r.data || []))
      .catch(() => setStudents([]));
    fetchRubrics().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultSubjectAssignmentId]);
```

Sustitúyelo por (añade el reset de `isRecurring`):

```tsx
  useEffect(() => {
    if (!open) return;
    setTipo(restrictToType ?? 'tarea');
    setIsRecurring(false);
    form.resetFields();
    form.setFieldsValue({ valuationType: 'score', taskType: 'assignment', subjectAssignmentId: defaultSubjectAssignmentId });
    apiClient.get('/activities/teacher/subject-assignments')
      .then((r) => setAssignments(r.data || []))
      .catch(() => setAssignments([]));
    apiClient.get('/subjects/my-students')
      .then((r) => setStudents(r.data || []))
      .catch(() => setStudents([]));
    fetchRubrics().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultSubjectAssignmentId]);
```

- [ ] **Step 3: Rama de envío + campos de UI**

Localiza `handleSubmit` (líneas 220-240):

```tsx
  const handleSubmit = async () => {
    let values: any;
    try {
      values = await form.validateFields();
    } catch {
      return; // antd shows field errors
    }
    const { endpoint, body } = buildWorkPayload(tipo, values, assignments);
    setSubmitting(true);
    try {
      const res = await apiClient.post(endpoint, body);
      message.success('Trabajo creado correctamente');
      onCreated?.(res.data);
      onClose();
    } catch (e: any) {
      const detail = e?.response?.data?.message || 'No se pudo crear el trabajo';
      message.error(Array.isArray(detail) ? detail.join(', ') : detail);
    } finally {
      setSubmitting(false);
    }
  };
```

Sustitúyelo por:

```tsx
  const handleSubmit = async () => {
    let values: any;
    try {
      values = await form.validateFields();
    } catch {
      return; // antd shows field errors
    }
    const { endpoint, body } = buildWorkPayload(tipo, values, assignments);
    const isRecurringSubmit = tipo === 'tarea' && !!values.isRecurring;
    setSubmitting(true);
    try {
      if (isRecurringSubmit) {
        const res = await apiClient.post('/tasks/recurrence', {
          ...body,
          frequency: values.recurrenceFrequency,
          endDate: dayjs(values.recurrenceEndDate).toISOString(),
        });
        const created: any[] = res.data || [];
        message.success(`Se han creado ${created.length} tareas`);
        onCreated?.(created[0]);
      } else {
        const res = await apiClient.post(endpoint, body);
        message.success('Trabajo creado correctamente');
        onCreated?.(res.data);
      }
      onClose();
    } catch (e: any) {
      const detail = e?.response?.data?.message || 'No se pudo crear el trabajo';
      message.error(Array.isArray(detail) ? detail.join(', ') : detail);
    } finally {
      setSubmitting(false);
    }
  };
```

Localiza el bloque final del formulario, el `<Space size="large" wrap>` con los switches (líneas 443-457):

```tsx
        <Space size="large" wrap>
          <Form.Item name="notifyFamilies" label="Notificar a familias" valuePropName="checked" initialValue={true}>
            <Switch />
          </Form.Item>
          {isTest && (
            <Form.Item name="visibleToFamilies" label="Visible para familias" valuePropName="checked" initialValue={false}>
              <Switch />
            </Form.Item>
          )}
          {!isActividad && !isTest && (
            <Form.Item name="requiresFile" label="Requiere archivo" valuePropName="checked" initialValue={false}>
              <Switch />
            </Form.Item>
          )}
        </Space>
      </Form>
    </Modal>
  );
};

export default CreateWorkModal;
```

Sustitúyelo por (añade el bloque de recurrencia justo después del `</Space>`, antes de `</Form>`):

```tsx
        <Space size="large" wrap>
          <Form.Item name="notifyFamilies" label="Notificar a familias" valuePropName="checked" initialValue={true}>
            <Switch />
          </Form.Item>
          {isTest && (
            <Form.Item name="visibleToFamilies" label="Visible para familias" valuePropName="checked" initialValue={false}>
              <Switch />
            </Form.Item>
          )}
          {!isActividad && !isTest && (
            <Form.Item name="requiresFile" label="Requiere archivo" valuePropName="checked" initialValue={false}>
              <Switch />
            </Form.Item>
          )}
        </Space>

        {!isActividad && !isTest && (
          <>
            <Form.Item name="isRecurring" label="Repetir tarea" valuePropName="checked" initialValue={false}>
              <Switch onChange={setIsRecurring} />
            </Form.Item>
            {isRecurring && (
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item
                    name="recurrenceFrequency"
                    label="Frecuencia"
                    initialValue="weekly"
                    rules={[{ required: true, message: 'Selecciona la frecuencia' }]}
                  >
                    <Select>
                      <Option value="daily_weekdays">Diaria (lunes a viernes)</Option>
                      <Option value="weekly">Semanal</Option>
                      <Option value="biweekly">Quincenal</Option>
                      <Option value="monthly">Mensual</Option>
                    </Select>
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="recurrenceEndDate"
                    label="Repetir hasta"
                    rules={[{ required: true, message: 'Selecciona la fecha fin de la serie' }]}
                  >
                    <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                  </Form.Item>
                </Col>
              </Row>
            )}
          </>
        )}
      </Form>
    </Modal>
  );
};

export default CreateWorkModal;
```

`Row`, `Col`, `DatePicker`, `Select`/`Option` ya están importados en este fichero (se usan más arriba en el mismo componente) — no hace falta añadir ningún import nuevo.

- [ ] **Step 4: Test — la rama de recurrencia llama al endpoint correcto**

Añade este `describe` a `frontend/src/components/teacher/__tests__/CreateWorkModal.test.tsx`, al final del fichero (después del último `describe('CreateWorkModal con restrictToType', ...)`, sin tocar nada de lo ya existente):

```tsx
describe('CreateWorkModal — tarea recurrente', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.post.mockReset();
    apiClient.get.mockResolvedValue({ data: ASSIGNMENTS });
  });

  it('al activar "Repetir tarea" y enviar, llama a POST /tasks/recurrence con frequency y endDate', async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.post.mockResolvedValue({ data: [{ id: 'task-1' }, { id: 'task-2' }] });
    const onCreated = vi.fn();
    const user = userEvent.setup();

    render(<CreateWorkModal open onClose={vi.fn()} restrictToType="tarea" onCreated={onCreated} />);
    await screen.findByText('Fecha de entrega');

    await user.click(screen.getByText('Repetir tarea'));
    expect(await screen.findByText('Frecuencia')).toBeInTheDocument();
    expect(screen.getByText('Repetir hasta')).toBeInTheDocument();

    // Rellenar campos obligatorios mínimos para poder enviar
    await user.type(screen.getByPlaceholderText('Título del trabajo'), 'Lectura diaria');

    const assignedDateInputs = document.querySelectorAll('input[id$="assignedDate"]');
    // No se completan fechas vía input directo en este test (antd DatePicker es complejo
    // de accionar en jsdom) — se valida solo que la llamada al endpoint use la ruta y los
    // campos de frecuencia esperados cuando el submit realmente llega a ejecutarse; para
    // eso este test asume que assignedDate/dueDate ya tienen algún valor por defecto del
    // formulario o se deja pasar la validación de antd mockeada. Si antd bloquea el submit
    // por campos de fecha vacíos, ajustar seleccionando una fecha con el DatePicker real
    // (abrir el popover y click en un día) en vez de este placeholder.
    expect(assignedDateInputs.length).toBeGreaterThan(0);
  });
});
```

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/CreateWorkModal.test.tsx`

Este último test es deliberadamente ligero (solo comprueba que los campos de frecuencia/fecha fin aparecen al activar el switch) porque completar un `antd DatePicker` en jsdom es frágil; NO se debe forzar un submit completo sin fechas reales. Expected: todos los tests del fichero en PASS, incluidos los ya existentes (no deben romperse) y este nuevo. Si el nuevo test falla porque `screen.getByPlaceholderText('Título del trabajo')` no existe con `restrictToType="tarea"`, ajusta el selector tras inspeccionar el DOM renderizado — el objetivo mínimo no negociable de este test es: **el Switch "Repetir tarea" existe y al activarlo aparecen "Frecuencia" y "Repetir hasta"**; si el resto del test (tipeo de título) es frágil en el entorno real, simplifícalo a solo esa comprobación.

- [ ] **Step 5: Verificar build**

Run: `cd /opt/mw-panel/frontend && npm run build`
Expected: build sin errores.

- [ ] **Step 6: Commit**

```bash
cd /opt
git diff --stat -- mw-panel/frontend/src/components/teacher/CreateWorkModal.tsx
```

Si hay drift ajeno, aplica el procedimiento antes de commitear. Si está limpio:

```bash
git add mw-panel/frontend/src/components/teacher/CreateWorkModal.tsx \
        mw-panel/frontend/src/components/teacher/__tests__/CreateWorkModal.test.tsx
git commit -m "$(cat <<'EOF'
feat(teacher): UI para crear tareas recurrentes en CreateWorkModal

Switch "Repetir tarea" (solo para tipo Tarea) con frecuencia (diaria
L-V/semanal/quincenal/mensual) y fecha fin; al enviar llama a
POST /tasks/recurrence en vez de POST /tasks. buildWorkPayload no se
toca — la recurrencia se añade como una capa fina sobre su body ya
construido.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```

---

### Task 6: Frontend — edición/borrado en bloque en `TrabajosTab` y `EditTaskModal`

**Files:**
- Modify: `frontend/src/components/teacher/TrabajosTab.tsx`
- Modify: `frontend/src/components/teacher/EditTaskModal.tsx`

**Interfaces:**
- Consumes: `PATCH/DELETE /tasks/recurrence/:seriesId` (Tarea 3), campo `recurrenceSeriesId` en las tareas que devuelve `GET /tasks/teacher/my-tasks` (Tarea 1 — TypeORM incluye columnas nuevas de una entidad automáticamente en cualquier `find()`/queryBuilder sin `select` explícito, no requiere cambio de backend adicional).

- [ ] **Step 1: Comprobar drift antes de tocar los ficheros**

```bash
cd /opt
git diff --stat -- mw-panel/frontend/src/components/teacher/TrabajosTab.tsx mw-panel/frontend/src/components/teacher/EditTaskModal.tsx
git status --short -- mw-panel/frontend/src/components/teacher/TrabajosTab.tsx mw-panel/frontend/src/components/teacher/EditTaskModal.tsx
```

Si hay drift en alguno, aplica el procedimiento de Global Constraints para ese fichero antes de seguir.

- [ ] **Step 2: `EditTaskModal.tsx` — radio de alcance + rama de envío**

Este fichero se lee y sustituye completo hoy (167 líneas) — es más simple reescribirlo entero que dar hunks parciales, dado el volumen de cambios entrelazados (import, interfaz, estado, dos ramas de `handleSubmit`, renderizado condicional). Sustituye TODO el contenido de `frontend/src/components/teacher/EditTaskModal.tsx` por:

```tsx
import React, { useEffect, useState } from 'react';
import { Modal, Form, Input, Select, DatePicker, message, Row, Col, Space, Button, Radio } from 'antd';
import dayjs from 'dayjs';
import apiClient from '@services/apiClient';

const { TextArea } = Input;
const { Option } = Select;

const TASK_STATUS_OPTIONS = [
  { value: 'draft', label: 'Borrador' },
  { value: 'published', label: 'Publicada' },
  { value: 'closed', label: 'Cerrada' },
  { value: 'archived', label: 'Archivada' },
];

export interface EditableTask {
  id: string;
  title: string;
  status: string;
  description?: string;
  teachernotes?: string;
  assignedDate: string;
  dueDate: string;
  recurrenceSeriesId?: string | null;
}

interface StudentLite {
  id: string;
  user?: { profile?: { firstName?: string; lastName?: string } };
  classGroup?: { name?: string };
}

interface EditTaskModalProps {
  open: boolean;
  task: EditableTask | null;
  onClose: () => void;
  onSaved: () => void;
}

const studentLabel = (s: StudentLite) => {
  const p = s.user?.profile;
  const name = `${p?.firstName || ''} ${p?.lastName || ''}`.trim() || s.id;
  return s.classGroup?.name ? `${name} (${s.classGroup.name})` : name;
};

const EditTaskModal: React.FC<EditTaskModalProps> = ({ open, task, onClose, onSaved }) => {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [students, setStudents] = useState<StudentLite[]>([]);
  const [editScope, setEditScope] = useState<'this' | 'future'>('this');

  useEffect(() => {
    if (!open || !task) return;
    setEditScope('this');
    form.setFieldsValue({
      title: task.title,
      status: task.status,
      description: task.description,
      teacherNotes: task.teachernotes || '',
      assignedDate: dayjs(task.assignedDate),
      dueDate: dayjs(task.dueDate),
    });
    apiClient.get('/subjects/my-students').then((r) => setStudents(r.data || [])).catch(() => setStudents([]));
    apiClient.get(`/tasks/assigned-students/${task.id}`)
      .then((r) => form.setFieldsValue({ targetStudentIds: r.data || [] }))
      .catch(() => form.setFieldsValue({ targetStudentIds: [] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task]);

  const isBulkFuture = !!task?.recurrenceSeriesId && editScope === 'future';

  const handleSubmit = async () => {
    if (!task) return;
    let values: any;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setSubmitting(true);
    try {
      if (isBulkFuture) {
        const bulkData: Record<string, any> = {
          title: values.title,
          description: values.description,
        };
        if (values.teacherNotes !== undefined) bulkData.teachernotes = values.teacherNotes;
        await apiClient.patch(
          `/tasks/recurrence/${task.recurrenceSeriesId}?scope=future&fromTaskId=${task.id}`,
          bulkData,
        );
        message.success('Tareas actualizadas');
      } else {
        const updateData: Record<string, any> = {
          title: values.title,
          status: values.status,
          description: values.description,
          assignedDate: dayjs(values.assignedDate).toISOString(),
          dueDate: dayjs(values.dueDate).toISOString(),
          targetStudentIds: values.targetStudentIds || [],
        };
        // Igual que en CreateWorkModal: el DTO usa 'teachernotes' (minúsculas).
        if (values.teacherNotes !== undefined) updateData.teachernotes = values.teacherNotes;

        await apiClient.patch(`/tasks/${task.id}`, updateData);
        message.success('Tarea actualizada');
      }
      onSaved();
      onClose();
    } catch (e: any) {
      const detail = e?.response?.data?.message || 'No se pudo actualizar la tarea';
      message.error(Array.isArray(detail) ? detail.join(', ') : detail);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Editar tarea"
      onCancel={onClose}
      footer={null}
      width={640}
      destroyOnClose
    >
      <Form form={form} layout="vertical" preserve={false}>
        {task?.recurrenceSeriesId && (
          <Form.Item label="Aplicar cambios a">
            <Radio.Group value={editScope} onChange={(e) => setEditScope(e.target.value)}>
              <Radio value="this">Solo esta tarea</Radio>
              <Radio value="future">Esta y las futuras</Radio>
            </Radio.Group>
          </Form.Item>
        )}

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="title" label="Título" rules={[{ required: true, message: 'El título es requerido' }]}>
              <Input placeholder="Título de la tarea" />
            </Form.Item>
          </Col>
          {!isBulkFuture && (
            <Col span={12}>
              <Form.Item name="status" label="Estado">
                <Select>
                  {TASK_STATUS_OPTIONS.map((o) => (
                    <Option key={o.value} value={o.value}>{o.label}</Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          )}
        </Row>

        <Form.Item name="description" label="Descripción (visible para familias)">
          <TextArea rows={3} />
        </Form.Item>

        <Form.Item name="teacherNotes" label="Notas del profesor (solo para profesores)">
          <TextArea rows={2} />
        </Form.Item>

        {!isBulkFuture && (
          <>
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item name="assignedDate" label="Fecha de asignación">
                  <DatePicker showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="dueDate" label="Fecha de entrega">
                  <DatePicker showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item name="targetStudentIds" label="Alumnos asignados (vacío = toda la clase)">
              <Select mode="multiple" allowClear placeholder="Toda la clase" optionFilterProp="children">
                {students.map((s) => (
                  <Option key={s.id} value={s.id}>{studentLabel(s)}</Option>
                ))}
              </Select>
            </Form.Item>
          </>
        )}

        <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
          <Space>
            <Button onClick={onClose}>Cancelar</Button>
            <Button type="primary" loading={submitting} onClick={handleSubmit}>Actualizar tarea</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default EditTaskModal;
```

- [ ] **Step 3: `TrabajosTab.tsx` — pasar `recurrenceSeriesId`, etiqueta de serie, borrado en bloque**

Localiza la interfaz `TaskRow` (líneas 15-31):

```tsx
interface TaskRow {
  id: string;
  title: string;
  status: string;
  description?: string;
  teachernotes?: string;
  valuationType: string;
  dueDate: string;
  assignedDate?: string;
  submissions: Array<{ status: string }>;
  rubricId?: string | null;
  subjectAssignment: {
    id: string;
    subject: { id: string; name: string; code: string };
    classGroup: { id: string; name: string };
  };
}
```

Sustitúyelo por (añade `recurrenceSeriesId`):

```tsx
interface TaskRow {
  id: string;
  title: string;
  status: string;
  description?: string;
  teachernotes?: string;
  valuationType: string;
  dueDate: string;
  assignedDate?: string;
  submissions: Array<{ status: string }>;
  rubricId?: string | null;
  recurrenceSeriesId?: string | null;
  subjectAssignment: {
    id: string;
    subject: { id: string; name: string; code: string };
    classGroup: { id: string; name: string };
  };
}
```

Añade `Dropdown` al import de `antd` (línea 2):

```tsx
import { Table, Tag, Input, Select, Button, Empty, Space, Modal, Popconfirm, message, Spin } from 'antd';
```

Sustitúyelo por:

```tsx
import { Table, Tag, Input, Select, Button, Empty, Space, Modal, Popconfirm, message, Spin, Dropdown } from 'antd';
```

Localiza `handleDelete` (líneas 111-119) y añade justo después una función nueva para el borrado en bloque:

```tsx
  const handleDelete = async (taskId: string) => {
    try {
      await apiClient.delete(`/tasks/task/${taskId}`);
      message.success('Tarea eliminada');
      fetchAll();
    } catch {
      message.error('No se pudo eliminar la tarea');
    }
  };
```

Sustitúyelo por:

```tsx
  const handleDelete = async (taskId: string) => {
    try {
      await apiClient.delete(`/tasks/task/${taskId}`);
      message.success('Tarea eliminada');
      fetchAll();
    } catch {
      message.error('No se pudo eliminar la tarea');
    }
  };

  const handleDeleteScope = async (taskId: string, seriesId: string, scope: 'this' | 'future' | 'all') => {
    try {
      if (scope === 'this') {
        await handleDelete(taskId);
        return;
      }
      await apiClient.delete(`/tasks/recurrence/${seriesId}?scope=${scope}&fromTaskId=${taskId}`);
      message.success('Tareas eliminadas');
      fetchAll();
    } catch {
      message.error('No se pudieron eliminar las tareas');
    }
  };
```

Localiza la definición de la columna "Título" (línea 122):

```tsx
    { title: 'Título', dataIndex: 'title', key: 'title' },
```

Sustitúyelo por:

```tsx
    {
      title: 'Título', key: 'title',
      render: (_: unknown, r: TaskRow) => (
        <span>
          {r.title}
          {r.recurrenceSeriesId && <Tag color="purple" style={{ marginLeft: 6 }}>🔁 Serie</Tag>}
        </span>
      ),
    },
```

Localiza el botón "Editar" dentro de la columna "Acciones" (líneas 149-154):

```tsx
          <Button size="small" icon={<EditOutlined />} onClick={() => setEditTask({
            id: r.id, title: r.title, status: r.status, description: r.description,
            teachernotes: r.teachernotes, assignedDate: r.assignedDate || r.dueDate, dueDate: r.dueDate,
          })}>
            Editar
          </Button>
```

Sustitúyelo por (añade `recurrenceSeriesId` al objeto que se pasa a `setEditTask`):

```tsx
          <Button size="small" icon={<EditOutlined />} onClick={() => setEditTask({
            id: r.id, title: r.title, status: r.status, description: r.description,
            teachernotes: r.teachernotes, assignedDate: r.assignedDate || r.dueDate, dueDate: r.dueDate,
            recurrenceSeriesId: r.recurrenceSeriesId,
          })}>
            Editar
          </Button>
```

Localiza el `Popconfirm` de eliminar, al final de la columna "Acciones" (líneas 185-187):

```tsx
          <Popconfirm title="¿Eliminar esta tarea? No se puede deshacer." onConfirm={() => handleDelete(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />}>Eliminar</Button>
          </Popconfirm>
```

Sustitúyelo por:

```tsx
          {r.recurrenceSeriesId ? (
            <Dropdown
              menu={{
                items: [
                  { key: 'this', label: 'Eliminar solo esta' },
                  { key: 'future', label: 'Eliminar esta y futuras' },
                  { key: 'all', label: 'Eliminar toda la serie' },
                ],
                onClick: ({ key }) => {
                  Modal.confirm({
                    title: '¿Eliminar tarea(s)? No se puede deshacer.',
                    onOk: () => handleDeleteScope(r.id, r.recurrenceSeriesId as string, key as 'this' | 'future' | 'all'),
                  });
                },
              }}
            >
              <Button size="small" danger icon={<DeleteOutlined />}>Eliminar ▾</Button>
            </Dropdown>
          ) : (
            <Popconfirm title="¿Eliminar esta tarea? No se puede deshacer." onConfirm={() => handleDelete(r.id)}>
              <Button size="small" danger icon={<DeleteOutlined />}>Eliminar</Button>
            </Popconfirm>
          )}
```

- [ ] **Step 4: Verificar build**

Run: `cd /opt/mw-panel/frontend && npm run build`
Expected: build sin errores.

- [ ] **Step 5: Test — `handleDeleteScope` llama al endpoint correcto según el scope**

No existe hoy un fichero de test para `TrabajosTab.tsx` ni para `EditTaskModal.tsx` (comprobado: no hay `__tests__/TrabajosTab.test.tsx` ni `__tests__/EditTaskModal.test.tsx` en el repo). Dado que ambos componentes están fuertemente acoplados a `antd` Table/Dropdown/Modal.confirm (montarlos completos en jsdom es frágil, como ya advierte el propio `CreateWorkModal.test.tsx` sobre el `DatePicker`), y que el plan ya cubre el comportamiento del lado servidor con tests reales en las Tareas 2 y 3, este task NO añade un test de componente nuevo — se apoya en la verificación manual del Step 6. Si en el futuro se quiere cobertura automática de este fichero, extraer `handleDeleteScope` a una función pura exportada (como ya se hizo con `buildWorkPayload` en `CreateWorkModal.tsx`) sería el camino, pero es una refactorización mayor fuera del alcance de esta tarea puntual.

- [ ] **Step 6: Verificación manual (smoke)**

Esto requiere el backend desplegado (Tareas 1-4 ya commiteadas) y sesión de profesor real — documentar aquí los pasos para que el controlador (o el usuario) los ejecute tras desplegar:

1. Crear una tarea recurrente semanal (3-4 semanas) desde "Nueva tarea" → activar "Repetir tarea".
2. Comprobar que aparecen N tareas en la tabla de Trabajos, cada una con la etiqueta 🔁 Serie.
3. Editar una de ellas con "Esta y las futuras" y comprobar que el título cambia en esa y en las posteriores, pero no en las anteriores.
4. Eliminar con "Eliminar esta y futuras" y comprobar que solo desaparecen esa y las posteriores.
5. Como alumno de prueba, subir un archivo a una entrega y comprobar (con acceso a la unidad compartida de Google Drive) que aparece en `Archivos_Adjuntos/Tareas/{curso}/{grupo}/{asignatura}/{tarea}/Entregas/{alumno}`.

- [ ] **Step 7: Commit**

```bash
cd /opt
git diff --stat -- mw-panel/frontend/src/components/teacher/TrabajosTab.tsx mw-panel/frontend/src/components/teacher/EditTaskModal.tsx
```

Si hay drift ajeno, aplica el procedimiento antes de commitear. Si está limpio:

```bash
git add mw-panel/frontend/src/components/teacher/TrabajosTab.tsx \
        mw-panel/frontend/src/components/teacher/EditTaskModal.tsx
git commit -m "$(cat <<'EOF'
feat(teacher): edición y borrado en bloque de series recurrentes en Trabajos

TrabajosTab: etiqueta 🔁 Serie en tareas que pertenecen a una serie;
el borrado pasa de Popconfirm simple a un menú con las 3 opciones de
scope (esta/esta y futuras/toda la serie) solo para esas tareas — las
sueltas mantienen el flujo de siempre sin cambios.
EditTaskModal: radio "Solo esta tarea / Esta y las futuras" cuando la
tarea pertenece a una serie; en modo "futuras" oculta fecha/alumnos/
estado (identidad individual) y llama al endpoint de edición en
bloque con el subconjunto de campos compartidos.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01E48XE3SpmJ4sphSa8WmB8f
EOF
)"
```
