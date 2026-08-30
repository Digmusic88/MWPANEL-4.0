import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDuaUserConfigurations1792630000000 implements MigrationInterface {
  name = 'CreateDuaUserConfigurations1792630000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "dua_user_configurations" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL,
        "configuration" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_dua_user_configurations_userId" UNIQUE ("userId"),
        CONSTRAINT "FK_dua_user_configurations_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "dua_user_configurations"`);
  }
}
