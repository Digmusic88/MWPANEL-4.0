import { MigrationInterface, QueryRunner } from 'typeorm';

export class LinkTasksToLessonResources1793060000000 implements MigrationInterface {
  name = 'LinkTasksToLessonResources1793060000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "task_lesson_resources" (
        "taskId" uuid NOT NULL,
        "lessonResourceId" uuid NOT NULL,
        "orderIndex" integer NOT NULL DEFAULT 0,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_task_lesson_resources" PRIMARY KEY ("taskId", "lessonResourceId"),
        CONSTRAINT "FK_task_lesson_resources_task"
          FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_task_lesson_resources_resource"
          FOREIGN KEY ("lessonResourceId") REFERENCES "lesson_resources"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_task_lesson_resources_resource"
      ON "task_lesson_resources" ("lessonResourceId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "task_lesson_resources"`);
  }
}
