import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGradebookSortOrder1791750000000 implements MigrationInterface {
  name = 'AddGradebookSortOrder1791750000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "activities" ADD COLUMN "sort_order" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "tasks" ADD COLUMN "sortOrder" integer NOT NULL DEFAULT 0`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "sortOrder"`);
    await queryRunner.query(`ALTER TABLE "activities" DROP COLUMN "sort_order"`);
  }
}
