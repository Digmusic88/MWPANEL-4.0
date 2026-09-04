import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLastStreakUpdateToTypeQuestProfile1752098000000 implements MigrationInterface {
  name = 'AddLastStreakUpdateToTypeQuestProfile1752098000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "typequest_profiles" ADD "last_streak_update" TIMESTAMP`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "typequest_profiles" DROP COLUMN "last_streak_update"`
    );
  }
}