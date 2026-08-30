import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAiUsageDaily1792620000000 implements MigrationInterface {
  name = 'CreateAiUsageDaily1792620000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ai_usage_daily" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL,
        "usageDate" date NOT NULL,
        "requestCount" integer NOT NULL DEFAULT 0,
        "successfulRequests" integer NOT NULL DEFAULT 0,
        "totalResponseTimeMs" bigint NOT NULL DEFAULT 0,
        "lastUsedAt" timestamptz NULL,
        CONSTRAINT "UQ_ai_usage_daily_user_date" UNIQUE ("userId", "usageDate"),
        CONSTRAINT "FK_ai_usage_daily_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_ai_usage_daily_userId" ON "ai_usage_daily" ("userId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_usage_daily"`);
  }
}
