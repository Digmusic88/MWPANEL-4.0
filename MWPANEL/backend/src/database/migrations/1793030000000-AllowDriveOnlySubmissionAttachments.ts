import { MigrationInterface, QueryRunner } from 'typeorm';

export class AllowDriveOnlySubmissionAttachments1793030000000 implements MigrationInterface {
  name = 'AllowDriveOnlySubmissionAttachments1793030000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.task_submission_attachments
      DROP CONSTRAINT IF EXISTS "CHK_attachment_type_consistency"
    `);
    await queryRunner.query(`
      ALTER TABLE public.task_submission_attachments
      ADD CONSTRAINT "CHK_attachment_type_consistency" CHECK (
        (type = 'file' AND filename IS NOT NULL AND "originalName" IS NOT NULL
         AND "mimeType" IS NOT NULL AND size IS NOT NULL
         AND (path IS NOT NULL OR drivefileid IS NOT NULL)
         AND "studentNoteId" IS NULL)
        OR (type = 'student_note' AND "studentNoteId" IS NOT NULL)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.task_submission_attachments
      DROP CONSTRAINT IF EXISTS "CHK_attachment_type_consistency"
    `);
    await queryRunner.query(`
      ALTER TABLE public.task_submission_attachments
      ADD CONSTRAINT "CHK_attachment_type_consistency" CHECK (
        type = 'file'::attachment_type_enum AND filename IS NOT NULL AND "originalName" IS NOT NULL
        AND "mimeType" IS NOT NULL AND size IS NOT NULL AND path IS NOT NULL AND "studentNoteId" IS NULL
        OR type = 'student_note'::attachment_type_enum AND "studentNoteId" IS NOT NULL
      )
    `);
  }
}
