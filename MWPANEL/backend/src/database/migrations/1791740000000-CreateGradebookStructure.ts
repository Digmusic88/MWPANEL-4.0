import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateGradebookStructure1791740000000 implements MigrationInterface {
  name = 'CreateGradebookStructure1791740000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "gradebook_tabs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "subjectAssignmentId" uuid NOT NULL,
        "name" character varying(255) NOT NULL,
        "type" character varying(20) NOT NULL DEFAULT 'evaluation',
        "weight" numeric(5,2),
        "sortOrder" integer NOT NULL DEFAULT 0,
        "isDefault" boolean NOT NULL DEFAULT false,
        "isDeletable" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_gradebook_tabs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_gt_subject_assignment" FOREIGN KEY ("subjectAssignmentId") REFERENCES "subject_assignments"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "gradebook_categories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tabId" uuid NOT NULL,
        "name" character varying(255) NOT NULL,
        "calculationMode" character varying(20),
        "weight" numeric(5,2),
        "sortOrder" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_gradebook_categories" PRIMARY KEY ("id"),
        CONSTRAINT "FK_gc_tab" FOREIGN KEY ("tabId") REFERENCES "gradebook_tabs"("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`CREATE INDEX "IDX_gt_subject_assignment" ON "gradebook_tabs" ("subjectAssignmentId")`);
    await queryRunner.query(`CREATE INDEX "IDX_gc_tab" ON "gradebook_categories" ("tabId")`);

    // activities: sigue la convención snake_case explícita ya usada en esta entidad
    await queryRunner.query(`ALTER TABLE "activities" ADD COLUMN "category_id" uuid`);
    await queryRunner.query(`ALTER TABLE "activities" ADD CONSTRAINT "FK_activities_category" FOREIGN KEY ("category_id") REFERENCES "gradebook_categories"("id") ON DELETE SET NULL`);

    // tasks: sigue la convención de columna camelCase literal ya usada en esta entidad (ver subjectAssignmentId)
    await queryRunner.query(`ALTER TABLE "tasks" ADD COLUMN "categoryId" uuid`);
    await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_tasks_category" FOREIGN KEY ("categoryId") REFERENCES "gradebook_categories"("id") ON DELETE SET NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_tasks_category"`);
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "categoryId"`);
    await queryRunner.query(`ALTER TABLE "activities" DROP CONSTRAINT "FK_activities_category"`);
    await queryRunner.query(`ALTER TABLE "activities" DROP COLUMN "category_id"`);
    await queryRunner.query(`DROP TABLE "gradebook_categories"`);
    await queryRunner.query(`DROP TABLE "gradebook_tabs"`);
  }
}
