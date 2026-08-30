import { MigrationInterface, QueryRunner } from 'typeorm';

export class DisableRedundantLocalAutoBackup1792610000000 implements MigrationInterface {
  name = 'DisableRedundantLocalAutoBackup1792610000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('backup_config'))) return;
    await queryRunner.query(`
      ALTER TABLE "backup_config"
      ALTER COLUMN "enableAutoBackup" SET DEFAULT false
    `);
    await queryRunner.query(`
      UPDATE "backup_config"
      SET "enableAutoBackup" = false
      WHERE "isActive" = true
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('backup_config'))) return;
    await queryRunner.query(`
      ALTER TABLE "backup_config"
      ALTER COLUMN "enableAutoBackup" SET DEFAULT true
    `);
  }
}
