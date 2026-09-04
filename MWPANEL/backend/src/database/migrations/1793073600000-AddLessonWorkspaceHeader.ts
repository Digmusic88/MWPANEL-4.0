import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLessonWorkspaceHeader1793073600000 implements MigrationInterface {
  name = 'AddLessonWorkspaceHeader1793073600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "lesson_workspaces"
      ADD COLUMN IF NOT EXISTS "header_drive_file_id" character varying,
      ADD COLUMN IF NOT EXISTS "header_mime_type" character varying
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "lesson_workspaces"
      DROP COLUMN IF EXISTS "header_mime_type",
      DROP COLUMN IF EXISTS "header_drive_file_id"
    `);
  }
}
