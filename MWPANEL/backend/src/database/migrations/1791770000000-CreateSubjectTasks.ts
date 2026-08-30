import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSubjectTasks1791770000000 implements MigrationInterface {
  name = 'CreateSubjectTasks1791770000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "subject_task_records" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "subjectAssignmentId" uuid NOT NULL,
        "studentId" uuid NOT NULL,
        "date" date NOT NULL,
        "level" character varying(10) NOT NULL,
        "notes" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subject_task_records" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_subject_task_records" UNIQUE ("subjectAssignmentId", "studentId", "date"),
        CONSTRAINT "FK_str_subject_assignment" FOREIGN KEY ("subjectAssignmentId") REFERENCES "subject_assignments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_str_student" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_str_assignment_date" ON "subject_task_records" ("subjectAssignmentId", "date")`);
    await queryRunner.query(`UPDATE "gradebook_tabs" SET "name" = 'Tareas' WHERE "type" = 'afternoon_tasks' AND "name" = 'Tareas de tarde'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "gradebook_tabs" SET "name" = 'Tareas de tarde' WHERE "type" = 'afternoon_tasks' AND "name" = 'Tareas'`);
    await queryRunner.query(`DROP TABLE "subject_task_records"`);
  }
}
