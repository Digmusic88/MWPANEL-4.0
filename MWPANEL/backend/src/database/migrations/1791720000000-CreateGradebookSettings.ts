import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateGradebookSettings1791720000000 implements MigrationInterface {
  name = 'CreateGradebookSettings1791720000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "teacher_value_templates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "teacherId" uuid NOT NULL,
        "name" character varying(255) NOT NULL,
        "ranges" jsonb NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_teacher_value_templates" PRIMARY KEY ("id"),
        CONSTRAINT "FK_tvt_teacher" FOREIGN KEY ("teacherId") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "gradebook_column_settings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "columnType" character varying(10) NOT NULL,
        "columnId" uuid NOT NULL,
        "teacherId" uuid NOT NULL,
        "colorRanges" jsonb,
        "valueTemplateId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_gradebook_column_settings" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_gcs_column" UNIQUE ("columnType", "columnId", "teacherId"),
        CONSTRAINT "FK_gcs_teacher" FOREIGN KEY ("teacherId") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_gcs_template" FOREIGN KEY ("valueTemplateId") REFERENCES "teacher_value_templates"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`CREATE INDEX "IDX_gcs_column" ON "gradebook_column_settings" ("columnType", "columnId")`);
    await queryRunner.query(`CREATE INDEX "IDX_tvt_teacher" ON "teacher_value_templates" ("teacherId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "gradebook_column_settings"`);
    await queryRunner.query(`DROP TABLE "teacher_value_templates"`);
  }
}
