import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLessonWorkspaceMetadata1793070000000 implements MigrationInterface {
  name = 'AddLessonWorkspaceMetadata1793070000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "lesson_workspaces"
      ADD COLUMN IF NOT EXISTS "name" character varying(255),
      ADD COLUMN IF NOT EXISTS "description" text
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "lesson_workspaces"
      DROP COLUMN IF EXISTS "description",
      DROP COLUMN IF EXISTS "name"
    `);
  }
}
