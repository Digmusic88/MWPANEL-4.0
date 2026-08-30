import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSubjectNotebookResourceLinks1792660000000 implements MigrationInterface {
  name = 'CreateSubjectNotebookResourceLinks1792660000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "subject_notebook_resource_links" (
        "subjectAssignmentId" uuid NOT NULL,
        "date" date NOT NULL,
        "resourceId" uuid NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subject_notebook_resource_links"
          PRIMARY KEY ("subjectAssignmentId", "date", "resourceId"),
        CONSTRAINT "FK_notebook_resource_assignment"
          FOREIGN KEY ("subjectAssignmentId") REFERENCES "subject_assignments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_notebook_resource_resource"
          FOREIGN KEY ("resourceId") REFERENCES "educational_resources"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_notebook_resource_session"
      ON "subject_notebook_resource_links" ("subjectAssignmentId", "date")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "subject_notebook_resource_links"`);
  }
}
