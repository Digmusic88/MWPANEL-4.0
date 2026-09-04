import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTypeQuestPracticeDays1752100000000 implements MigrationInterface {
  name = 'CreateTypeQuestPracticeDays1752100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "typequest_practice_days" (
        "user_id" character varying NOT NULL,
        "date" date NOT NULL,
        "practiced" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_typequest_practice_days" PRIMARY KEY ("user_id", "date")
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "typequest_practice_days" 
      ADD CONSTRAINT "FK_typequest_practice_days_user_id" 
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_typequest_practice_days_user_id" 
      ON "typequest_practice_days" ("user_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_typequest_practice_days_date" 
      ON "typequest_practice_days" ("date")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "typequest_practice_days"`);
  }
}