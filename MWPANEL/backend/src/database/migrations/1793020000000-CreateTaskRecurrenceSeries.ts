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
